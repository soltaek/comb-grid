import type { CombGrid } from '../CombGrid.js'
import { cellValue, isTableColumn, toColumnSettings } from '../core/columns.js'
import { isSelectColumn } from '../core/selection.js'
import type { AnyRow, CombGridColumn } from '../core/types.js'
import { openConfirm } from '../view/ConfirmDialog.js'
import { COLUMN_TITLE_LIMIT, insertAdded, newColumnKey, normalizeAdded, type AddedColumn, type AddedColumnType } from './addedColumns.js'
import { flashCells, type AddPlace } from './AddGuide.js'
import { openColumnForm, type ColumnFormAnswer, type ColumnFormOptions } from './ColumnForm.js'
import { innerOf, type Inner } from './inner.js'
import type { EditModeTexts } from './texts.js'

/** 더한 컬럼 목록이 바뀐 이유. cancel = [취소]나 [버리기]로 되돌아감 */
export type AddedColumnsReason = 'add' | 'rename' | 'remove' | 'cancel'

/** 머리글을 한 번 누른 것(정렬)인지 두 번 누른 것(이름 바꾸기)인지 기다리는 시간 ms */
const DOUBLE_PRESS = 250

interface Host {
  texts(): EditModeTexts
  /** 지금 컬럼을 더하고 바꿀 수 있는지 */
  canChange(): boolean
  changed(columns: AddedColumn[], reason: AddedColumnsReason): void
}

/** 사용자가 더한 컬럼: 추가, 이름 바꾸기, 삭제 */
export class ColumnTools<R = AnyRow> {
  private added: AddedColumn[]
  /** 호스트가 마지막으로 넘긴 목록 (같은 값을 또 넘기면 사용자가 더한 것을 둔다) */
  private given: string
  private readonly inner: Inner<R>
  private pressTimer = 0
  private isPassing = false

  constructor(private readonly grid: CombGrid<R>, private readonly element: HTMLElement, private readonly host: Host, given: AddedColumn[] | undefined) {
    this.inner = innerOf(grid)
    this.added = normalizeAdded(given)
    this.given = JSON.stringify(given ?? [])
    element.addEventListener('click', this.onHeadClick, true)
  }

  destroy(): void {
    window.clearTimeout(this.pressTimer)
    this.element.removeEventListener('click', this.onHeadClick, true)
  }

  list(): AddedColumn[] {
    return this.added.map((c) => ({ ...c }))
  }

  insert(columns: CombGridColumn<R>[]): CombGridColumn<R>[] {
    return insertAdded(columns, this.added)
  }

  /** 호스트가 넘긴 목록을 따른다. 전과 같은 값이면 지금 것을 두고, 새로 불러오며 넘긴 것은 늘 따른다. 바뀌었으면 true */
  take(given: AddedColumn[] | undefined, isLoad: boolean): boolean {
    const _given = JSON.stringify(given ?? [])
    if (_given === this.given && !(isLoad && given)) return false
    this.given = _given
    return this.set(given)
  }

  /** 목록을 바꾼다 (알리지 않는다). 바뀌었으면 true */
  set(columns: AddedColumn[] | undefined): boolean {
    const _next = normalizeAdded(columns)
    if (JSON.stringify(_next) === JSON.stringify(this.added)) return false
    this.added = _next
    this.inner.options.columns = this.inner.expand(this.inner.sourceColumns)
    this.inner.render()
    return true
  }

  add(column: { title: string; type?: AddedColumnType; key?: string; after?: string | null }): string {
    const _columns = this.inner.options.columns
    if (column.key !== undefined && _columns.some((c) => c.key === column.key)) throw new Error(`CombGrid: column key "${column.key}" is already used`)
    const _key = column.key ?? newColumnKey(_columns, this.inner.options.rows ?? [])
    const _after = column.after !== undefined ? column.after : this.lastColumn()?.key
    this.apply([...this.list(), ...normalizeAdded([{ key: _key, title: column.title, type: column.type, after: _after }])], 'add')
    return _key
  }

  rename(key: string, title: string): boolean {
    const _list = this.list()
    const _column = _list.find((c) => c.key === key)
    if (!_column || _column.title === title) return false
    _column.title = title
    this.apply(_list, 'rename')
    return true
  }

  remove(key: string): boolean {
    const _column = this.added.find((c) => c.key === key)
    if (!_column) return false
    // 이 컬럼 뒤에 놓은 것은 이 컬럼의 앞 컬럼 뒤로
    this.apply(this.list().filter((c) => c.key !== key).map((c) => (c.after === key ? { ...c, after: _column.after } : c)), 'remove')
    return true
  }

  apply(next: AddedColumn[], reason: AddedColumnsReason): void {
    const { grid: _grid, inner: _inner } = this
    const _shown = () => _grid.getColumns().filter((r) => r.visible && isTableColumn(r.column)).map((r) => r.column.key)
    const _frozen = _shown().slice(0, _grid.getFreeze())
    const _own = new Set(next.map((c) => c.key))
    const _gone = new Set(this.added.map((c) => c.key).filter((k) => !_own.has(k)))
    this.added = next
    _inner.options.columns = _inner.expand(_inner.sourceColumns)
    // 저장한 컬럼 설정이 있으면 자리를 바로 적는다 ([컬럼] 버튼에 "새 컬럼" 점이 생기지 않게)
    if (_inner.settings?.columns) _inner.saveSettings({ ..._inner.settings, columns: toColumnSettings(_grid.getColumns().filter((r) => !r.isNew || _own.has(r.column.key))) })
    // 고정한 컬럼은 그대로 고정: 그 사이에 더하면 함께 고정하고, 지우면 그만큼 줄인다
    const _now = _shown()
    if (_frozen.length) _grid.setFreeze(Math.max(0, ..._frozen.map((k) => _now.indexOf(k) + 1)))
    // 없어진 컬럼에 걸린 필터와 정렬도 푼다
    const _filters = Object.entries(_grid.getFilters())
    if (_filters.some(([k]) => _gone.has(k))) _grid.setFilters(Object.fromEntries(_filters.filter(([k]) => !_gone.has(k))))
    const _sort = _grid.getSort()
    if (_sort.some((s) => _gone.has(s.key))) _inner.changeSort(_sort.filter((s) => !_gone.has(s.key)))
    if (_inner.activeCell && _gone.has(_inner.activeCell.colKey)) _inner.activeCell = _inner.cellAnchor = null
    for (const _id of [..._inner.errors.keys()]) if (_gone.has(_id.slice(_id.indexOf('\u0000') + 1))) _inner.errors.delete(_id)
    _inner.render()
    this.host.changed(this.list(), reason)
  }

  /** 머리글 ⋮ 메뉴에 더할 항목 */
  menuItems(column: CombGridColumn<R>): { label: string; run(): void }[] {
    if (!this.host.canChange()) return []
    const _texts = this.host.texts()
    return [
      { label: _texts.columnAddLeft, run: () => void this.askNew(column.key, 'left') },
      { label: _texts.columnAddRight, run: () => void this.askNew(column.key) },
      ...(!this.isAdded(column.key) ? [] : [
        { label: _texts.columnRename, run: () => void this.askName(column) },
        { label: _texts.columnRemove, run: () => void this.askRemove(column) },
      ]),
    ]
  }

  /** 지금 순서로 바로 앞 컬럼 (숨긴 것도). 맨 앞이면 null */
  private columnBefore(key: string): string | null {
    const _keys = this.grid.getColumns().filter((r) => isTableColumn(r.column) && !isSelectColumn(r.column)).map((r) => r.column.key)
    return _keys[_keys.indexOf(key) - 1] ?? null
  }

  private isAdded(key: string): boolean {
    return this.added.some((c) => c.key === key)
  }

  /** 새 컬럼이 따르는 컬럼: 지금 셀의 컬럼 */
  private baseColumn(key = this.inner.activeCell?.colKey): CombGridColumn<R> | undefined {
    return this.grid.getColumns().find((r) => r.column.key === key && isTableColumn(r.column) && !isSelectColumn(r.column))?.column
  }

  /** 자리를 정하지 않으면 뒤따를 컬럼: 보이는 마지막 데이터 컬럼 */
  private lastColumn(): CombGridColumn<R> | undefined {
    return this.grid.getColumns().filter((r) => r.visible && isTableColumn(r.column) && (r.column.type ?? 'data') === 'data').pop()?.column
  }

  /** [컬럼 추가]를 누르면 들어갈 자리 (창에서 바꿀 수 있다) */
  place(): AddPlace {
    const _base = this.baseColumn()
    const _texts = this.host.texts()
    const _key = (_base ?? this.lastColumn())?.key
    const _index = this.inner.view.lastRender?.visible.findIndex((c) => c.key === _key) ?? -1
    return { text: _base ? _texts.columnPlaceAdd.replace('{name}', () => _base.title) : _texts.placeEnd, after: _index < 0 ? null : this.element.querySelector(`.cg-table > thead th.cg-th[data-col="${_index}"]`) }
  }

  private openForm(heading: string, ok: string, column?: CombGridColumn<R>, places?: ColumnFormOptions['places']): Promise<ColumnFormAnswer | null> {
    const _t = this.host.texts()
    return openColumnForm({
      heading, title: column?.title, used: this.usedTitles(column?.key), places,
      texts: {
        name: _t.columnName, type: _t.columnType, place: _t.columnPlace, empty: _t.nameEmpty, used: _t.nameUsed, ok, cancel: _t.formCancel,
        types: { text: _t.typeText, number: _t.typeNumber, date: _t.typeDate, checkbox: _t.typeCheck },
      },
    }, this.inner.openWindows)
  }

  private usedTitles(except?: string): string[] {
    return this.inner.options.columns.filter((c) => c.key !== except).map((c) => c.title)
  }

  /** 창에서 이름, 종류, 자리를 묻는다. 처음 자리는 key(없으면 지금 셀의 컬럼)의 side 쪽, 그것도 없으면 맨 끝 */
  async askNew(key?: string, side: 'left' | 'right' = 'right'): Promise<void> {
    this.inner.view.closeEditor(true)
    const _texts = this.host.texts()
    const _base = this.baseColumn(key)
    const _named = (text: string) => text.replace('{name}', () => _base!.title)
    const _answer = await this.openForm(_texts.addColumn, _texts.addOk, undefined, {
      start: _base ? side : 'last',
      list: [
        ...(_base ? [{ value: 'right', text: _named(_texts.columnRightOf) }, { value: 'left', text: _named(_texts.columnLeftOf) }] : []),
        { value: 'first', text: _texts.columnFirst }, { value: 'last', text: _texts.columnLast },
      ],
    })
    if (!_answer || this.inner.isDestroyed || !this.host.canChange()) return
    const _after = _answer.place === 'first' ? null : _answer.place === 'last' || !_base ? undefined : _answer.place === 'left' ? this.columnBefore(_base.key) : _base.key
    const _key = this.add({ title: _answer.title, type: _answer.type, after: _after })
    const _first = this.inner.arrangedRows[0]
    const _rowKey = this.inner.activeCell?.rowKey ?? (_first === undefined ? undefined : this.inner.rowKeyOf(_first))
    if (_rowKey !== undefined) this.grid.focusCell({ rowKey: _rowKey, colKey: _key })
    this.flash(_key)
  }

  /** 새 컬럼이 어디에 들어갔는지 보이게 화면에 있는 칸만 잠깐 칠한다 */
  private flash(key: string): void {
    const _index = this.inner.view.lastRender?.visible.findIndex((c) => c.key === key) ?? -1
    if (_index < 0 || this.inner.view.isCards()) return
    const _cells: Element[] = [...this.element.querySelectorAll(`.cg-table > thead [data-col="${_index}"]`)]
    for (const _cell of this.element.querySelectorAll(`.cg-table > tbody [data-col="${_index}"]`)) {
      const { top: _top, bottom: _bottom } = _cell.getBoundingClientRect()
      if (_top > window.innerHeight) break
      if (_bottom > 0) _cells.push(_cell)
    }
    flashCells(_cells)
  }

  private async askName(column: CombGridColumn<R>): Promise<void> {
    const _texts = this.host.texts()
    const _answer = await this.openForm(_texts.columnRename, _texts.renameOk, column)
    if (_answer && !this.inner.isDestroyed && this.host.canChange()) this.rename(column.key, _answer.title)
  }

  /** 적은 값이 있으면 묻고 지운다 */
  private async askRemove(column: CombGridColumn<R>): Promise<void> {
    this.inner.view.closeEditor(true)
    const _count = (this.inner.options.rows ?? []).filter((r) => { const _value = cellValue(column, r); return _value !== undefined && _value !== null && _value !== '' && _value !== false }).length
    if (_count) {
      const _texts = this.host.texts()
      const _text = _texts.columnRemoveAsk.replace('{name}', () => column.title).replace('{n}', _count.toLocaleString())
      if (!await openConfirm(_text, { ok: _texts.columnRemove, cancel: _texts.formCancel, danger: true }, this.inner.openWindows) || this.inner.isDestroyed || !this.host.canChange()) return
    }
    this.remove(column.key)
  }

  // ------------------------------------------------------------------ 머리글 두 번 누름 = 그 자리에서 이름 바꾸기

  /** 더한 컬럼의 머리글: 한 번 누른 것은 잠깐 기다렸다가 넘기고(정렬), 두 번이면 이름을 바꾼다 */
  private readonly onHeadClick = (event: MouseEvent) => {
    if (this.isPassing || !this.host.canChange()) return
    const _target = event.target as Element
    const _th = _target.closest<HTMLTableCellElement>('thead th.cg-th[data-col]')
    if (!_th || !this.element.contains(_th) || _target.closest('.cg-resize, .cg-head-menu, .cg-pin, input, select')) return
    const _column = this.inner.view.lastRender?.visible[Number(_th.dataset.col)]
    if (!_column || !this.isAdded(_column.key)) return
    event.stopPropagation()
    window.clearTimeout(this.pressTimer)
    if (event.detail >= 2) {
      this.editTitle(_th, _column)
      return
    }
    const _init = { bubbles: true, cancelable: true, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, clientX: event.clientX, clientY: event.clientY }
    this.pressTimer = window.setTimeout(() => {
      if (!_target.isConnected) return
      this.isPassing = true
      _target.dispatchEvent(new MouseEvent('click', _init))
      this.isPassing = false
    }, DOUBLE_PRESS)
  }

  /** Enter나 다른 곳을 누르면 바꾸고, Esc는 그대로 둔다. 비었거나 겹치는 이름은 받지 않는다 */
  private editTitle(th: HTMLTableCellElement, column: CombGridColumn<R>): void {
    const _texts = this.host.texts()
    const _input = Object.assign(document.createElement('input'), { type: 'text', className: 'cg-title-editor', value: column.title, maxLength: COLUMN_TITLE_LIMIT, autocomplete: 'off' })
    _input.setAttribute('aria-label', _texts.columnRename)
    let _done = false
    const _close = (title: string | null) => {
      if (_done) return
      _done = true
      _input.remove()
      if (title !== null && this.host.canChange()) this.rename(column.key, title)
    }
    /** 쓸 수 있는 이름이면 "", 아니면 까닭 */
    const _problem = () => { const _title = _input.value.trim(); return !_title ? _texts.nameEmpty : this.usedTitles(column.key).includes(_title) ? _texts.nameUsed : '' }
    _input.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.isComposing) return
      if (event.key === 'Escape') { event.preventDefault(); _close(null) }
      if (event.key !== 'Enter') return
      event.preventDefault()
      const _message = _problem()
      _input.setAttribute('aria-invalid', String(!!_message))
      if (_message) this.inner.view.showToast(_message)
      else _close(_input.value.trim())
    })
    _input.addEventListener('input', () => _input.removeAttribute('aria-invalid'))
    _input.addEventListener('blur', () => {
      if (_done || !document.hasFocus()) return
      const _message = _problem()
      if (_message) this.inner.view.showToast(_message)
      _close(_message ? null : _input.value.trim())
    })
    // 머리글의 정렬과 끌어 옮기기로 이어지지 않게
    for (const _type of ['pointerdown', 'mousedown', 'click', 'dblclick'] as const) _input.addEventListener(_type, (event) => event.stopPropagation())
    th.appendChild(_input)
    _input.focus()
    _input.select()
  }
}
