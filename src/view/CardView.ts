import { wrapLink } from './link.js'
import { cellValue, groupOf } from '../core/columns.js'
import { addSheetGrip } from './SheetGrip.js'
import { closeOnBackdrop } from './popup.js'
import { paintFormat } from '../core/columnFormat.js'
import { boolOf, formatValue, displayText, numberIn, type DisplayOptions } from '../core/edit.js'
import type { AnyRow, CombGridColumn, GridView } from '../core/types.js'
import type { ViewState } from './TableView.js'
import { buildGroupCard } from './rowGroups.js'
import { iconHtml } from '../icons.js'
import { isImageColumn } from '../core/images.js'
import { fillImages } from './images.js'
import { fillSpark } from './cellCharts.js'

/**
 * 카드 보기 (휴대폰). 표 대신 행 하나 = 카드 한 장.
 *   lead(작은 줄) / title(큰 글씨) / meta(작은 글씨, ' · '로 이음)
 * 카드 자리는 컬럼 정의 순서로 정한다 (사용자가 바꾼 표 순서를 따르면 "조회 1"이 맨 위로 가는 일이 생겨서).
 * 사용자가 숨긴 컬럼은 카드에서도 숨긴다.
 */

export type CardPlace = 'title' | 'lead' | 'meta' | 'actions' | 'image' | 'text'

/** 고치기 창에서 글자로 고칠 수 있는 칸인지 (이미지는 카드의 그림을 눌러 고친다) */
export const canEditText = <R>(edit: NonNullable<ViewState<R>['edit']>, row: R, column: CombGridColumn<R>): boolean => !isImageColumn(column) && edit.canEdit(row, column)

/** 이름 앞의 필수 별. 글자는 CSS가 그린다 (이름을 글자로 읽을 때 섞이지 않게) */
export function requiredMark(): HTMLElement {
  return Object.assign(document.createElement('span'), { className: 'cg-required-mark' })
}

/** 카드에 놓을 컬럼과 자리 */
export function getCardLayout<R>(state: ViewState<R>): { column: CombGridColumn<R>; place: CardPlace }[] {
  const _hidden = new Set(state.columns.filter((c) => !c.visible).map((c) => c.column.key))
  const _columns = state.cardColumns.filter((c) => !_hidden.has(c.key) && c.card !== 'hidden')
  const _title = _columns.find((c) => c.card === 'title') ?? _columns.find((c) => c.hideable === false && !c.card) ?? _columns.find((c) => !c.card)
  const _image = _columns.find((c) => c.card === 'image')
  const _placeOf = (c: CombGridColumn<R>): CardPlace => {
    if (c === _title) return 'title'
    // 제목·그림 자리는 한 컬럼만
    return c.card === 'lead' || c.card === 'actions' || c.card === 'text' || (c.card === 'image' && c === _image) ? c.card : 'meta'
  }
  return _columns.map((c) => ({ column: c, place: _placeOf(c) }))
}

/** 편집 입력칸 공통: 휴대폰 자판(숫자·금액), 글자 수 제한 */
export function setupInput(input: HTMLInputElement, column: CombGridColumn<any>): void {
  if (column.editor === 'number') input.inputMode = 'decimal'
  else if (column.editor === 'money') input.inputMode = column.decimals ? 'decimal' : 'numeric'
  if (column.maxLength !== undefined && (column.editor ?? 'text') === 'text' && !column.setValue) input.maxLength = column.maxLength
}

/** 칸 내용 채우기 (표의 td와 같은 규칙: render → 형식별 표시) */
export function fillCell<R>(state: ViewState<R>, node: HTMLElement, row: R, rowKey: string, rowIndex: number, column: CombGridColumn<R>): void {
  const _display: DisplayOptions = { date: state.display.date }
  if (column.render) {
    const _rendered = column.render({ row, rowKey, rowIndex, column: column, cell: node, rowLabel: () => state.rowLabelOf?.(row) ?? '', locale: state.locale })
    if (typeof _rendered === 'string') node.textContent = _rendered
    else if (_rendered instanceof Node) node.appendChild(_rendered)
    return
  }
  const _value = cellValue(column, row)
  if (column.spark) return fillSpark(node, _value, column.spark)
  const _bool = column.editor === 'checkbox' ? boolOf(column as CombGridColumn<AnyRow>, _value) : null
  if (_bool !== null) node.textContent = _bool ? '✓' : ''
  else {
    node.textContent = displayText(column as CombGridColumn<AnyRow>, _value, _display)
    if (node.textContent.includes('\n')) node.classList.add('cg-breaks')
  }
  if ((numberIn(column as CombGridColumn<AnyRow>, _value) ?? 0) < 0) node.classList.add('cg-negative')
  if (column.link) wrapLink(node, column, row)
}

/** from ~ to 번째 행의 카드만 만든다 (행 묶음이 있으면 늘 모두) */
export function renderCards<R>(state: ViewState<R>, view: GridView = 'card', from = 0, to = Infinity): HTMLElement[] {
  const _hasGroups = !!state.groups?.length
  if (!state.rows.length && !_hasGroups && state.loading) {
    return Array.from({ length: view === 'gallery' ? 8 : 4 }, () => {
      const _card = Object.assign(document.createElement('div'), { className: 'cg-card cg-skeleton', ariaHidden: 'true' })
      const _body = Object.assign(document.createElement('div'), { className: 'cg-card-body' })
      for (let i = 0; i < 2; i++) _body.appendChild(Object.assign(document.createElement('span'), { className: 'cg-skeleton-bar' }))
      _card.appendChild(_body)
      return _card
    })
  }
  if (!state.rows.length && !_hasGroups) {
    const _empty = document.createElement('div')
    _empty.className = ['cg-empty', 'cg-card-empty', state.emptyClassName].filter(Boolean).join(' ')
    _empty.textContent = state.emptyText
    return [_empty]
  }
  const _layout = getCardLayout(state)
  const _selectCol = state.columns.find((c) => c.column.type === 'check' || c.column.type === 'radio')?.column
  // 갤러리: 그림이 없는 행도 같은 높이의 빈 자리를 둔다
  const _needsImage = view === 'gallery' && _layout.some((x) => x.place === 'image')
  const _start = _hasGroups ? 0 : from
  const _cards = (_hasGroups ? state.rows : state.rows.slice(from, to)).map((row, index) => {
    const rowIndex = _start + index
    const _rowKey = state.rowKeyOf(row)
    const _selected = state.selection.mode !== 'none' && state.selection.isSelected(_rowKey)
    const _status = state.edit?.statusOf(_rowKey, row)
    const _card = document.createElement('div')
    _card.className = ['cg-card', rowIndex % 2 ? 'cg-even' : 'cg-odd', _selected ? 'cg-selected' : '', _status ? `cg-${_status}` : '', state.struck.has(_rowKey) ? 'cg-struck' : '', state.rowClassName?.(row)].filter(Boolean).join(' ')
    _card.dataset.row = String(rowIndex)
    _card.dataset.key = _rowKey
    const _tree = state.tree
    const _level = _tree && !_tree.flat ? _tree.levelOf(_rowKey) : 0
    if (_level) {
      _card.classList.add('cg-card-child')
      _card.style.marginLeft = `${Math.min(_level, 4) * 16}px`
    }
    _card.tabIndex = rowIndex === 0 ? 0 : -1
    _card.setAttribute('role', 'listitem')
    if (_selectCol) {
      const _box = document.createElement('input')
      _box.type = _selectCol.type === 'check' ? 'checkbox' : 'radio'
      if (_selectCol.type === 'radio') _box.name = state.selection.name
      _box.className = 'cg-card-check'
      _box.checked = _selected
      _box.disabled = !state.selection.isSelectable(row)
      _box.setAttribute('aria-label', state.texts.selectRow)
      _card.appendChild(_box)
    }
    const _body = document.createElement('div')
    _body.className = 'cg-card-body'
    const _lines: Record<CardPlace, HTMLElement | null> = { lead: null, title: null, text: null, meta: null, actions: null, image: null }
    for (const { column: _column, place: _place } of _layout) {
      const _part = document.createElement('span')
      _part.className = ['cg-card-part', _column.cellClassName].filter(Boolean).join(' ')
      _part.dataset.colKey = _column.key
      paintFormat(_part, _column)
      if (_column.action) _part.classList.add('cg-action')
      if (state.edit?.errorOf(_rowKey, _column.key)) {
        _part.classList.add('cg-invalid')
        _part.title = state.edit.errorOf(_rowKey, _column.key)!
      }
      if (isInline(state, row, _column)) {
        _part.classList.add('cg-card-inline')
        const _name = Object.assign(document.createElement('span'), { className: 'cg-card-label', textContent: `${_column.label ?? _column.title} ` })
        _part.append(_name, buildInlineInput(state, row, _column))
        _lines[_place] ??= Object.assign(document.createElement('div'), { className: `cg-card-${_place}` })
        _lines[_place]!.appendChild(_part)
        continue
      }
      // 값은 따로 span에: 호스트 JSX가 나중에 아무것도 안 그리면 CSS(:empty)로 이름까지 숨긴다
      const _value = Object.assign(document.createElement('span'), { className: 'cg-card-value' })
      const _treeSum = _tree && _column.treeSum && !_column.render ? _tree.sumOf(row, _column) : undefined
      if (_treeSum !== undefined) {
        _value.textContent = formatValue(_column as CombGridColumn<AnyRow>, _treeSum) // 트리 합계 (자식이 있는 행)
        _part.classList.add('cg-tree-sum')
      } else if (isImageColumn(_column) && !_column.render) fillImages(state, _value, row, _rowKey, _column, 'card')
      else fillCell(state, _value, row, _rowKey, rowIndex, _column)
      if (!_value.childNodes.length && !_column.render) continue // 빈 값은 카드에서 뺀다
      const _name = _column.label ?? (state.display.cardLabel ? _column.title : '')
      if (_name && _place === 'meta' && _column.type !== 'button') _part.appendChild(Object.assign(document.createElement('span'), { className: 'cg-card-label', textContent: `${_name} ` }))
      _part.appendChild(_value)
      _lines[_place] ??= Object.assign(document.createElement('div'), { className: `cg-card-${_place}` })
      _lines[_place]!.appendChild(_part)
    }
    // 평평한 보기: 자식 카드 맨 위에 "↳ 부모"
    const _parentLabel = _tree?.flat ? _tree.parentLabel(row, _rowKey) : ''
    if (_parentLabel) {
      _lines.lead ??= Object.assign(document.createElement('div'), { className: 'cg-card-lead' })
      _lines.lead.prepend(Object.assign(document.createElement('span'), { className: 'cg-tree-parent', textContent: `↳ ${_parentLabel}` }), ' ')
    }
    for (const _place of ['lead', 'title', 'text', 'meta', 'actions'] as CardPlace[]) if (_lines[_place]) _body.appendChild(_lines[_place]!)
    // 트리 보기: 자식이 있는 카드 아래 [▾ n개] 펼치기·접기
    const _kids = _tree && !_tree.flat ? _tree.childCount(_rowKey) : 0
    if (_kids) {
      const _open = _tree!.expanded(_rowKey)
      const _count = state.texts.treeChildren.replace('{n}', String(_kids))
      const _toggle = Object.assign(document.createElement('button'), { type: 'button', className: 'cg-tree-toggle', innerHTML: iconHtml('chevronRight') })
      _toggle.append(` ${_count}`)
      _toggle.setAttribute('aria-expanded', String(_open))
      _toggle.setAttribute('aria-label', `${_open ? state.texts.treeCollapse : state.texts.treeExpand} (${_count})`)
      _body.appendChild(Object.assign(document.createElement('div'), { className: 'cg-card-tree' })).appendChild(_toggle)
    }
    if (!_lines.image && _needsImage) {
      _lines.image = Object.assign(document.createElement('div'), { className: 'cg-card-image' })
      _lines.image.appendChild(Object.assign(document.createElement('span'), { className: 'cg-image cg-image-blank', innerHTML: iconHtml('gallery') }))
    }
    if (_lines.image) _card.appendChild(_lines.image)
    _card.appendChild(_body)
    return _card
  })
  if (!_hasGroups) return _cards
  // 행 묶음: 카드 사이에 제목 상자
  const _columns = state.columns.filter((c) => c.visible).map((c) => c.column)
  const _result: HTMLElement[] = []
  let _next = 0
  for (let i = 0; i <= _cards.length; i++) {
    for (; _next < state.groups!.length && state.groups![_next].before <= i; _next++) _result.push(buildGroupCard(state.groups![_next], _columns, state.texts))
    if (_cards[i]) _result.push(_cards[i])
  }
  return _result
}

/** 카드에서 바로 고치는 칸인지 */
function isInline<R>(state: ViewState<R>, row: R, column: CombGridColumn<R>): boolean {
  if (!state.edit || column.render || column.cardInline === false || isImageColumn(column)) return false
  if (!(column.cardInline || column.editor === 'checkbox')) return false
  if (column.editor !== 'checkbox' && state.edit.text(row, column).includes('\n')) return false // 여러 줄은 편집 창에서
  return state.edit.canEdit(row, column)
}

const isChecked = <R>(column: CombGridColumn<R>, row: R) => boolOf(column as CombGridColumn<AnyRow>, cellValue(column, row)) === true

/** 카드 안 입력칸 (바뀌면 TableView가 change 이벤트로 받아 고친다) */
function buildInlineInput<R>(state: ViewState<R>, row: R, column: CombGridColumn<R>): HTMLInputElement {
  const _input = document.createElement('input')
  _input.className = 'cg-card-input'
  _input.dataset.colKey = column.key
  _input.setAttribute('aria-label', column.title)
  if (column.editor === 'checkbox') {
    _input.type = 'checkbox'
    _input.checked = isChecked(column, row)
  } else {
    _input.type = 'text'
    setupInput(_input, column)
    _input.value = state.edit!.text(row, column)
    _input.dataset.start = _input.value
    _input.size = Math.max(3, Math.min(12, _input.value.length + 2))
  }
  return _input
}

/**
 * 카드 편집 창: 고칠 수 있는 칸을 세로로 늘어놓은 <dialog> (아래에서 올라옴).
 * 적용하면 바뀐 칸만 apply로 넘긴다 (글자 → 형식 변환·검사는 그리드가 한다)
 */
export function openRowSheet<R>(state: ViewState<R>, row: R, rowKey: string, apply: (changes: Record<string, string>) => void): HTMLDialogElement | null {
  const _edit = state.edit
  if (!_edit) return null
  const _hidden = new Set(state.columns.filter((c) => !c.visible).map((c) => c.column.key))
  const _shown = state.cardColumns.filter((c) => !_hidden.has(c.key) && !isImageColumn(c))
  if (!_shown.some((c) => _edit.canEdit(row, c))) return null
  // 조건부로 고칠 수 있는 칸(editable이 함수)도 넣어 두고, 지금 못 고치면 막아 둔다.
  // 창 안에서 다른 칸을 적으면 그 값으로 다시 본다 (예: [묶음]을 적으면 [구분]이 풀림 — 창을 닫았다 열지 않게)
  const _columns = _shown.filter((c) => _edit.canEdit(row, c) || typeof c.editable === 'function')
  const _dialog = document.createElement('dialog')
  _dialog.className = 'cg-sheet'
  const _form = document.createElement('form')
  _form.method = 'dialog'
  const _head = document.createElement('h2')
  _head.className = 'cg-sheet-title'
  // 제목: 그 행 이름(카드 제목 칸 값)이 있으면 "고치기 · 이름"
  const _titleCol = getCardLayout(state).find((x) => x.place === 'title')?.column
  const _name = _titleCol && !_titleCol.render ? formatValue(_titleCol as CombGridColumn<AnyRow>, cellValue(_titleCol, row)) : ''
  _head.textContent = _name ? `${state.texts.sheetTitle} · ${_name}` : state.texts.sheetTitle
  _form.appendChild(_head)
  const _fields: { col: CombGridColumn<R>; el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement; start: string }[] = []
  for (const _column of _columns) {
    const _label = document.createElement('label')
    _label.className = 'cg-sheet-field'
    const _name = document.createElement('span')
    _name.className = 'cg-sheet-name'
    _name.textContent = _column.title
    if (_column.required) _name.prepend(requiredMark())
    _label.appendChild(_name)
    const _start = _edit.text(row, _column)
    let _node: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    if (_column.editor === 'select') {
      const _select = document.createElement('select')
      _select.add(new Option('', ''))
      for (const _option of _column.options ?? []) {
        const { value: _value, label: _choice } = typeof _option === 'object' ? _option : { value: _option, label: _option }
        _select.add(new Option(String(_choice), String(_value)))
      }
      // 목록에 없는 값도 남긴다 (안 그러면 저장할 때 지워짐)
      if (_start !== '' && ![..._select.options].some((o) => o.value === _start)) _select.add(new Option(_start, _start), 1)
      _select.value = _start
      _node = _select
    } else if (_column.editor === 'checkbox') {
      const _box = document.createElement('input')
      _box.type = 'checkbox'
      _box.checked = isChecked(_column, row)
      _node = _box
      _label.classList.add('cg-sheet-check')
    } else {
      // 줄바꿈이 든 글자는 여러 줄 입력칸으로 (한 줄 입력칸은 줄바꿈을 지운다)
      const _isLong = _start.includes('\n') && (_column.editor ?? 'text') === 'text'
      const _input = document.createElement(_isLong ? 'textarea' : 'input')
      if (_input instanceof HTMLInputElement) {
        const _isDay = _start === '' || /^\d{4}-\d{2}-\d{2}$/.test(_start)
        _input.type = _column.editor === 'date' && _isDay ? 'date' : _column.editor === 'datetime' && (_start === '' || /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(_start)) ? 'datetime-local' : 'text'
        if (_input.type === 'datetime-local' && _start.length > 16) _input.step = '1'
        setupInput(_input, _column)
      } else {
        _input.rows = 4
        if (_column.maxLength !== undefined && !_column.setValue) _input.maxLength = _column.maxLength
      }
      _input.value = _input.type === 'datetime-local' ? _start.replace(' ', 'T') : _start
      _node = _input
    }
    _node.className = 'cg-sheet-input'
    _label.appendChild(_node)
    const _error = _edit.errorOf(rowKey, _column.key)
    if (_error) {
      const _span = document.createElement('span')
      _span.className = 'cg-sheet-error'
      _span.textContent = _error
      _label.appendChild(_span)
    }
    _form.appendChild(_label)
    // 입력칸이 다듬은 값(줄바꿈 모양, 달력에 없는 날짜)을 처음 값으로: 손대지 않은 칸이 바뀐 것으로 가지 않게
    _fields.push({ col: _column, el: _node, start: _column.editor === 'checkbox' ? String(isChecked(_column, row)) : _node.value })
  }
  const _valueOf = (field: (typeof _fields)[number]) => (field.el instanceof HTMLInputElement && field.el.type === 'checkbox' ? String(field.el.checked) : field.el.value)
  const _conditional = _fields.filter((f) => typeof f.col.editable === 'function')
  const _recheck = () => {
    if (!_conditional.length) return
    // 창에 적힌 값을 얹은 임시 행으로 다시 묻는다 (글 그대로: 조건은 보통 "값이 있나"를 본다)
    const _draft = { ...(row as object) } as Record<string, unknown>
    for (const _field of _fields) {
      if (_field.el.disabled) continue
      _draft[_field.col.key] = _field.el instanceof HTMLInputElement && _field.el.type === 'checkbox' ? _field.el.checked : _field.el.value
    }
    for (const _field of _conditional) {
      const _on = _edit.canEdit(_draft as R, _field.col)
      _field.el.disabled = !_on
      _field.el.closest('.cg-sheet-field')?.classList.toggle('cg-sheet-off', !_on)
    }
  }
  _recheck()
  _form.addEventListener('input', _recheck)
  _form.addEventListener('change', _recheck)
  const _foot = document.createElement('div')
  _foot.className = 'cg-sheet-foot'
  const _cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: state.texts.sheetCancel, className: 'cg-sheet-cancel' })
  const _applyButton = Object.assign(document.createElement('button'), { type: 'submit', textContent: state.texts.sheetApply, className: 'cg-sheet-apply' })
  _foot.append(_cancel, _applyButton)
  _form.appendChild(_foot)
  _dialog.appendChild(_form)
  const _close = () => { _dialog.close(); _dialog.remove() }
  addSheetGrip(_dialog, _close)
  _cancel.addEventListener('click', _close)
  _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _close() })
  closeOnBackdrop(_dialog, _close)
  _form.addEventListener('submit', (event) => {
    event.preventDefault()
    const _changes: Record<string, string> = {}
    for (const _field of _fields) {
      if (_field.el.disabled) continue // 지금 못 고치는 칸은 보내지 않는다
      const _current = _valueOf(_field)
      if (_current !== _field.start) _changes[_field.col.key] = _current
    }
    _close()
    if (Object.keys(_changes).length) apply(_changes)
  })
  document.body.appendChild(_dialog)
  _dialog.showModal()
  return _dialog
}

/**
 * 카드 자세히 창 (읽기 전용): 숨긴 칸까지 모든 칸을 "이름: 값"으로 (표 순서, 빈 값은 뺌).
 * 카드에는 이름 없이 값만 이어 붙어 있어서, 무슨 값인지 여기서 본다
 */
/** 자세히 내용: 제목(카드 제목 칸 값) + 모든 칸 "이름: 값" 목록 (빈 값·선택·단추 칸 뺌). 아래 창과 넓은 화면 옆 패널이 같이 쓴다 */
export function buildDetail<R>(state: ViewState<R>, row: R, rowKey: string, rowIndex: number): { title: string; list: HTMLDListElement } {
  const _titleCol = getCardLayout(state).find((x) => x.place === 'title')?.column
  const _name = _titleCol && !_titleCol.render ? formatValue(_titleCol as CombGridColumn<AnyRow>, cellValue(_titleCol, row)) : ''
  const _list = document.createElement('dl')
  _list.className = 'cg-detail-list'
  for (const _resolved of [...state.columns.filter((c) => c.visible), ...state.columns.filter((c) => !c.visible)]) {
    const _column = _resolved.column
    if (_column.type === 'check' || _column.type === 'radio' || _column.type === 'button' || _column.card === 'actions') continue
    const _value = document.createElement('dd')
    const _treeSum = _column.treeSum && !_column.render ? state.tree?.sumOf(row, _column) : undefined
    if (_treeSum !== undefined) _value.textContent = formatValue(_column as CombGridColumn<AnyRow>, _treeSum) // 트리 합계 (자식이 있는 행)
    else if (isImageColumn(_column) && !_column.render) fillImages(state, _value, row, rowKey, _column, 'detail')
    else fillCell(state, _value, row, rowKey, rowIndex, _column)
    if (!_value.textContent?.trim() && !_value.querySelector('img,svg,input')) continue
    const _group = groupOf(_resolved)
    const _term = Object.assign(document.createElement('dt'), { textContent: _column.label ?? _column.title })
    if (_group.length) _term.title = [..._group, _column.title].join(' › ')
    _list.append(_term, _value)
  }
  return { title: _name || state.texts.detailTitle, list: _list }
}

export function openDetailSheet<R>(state: ViewState<R>, row: R, rowKey: string, rowIndex: number): HTMLDialogElement {
  const _dialog = document.createElement('dialog')
  _dialog.className = 'cg-sheet cg-detail'
  const _form = document.createElement('form')
  _form.method = 'dialog'
  const _detail = buildDetail(state, row, rowKey, rowIndex)
  _form.appendChild(Object.assign(document.createElement('h2'), { className: 'cg-sheet-title', textContent: _detail.title }))
  _form.appendChild(_detail.list)
  const _foot = document.createElement('div')
  _foot.className = 'cg-sheet-foot'
  const _close = Object.assign(document.createElement('button'), { type: 'submit', textContent: state.texts.detailClose, className: 'cg-sheet-cancel' })
  _foot.appendChild(_close)
  _form.appendChild(_foot)
  _dialog.appendChild(_form)
  const _end = () => { _dialog.close(); _dialog.remove() }
  addSheetGrip(_dialog, _end)
  _form.addEventListener('submit', (event) => { event.preventDefault(); _end() })
  _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _end() })
  closeOnBackdrop(_dialog, _end)
  document.body.appendChild(_dialog)
  _dialog.showModal()
  _close.focus()
  return _dialog
}
