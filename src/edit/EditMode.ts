import type { CombGrid } from '../CombGrid.js'
import type { AnyRow, ChangeList, CombGridColumn, GridEditMode } from '../core/types.js'
import { openChoice, openConfirm } from '../view/ConfirmDialog.js'
import { AddGuide, flashCells, type AddPlace } from './AddGuide.js'
import type { AddedColumn } from './addedColumns.js'
import { ColumnTools, type AddedColumnsReason } from './ColumnTools.js'
import { EditLine } from './EditLine.js'
import { innerOf, type Inner } from './inner.js'
import { editTexts, type EditModeTexts } from './texts.js'

/** [저장]이 넘기는 것: getChangeList()와 같은 모양 */
export interface EditChanges<R = AnyRow> extends ChangeList<R> {
  /** 사용자가 컬럼을 더하거나 이름을 바꾸거나 지웠을 때만: 더한 컬럼의 지금 목록 전체 */
  columns?: AddedColumn[]
}

/** onSave가 돌려주는 값. false나 오류 목록(setErrors와 같은 모양) = 저장하지 못함, 그 밖 = 저장함 */
export type EditSaveResult = void | boolean | { rowKey: string; colKey?: string; message: string }[]

export interface EditOptions<R = AnyRow> {
  /**
   * [저장]: 바뀐 것이 있고 바뀐 행에 틀린 셀이 없을 때 부른다. 끝날 때까지 기다리고, 그동안 고칠 수 없다.
   * 저장하지 못했으면 false나 셀 오류 목록을 돌려주거나 오류를 던진다: 고친 내용을 둔 채 편집을 이어 간다
   */
  onSave: (changes: EditChanges<R>) => EditSaveResult | Promise<EditSaveResult>
  /** 편집 모드를 켜거나 끔 */
  onModeChange?: (on: boolean) => void
  /** 행 추가, 복제, 삭제를 쓴다 (기본 false): [행 추가] 버튼과 행 번호의 오른쪽 클릭 메뉴. rowKey가 함수면 복제는 나오지 않는다 */
  rowEdit?: boolean
  /** 사용자가 컬럼을 더하고, 더한 컬럼의 이름을 바꾸고 지운다 (기본 false). 개발자가 정한 컬럼은 바꿀 수 없다 */
  columnAdd?: boolean
  /**
   * 저장해 둔 더한 컬럼. onSave의 columns나 onAddedColumnsChange로 받은 목록을 저장했다가 다시 넣는다.
   * 목록은 편집 모드가 갖고 있으므로 전과 같은 값을 또 넘기면 사용자가 더한 것을 그대로 둔다. 새로 불러오면서(rowsVersion) 넘긴 것은 늘 따른다
   */
  addedColumns?: AddedColumn[]
  onAddedColumnsChange?: (columns: AddedColumn[], reason: AddedColumnsReason) => void
  /** 바꿀 문구만 */
  texts?: Partial<EditModeTexts>
}

type ButtonName = 'mode' | 'addRow' | 'addColumn' | 'save' | 'cancel'

/** Lucide(ISC) 모양: pencil, 행 더하기, 컬럼 더하기 */
const ICONS: Partial<Record<ButtonName, string>> = {
  mode: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  addRow: '<rect x="4" y="4" width="16" height="8" rx="1"/><path d="M12 4v8"/><path d="M12 15v6"/><path d="M9 18h6"/>',
  addColumn: '<rect x="4" y="4" width="8" height="16" rx="1"/><path d="M4 12h8"/><path d="M15 12h6"/><path d="M18 9v6"/>',
}

/**
 * 표 하나의 편집 모드. 켜면 셀을 한 번 눌러 고치고, 고친 것은 [저장]까지 모아 둔다.
 * [취소]는 켰을 때(또는 마지막으로 저장했을 때)로 돌아간다
 */
export class EditMode<R = AnyRow> implements GridEditMode<R> {
  readonly bar = document.createElement('div')
  /** 툴바 위의 편집 줄: 긴 입력창 + [행 추가] [컬럼 추가] [저장] [취소] */
  readonly panel = document.createElement('div')
  private readonly inner: Inner<R>
  private readonly buttons = {} as Record<ButtonName, HTMLButtonElement>
  private readonly editLine: EditLine<R>
  readonly columnTools: ColumnTools<R>
  private readonly guide: AddGuide
  private readonly offs: (() => void)[] = []
  /** [행 추가]의 기준: 마지막에 누른 것이 행 번호나 체크면 true, 셀이면 false */
  private isRowBase = false
  /** 켜져 있을 때: 켤 때(저장했으면 그때)의 행, 셀 오류, 더한 컬럼과, 그 뒤 바뀐 행 키 (처음 키 → 지금 키) */
  private session: { rows: R[]; errors: Map<string, string>; moved: Map<string, string>; added: string } | null = null
  private isSaving = false
  /** 새 행을 불러온 뒤 아직 update로 새 옵션을 받지 않음 */
  private isLoaded = false
  private locale = 'ko'
  /** 바뀐 행 수를 센 결과 (행 배열이 같으면 다시 세지 않는다) */
  private counted: { rows: R[]; baseline: unknown; count: number } | null = null

  constructor(private readonly grid: CombGrid<R>, private readonly host: HTMLElement, private options: EditOptions<R>) {
    this.inner = innerOf(grid)
    this.bar.className = 'cg-edit-bar'
    this.bar.hidden = true
    this.panel.className = 'cg-edit-panel'
    this.panel.hidden = true
    const _actions = document.createElement('div')
    _actions.className = 'cg-edit-actions'
    for (const _name of ['mode', 'addRow', 'addColumn', 'save', 'cancel'] as const) {
      // 켜고 끄는 버튼은 툴바의 다른 버튼과 같은 모양 (아이콘만, 설정에 따라 이름도)
      const _button = Object.assign(document.createElement('button'), { type: 'button', className: `${_name === 'mode' ? 'cg-tool' : 'cg-edit-button'} cg-edit-${_name}` })
      _button.innerHTML = _name in ICONS ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[_name]}</svg>` : ''
      _button.append(Object.assign(document.createElement('span'), { className: _name === 'mode' ? 'cg-tool-label' : '' }))
      _button.dataset.edit = _name
      // 누를 수 없을 때 disabled 대신 막기만 한다 (포커스를 잃지 않게, 적던 셀이 확정되며 바로 풀리게)
      _button.addEventListener('click', () => { if (_button.getAttribute('aria-disabled') !== 'true') void this.press(_name) })
      this.buttons[_name] = _button
      ;(_name === 'mode' ? this.bar : _actions).appendChild(_button)
    }
    this.editLine = new EditLine<R>(grid, host, () => this.texts)
    this.panel.append(this.editLine.el, _actions)
    this.guide = new AddGuide(this.panel)
    this.guide.bind(this.buttons.addRow, () => this.rowPlace(), false)
    this.guide.bind(this.buttons.addColumn, () => this.columnTools.place(), true)
    // 체크한 행은 셀을 눌러도 그대로 남으므로, 마지막에 누른 것이 무엇인지 따로 적어 둔다
    let _picked = new Set<string>()
    const _toCell = () => { this.isRowBase = false }
    // 지금 셀을 다시 누르면 activeCellChange가 오지 않는다
    const _onDown = (event: Event) => { if ((event.target as Element).closest('tr:not(.cg-keep) > td.cg-td:not(.cg-select-cell)')) _toCell() }
    host.addEventListener('pointerdown', _onDown, true)
    this.offs.push(
      () => host.removeEventListener('pointerdown', _onDown, true),
      grid.on('activeCellChange', _toCell),
      grid.on('rowPickChange', ({ keys }) => {
        if (keys.some((k) => !_picked.has(k))) this.isRowBase = true
        _picked = new Set(keys)
      }),
      grid.on('render', this.guide.draw),
    )
    this.columnTools = new ColumnTools<R>(grid, host, {
      texts: () => this.texts,
      canChange: () => !!this.options.columnAdd && this.isOn() && !this.isSaving && !this.inner.options.readOnly,
      changed: (columns, reason) => this.options.onAddedColumnsChange?.(columns, reason),
    }, options.addedColumns)
  }

  destroy(): void {
    for (const _off of this.offs) _off()
    this.guide.hide()
    this.editLine.destroy()
    this.columnTools.destroy()
  }

  private get texts(): EditModeTexts {
    return { ...editTexts(this.locale), ...this.options.texts }
  }

  /** 다시 그리며 새로 만들어 넘긴 옵션 */
  setOptions(options: EditOptions<R>): void {
    this.options = options
    const _isLoad = this.isLoaded
    this.isLoaded = false
    if (this.columnTools.take(options.addedColumns, _isLoad)) {
      if (this.session) this.session.added = this.addedText()
    }
    this.redraw()
  }

  setAddedColumns(columns: AddedColumn[]): void {
    this.columnTools.set(columns)
    if (this.session) this.session.added = this.addedText()
    this.redraw()
  }

  private addedText(): string {
    return JSON.stringify(this.columnTools.list())
  }

  // ------------------------------------------------------------------ 본체가 묻고 알리는 것 (GridEditMode)

  isOn(): boolean {
    return !!this.session
  }

  isBusy(): boolean {
    return this.isSaving
  }

  columns(columns: CombGridColumn<R>[]): CombGridColumn<R>[] {
    return this.columnTools.insert(columns)
  }

  keysMoved(moved: ReadonlyMap<string, string>): void {
    if (!this.session) return
    // 취소하면 처음 키로 돌아가야 하므로 이어 적는다 (A → B, B → C면 A → C)
    const _origins = new Map([...this.session.moved].map(([from, to]) => [to, from]))
    const _steps = [...moved].map(([from, to]) => [_origins.get(from) ?? from, to] as const)
    for (const [_origin, _to] of _steps) this.session.moved.set(_origin, _to)
  }

  loaded(): void {
    this.isLoaded = true
    if (this.session) this.session = this.newSession(new Map())
  }

  headItems(column: CombGridColumn<R>): { label: string; run(): void }[] {
    return this.columnTools.menuItems(column)
  }

  rowItems(keys: string[]): { label: string; run(): void }[] {
    if (!this.canEditRows) return []
    const _texts = this.texts
    return [
      { label: _texts.rowAddAbove, run: () => this.addRow(keys, 'above') },
      { label: _texts.rowAdd, run: () => this.addRow(keys, 'below') },
      ...(typeof this.inner.options.rowKey !== 'string' ? [] : [{ label: _texts.rowDuplicate, run: () => { this.inner.addRowsNear(keys, 'copy') } }]),
      { label: _texts.rowRemove.replace('{n}', keys.length.toLocaleString()), run: () => this.grid.removeRows(keys) },
    ]
  }

  /** 그리기 직전: 단추와 편집 줄을 지금 상태로 */
  draw(locale: string): void {
    this.locale = locale
    const { readOnly: _readOnly, columns: _columns } = this.inner.options
    const _isOn = this.isOn()
    const _texts = this.texts
    const _canEdit = _columns.some((c) => !!c.editable && (c.type ?? 'data') === 'data')
    this.bar.hidden = !!_readOnly || !(_canEdit || this.options.rowEdit || this.options.columnAdd)
    this.editLine.show(_isOn && !_readOnly)
    this.panel.hidden = this.bar.hidden || !_isOn
    if (this.bar.hidden) return
    const _isChanged = _isOn && this.hasChanges()
    this.drawButton('mode', _texts.mode, true, this.isSaving)
    this.buttons.mode.setAttribute('aria-pressed', String(_isOn))
    this.drawButton('addRow', _texts.addRow, _isOn && !!this.options.rowEdit, !this.canEditRows)
    this.drawButton('addColumn', _texts.addColumn, _isOn && !!this.options.columnAdd, this.isSaving)
    this.drawButton('save', this.isSaving ? _texts.saving : _texts.save, _isOn, this.isSaving || !_isChanged)
    // 빈 새 줄만 더했으면 저장할 것은 없지만 되돌릴 것은 있다
    this.drawButton('cancel', _texts.cancel, _isOn, this.isSaving || !(_isChanged || this.session?.rows.length !== this.inner.options.rows?.length))
  }

  private drawButton(name: ButtonName, label: string, isShown: boolean, isOff: boolean): void {
    const _button = this.buttons[name]
    _button.hidden = !isShown
    _button.setAttribute('aria-disabled', String(isOff))
    const _label = _button.lastElementChild!
    if (_label.textContent !== label) _label.textContent = label
  }

  private redraw(): void {
    if (!this.inner.isDestroyed) this.inner.render()
  }

  // ------------------------------------------------------------------ 켜기, 저장, 취소, 끄기

  start(): boolean {
    if (this.session || this.inner.options.readOnly) return false
    this.session = this.newSession(new Map(this.inner.errors))
    this.changeMode(true)
    return true
  }

  private newSession(errors: Map<string, string>): NonNullable<EditMode<R>['session']> {
    return { rows: this.inner.options.rows ?? [], errors, moved: new Map(), added: this.addedText() }
  }

  /** 되돌리기로 켜기 전이나 저장한 뒤를 넘나들지 않게 기록을 비운다 */
  private clearHistory(): void {
    this.inner.undoStack = []
    this.inner.redoStack = []
  }

  private changeMode(isOn: boolean): void {
    this.clearHistory()
    this.redraw()
    this.grid.note('편집 모드', isOn ? '켬' : '끔')
    this.options.onModeChange?.(isOn)
  }

  /** 바뀐 행 수 */
  private changedCount(): number {
    const _rows = this.inner.options.rows ?? []
    const _baseline = this.inner.baseline
    if (this.counted?.rows !== _rows || this.counted.baseline !== _baseline) {
      const _changes = this.grid.getChanges()
      this.counted = { rows: _rows, baseline: _baseline, count: _changes.added.length + _changes.modified.length + _changes.removed.length }
    }
    return this.counted.count
  }

  private isColumnsChanged(): boolean {
    return !!this.session && this.session.added !== this.addedText()
  }

  hasChanges(): boolean {
    return this.isOn() && (this.changedCount() > 0 || this.isColumnsChanged())
  }

  /** 적던 셀과 긴 입력창을 확정한다 */
  private finishTyping(): void {
    this.inner.view.closeEditor(true)
    this.editLine.commit()
  }

  async save(): Promise<boolean> {
    if (!this.session || this.isSaving) return false
    this.finishTyping()
    const _changes: EditChanges<R> = this.grid.getChangeList()
    if (this.isColumnsChanged()) _changes.columns = this.columnTools.list()
    const _changed = new Set([..._changes.added, ..._changes.modified].map((c) => c.row))
    // 바뀐 행만 본다: 손대지 않은 옛 행의 틀린 값 때문에 저장이 막히지 않게
    const _invalid = [...this.inner.checkRows(this.inner.rowsInOrder().filter((r) => _changed.has(r))), ...this.inner.images.pendingErrors()]
    if (_invalid.length) {
      this.inner.showInvalid(_invalid)
      return false
    }
    if (_changed.size || _changes.removed.length || _changes.columns) {
      this.isSaving = true
      this.redraw()
      let _result: EditSaveResult
      try {
        _result = await this.options.onSave?.(_changes)
      } finally {
        this.isSaving = false
        this.redraw()
      }
      // 기다리는 동안 표가 없어졌으면 할 일이 없다
      if (this.inner.isDestroyed || !this.session) return false
      if (Array.isArray(_result) && _result.length) this.grid.setErrors(_result)
      if (_result === false || (Array.isArray(_result) && _result.length)) return false
      this.grid.note('편집 모드', `저장 · 추가 ${_changes.added.length} · 수정 ${_changes.modified.length} · 삭제 ${_changes.removed.length}${_changes.columns ? ' · 컬럼 바뀜' : ''}`)
    }
    this.dropBlankRows()
    this.inner.resetBaseline()
    this.session = this.newSession(new Map(this.inner.errors))
    this.clearHistory()
    this.redraw()
    return true
  }

  /** 채우지 않은 새 줄은 저장한 것이 아니므로 남기지 않는다 */
  private dropBlankRows(): void {
    const _rows = this.inner.options.rows ?? []
    const _filled = _rows.filter((r) => this.inner.baseline.has(this.inner.rowKeyOf(r)) || !this.inner.isBlankRow(r))
    if (_filled.length < _rows.length) this.inner.applyRows(_filled, 'remove')
  }

  cancel(): boolean {
    const _session = this.session
    if (!_session || this.isSaving) return false
    this.inner.view.closeEditor(false)
    this.editLine.commit()
    this.inner.images.clear()
    if (this.isColumnsChanged()) this.columnTools.apply(JSON.parse(_session.added) as AddedColumn[], 'cancel')
    if (this.inner.options.rows !== _session.rows) {
      const _moved = new Map([..._session.moved].map(([from, to]) => [to, from]))
      // 되돌리는 동안 키가 다시 적히지 않게 새로 시작해 둔다
      this.session = { ..._session, moved: new Map() }
      this.inner.applyRows(_session.rows, 'cancel', [], _moved)
    }
    this.inner.errors = new Map(_session.errors)
    this.inner.pruneErrors()
    this.session = this.newSession(new Map(_session.errors))
    this.clearHistory()
    this.redraw()
    return true
  }

  stop(): boolean {
    if (!this.session || this.isSaving) return false
    this.finishTyping()
    if (this.hasChanges()) return false
    this.turnOff()
    return true
  }

  private turnOff(): void {
    this.dropBlankRows()
    this.session = null
    this.changeMode(false)
  }

  // ------------------------------------------------------------------ 단추

  private async press(name: ButtonName): Promise<void> {
    if (name === 'mode') {
      if (this.isOn()) await this.askStop()
      else this.start()
    } else if (name === 'save') await this.trySave()
    else if (name === 'cancel') await this.askCancel()
    else if (name === 'addRow') this.addRowHere()
    else {
      this.guide.hide()
      await this.columnTools.askNew()
    }
  }

  /** onSave가 던진 오류는 여기서 알리고 false */
  private async trySave(): Promise<boolean> {
    try {
      return await this.save()
    } catch (error) {
      console.error(error)
      if (!this.inner.isDestroyed) this.inner.view.showToast(this.texts.saveFailed)
      return false
    }
  }

  private askText(text: string): string {
    return this.isColumnsChanged() ? this.texts.columnsAsk : text.replace('{n}', this.changedCount().toLocaleString())
  }

  /** 끌 때 저장하지 않은 것이 있으면 묻는다: 저장, 버리기, 계속 편집 */
  private async askStop(): Promise<void> {
    this.finishTyping()
    if (this.hasChanges()) {
      const _texts = this.texts
      const _answer = await openChoice(this.askText(_texts.stopAsk), [{ value: 'discard', text: _texts.discard, danger: true }, { value: 'save', text: _texts.save, primary: true }], _texts.keep, this.inner.openWindows)
      if (this.inner.isDestroyed) return
      this.buttons.mode.focus()
      if (_answer === null || (_answer === 'save' ? !await this.trySave() : !this.cancel())) return
    }
    // 켜기 전에 코드로 더해 둔 행은 버려도 남으므로 바뀐 것이 있는지 다시 묻지 않는다
    if (this.session && !this.isSaving) this.turnOff()
  }

  private async askCancel(): Promise<void> {
    this.finishTyping()
    const _texts = this.texts
    if (this.hasChanges() && !await openConfirm(this.askText(_texts.cancelAsk), { ok: _texts.discard, cancel: _texts.keep, danger: true, focus: 'cancel' }, this.inner.openWindows)) {
      if (!this.inner.isDestroyed) this.buttons.cancel.focus()
      return
    }
    if (this.inner.isDestroyed) return
    this.cancel()
    this.buttons.cancel.focus()
  }

  private get canEditRows(): boolean {
    const { readOnly: _readOnly, createRow: _createRow, rowKey: _rowKey } = this.inner.options
    return !!this.options.rowEdit && this.isOn() && !this.isSaving && !_readOnly && (!!_createRow || typeof _rowKey === 'string')
  }

  /** [행 추가]: 마지막에 누른 셀의 행이나 고른 행 아래, 둘 다 없으면 맨 끝 */
  private addRowHere(): void {
    this.finishTyping()
    this.addRow(this.rowBase(), 'below')
    this.guide.draw()
  }

  /** [행 추가]가 따르는 행 */
  private rowBase(): string[] {
    const _picked = this.grid.getPickedRows()
    const _active = this.inner.activeCell
    return _picked.length && (this.isRowBase || !_active) ? _picked : _active ? [_active.rowKey] : []
  }

  /** [행 추가]를 누르면 들어갈 자리 */
  private rowPlace(): AddPlace {
    const _texts = this.texts
    const { rows: _rows = [], sortMode: _sortMode, tree: _tree } = this.inner.options
    const _isSorted = (_sortMode === 'client' || _sortMode === 'page') && this.grid.getSort().length > 0
    // 새 행이 넣은 자리가 아니라 정렬이나 묶음에 맞는 자리에 보인다
    if (_isSorted || this.inner.grouped || _tree) return { text: _texts.placeAuto, after: null }
    const _base = new Set(this.rowBase())
    const _last = _base.size ? _rows.reduce((last, r, i) => (_base.has(this.inner.rowKeyOf(r)) ? i : last), -1) : -1
    const _row = _rows[_last < 0 ? _rows.length - 1 : _last]
    const _el = _row === undefined ? null : this.host.querySelector(`.cg-table > tbody > tr[data-key="${CSS.escape(this.inner.rowKeyOf(_row))}"]`)
    if (_last < 0) return { text: _texts.placeEnd, after: _el }
    const _number = _el?.querySelector(':scope > .cg-num')?.textContent?.trim()
    return { text: _number ? _texts.rowPlace.replace('{row}', _number) : _texts.rowPlacePicked, after: _el }
  }

  /** 새 행을 넣고 그 행의 첫 고칠 셀로 옮긴다. 어디에 들어갔는지 보이게 잠깐 칠한다 */
  private addRow(keys: string[], place: 'below' | 'above'): void {
    const [_row] = this.inner.addRowsNear(keys, place)
    if (!this.inner.filteredRows.includes(_row)) {
      this.inner.view.showToast(this.texts.rowHidden)
      return
    }
    const _column = this.grid.getColumns().find((r) => r.visible && this.inner.canEdit(_row, r.column))?.column
    const _key = this.inner.rowKeyOf(_row)
    if (_column) this.grid.focusCell({ rowKey: _key, colKey: _column.key })
    if (!this.inner.view.isCards()) {
      this.inner.view.goToRow(_key)
      return
    }
    const _card = this.host.querySelector(`.cg-card[data-key="${CSS.escape(_key)}"]`)
    _card?.scrollIntoView?.({ block: 'center' })
    if (_card) flashCells([_card])
  }
}
