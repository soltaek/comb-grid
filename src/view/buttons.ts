import type { AnyRow, CellContext, ColumnButton, ColumnTypeDefinition } from '../core/types.js'

/** 단추 글자 (행마다 다를 수 있음) */
export const buttonText = <R>(button: ColumnButton<R>, row: R): string => (typeof button.text === 'function' ? button.text(row) : button.text)

/**
 * button 컬럼 칸 그리기: 행에 보일 단추를 왼쪽부터. 누름은 표·카드의 누름 처리에서 data-cg-button 이름으로 받는다.
 * 표에서는 단추가 Tab 자리를 차지하지 않는다(칸에 가서 Enter·Space, 여러 개면 ←→). 카드에서는 단추마다 Tab
 */
export function renderButtons<R = AnyRow>(context: CellContext<R>): Node | null {
  const _box = document.createElement('span')
  _box.className = 'cg-buttons'
  const _inTable = context.cell.tagName === 'TD'
  const _label = context.rowLabel?.() ?? ''
  for (const _button of context.column.buttons ?? []) {
    if (_button.visible && !_button.visible(context.row)) continue
    const _text = buttonText(_button, context.row)
    const _node = document.createElement('button')
    _node.type = 'button'
    _node.className = `cg-btn cg-btn-${_button.tone ?? 'default'}`
    _node.dataset.cgButton = _button.name
    _node.textContent = _text
    if (_label) _node.setAttribute('aria-label', `${_text}: ${_label}`)
    if (_button.title) _node.title = _button.title
    if (_button.disabled?.(context.row)) _node.disabled = true
    if (_inTable) _node.tabIndex = -1
    _box.appendChild(_node)
  }
  return _box.childNodes.length ? _box : null
}

/** 기본 제공 타입 button: 숨기기·정렬·너비 끌기 없음, 카드에서는 맨 아래 단추 줄 */
export const BUTTON_TYPE: ColumnTypeDefinition<any> = {
  type: 'button',
  hideable: false,
  sortable: false,
  resizable: false,
  card: 'actions',
  align: 'center',
  render: renderButtons,
}
