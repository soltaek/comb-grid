import { RecentSearches } from '../core/recentSearches.js'
import { searchPattern } from '../core/search.js'
import { icon } from '../icons.js'

/** 도구 줄의 검색칸에 보일 것 */
export interface SearchView {
  text: string
  /** 찾은 행 수 글자 (서버가 찾으면 '') */
  result: string
  /** 서버가 찾는 표: 글자마다 보내지 않고 Enter로 찾는다 */
  isServer: boolean
  /** 찾은 행이 없음 */
  isEmpty: boolean
  /** 최근 검색어 (null = 안 씀). id가 null이면 화면을 닫을 때까지만 기억 */
  recent: { id: string | null } | null
}

export interface SearchTexts {
  searchPlaceholder: string
  searchClear: string
  searchRecent: string
  searchForget: string
}

let listSeq = 0
const TYPING_WAIT = 220
/** 한글을 조합하는 중의 낱자로 끝나면 아직 찾지 않는다 (결과가 비었다 나왔다 하지 않게) */
const LOOSE_JAMO = /[\u3131-\u318e]$/

/** 결과 내 검색 칸. 다시 그려도 같은 요소를 쓴다 (커서와 한글 조합이 끊기지 않게) */
export class SearchBox {
  readonly el = document.createElement('div')
  private readonly input = document.createElement('input')
  private readonly note = document.createElement('span')
  private readonly clear = document.createElement('button')
  private readonly list = document.createElement('div')
  private readonly recent = new RecentSearches()
  private timer = 0
  private isServer = false
  private isQuiet = false
  /** 찾아 둔 채로 목록에서 지운 검색어: 칸을 벗어날 때 다시 저장하지 않는다 */
  private forgotten = ''
  private view: SearchView | null = null
  private texts: SearchTexts | null = null

  constructor(private readonly find: (text: string) => void) {
    this.el.className = 'cg-search'
    this.el.hidden = true
    this.el.setAttribute('role', 'search')
    this.input.type = 'text'
    this.input.className = 'cg-search-input'
    this.input.enterKeyHint = 'search'
    this.input.autocomplete = 'off'
    this.input.spellcheck = false
    this.note.className = 'cg-search-note'
    this.note.setAttribute('role', 'status')
    this.clear.type = 'button'
    this.clear.className = 'cg-search-clear'
    this.clear.append(icon('close'))
    this.list.className = 'cg-search-recent'
    this.list.id = `cg-search-recent-${++listSeq}`
    this.list.hidden = true
    this.list.setAttribute('role', 'listbox')
    this.input.setAttribute('role', 'combobox')
    this.input.setAttribute('aria-controls', this.list.id)
    this.input.setAttribute('aria-expanded', 'false')
    this.el.append(icon('search'), this.input, this.note, this.clear, this.list)
    this.input.addEventListener('input', (event) => {
      this.clear.hidden = !this.input.value
      if (this.input.value) this.close()
      else this.open()
      window.clearTimeout(this.timer)
      this.timer = 0
      if (this.isServer && this.input.value) return
      if ((event as InputEvent).isComposing && LOOSE_JAMO.test(this.input.value)) return
      this.timer = window.setTimeout(() => this.send(), this.input.value ? TYPING_WAIT : 0)
    })
    this.input.addEventListener('keydown', (event) => { if (!event.isComposing) this.onKey(event) })
    this.input.addEventListener('click', () => this.open())
    this.input.addEventListener('focus', () => { if (!this.input.value && !this.isQuiet) this.open() })
    this.input.addEventListener('blur', () => {
      this.close()
      // 다른 창으로 간 것뿐이면 아직 적는 중이다
      if (document.activeElement === this.input) return
      if (this.timer) this.send()
      this.remember()
    })
    this.clear.addEventListener('click', () => this.empty())
    // 목록을 눌러도 커서는 검색칸에 남는다
    this.list.addEventListener('mousedown', (event) => event.preventDefault())
    this.list.addEventListener('click', (event) => {
      const _target = event.target as Element
      const _item = _target.closest<HTMLElement>('.cg-search-item')
      if (!_item) return
      if (_target.closest('.cg-search-forget')) this.forget(_item)
      else this.pick(_item)
    })
    this.el.addEventListener('pointerdown', (event) => {
      const _target = event.target as Node
      if (_target === this.input || this.clear.contains(_target) || this.list.contains(_target)) return
      event.preventDefault()
      this.input.focus()
    })
  }

  sync(view: SearchView | null, texts: SearchTexts): void {
    this.el.hidden = !view
    this.view = view
    this.texts = texts
    if (!view) return
    this.isServer = view.isServer
    this.list.setAttribute('aria-label', texts.searchRecent)
    this.input.placeholder = texts.searchPlaceholder
    this.input.setAttribute('aria-label', texts.searchPlaceholder)
    this.clear.title = texts.searchClear
    this.clear.setAttribute('aria-label', texts.searchClear)
    // 적는 중에는 칸의 글자를 건드리지 않는다
    if (document.activeElement !== this.input && this.input.value.trim() !== view.text) this.input.value = view.text
    this.clear.hidden = !this.input.value
    if (this.note.textContent !== view.result) this.note.textContent = view.result
  }

  destroy(): void {
    window.clearTimeout(this.timer)
  }

  private send(): void {
    window.clearTimeout(this.timer)
    this.timer = 0
    if (this.input.value.trim() !== this.view?.text) this.forgotten = ''
    this.find(this.input.value)
  }

  private empty(): void {
    if (this.timer) this.send()
    this.remember()
    this.input.value = ''
    this.clear.hidden = true
    this.send()
    // 지운 뒤에는 표를 보게 목록을 펼치지 않는다
    this.isQuiet = true
    this.input.focus()
    this.isQuiet = false
    this.close()
  }

  private onKey(event: KeyboardEvent): void {
    const _items = [...this.list.children] as HTMLElement[]
    const _active = this.list.hidden ? -1 : _items.findIndex((item) => item.classList.contains('cg-on'))
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (this.list.hidden) { this.open(); return }
      const _next = event.key === 'ArrowDown' ? _active + 1 : _active < 0 ? _items.length - 1 : _active - 1
      this.activate(_items[_next])
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (_active >= 0) { this.pick(_items[_active]); return }
      this.send()
      this.remember()
      this.close()
      this.leaveOnTouch()
    } else if (event.key === 'Delete' && _active >= 0) {
      event.preventDefault()
      this.forget(_items[_active])
    } else if (event.key === 'Escape' && (!this.list.hidden || this.input.value)) {
      event.preventDefault()
      event.stopPropagation()
      if (!this.list.hidden) this.close()
      else this.empty()
    }
  }

  /** 지금 찾은 검색어를 최근 검색어에 (서버에 아직 안 보낸 것과 결과가 없던 것은 뺀다) */
  private remember(): void {
    if (this.view?.text && this.view.recent && !this.view.isEmpty && this.view.text !== this.forgotten) this.recent.add(this.view.recent.id, this.view.text)
  }

  private open(): void {
    const _recent = this.view?.recent
    const _texts = _recent ? this.recent.list(_recent.id) : []
    this.list.replaceChildren(..._texts.map((text, i) => {
      const _item = document.createElement('div')
      _item.className = 'cg-search-item'
      _item.id = `${this.list.id}-${i}`
      _item.dataset.text = text
      _item.setAttribute('role', 'option')
      _item.setAttribute('aria-label', text)
      const _name = document.createElement('span')
      _name.textContent = _name.title = text
      const _forget = document.createElement('button')
      _forget.type = 'button'
      _forget.tabIndex = -1
      _forget.className = 'cg-search-forget'
      _forget.title = this.texts?.searchForget ?? ''
      _forget.setAttribute('aria-label', `${text} ${_forget.title}`)
      _forget.append(icon('close'))
      _item.append(_name, _forget)
      return _item
    }))
    this.list.hidden = !_texts.length
    this.input.setAttribute('aria-expanded', String(!this.list.hidden))
    this.activate(undefined)
  }

  private close(): void {
    this.list.hidden = true
    this.input.setAttribute('aria-expanded', 'false')
    this.activate(undefined)
  }

  /** 방향키로 고른 줄 */
  private activate(item: HTMLElement | undefined): void {
    for (const one of this.list.children) {
      one.classList.toggle('cg-on', one === item)
      one.setAttribute('aria-selected', String(one === item))
    }
    if (item) {
      this.input.setAttribute('aria-activedescendant', item.id)
      item.scrollIntoView({ block: 'nearest' })
    } else this.input.removeAttribute('aria-activedescendant')
  }

  private pick(item: HTMLElement): void {
    this.input.value = item.dataset.text ?? ''
    this.clear.hidden = !this.input.value
    this.send()
    this.remember()
    this.close()
    this.leaveOnTouch()
  }

  /** 목록에서 지운다. 남은 것을 이어서 지울 수 있게 펼친 채로 둔다 */
  private forget(item: HTMLElement): void {
    const _text = item.dataset.text ?? ''
    if (this.view?.recent) this.recent.remove(this.view.recent.id, _text)
    if (_text.toLowerCase() === this.view?.text.toLowerCase()) this.forgotten = this.view.text
    this.open()
  }

  /** 휴대폰: 화면 키보드를 내려 결과가 보이게 */
  private leaveOnTouch(): void {
    if (window.matchMedia?.('(pointer: coarse)').matches) this.input.blur()
  }
}

/** 강조할 글자 조각의 최대 개수 (행을 모두 그리는 긴 표에서 느려지지 않게) */
const MARK_LIMIT = 5000
const MARK_NAME = 'cg-search'

/**
 * 찾은 글자 강조. 칸의 요소를 건드리지 않고 자리만 브라우저에 알린다 (CSS ::highlight).
 * 이 기능이 없는 브라우저에서는 강조만 빠지고 검색은 그대로 된다
 */
export class SearchMarks {
  private ranges: Range[] = []

  paint(boxes: (Element | null | undefined)[], text: string): void {
    if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return
    const _registry = CSS.highlights
    // 페이지의 모든 표가 이름 하나를 같이 쓴다: 이 표가 넣은 것만 빼고 다시 넣는다
    let _marks = _registry.get(MARK_NAME)
    for (const range of this.ranges) _marks?.delete(range)
    this.ranges = []
    const _pattern = searchPattern(text)
    if (!_pattern) return
    if (!_marks) _registry.set(MARK_NAME, (_marks = new Highlight()))
    for (const box of boxes) {
      if (!box) continue
      const _walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, (node) => (node.parentElement?.closest('[data-nosearch], .cg-num, button, input, select, textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT))
      for (let node = _walker.nextNode(); node && this.ranges.length < MARK_LIMIT; node = _walker.nextNode()) {
        for (const match of (node.nodeValue ?? '').matchAll(_pattern)) {
          const _range = document.createRange()
          _range.setStart(node, match.index)
          _range.setEnd(node, match.index + match[0].length)
          _marks.add(_range)
          this.ranges.push(_range)
        }
      }
    }
  }

  clear(): void {
    this.paint([], '')
  }
}
