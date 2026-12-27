import { paintFormat } from '../core/columnFormat.js'
import { alignOf } from '../core/edit.js'
import type { AnyRow, CombGridColumn, CombGridTexts } from '../core/types.js'
import { icon } from '../icons.js'

/**
 * [컬럼] 버튼의 작은 표: 전체 컬럼을 줄여 보이고(묶음, 이름, 첫 행의 값) 지금 표에 보이는 컬럼에 테두리를 두른다.
 * 누르면 그 컬럼으로 이동, ✕로 숨기기, 드래그로 순서 바꾸기. 바꾸면 바로 표에 반영된다. 좁은 화면에서는 줄 목록
 */

export interface ColumnMapItem {
  key: string
  name: string
  /** 바깥 묶음 이름 (없으면 빈 글자) */
  group: string
  width: number | undefined
  /** 사용자가 숨길 수 있는지 */
  canHide: boolean
  column: CombGridColumn<any>
}

/** 그리드가 해 주는 일 */
export interface ColumnMapTarget {
  texts(): CombGridTexts
  /** 표에 나오는 컬럼 (순서대로), 숨긴 컬럼 */
  shown(): ColumnMapItem[]
  hidden(): ColumnMapItem[]
  /** 첫 행의 값 (행이 없으면 빈 글자) */
  sample(column: CombGridColumn<any>): string
  freeze(): number
  show(key: string, on: boolean): void
  move(key: string, beforeKey: string | null, freeze: number): void
  moveGroup(firstKey: string, beforeKey: string | null): void
  /** 묶음 밖으로도 옮길 수 있는지 */
  isFree: boolean
  /** 창을 연 뒤 컬럼 설정이 바뀌었는지, 연 때로 되돌리기 */
  isChanged(): boolean
  undo(): void
  /** 설정 창의 컬럼 화면 (열 수 없는 표면 null) */
  more: (() => void) | null
  closed(): void
}

/** 화면(표)에서 필요한 것 */
export interface ColumnMapView {
  wrap: HTMLElement
  scroll: HTMLElement
  /** 보이는 컬럼 순서의 머리글 칸 */
  heads(): HTMLElement[]
  headHeight(): number
  /** 행 번호 칸의 폭 */
  leadWidth(): number
  cellsOf(index: number): HTMLElement[]
  button(): HTMLElement | null
  /** 화면 읽기 알림 */
  announce(text: string): void
}

/** 옮길 것(start~end)과 놓을 수 있는 자리 */
interface Pick { start: number; end: number; isGroup: boolean; spots: number[] }
interface Box { left: number; top: number; width: number; height: number }
interface Drag {
  from: Pick; index: number; list: HTMLElement; items: HTMLElement[]; rects: Box[]
  /** 좁은 화면의 줄 목록 */
  isFlat: boolean
  isMoving: boolean
  startX: number; startY: number; x: number; y: number; dx: number; dy: number; to: number
  last: { clientX: number; clientY: number }
}

/** 이보다 좁으면 줄 목록 */
const PHONE_WIDTH = 700
const FLASH_TIME = 1300
/** 숨긴 자리에 온 다른 컬럼이 이어서 눌리지 않게 쉬는 시간 ms */
const HIDE_PAUSE = 200

const isCalm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function make(tag: string, className = '', text?: string): HTMLElement {
  const _el = document.createElement(tag)
  if (className) _el.className = className
  if (text !== undefined) _el.textContent = text
  return _el
}

function makeButton(className: string, text: string, title: string, run?: () => void): HTMLButtonElement {
  const _button = make('button', className, text) as HTMLButtonElement
  _button.type = 'button'
  _button.title = title
  _button.setAttribute('aria-label', title)
  if (run) _button.addEventListener('click', run)
  return _button
}

export class ColumnMap {
  readonly el = make('div', 'cg-map')
  private drag: Drag | null = null
  private isJustDragged = false
  private hiddenAt = -Infinity
  private drawn = ''
  private flashTimer = 0
  private isClosed = false

  constructor(private view: ColumnMapView, private target: ColumnMapTarget) {
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-label', target.texts().mapTitle)
    this.el.addEventListener('click', this.onClick)
    this.el.addEventListener('pointerdown', this.onDown)
    view.wrap.appendChild(this.el)
    view.button()?.setAttribute('aria-expanded', 'true')
    document.addEventListener('pointerdown', this.onOutside, true)
    document.addEventListener('keydown', this.onKey, true)
    this.sync()
  }

  close(isFocusBack = false): void {
    if (this.isClosed) return
    this.isClosed = true
    this.endDrag(false)
    this.el.remove()
    document.removeEventListener('pointerdown', this.onOutside, true)
    document.removeEventListener('keydown', this.onKey, true)
    const _button = this.view.button()
    _button?.setAttribute('aria-expanded', 'false')
    if (isFocusBack) _button?.focus({ preventScroll: true })
    this.target.closed()
  }

  private get isPhone(): boolean {
    return this.view.wrap.clientWidth > 0 && this.view.wrap.clientWidth < PHONE_WIDTH
  }

  // ------------------------------------------------------------------ 그리기

  /** 표가 다시 그려지거나 폭이 바뀐 뒤. 바뀐 것이 없으면 자리와 테두리만 맞춘다 */
  sync(): void {
    if (this.isClosed || this.drag?.isMoving) return
    const { target, view, el } = this
    view.button()?.setAttribute('aria-expanded', 'true') // 툴바를 새로 그렸을 수 있다
    const _texts = target.texts()
    const _shown = target.shown()
    const _hidden = target.hidden()
    const _freeze = target.freeze()
    const _samples = _shown.map((item) => target.sample(item.column))
    const _phone = this.isPhone
    const _sign = JSON.stringify([
      _shown.map(({ key, name, group, width, canHide, column }) => [key, name, group, width, canHide, column.align, column.bold, column.italic, column.color]), _samples, _hidden.map((c) => [c.key, c.name]),
      _freeze, _phone, view.wrap.clientWidth, target.isChanged(), _texts.mapHelp,
    ])
    if (_sign !== this.drawn) {
      this.drawn = _sign
      const _active = el.contains(document.activeElement) ? document.activeElement as HTMLElement : null
      const _focus = _active?.closest<HTMLElement>('[data-key]')?.dataset.key
      const _isInside = !!_active
      const _top = el.querySelector('.cg-map-list')?.scrollTop ?? 0
      el.classList.toggle('cg-map-phone', _phone)
      const _list = make('div', _phone ? 'cg-map-list' : 'cg-map-table')
      _list.append(..._shown.map((item, i) => (_phone ? this.buildLine(item, i, _texts) : this.buildCell(item, i, _samples[i], i < _freeze, _texts))))
      el.replaceChildren(this.buildHead(_shown.length, _phone, _texts), _list, this.buildTray(_hidden, _texts))
      if (_phone) _list.scrollTop = _top
      else this.markLines()
      if (_isInside) (_focus === undefined ? null : el.querySelector<HTMLElement>(`[data-key="${CSS.escape(_focus)}"]`))?.focus({ preventScroll: true })
    }
    this.place()
    this.markSeen()
  }

  private buildHead(count: number, phone: boolean, texts: CombGridTexts): HTMLElement {
    const _head = make('div', 'cg-map-head')
    const _undo = makeButton('cg-map-icon', '', texts.mapUndo, () => this.target.undo())
    _undo.appendChild(icon('undo'))
    _undo.disabled = !this.target.isChanged()
    _head.append(make('b', '', texts.mapCount.replace('{n}', String(count))), make('span', 'cg-map-help', phone ? '' : texts.mapHelp), _undo)
    const { more } = this.target
    if (more) {
      const _more = makeButton('cg-map-icon', '', texts.mapMore, () => { this.close(); more() })
      _more.appendChild(icon('settings'))
      _head.appendChild(_more)
    }
    _head.appendChild(makeButton('cg-map-close', texts.mapClose, texts.mapClose, () => this.close(true)))
    return _head
  }

  private buildCell(item: ColumnMapItem, index: number, sample: string, isFrozen: boolean, texts: CombGridTexts): HTMLElement {
    const _cell = make('div', 'cg-map-cell')
    _cell.dataset.key = item.key
    _cell.dataset.index = String(index)
    _cell.dataset.group = item.group
    _cell.tabIndex = 0
    _cell.setAttribute('role', 'button')
    _cell.setAttribute('aria-label', texts.mapGo.replace('{name}', item.name))
    _cell.title = item.group ? `${item.group} > ${item.name}` : item.name
    // 이름이 다 보이는 폭과 표에서의 폭의 0.62배 중 큰 것
    const _name = [...item.name].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 14.5 : 8.5), 0) + 18 + (isFrozen ? 14 : 0)
    const _least = Math.min(150, Math.max(58, _name))
    _cell.style.flexBasis = `${Math.max(_least, Math.round((item.width ?? 100) * 0.62))}px`
    _cell.style.minWidth = `${_least}px`
    const _title = make('b', '', item.name)
    if (isFrozen) _title.prepend(icon('pin'))
    const _sample = make('i', '', sample || '\u00a0')
    _sample.style.textAlign = alignOf(item.column as CombGridColumn<AnyRow>) ?? 'left'
    paintFormat(_sample, item.column)
    _cell.append(make('em'), _title, _sample)
    if (item.canHide) {
      const _hide = makeButton('cg-map-x', '✕', texts.mapHideName.replace('{name}', item.name))
      _hide.tabIndex = -1
      _cell.appendChild(_hide)
    }
    return _cell
  }

  private buildLine(item: ColumnMapItem, index: number, texts: CombGridTexts): HTMLElement {
    const _line = make('div', 'cg-map-line')
    _line.dataset.key = item.key
    _line.dataset.index = String(index)
    _line.dataset.group = item.group
    const _name = make('b', '', item.name)
    if (item.group) _name.appendChild(make('small', '', item.group))
    _line.append(make('span', 'cg-map-grab', '☰'), _name)
    if (item.canHide) _line.appendChild(makeButton('cg-map-hide', texts.mapHide, texts.mapHideName.replace('{name}', item.name)))
    return _line
  }

  private buildTray(hidden: ColumnMapItem[], texts: CombGridTexts): HTMLElement {
    const _tray = make('div', 'cg-map-tray')
    _tray.appendChild(make('span', '', hidden.length ? texts.mapHidden : texts.mapNoHidden))
    for (const _item of hidden) {
      const _add = makeButton('cg-map-add', `+ ${_item.name}`, texts.mapShowName.replace('{name}', _item.name))
      _add.dataset.add = _item.key
      _tray.appendChild(_add)
    }
    return _tray
  }

  private items(): HTMLElement[] {
    return [...this.el.querySelectorAll<HTMLElement>('.cg-map-cell, .cg-map-line')]
  }

  /** 줄을 바꾼 뒤 줄마다 첫 칸과 묶음 이름 */
  private markLines(): void {
    const _cells = this.items()
    const _tops = _cells.map((c) => c.offsetTop)
    const _hint = this.target.texts().mapGroup
    _cells.forEach((cell, i) => {
      const _isStart = !i || _tops[i] !== _tops[i - 1]
      const _name = cell.dataset.group ?? ''
      const _isNew = _name !== _cells[i - 1]?.dataset.group
      const _label = cell.firstElementChild as HTMLElement
      cell.classList.toggle('cg-line-start', _isStart)
      cell.classList.toggle('cg-group-start', !_isStart && _isNew)
      if (_name && (_isStart || _isNew)) {
        _label.textContent = _name
        _label.dataset.name = _name
        _label.title = _hint.replace('{name}', _name)
      } else {
        _label.textContent = '\u00a0'
        delete _label.dataset.name
        _label.removeAttribute('title')
      }
    })
  }

  private isFixed(head: HTMLElement): boolean {
    return head.classList.contains('cg-frozen') || head.classList.contains('cg-stuck')
  }

  /** 지금 표에 보이는 컬럼에 테두리. 옆으로 스크롤할 때마다 부른다 */
  markSeen(): void {
    if (this.isClosed || this.drag?.isMoving || this.el.classList.contains('cg-map-phone')) return
    const { scroll } = this.view
    const _heads = this.view.heads()
    const _area = scroll.getBoundingClientRect()
    const _rects = _heads.map((th) => th.getBoundingClientRect())
    const _left = Math.max(_area.left, ..._rects.filter((_, i) => _heads[i].classList.contains('cg-frozen')).map((r) => r.right))
    const _right = Math.min(_area.left + scroll.clientLeft + scroll.clientWidth, ..._rects.filter((_, i) => _heads[i].classList.contains('cg-stuck-right')).map((r) => r.left))
    const _on = _rects.map((r, i) => this.isFixed(_heads[i]) || Math.min(r.right, _right) - Math.max(r.left, _left) > Math.min(30, r.width / 2))
    const _cells = this.items()
    _cells.forEach((cell, i) => {
      const _isStart = cell.classList.contains('cg-line-start')
      const _isEnd = !_cells[i + 1] || _cells[i + 1].classList.contains('cg-line-start')
      cell.classList.toggle('cg-seen', !!_on[i])
      cell.classList.toggle('cg-seen-first', !!_on[i] && (_isStart || !_on[i - 1]))
      cell.classList.toggle('cg-seen-last', !!_on[i] && (_isEnd || !_on[i + 1]))
    })
  }

  /** 머리글 바로 밑, 버튼 쪽에: 머리글을 가리지 않아 바뀌는 것이 바로 보인다 */
  private place(): void {
    const { wrap, scroll } = this.view
    const _wrap = wrap.getBoundingClientRect()
    const _phone = this.isPhone
    this.el.style.width = `${_phone ? _wrap.width : Math.min(1080, _wrap.width - 36)}px`
    this.el.style.right = _phone ? '0' : '18px'
    this.el.style.top = `${scroll.getBoundingClientRect().top - _wrap.top + (_phone ? 4 : this.view.headHeight() + 8)}px`
  }

  // ------------------------------------------------------------------ 표에 하는 일

  /** 그 컬럼을 표 가운데로 옮기고 잠깐 진하게 */
  private goTo(key: string): void {
    const _index = this.target.shown().findIndex((c) => c.key === key)
    const _heads = this.view.heads()
    const _head = _heads[_index]
    if (!_head) return
    const { scroll } = this.view
    if (!this.isFixed(_head)) {
      const _widths = _heads.map((th) => th.getBoundingClientRect().width)
      const _sum = (keep: (i: number) => boolean) => _widths.reduce((sum, w, i) => sum + (keep(i) ? w : 0), 0)
      const _fixed = this.view.leadWidth() + _sum((i) => _heads[i].classList.contains('cg-frozen'))
      const _room = scroll.clientWidth - _fixed - _sum((i) => _heads[i].classList.contains('cg-stuck-right'))
      const _left = this.view.leadWidth() + _sum((i) => i < _index) - _fixed - Math.max(0, (_room - _widths[_index]) / 2)
      if (typeof scroll.scrollTo === 'function') scroll.scrollTo({ left: _left, behavior: isCalm() ? 'auto' : 'smooth' })
      else scroll.scrollLeft = _left
    }
    const _clear = () => { for (const _cell of this.view.wrap.querySelectorAll('.cg-map-flash')) _cell.classList.remove('cg-map-flash') }
    window.clearTimeout(this.flashTimer)
    _clear()
    for (const _cell of this.view.cellsOf(_index)) _cell.classList.add('cg-map-flash')
    this.flashTimer = window.setTimeout(_clear, FLASH_TIME)
  }

  /** to = 보이는 컬럼의 번호 (그 앞에 넣는다) */
  private drop(from: Pick, to: number): void {
    const _shown = this.target.shown()
    const _key = _shown[from.start].key
    const _before = _shown[to]?.key ?? null
    if (from.isGroup) { this.target.moveGroup(_key, _before); return }
    const _freeze = this.target.freeze()
    const _at = to > from.start ? to - 1 : to
    const _was = from.start < _freeze
    this.target.move(_key, _before, _was && _at >= _freeze ? _freeze - 1 : !_was && _at < _freeze ? _freeze + 1 : _freeze)
  }

  /** 묶음 안의 컬럼은 그 묶음 안에서만, 나머지는 묶음 사이에만 */
  private pick(index: number, isGroup: boolean): Pick {
    const _names = this.target.shown().map((c) => c.group)
    const _count = _names.length
    const _name = _names[index]
    let _start = index
    let _end = index
    while (_name && _start > 0 && _names[_start - 1] === _name) _start--
    while (_name && _end < _count - 1 && _names[_end + 1] === _name) _end++
    const _all = Array.from({ length: _count + 1 }, (_, i) => i)
    const _edges = _all.filter((i) => i === 0 || i === _count || !_names[i] || _names[i] !== _names[i - 1])
    if (isGroup && _name) return { start: _start, end: _end, isGroup: true, spots: _edges }
    const _spots = this.target.isFree ? _all : _name ? _all.slice(_start, _end + 2) : _edges
    return { start: index, end: index, isGroup: false, spots: _spots }
  }

  // ------------------------------------------------------------------ 누르기와 키보드

  private readonly onOutside = (event: PointerEvent) => {
    const _target = event.target as Element
    if (!this.el.contains(_target) && !this.view.button()?.contains(_target)) this.close()
  }

  private readonly onClick = (event: MouseEvent) => {
    event.stopPropagation() // 표가 이 창 안의 누름을 받지 않게
    if (this.isJustDragged) return
    const _target = event.target as Element
    const _add = _target.closest<HTMLElement>('[data-add]')
    const _item = _target.closest<HTMLElement>('[data-key]')
    if (_add) this.target.show(_add.dataset.add!, true)
    else if (_item && _target.closest('.cg-map-x, .cg-map-hide')) {
      if (performance.now() - this.hiddenAt < HIDE_PAUSE) return
      this.hiddenAt = performance.now()
      this.target.show(_item.dataset.key!, false)
    } else if (_item && !_target.closest('.cg-map-grab')) {
      this.goTo(_item.dataset.key!)
      if (this.isPhone) this.close()
    }
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (this.drag) this.endDrag(false)
      else this.close(true)
      return
    }
    const _cell = (event.target as Element | null)?.closest?.<HTMLElement>('.cg-map-cell')
    if (!_cell || event.target !== _cell || !this.el.contains(_cell)) return
    const _index = Number(_cell.dataset.index)
    const _step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (_step && event.altKey) {
      const _from = this.pick(_index, false)
      const _to = _step < 0 ? [..._from.spots].reverse().find((x) => x < _index) : _from.spots.find((x) => x > _index + 1)
      if (_to !== undefined) {
        this.drop(_from, _to)
        this.view.announce(`${this.target.shown().findIndex((c) => c.key === _cell.dataset.key) + 1} / ${this.target.shown().length}`)
      }
    } else if (_step) this.items()[_index + _step]?.focus()
    else if (event.key === 'Enter' || event.key === ' ') this.goTo(_cell.dataset.key!)
    else if (event.key === 'Delete' && _cell.querySelector('.cg-map-x')) {
      this.target.show(_cell.dataset.key!, false)
      this.items()[Math.min(_index, this.items().length - 1)]?.focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  // ------------------------------------------------------------------ 드래그: 잡은 것이 따라오고 옆의 것은 비켜 준다

  private readonly onDown = (event: PointerEvent) => {
    event.stopPropagation()
    const _target = event.target as Element
    if (event.button || _target.closest('button')) return
    const _item = _target.closest<HTMLElement>('.cg-map-cell, .cg-map-line')
    if (!_item) return
    const _isFlat = _item.classList.contains('cg-map-line')
    if (_isFlat ? !_target.closest('.cg-map-grab') : event.pointerType === 'touch') return
    if (_isFlat) event.preventDefault()
    const _list = _item.parentElement!
    const _area = _list.getBoundingClientRect()
    const _items = this.items()
    const _index = Number(_item.dataset.index)
    const _from = this.pick(_index, !!_target.closest('em[data-name]'))
    this.drag = {
      from: _from, index: _index, list: _list, items: _items, isFlat: _isFlat, isMoving: false, to: _from.start, dx: 0, dy: 0,
      startX: event.clientX, startY: event.clientY, x: event.clientX - _area.left, y: event.clientY - _area.top + _list.scrollTop, last: event,
      rects: _items.map((c) => { const r = c.getBoundingClientRect(); return { left: r.left - _area.left, top: r.top - _area.top + _list.scrollTop, width: r.width, height: r.height } }),
    }
    document.addEventListener('pointermove', this.onMove, true)
    document.addEventListener('pointerup', this.onUp, true)
    document.addEventListener('pointercancel', this.onCancel, true)
  }

  private readonly onUp = () => this.endDrag(true)
  private readonly onCancel = () => this.endDrag(false)

  private readonly onMove = (event: PointerEvent) => {
    const _drag = this.drag
    if (!_drag) return
    _drag.last = event
    if (!_drag.isMoving) {
      if (Math.hypot(event.clientX - _drag.startX, event.clientY - _drag.startY) < 5) return
      const { from: _from, items: _items } = _drag
      _drag.isMoving = true
      document.body.classList.add('cg-row-moving')
      document.getSelection()?.removeAllRanges()
      _drag.list.classList.add('cg-dragging')
      if (!_drag.isFlat) _items.forEach((c, i) => { c.style.flex = `0 0 ${_drag.rects[i].width}px`; c.style.minWidth = '0' }) // 옮기는 동안 폭이 변하지 않게
      const _last = _from.spots[_from.spots.length - 1]
      _items.forEach((c, i) => {
        c.classList.toggle('cg-lift', i >= _from.start && i <= _from.end)
        c.classList.toggle('cg-off', i < _from.spots[0] || i >= _last)
      })
      const _name = _items[_from.start].dataset.group
      if (!_drag.isFlat && _name && (_from.spots[0] > 0 || _last < _items.length)) this.el.querySelector('.cg-map-help')!.textContent = this.target.texts().mapInGroup.replace('{name}', _name)
      this.edgeScroll()
    }
    event.preventDefault()
    this.follow()
  }

  /** 놓을 자리. 처음 자리들만 보고 정하므로 비켜 주는 동안에도 흔들리지 않는다 */
  private spotOf(drag: Drag): number {
    const { rects: _rects, from: _from, dx, dy } = drag
    const _mine = _rects[drag.index]
    const _block = _rects.slice(_from.start, _from.end + 1)
    let _at = _from.start
    const _pass = (start: number, end: number, half: (r: Box) => number, isOnLine: (r: Box) => boolean) => _rects.forEach((r, i) => {
      if (!isOnLine(r)) return
      if (i > _from.end && end > half(r)) _at = i + 1
      if (i < _from.start && start < half(r) && _at >= _from.start) _at = i
    })
    const _middle = (r: Box) => r.top + r.height / 2
    const _center = (r: Box) => r.left + r.width / 2
    if (drag.isFlat) _pass(_mine.top + dy, _mine.top + _mine.height + dy, _middle, () => true)
    else {
      const _y = _middle(_mine) + dy
      const _top = _rects.reduce((a, r) => (Math.abs(_middle(r) - _y) < Math.abs(_middle(a) - _y) ? r : a), _mine).top
      if (_top === _mine.top) {
        const _line = _block.filter((r) => r.top === _top)
        const _end = _line[_line.length - 1]
        _pass(_line[0].left + dx, _end.left + _end.width + dx, _center, (r) => r.top === _top)
      } else {
        const _x = _center(_mine) + dx
        _at = _rects.findIndex((r) => r.top === _top) + _rects.filter((r) => r.top === _top && _center(r) < _x).length
      }
    }
    if (_at >= _from.start && _at <= _from.end + 1) return _from.start
    return _from.spots.reduce((a, b) => (Math.abs(b - _at) < Math.abs(a - _at) ? b : a), _from.start)
  }

  private follow(): void {
    const _drag = this.drag
    if (!_drag?.isMoving) return
    const { from: _from, list: _list, items: _items } = _drag
    const _area = _list.getBoundingClientRect()
    _drag.dx = _drag.last.clientX - _area.left - _drag.x
    _drag.dy = _drag.last.clientY - _area.top + _list.scrollTop - _drag.y
    const _to = this.spotOf(_drag)
    const _block = _items.slice(_from.start, _from.end + 1)
    if (_to !== _drag.to) {
      _drag.to = _to
      const _rest = _items.filter((_, i) => i < _from.start || i > _from.end)
      const _split = _to > _from.end ? _to - _block.length : _to
      const _old = _rest.map((e) => e.getBoundingClientRect())
      for (const _el of _rest.slice(0, _split)) _block[0].before(_el) // 잡은 것은 떼지 않고 나머지를 옮긴다: 떼면 손가락 드래그가 끊긴다
      _list.append(..._rest.slice(_split))
      if (!_drag.isFlat) this.markLines()
      if (!isCalm()) _rest.forEach((el, i) => {
        for (const _animation of el.getAnimations?.() ?? []) _animation.cancel()
        const _now = el.getBoundingClientRect()
        const _x = _old[i].left - _now.left
        const _y = _old[i].top - _now.top
        if (_x || _y) el.animate?.([{ transform: `translate(${_x}px, ${_y}px)` }, { transform: 'none' }], { duration: 140, easing: 'ease-out' })
      })
    }
    _block.forEach((el, i) => {
      const _rect = _drag.rects[_from.start + i]
      el.style.transform = `translate(${_drag.isFlat ? 0 : _rect.left + _drag.dx - el.offsetLeft}px, ${_rect.top + _drag.dy - el.offsetTop}px)`
    })
  }

  /** 줄 목록의 끝에 가까이 끌면 스크롤 */
  private edgeScroll = (): void => {
    const _drag = this.drag
    if (!_drag?.isMoving || !_drag.isFlat) return
    const _rect = _drag.list.getBoundingClientRect()
    const _y = _drag.last.clientY
    const _by = _y < _drag.startY && _y < _rect.top + 40 ? -7 : _y > _drag.startY && _y > _rect.bottom - 40 ? 7 : 0
    if (_by) {
      _drag.list.scrollTop += _by
      this.follow()
    }
    requestAnimationFrame(this.edgeScroll)
  }

  private endDrag(isDrop: boolean): void {
    const _drag = this.drag
    this.drag = null
    document.removeEventListener('pointermove', this.onMove, true)
    document.removeEventListener('pointerup', this.onUp, true)
    document.removeEventListener('pointercancel', this.onCancel, true)
    if (!_drag?.isMoving) return
    document.body.classList.remove('cg-row-moving')
    this.isJustDragged = true
    window.setTimeout(() => { this.isJustDragged = false }, 60)
    this.drawn = '' // 옮기다 만 모양이 남지 않게 새로 그린다
    if (isDrop && (_drag.to < _drag.from.start || _drag.to > _drag.from.end + 1)) this.drop(_drag.from, _drag.to)
    this.sync()
  }
}
