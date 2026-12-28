import type { AnyRow, CombGridTexts, RowColor } from '../core/types.js'
import { writeClipboard } from './clipboard.js'
import { openHeaderMenu, type HeaderMenuItem } from './HeaderMenu.js'
import { popupLayer } from './popup.js'
import type { RowScroll } from './RowScroll.js'

/**
 * 행 번호 칸으로 여러 행을 고르고(누르기, 끌기, Shift, Ctrl), 고른 행을 한꺼번에 다룬다: 버튼 줄, 오른쪽 클릭 메뉴, 모아 두기로 끌어 놓기.
 * 고른 행은 체크박스 선택(selection)과 따로다. 어떤 행을 골랐는지는 여기서 쥐고, 표시(취소선, 색)와 모은 행은 그리드가 쥔다
 */

/** 색 칠하기의 색. 실제 색은 CSS(--cg-row-yellow 등) */
export const ROW_COLORS: RowColor[] = ['yellow', 'green', 'red']

/** 한꺼번에 취소선이나 색을 넣을 수 있는 행 수: 기억하는 수와 같다 */
export const MARK_LIMIT = 500

/** 모으거나 뺀 뒤 그 자리에 온 다른 행이 이어서 눌리지 않게 쉬는 시간 ms */
const KEEP_PAUSE = 400

/** 행 번호 칸에서 ✓나 네모를 누르는 폭 px */
const TICK_WIDTH = 19

export interface KeptRow<R = AnyRow> {
  row: R
  key: string
  /** 보일 번호 (지금 목록에 없는 행이면 –) */
  number: string
}

/** 화면에 넘기는 행 고르기 상태 */
export interface RowPickState<R = AnyRow> {
  /** plain = 번호만, check = 번호와 ✓, box = 번호와 네모 */
  mark: 'plain' | 'check' | 'box'
  canKeep: boolean
  /** 취소선과 색을 쓰는 표인지 */
  canMark: boolean
  kept: KeptRow<R>[]
  /** 목록 행의 번호 (모은 행이 빠져 번호가 건너뛸 때만) */
  numbers: number[] | null
  /** 모은 행을 빼지 않은 목록 (카드 보기) */
  arranged: R[]
  texts: CombGridTexts
}

export interface PickHost {
  wrap: HTMLElement
  scroll: HTMLElement
  rowScroll: RowScroll
  table: HTMLTableElement
  /** 행 번호를 쓰지 않거나 카드 보기면 null */
  state(): { pick: RowPickState; readonly keys: string[]; struck: Set<string> } | null
  /** 행 키 → 칠한 색 (행 번호를 꺼도 보인다) */
  colors(): Record<string, RowColor>
  toast(message: string): void
  changed(keys: string[]): void
  keep(keys: string[], at: number): void
  unkeep(keys: string[]): void
  strike(keys: string[], on: boolean): void
  color(keys: string[], color: RowColor | null): void
  copyText(keys: string[], withTitle: boolean): string
  menu(keys: string[], isAll: boolean): HeaderMenuItem[]
}

/** 값이 바뀔 때만 쓴다: 그리기마다 모든 행을 지나므로 */
function put(el: HTMLElement, name: string, value: string | undefined): void {
  if (value === undefined) { if (name in el.dataset) delete el.dataset[name] } else if (el.dataset[name] !== value) el.dataset[name] = value
}

export class RowPicker {
  private picked = new Set<string>()
  /** ✓로 골라 담는 중: 번호를 눌러도 더하고 빼기만 하고, 칸을 눌러도 풀리지 않는다 */
  private isTicking = false
  /** Shift 범위의 시작 */
  private anchor: string | undefined
  /** 끌어서 고르는 중 */
  private pull: { key: string; x: number; y: number; isKept: boolean; base: string[]; at: number; last?: string } | null = null
  /** 번호를 끌어 옮기는 중 */
  private carry: { key: string; keys: string[]; x: number; y: number; isMoved: boolean; at: number; out: string[] } | null = null
  private movedAt = -Infinity
  private ghost: HTMLElement | null = null
  private bar: HTMLElement | null = null
  private menu: { close(): void } | null = null
  private lastPointer = 'mouse'
  /** 모은 행 + 목록의 키와 자리 */
  private order: string[] = []
  private places: Map<string, number> | null = null

  constructor(private host: PickHost) {
    const { table, wrap } = host
    table.addEventListener('pointerdown', this.onDown)
    table.addEventListener('click', this.onClick)
    table.addEventListener('dblclick', this.onDblClick)
    table.addEventListener('contextmenu', this.onMenu)
    wrap.addEventListener('keydown', this.onKey)
    wrap.addEventListener('copy', this.onCopy, true)
  }

  destroy(): void {
    this.stopDrag()
    this.menu?.close()
  }

  get keys(): string[] {
    return this.sorted(this.picked)
  }

  /** 고른 행을 통째로 바꾼다 */
  set(keys: string[], tell = true): void {
    const _before = this.picked
    this.picked = new Set(keys)
    if (!this.picked.size) this.isTicking = false
    this.paint()
    if (tell && (_before.size !== this.picked.size || keys.some((k) => !_before.has(k)))) this.host.changed(this.keys)
  }

  /** 다시 그린 뒤: 화면에 없는 행은 고른 것에서 뺀다 (보이지 않는 행에 취소선을 긋거나 복사하지 않게) */
  sync(): void {
    const _state = this.host.state()
    this.places = null
    this.order = _state ? [..._state.pick.kept.map((k) => k.key), ..._state.keys] : []
    if (this.picked.size) {
      const _places = this.placeMap()
      const _left = [...this.picked].filter((k) => _places.has(k))
      if (_left.length !== this.picked.size) { this.set(_left); return }
    }
    this.paint()
  }

  private placeMap(): Map<string, number> {
    return (this.places ??= new Map(this.order.map((key, i) => [key, i])))
  }

  private sorted(keys: Iterable<string>): string[] {
    const _places = this.placeMap()
    return [...keys].sort((a, b) => (_places.get(a) ?? 0) - (_places.get(b) ?? 0))
  }

  private get isMarked(): boolean {
    return (this.host.state()?.pick.mark ?? 'plain') !== 'plain'
  }

  private keptKeys(): string[] {
    return this.host.state()?.pick.kept.map((k) => k.key) ?? []
  }

  // ------------------------------------------------------------------ 칠하기

  /** 그려 둔 행에 고름, 색, 합친 칸의 표시를 붙인다. 합친 칸은 묶음의 행이 모두 같을 때만 */
  paint(): void {
    const { table, wrap } = this.host
    const _state = this.host.state()
    const _colors = this.host.colors()
    const _body = table.tBodies[0]
    const _rows = _body ? [..._body.rows].filter((tr) => tr.classList.contains('cg-row')) : []
    const _keepRows = [...(table.tHead?.rows ?? [])].filter((tr) => tr.classList.contains('cg-keep'))
    for (const _tr of [..._rows, ..._keepRows]) {
      const _key = _tr.dataset.key!
      put(_tr, 'picked', this.picked.has(_key) ? '' : undefined)
      put(_tr, 'color', _colors[_key])
    }
    const _places = new Map(_rows.map((tr, i) => [tr, i]))
    for (const _cell of _body?.querySelectorAll<HTMLTableCellElement>('td.cg-merged') ?? []) {
      const _at = _places.get(_cell.parentElement as HTMLTableRowElement) ?? 0
      const _group = _rows.slice(_at, _at + _cell.rowSpan)
      const _color = _colors[_group[0]?.dataset.key ?? '']
      put(_cell, 'picked', _group.every((tr) => 'picked' in tr.dataset) ? '' : undefined)
      put(_cell, 'color', _group.every((tr) => tr.dataset.color === _color) ? _color : undefined)
      put(_cell, 'struck', _group.every((tr) => tr.classList.contains('cg-struck')) ? '' : undefined)
      put(_cell, 'selected', _group.every((tr) => tr.classList.contains('cg-selected')) ? '' : undefined)
    }
    wrap.classList.toggle('cg-pick', !!_state)
    wrap.classList.toggle('cg-pick-tick', !!_state && _state.pick.mark !== 'plain')
    wrap.classList.toggle('cg-pick-box', _state?.pick.mark === 'box')
    const _corner = table.tHead?.querySelector<HTMLElement>('.cg-num.cg-th')
    if (_corner && _state) {
      put(_corner, 'all', this.order.length && this.picked.size >= this.order.length ? '' : undefined)
      const _all = _corner.querySelector<HTMLElement>('.cg-pick-all')
      if (_all && _all.title !== _state.pick.texts.rowPickAll) {
        _all.title = _state.pick.texts.rowPickAll
        _all.setAttribute('aria-label', _all.title)
      }
    }
    this.drawBar()
  }

  /** 두 행 이상(✓로 담는 중이면 한 행부터) 고르면 나오는 버튼 줄. 표가 밀리지 않게 툴바의 빈자리에 띄운다 */
  private drawBar(): void {
    const _state = this.host.state()
    if (!_state || this.picked.size < (this.isTicking ? 1 : 2) || this.pull || this.carry) {
      this.bar?.remove()
      this.bar = null
      return
    }
    const { pick, struck } = _state
    const _texts = pick.texts
    const _keys = this.keys
    const _kept = new Set(this.keptKeys())
    const _isStruck = _keys.every((k) => struck.has(k))
    const _isKept = _keys.every((k) => _kept.has(k))
    const _sign = [_keys.length, _isStruck, _isKept, pick.canKeep, pick.canMark, _texts.rowsPicked].join()
    const { wrap } = this.host
    if (this.bar?.dataset.sign !== _sign || !this.bar.isConnected) {
      const _bar = document.createElement('div')
      _bar.className = 'cg-pick-bar'
      _bar.dataset.sign = _sign
      _bar.setAttribute('role', 'toolbar')
      _bar.setAttribute('aria-label', _texts.rowsPicked.replace('{n}', _keys.length.toLocaleString()))
      const _add = (name: string, text: string, title: string, run: () => void, color?: RowColor | '') => {
        const _button = document.createElement('button')
        _button.type = 'button'
        _button.className = color === undefined ? 'cg-pick-tool' : 'cg-pick-color'
        _button.dataset.pick = name
        if (color !== undefined) _button.dataset.color = color
        else _button.textContent = text
        _button.title = title
        _button.setAttribute('aria-label', title)
        _button.addEventListener('click', run)
        _bar.appendChild(_button)
      }
      const _line = () => _bar.appendChild(document.createElement('i'))
      _bar.appendChild(Object.assign(document.createElement('b'), { textContent: _texts.rowsPicked.replace('{n}', _keys.length.toLocaleString()) }))
      if (_isKept) _add('unkeep', _texts.rowUnkeep, _texts.rowUnkeep, () => this.unkeep(this.keys))
      else if (pick.canKeep) _add('keep', _texts.rowKeep, _texts.rowKeep, () => this.keep(this.keys.filter((k) => !this.keptKeys().includes(k))))
      if (pick.canMark && _keys.length <= MARK_LIMIT) {
        _add('strike', _isStruck ? _texts.rowStrikeRemove : _texts.rowStrike, _isStruck ? _texts.rowStrikeRemove : _texts.rowStrikeAdd, () => this.host.strike(this.keys, !_isStruck))
        _line()
        for (const _color of ROW_COLORS) _add(`color:${_color}`, '', `${_texts.rowPaint}: ${colorName(_color, _texts)}`, () => this.host.color(this.keys, _color), _color)
        _add('color:', '', _texts.rowColorClear, () => this.host.color(this.keys, null), '')
      }
      _line()
      _add('clear', '✕', _texts.rowPickClear, () => this.set([]))
      const _focused = this.bar?.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pick : undefined
      this.bar?.remove()
      this.bar = _bar
      wrap.appendChild(_bar)
      if (_focused !== undefined) (_bar.querySelector<HTMLElement>(`[data-pick="${_focused}"]`) ?? _bar.querySelector('button'))?.focus()
    }
    this.placeBar()
  }

  private placeBar(): void {
    const { wrap } = this.host
    const _bar = this.bar!
    const _tools = wrap.querySelector<HTMLElement>(':scope > .cg-view-bar:not([hidden])')
    _bar.classList.toggle('cg-pick-bar-low', !_tools)
    if (!_tools) return
    const _wrapRect = wrap.getBoundingClientRect()
    const _used = [..._tools.children].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0)
    const _left = _used.length ? Math.min(..._used.map((r) => r.left)) : _wrapRect.right
    const _right = Math.max(4, Math.min(_wrapRect.right - _left + 8, wrap.clientWidth - _bar.offsetWidth - 4))
    _bar.style.right = `${_right}px`
    _bar.style.top = `${Math.max(0, _tools.offsetTop + (_tools.offsetHeight - _bar.offsetHeight) / 2)}px`
  }

  // ------------------------------------------------------------------ 모아 두기

  /** 모은 행이 표 높이의 절반을 넘지 않게. 넘치면 일부만 모으지 않고 알린다 */
  keep(keys: string[], at = this.keptKeys().length): boolean {
    const _state = this.host.state()
    if (!_state?.pick.canKeep || !keys.length) return false
    const _kept = this.keptKeys()
    const _fresh = keys.filter((k) => !_kept.includes(k))
    const { rowScroll, table } = this.host
    const { height: _view } = rowScroll
    if (_fresh.length && _view > 0) {
      const _keepHeight = [...(table.tHead?.rows ?? [])].filter((tr) => tr.classList.contains('cg-keep')).reduce((sum, tr) => sum + tr.offsetHeight, 0)
      const _rowHeight = table.tBodies[0]?.querySelector<HTMLElement>('tr.cg-row')?.offsetHeight || 35
      const _room = Math.max(0, Math.floor((_view / 2 - _keepHeight) / _rowHeight))
      if (_fresh.length > _room) {
        const _texts = _state.pick.texts
        this.host.toast(_room ? _texts.rowKeepRoom.replace('{n}', _fresh.length.toLocaleString()).replace('{room}', String(_room)) : _texts.rowKeepFull)
        return false
      }
    }
    this.movedAt = performance.now()
    this.drop(keys)
    this.host.keep(keys, at)
    return true
  }

  unkeep(keys: string[]): void {
    this.movedAt = performance.now()
    this.drop(keys)
    this.host.unkeep(keys)
  }

  private drop(keys: string[]): void {
    if (keys.some((k) => this.picked.has(k))) this.set([...this.picked].filter((k) => !keys.includes(k)))
  }

  // ------------------------------------------------------------------ 누르기와 끌기

  /** 자료 칸을 누르면 고른 것을 푼다 (✓로 담는 중에는 그대로) */
  cellPressed(): void {
    if (this.picked.size && !this.isTicking) this.set([])
  }

  private numberKey(event: Event): string | undefined {
    const _cell = (event.target as Element).closest?.<HTMLElement>('td.cg-num')
    return _cell && this.host.table.contains(_cell) ? _cell.parentElement!.dataset.key : undefined
  }

  /** 전체 선택: 행 번호 머리글의 오른쪽 아래 삼각형만 */
  private isCorner(event: Event): boolean {
    return !!(event.target as Element).closest?.('.cg-pick-all')
  }

  private isTick(event: MouseEvent): boolean {
    const _cell = (event.target as Element).closest('td.cg-num')
    return this.isMarked && !!_cell && event.clientX - _cell.getBoundingClientRect().left < TICK_WIDTH
  }

  private pickAll(on: boolean): void {
    this.anchor = undefined
    this.set(on ? this.order : [])
  }

  private pickRange(from: string, to: string, base: string[] = []): void {
    const _places = this.placeMap()
    const _a = _places.get(from)
    const _b = _places.get(to)
    if (_a === undefined || _b === undefined) return
    this.set([...new Set([...base, ...this.order.slice(Math.min(_a, _b), Math.max(_a, _b) + 1)])])
  }

  private toggle(key: string): void {
    this.anchor = key
    this.set(this.picked.has(key) ? [...this.picked].filter((k) => k !== key) : [...this.picked, key])
  }

  private readonly onDown = (event: PointerEvent) => {
    this.lastPointer = event.pointerType || 'mouse'
    if (event.button !== 0 || !this.host.state() || this.lastPointer !== 'mouse') return // 손가락은 스크롤일 수 있어 click에서
    if (this.isCorner(event)) {
      event.preventDefault()
      this.focusGrid()
      this.pickAll(!(this.order.length && this.picked.size >= this.order.length))
      return
    }
    const _key = this.numberKey(event)
    if (_key === undefined) {
      if ((event.target as Element).closest('td.cg-td:not(.cg-select-cell)')) this.cellPressed()
      return
    }
    event.preventDefault()
    this.focusGrid()
    if (performance.now() - this.movedAt < KEEP_PAUSE) return
    const _kept = this.keptKeys()
    const _isTick = this.isTick(event)
    if (_isTick && _kept.includes(_key)) { this.unkeep([_key]); return } // 모은 행은 ✓ 자리가 ✕
    if (_isTick) this.isTicking = true
    else if (!this.picked.size) this.isTicking = false
    const _isCtrl = event.ctrlKey || event.metaKey || _isTick
    const _isAdd = _isCtrl || this.isTicking
    if (event.shiftKey && this.anchor !== undefined) {
      this.pickRange(this.anchor, _key, _isAdd ? [...this.picked] : [])
      return
    }
    // ✓를 끌면 고르기, 번호를 끌면 옮기기. 번호만 있는 표는 고른 행이나 모은 행을 끌 때만 옮기기
    const _canCarry = this.host.state()!.pick.canKeep && !_isCtrl && (this.isMarked || this.picked.has(_key) || _kept.includes(_key))
    if (_canCarry) {
      this.carry = { key: _key, keys: this.picked.has(_key) ? this.keys : [_key], x: event.clientX, y: event.clientY, isMoved: false, at: -1, out: [] }
      this.startDrag()
      return
    }
    if (_isAdd && this.picked.has(_key)) { this.toggle(_key); return }
    this.anchor = _key
    this.pull = { key: _key, x: event.clientX, y: event.clientY, isKept: _kept.includes(_key), base: _isAdd ? [...this.picked] : [], at: -1 }
    this.pickRange(_key, _key, this.pull.base)
    this.startDrag()
    requestAnimationFrame(this.pullStep)
  }

  /** 키보드(Esc, Ctrl+C, Ctrl+5)가 표로 오게 */
  private focusGrid(): void {
    const { scroll } = this.host
    if (!scroll.hasAttribute('tabindex')) scroll.tabIndex = -1
    scroll.focus({ preventScroll: true })
  }

  /** 손가락: 한 번 누르면 더하고 빼기 (길게 누르면 메뉴) */
  private readonly onClick = (event: MouseEvent) => {
    if (this.lastPointer === 'mouse' || !this.host.state()) return
    if (this.isCorner(event)) { this.pickAll(this.picked.size < this.order.length); return }
    const _key = this.numberKey(event)
    if (_key === undefined || performance.now() - this.movedAt < KEEP_PAUSE) return
    if (this.isTick(event) && this.keptKeys().includes(_key)) { this.unkeep([_key]); return }
    this.isTicking = true
    this.toggle(_key)
  }

  /** 번호를 두 번 누르면 모아 두기, 모은 행이면 빼기 */
  private readonly onDblClick = (event: MouseEvent) => {
    const _key = this.numberKey(event)
    if (_key === undefined || !this.host.state()?.pick.canKeep || this.lastPointer !== 'mouse' || this.isTick(event) || performance.now() - this.movedAt < KEEP_PAUSE) return
    event.preventDefault()
    if (this.keptKeys().includes(_key)) this.unkeep([_key])
    else this.keep([_key])
  }

  private startDrag(): void {
    document.addEventListener('pointermove', this.onMove, true)
    document.addEventListener('pointerup', this.onUp, true)
    document.addEventListener('pointercancel', this.onCancel, true)
    document.addEventListener('keydown', this.onDragKey, true)
    window.addEventListener('blur', this.onCancel)
  }

  private stopDrag(): void {
    this.pull = null
    this.carry = null
    this.dropAt()
    this.showGhost('')
    document.removeEventListener('pointermove', this.onMove, true)
    document.removeEventListener('pointerup', this.onUp, true)
    document.removeEventListener('pointercancel', this.onCancel, true)
    document.removeEventListener('keydown', this.onDragKey, true)
    window.removeEventListener('blur', this.onCancel)
  }

  /** 끌어서 고르기: 표 밖으로 끌면 그쪽으로 스크롤하며 이어서 고른다 */
  private readonly pullStep = () => {
    const _pull = this.pull
    const _state = this.host.state()
    if (!_pull || !_state) return
    const { scroll, rowScroll, table } = this.host
    const { left: _left } = scroll.getBoundingClientRect()
    const _box = rowScroll.view
    const _top = _box.top + (table.tHead?.offsetHeight ?? 0)
    // 아래에 붙은 합계 줄 밑의 행은 보이지 않는다
    const _foot = table.tFoot?.rows[0]?.cells[0]?.getBoundingClientRect().top ?? Infinity
    const _bottom = Math.min(_box.bottom, window.innerHeight - 10, _foot)
    _pull.at = _pull.isKept || this.isMarked || !_state.pick.canKeep ? -1 : this.dropAt(_pull.y)
    this.showGhost(_pull.at >= 0 ? _state.pick.texts.ghostKeep.replace('{n}', '1') : '', _pull.x, _pull.y)
    if (_pull.at >= 0) {
      _pull.last = undefined
      this.pickRange(_pull.key, _pull.key, _pull.base)
    } else {
      const _isAbove = _pull.y < (_pull.isKept ? _box.top + 20 : _top)
      // 위로 스크롤하는 동안에는 고정한 행 밑의 행을 고른다. 고정한 행을 잡으면 첫 행부터 모두 골라진다
      const _frozen = _isAbove && rowScroll.top > 0 ? [...table.querySelectorAll<HTMLElement>('tr.cg-frozen-row')].reduce((sum, tr) => sum + tr.offsetHeight, 0) : 0
      const _y = Math.max(_pull.isKept ? _box.top + 4 : _top + _frozen + 4, Math.min(_pull.y, _bottom - 4))
      // 스크롤하기 전에 읽는다: 페이지 전체를 스크롤하면 머리글과 합계 줄은 다음 화면에서 따라온다
      const _over = document.elementFromPoint(_left + 8, _y)?.closest<HTMLElement>('tr[data-key]')
      if (_isAbove) rowScroll.top -= 14
      else if (_pull.y > _bottom) rowScroll.top += 14
      const _key = _over && table.contains(_over) ? _over.dataset.key : undefined
      if (_key !== undefined && _key !== _pull.last) {
        _pull.last = _key
        this.pickRange(_pull.key, _key, _pull.base)
      }
    }
    requestAnimationFrame(this.pullStep)
  }

  private readonly onMove = (event: PointerEvent) => {
    if (this.pull) {
      this.pull.x = event.clientX
      this.pull.y = event.clientY
    }
    const _carry = this.carry
    const _state = this.host.state()
    if (!_carry || !_state) return
    if (!_carry.isMoved) {
      if (Math.hypot(event.clientX - _carry.x, event.clientY - _carry.y) <= 4) return
      _carry.isMoved = true
      if (!this.isTicking && !this.picked.has(_carry.key)) {
        this.anchor = _carry.key
        this.pickRange(_carry.key, _carry.key)
      }
    }
    const _texts = _state.pick.texts
    const _kept = this.keptKeys()
    const _isKept = _kept.includes(_carry.key)
    const _last = [...this.host.table.querySelectorAll<HTMLTableRowElement>('thead > tr.cg-keep')].at(-1)?.cells[0].getBoundingClientRect().bottom ?? Infinity
    _carry.at = this.dropAt(event.clientY, true)
    _carry.out = _isKept && event.clientY > _last + 8 ? _carry.keys.filter((k) => _kept.includes(k)) : [] // 목록 쪽으로 끌어내리면 빼기
    const _text = _carry.out.length ? _texts.ghostUnkeep.replace('{n}', String(_carry.out.length))
      : (_isKept ? _texts.ghostMove : _carry.at < 0 ? _texts.ghostUp : _texts.ghostKeep).replace('{n}', _carry.keys.length.toLocaleString())
    this.showGhost(_text, event.clientX, event.clientY)
    this.ghost?.classList.toggle('cg-off', _carry.at < 0 && !_carry.out.length)
  }

  private readonly onUp = () => {
    const _pull = this.pull
    const _carry = this.carry
    this.stopDrag()
    if (_pull && _pull.at >= 0) this.keep([_pull.key], _pull.at)
    else if (_carry && !_carry.isMoved) {
      if (this.isTicking) this.toggle(_carry.key)
      else {
        this.anchor = _carry.key
        this.pickRange(_carry.key, _carry.key)
      }
    } else if (_carry?.out.length) this.unkeep(_carry.out)
    else if (_carry && _carry.at >= 0) this.keep(_carry.keys, _carry.at)
    this.paint()
  }

  private readonly onCancel = () => {
    this.stopDrag()
    this.paint()
  }

  private readonly onDragKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    this.onCancel()
  }

  /** 끌어 놓을 자리: 모은 행 사이(0부터), 아니면 -1. isHead면 머리글 위도 맨 앞으로 친다. y가 없으면 표시를 지운다 */
  private dropAt(y?: number, isHead = false): number {
    const { table, scroll } = this.host
    const _rows = [...table.querySelectorAll<HTMLTableRowElement>('thead > tr.cg-keep')]
    for (const _tr of _rows) delete _tr.dataset.drop
    table.classList.remove('cg-drop-head')
    if (y === undefined) return -1
    const _rects = _rows.map((tr) => tr.cells[0].getBoundingClientRect())
    const _headTop = table.tHead?.rows[0]?.cells[0]?.getBoundingClientRect().top ?? 0
    const _headEnd = _rects[0]?.top ?? _headTop + (table.tHead?.offsetHeight ?? 0)
    if (isHead && y >= Math.min(_headTop, scroll.getBoundingClientRect().top) - 34 && y < _headEnd + (_rows.length ? 0 : 6)) {
      if (_rows.length) _rows[0].dataset.drop = 'before'
      else table.classList.add('cg-drop-head')
      return 0
    }
    if (!_rows.length || y < _rects[0].top || y > _rects.at(-1)!.bottom) return -1
    const _at = _rects.findIndex((r) => y < r.top + r.height / 2)
    if (_at < 0) _rows.at(-1)!.dataset.drop = 'after'
    else _rows[_at].dataset.drop = 'before'
    return _at < 0 ? _rows.length : _at
  }

  private showGhost(text: string, x = 0, y = 0): void {
    document.body.classList.toggle('cg-row-moving', !!text)
    if (!text) {
      this.ghost?.remove()
      this.ghost = null
      return
    }
    if (!this.ghost) {
      this.ghost = document.createElement('div')
      this.ghost.className = 'cg-row-ghost'
      popupLayer(this.host.wrap).appendChild(this.ghost)
    }
    this.ghost.textContent = text
    this.ghost.style.left = `${x + 14}px`
    this.ghost.style.top = `${y + 10}px`
  }

  // ------------------------------------------------------------------ 메뉴와 키보드

  private readonly onMenu = (event: MouseEvent) => {
    const _state = this.host.state()
    const _isAll = this.isCorner(event)
    const _key = this.numberKey(event)
    if (!_state || (_key === undefined && !_isAll) || !this.order.length) return
    event.preventDefault()
    this.stopDrag()
    if (_isAll) this.pickAll(true)
    else if (!this.picked.has(_key!)) {
      this.anchor = _key
      this.set([_key!])
    }
    const _keys = this.keys
    this.focusGrid()
    this.menu = openHeaderMenu(this.host.scroll, this.host.menu(_keys, _isAll), _state.pick.texts.rowsPicked.replace('{n}', _keys.length.toLocaleString()), { x: event.clientX, y: event.clientY })
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (!this.picked.size || event.defaultPrevented || (event.target as Element).closest('input,select,textarea')) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      this.set([])
    } else if ((event.ctrlKey || event.metaKey) && (event.code === 'Digit5' || event.key === '5')) {
      const _state = this.host.state()
      if (!_state?.pick.canMark || this.picked.size > MARK_LIMIT) return
      event.preventDefault()
      const _keys = this.keys
      this.host.strike(_keys, !_keys.every((k) => _state.struck.has(k)))
    }
  }

  private readonly onCopy = (event: ClipboardEvent) => {
    if (!this.picked.size || !event.clipboardData || (event.target as Element).closest?.('input,select,textarea')) return
    event.clipboardData.setData('text/plain', this.host.copyText(this.keys, false))
    event.preventDefault()
    event.stopPropagation()
    this.tellCopied(this.picked.size)
  }

  async copy(keys: string[], withTitle: boolean): Promise<void> {
    if (await writeClipboard(this.host.copyText(keys, withTitle))) this.tellCopied(keys.length)
    else this.host.toast(this.host.state()?.pick.texts.copyFailed ?? '')
  }

  private tellCopied(count: number): void {
    this.host.toast((this.host.state()?.pick.texts.copiedLines ?? '').replace('{n}', count.toLocaleString()))
  }
}

export function colorName(color: RowColor, texts: CombGridTexts): string {
  return color === 'yellow' ? texts.rowYellow : color === 'green' ? texts.rowGreen : texts.rowRed
}
