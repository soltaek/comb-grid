/**
 * 슬라이서 상자 하나 = 항목 하나. 값을 버튼으로 늘어놓고, 누르면 SlicerSet의 선택을 바꾼다.
 * 상자의 뼈대(제목·버튼·검색 칸·목록)는 한 번만 만들고, 다시 그릴 때는 목록 안의 값만 바꾼다:
 * 검색 칸을 새로 만들면 치던 한글이 끊기고, 값 요소를 새로 만들면 포커스가 사라진다.
 */
import type { AnyRow } from '../core/types.js'
import type { SlicerCore, SlicerItem } from './SlicerCore.js'
import { slicerTexts } from './texts.js'

export interface SlicerOptions<R = AnyRow> {
  /** SlicerSet */
  set: SlicerCore<R>
  /** 보일 항목의 키 */
  field: string
  /** 제목 (기본: 항목 이름) */
  title?: string
  /** 한 줄에 놓을 개수 (기본 1). 휴대폰처럼 화면과 상자가 모두 좁으면 한 줄로 늘어놓고 가로로 민다 */
  columns?: number
  /** 목록의 최대 높이 px. 넘으면 안에서 스크롤 */
  maxHeight?: number
  /** 검색 칸 (기본: 값이 12개를 넘으면 보임) */
  search?: boolean
  /** 건수 보이기 (기본 true) */
  showCount?: boolean
  /** 건수가 0인 값 숨기기 (기본 false). 고른 값은 0이어도 보인다 */
  hideEmpty?: boolean
  /** "여러 개 선택"을 처음부터 켜기 (기본 false) */
  multiple?: boolean
}

/** 이보다 많으면 검색 칸을 보인다 */
const SEARCH_FROM = 12
/** 한 번에 그리는 값의 최대 수 */
const DRAW_LIMIT = 500

/** Lucide 모양: list-checks, funnel-x */
const ICONS = {
  multiple: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  clear: '<path d="M12.53 3H2l8 9.46V19l4 2v-8.54l1.4-1.65"/><path d="m16.5 3.5 5 5"/><path d="m21.5 3.5-5 5"/>',
}

interface ItemNode {
  el: HTMLElement
  text: HTMLElement
  count: HTMLElement
}

export class Slicer<R = AnyRow> {
  readonly element: HTMLElement
  private readonly options: SlicerOptions<R>
  private readonly titleEl = document.createElement('span')
  private readonly multipleButton: HTMLButtonElement
  private readonly clearButton: HTMLButtonElement
  private readonly searchInput = document.createElement('input')
  private readonly list = document.createElement('div')
  private readonly note = document.createElement('div')
  private readonly nodes = new Map<string, ItemNode>()
  /** destroy에서 이벤트를 한꺼번에 푼다 */
  private readonly abort = new AbortController()
  private readonly stops: (() => void)[]
  private isMultiple: boolean
  /** 지금 그린 값 (보이는 순서) */
  private shown: SlicerItem[] = []
  /** Tab으로 들어올 때 포커스를 받을 값 */
  private active: string | null = null
  /** 마지막에 누른 값: Shift+누름의 시작 */
  private anchor: string | null = null

  constructor(host: HTMLElement, options: SlicerOptions<R>) {
    this.options = options
    this.isMultiple = options.multiple ?? false
    const _signal = { signal: this.abort.signal }

    const _root = document.createElement('div')
    _root.className = 'cg-slicer'
    _root.setAttribute('role', 'group')
    const _head = document.createElement('div')
    _head.className = 'cg-slicer-head'
    this.titleEl.className = 'cg-slicer-title'
    this.multipleButton = this.createTool('multiple')
    this.clearButton = this.createTool('clear')
    _head.append(this.titleEl, this.multipleButton, this.clearButton)

    this.searchInput.type = 'search'
    this.searchInput.className = 'cg-slicer-search'
    this.list.className = 'cg-slicer-list'
    this.list.setAttribute('role', 'listbox')
    this.list.style.setProperty('--cg-slicer-columns', String(this.columnCount))
    if (options.maxHeight !== undefined) this.list.style.setProperty('--cg-slicer-max-height', `${options.maxHeight}px`)
    this.note.className = 'cg-slicer-note'
    this.note.setAttribute('role', 'status')
    _root.append(_head, this.searchInput, this.list, this.note)
    this.element = _root

    this.multipleButton.addEventListener('click', () => {
      this.isMultiple = !this.isMultiple
      this.draw()
    }, _signal)
    this.clearButton.addEventListener('click', () => options.set.clear(options.field), _signal)
    this.searchInput.addEventListener('input', () => this.draw(), _signal)
    this.list.addEventListener('click', (event) => this.onClick(event), _signal)
    this.list.addEventListener('keydown', (event) => this.onKeyDown(event), _signal)
    this.list.addEventListener('focusin', (event) => {
      const _key = this.keyAt(event.target)
      if (_key !== null) this.setActive(_key)
    }, _signal)

    this.applyTexts()
    this.draw()
    host.append(_root)
    this.stops = [
      options.set.subscribe(() => this.draw()),
      options.set.body.onLocaleChange(() => { this.applyTexts(); this.draw() }),
    ]
  }

  /** 상자를 지우고 이벤트와 구독을 모두 푼다. 고른 값은 SlicerSet에 그대로 남는다 */
  destroy(): void {
    this.abort.abort()
    for (const stop of this.stops.splice(0)) stop()
    this.element.remove()
  }

  private get columnCount(): number {
    return Math.max(1, Math.floor(this.options.columns ?? 1))
  }

  private createTool(name: keyof typeof ICONS): HTMLButtonElement {
    const _button = document.createElement('button')
    _button.type = 'button'
    _button.className = 'cg-slicer-tool'
    _button.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`
    return _button
  }

  private applyTexts(): void {
    const { set: _set, field: _field, title: _title } = this.options
    const _texts = slicerTexts(_set.body.currentLocale())
    const _name = _title ?? _set.fields.find((f) => f.key === _field)?.title ?? _field
    this.titleEl.textContent = _name
    this.titleEl.title = _name
    this.element.setAttribute('aria-label', _name)
    this.list.setAttribute('aria-label', _name)
    for (const [button, text] of [[this.multipleButton, _texts.multiple], [this.clearButton, _texts.clear]] as const) {
      button.title = text
      button.setAttribute('aria-label', text)
    }
    this.searchInput.placeholder = _texts.search
    this.searchInput.setAttribute('aria-label', `${_name} ${_texts.search}`)
  }

  private draw(): void {
    const { set: _set, field: _field, hideEmpty: _hideEmpty, search: _search } = this.options
    const _texts = slicerTexts(_set.body.currentLocale())
    const _items = _set.itemsOf(_field)
    const _selected = _items.filter((item) => item.selected).length

    this.multipleButton.setAttribute('aria-pressed', String(this.isMultiple))
    // disabled로 막으면 누른 뒤 포커스가 사라진다
    this.clearButton.setAttribute('aria-disabled', String(!_selected))
    this.list.setAttribute('aria-multiselectable', String(this.isMultiple || _selected > 1))
    // 글자가 남아 있으면 값이 줄어도 숨기지 않는다: 안 보이는 검색어로 걸러지면 안 된다
    this.searchInput.hidden = !(_search ?? (_items.length > SEARCH_FROM || this.searchInput.value !== ''))

    const _words = this.searchInput.hidden ? [] : this.searchInput.value.toLowerCase().split(/\s+/).filter(Boolean)
    const _matched = _items.filter((item) => {
      if (_hideEmpty && !item.count && !item.selected) return false
      const _text = item.text.toLowerCase()
      return _words.every((word) => _text.includes(word))
    })
    const _ordered = [..._matched.filter((item) => item.count), ..._matched.filter((item) => !item.count)]
    this.shown = _ordered.filter((item, i) => i < DRAW_LIMIT || item.selected)
    this.drawItems()

    const _more = _ordered.length - this.shown.length
    this.note.textContent = !this.shown.length ? _texts.none : _more ? _texts.more.replace('{n}', _set.body.formatNumber(_more)) : ''
    this.note.hidden = !this.note.textContent
    this.list.hidden = !this.shown.length
  }

  private drawItems(): void {
    const { list: _list, nodes: _nodes } = this
    const _root = _list.getRootNode() as Document | ShadowRoot
    const _hadFocus = !!_root.activeElement && _list.contains(_root.activeElement)
    const _keys = new Set(this.shown.map((item) => item.key))
    for (const key of [..._nodes.keys()]) if (!_keys.has(key)) _nodes.delete(key)

    const _elements = this.shown.map((item) => {
      let _node = _nodes.get(item.key)
      if (!_node) _nodes.set(item.key, (_node = this.createItem(item.key)))
      if (_node.text.textContent !== item.text) {
        _node.text.textContent = item.text
        _node.el.title = item.text
      }
      _node.count.textContent = this.options.showCount === false ? '' : this.options.set.body.formatNumber(item.count)
      _node.el.setAttribute('aria-selected', String(item.selected))
      _node.el.classList.toggle('cg-slicer-empty', !item.count)
      return _node.el
    })
    this.drawTabStop()

    // 순서가 그대로면 요소를 떼지 않는다 (떼면 포커스와 스크롤 자리가 사라진다)
    if (_list.children.length === _elements.length && _elements.every((el, i) => _list.children[i] === el)) return
    const { scrollTop: _top, scrollLeft: _left } = _list
    const _fragment = document.createDocumentFragment()
    for (const el of _elements) _fragment.append(el)
    _list.replaceChildren(_fragment)
    _list.scrollTop = _top
    _list.scrollLeft = _left
    if (_hadFocus) _list.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true })
  }

  private createItem(key: string): ItemNode {
    const _el = document.createElement('div')
    _el.className = 'cg-slicer-item'
    _el.setAttribute('role', 'option')
    _el.dataset.key = key
    const _mark = document.createElement('span')
    _mark.className = 'cg-slicer-mark'
    _mark.setAttribute('aria-hidden', 'true')
    _mark.textContent = '✓'
    const _text = document.createElement('span')
    _text.className = 'cg-slicer-text'
    const _count = document.createElement('span')
    _count.className = 'cg-slicer-count'
    // 화면 읽기에서 이름과 건수가 한 낱말로 붙지 않게 빈칸을 둔다
    _el.append(_mark, _text, ' ', _count)
    return { el: _el, text: _text, count: _count }
  }

  /** Tab으로 멈추는 값은 하나: 마지막에 있던 값, 없으면 고른 값, 그것도 없으면 처음 값 */
  private drawTabStop(): void {
    const _stop = this.shown.find((item) => item.key === this.active) ?? this.shown.find((item) => item.selected) ?? this.shown[0]
    for (const [key, node] of this.nodes) node.el.tabIndex = key === _stop?.key ? 0 : -1
  }

  private setActive(key: string): void {
    if (this.active === key) return
    this.active = key
    this.drawTabStop()
  }

  private keyAt(target: EventTarget | null): string | null {
    return (target as Element | null)?.closest<HTMLElement>('.cg-slicer-item')?.dataset.key ?? null
  }

  private onClick(event: MouseEvent): void {
    const _key = this.keyAt(event.target)
    if (_key === null) return
    // 누른 도구를 안 알려 주는 브라우저는 마우스로 본다
    const _pointer = (event as PointerEvent).pointerType
    const _isMouse = !_pointer || _pointer === 'mouse'
    this.setActive(_key)
    this.press(_key, _isMouse && (event.ctrlKey || event.metaKey), _isMouse && event.shiftKey)
  }

  private press(key: string, isAdding = false, isRange = false): void {
    const { set: _set, field: _field } = this.options
    const _selected = _set.itemsOf(_field).filter((item) => item.selected).map((item) => item.key)
    const _keeps = this.isMultiple || isAdding
    const _to = this.shown.findIndex((item) => item.key === key)
    const _from = isRange ? this.shown.findIndex((item) => item.key === this.anchor) : -1
    if (_from >= 0) {
      // 시작 값은 그대로 두어 Shift+누름으로 끝만 다시 고를 수 있다
      const _range = this.shown.slice(Math.min(_from, _to), Math.max(_from, _to) + 1).map((item) => item.key)
      _set.select(_field, _keeps ? [..._selected, ..._range] : _range)
      return
    }
    this.anchor = key
    const _isOn = _selected.includes(key)
    if (_keeps) _set.select(_field, _isOn ? _selected.filter((k) => k !== key) : [..._selected, key])
    else _set.select(_field, _isOn && _selected.length === 1 ? [] : [key])
  }

  private onKeyDown(event: KeyboardEvent): void {
    const _key = this.keyAt(event.target)
    if (_key === null || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      // 누르고 있는 동안 켜졌다 꺼졌다 하지 않게 한 번만
      if (!event.repeat) this.press(_key)
      return
    }
    const _next = this.nextIndex(event.key, this.shown.findIndex((item) => item.key === _key))
    if (_next === null) return
    event.preventDefault()
    this.nodes.get(this.shown[_next].key)?.el.focus()
  }

  /** 화살표로 갈 자리. 다루지 않는 키면 null */
  private nextIndex(key: string, index: number): number | null {
    const _last = this.shown.length - 1
    // 좁은 화면에서는 한 줄이라 위아래도 옆 값으로 간다
    const _step = getComputedStyle(this.list).display === 'flex' ? 1 : this.columnCount
    switch (key) {
      case 'Home': return 0
      case 'End': return _last
      case 'ArrowLeft': return Math.max(0, index - 1)
      case 'ArrowRight': return Math.min(_last, index + 1)
      case 'ArrowUp': return index >= _step ? index - _step : index
      // 마지막 줄이 덜 찼으면 끝 값으로
      case 'ArrowDown': return Math.floor(index / _step) < Math.floor(_last / _step) ? Math.min(_last, index + _step) : index
      default: return null
    }
  }
}
