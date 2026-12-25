import type { PastePlan } from '../core/edit.js'
import type { AnyRow, CombGridColumn } from '../core/types.js'

export interface PastePreviewTexts {
  pasteTitle: string
  /** {rows} */
  pasteSummary: string
  pasteHeader: string
  pasteByPosition: string
  pasteDropped: string
  /** {n} */
  pasteMore: string
  pasteOk: string
  pasteCancel: string
}

/**
 * 붙여넣기 미리보기 (행이 많을 때): 엑셀 칸이 어느 표 칸으로 가는지와 앞 몇 줄을 보여 주고, 붙이기·취소를 고른다.
 * 머리글로 칸을 맞췄으면 "엑셀 머리글 → 표 칸", 아니면 "엑셀 n열 → 표 칸". 표 칸이 없으면 "버림".
 */
export function openPastePreview(
  cells: string[][],
  plan: PastePlan,
  columnOf: (key: string) => CombGridColumn<AnyRow> | undefined,
  texts: PastePreviewTexts,
  onOk: () => void,
  onClose: () => void,
  /** 열려 있는 동안 취소로 닫는 함수를 넣어 둘 곳 */
  windows?: Set<() => void>,
): HTMLDialogElement {
  const _dialog = document.createElement('dialog')
  _dialog.className = 'cg-sheet cg-paste-preview'
  const _form = document.createElement('form')
  _form.method = 'dialog'
  const _heading = Object.assign(document.createElement('h2'), { className: 'cg-sheet-title', textContent: texts.pasteTitle })
  const _summary = document.createElement('p')
  _summary.className = 'cg-paste-summary'
  _summary.textContent = `${texts.pasteSummary.replace('{rows}', String(plan.rows.length))} · ${plan.header ? texts.pasteHeader : texts.pasteByPosition}`
  // 칸 맞춤
  const _headerRow = plan.header ? cells[cells.length - plan.rows.length - 1] ?? [] : []
  const _mapList = document.createElement('ul')
  _mapList.className = 'cg-paste-map'
  plan.keys.forEach((key, j) => {
    const _from = plan.header ? (_headerRow[j] ?? '').trim() || `${j + 1}` : `${j + 1}`
    const _li = document.createElement('li')
    const _column = key ? columnOf(key) : undefined
    _li.textContent = `${_from} → ${_column ? _column.title : texts.pasteDropped}`
    if (!_column) _li.className = 'cg-paste-drop'
    _mapList.appendChild(_li)
  })
  // 앞 5줄
  const _used = plan.keys.map((k, j) => ({ j, col: k ? columnOf(k) : undefined })).filter((x) => x.col)
  const _wrap = document.createElement('div')
  _wrap.className = 'cg-paste-table'
  const _table = document.createElement('table')
  const _head = _table.createTHead().insertRow()
  for (const _column of _used) _head.appendChild(Object.assign(document.createElement('th'), { textContent: _column.col!.title }))
  const _body = _table.createTBody()
  for (const _line of plan.rows.slice(0, 5)) {
    const _tr = _body.insertRow()
    for (const _column of _used) _tr.insertCell().textContent = _line[_column.j] ?? ''
  }
  _wrap.appendChild(_table)
  _form.append(_heading, _summary, _mapList, _wrap)
  if (plan.rows.length > 5) _form.appendChild(Object.assign(document.createElement('p'), { className: 'cg-paste-more', textContent: texts.pasteMore.replace('{n}', String(plan.rows.length - 5)) }))
  const _foot = document.createElement('div')
  _foot.className = 'cg-sheet-foot'
  const _cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: texts.pasteCancel, className: 'cg-sheet-cancel' })
  const _applyButton = Object.assign(document.createElement('button'), { type: 'submit', textContent: texts.pasteOk, className: 'cg-sheet-apply' })
  _foot.append(_cancel, _applyButton)
  _form.appendChild(_foot)
  _dialog.appendChild(_form)
  let _done = false
  const _close = () => {
    if (_done) return
    _done = true
    windows?.delete(_close)
    _dialog.close()
    _dialog.remove()
    onClose()
  }
  windows?.add(_close)
  _cancel.addEventListener('click', _close)
  _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _close() })
  _form.addEventListener('submit', (event) => {
    event.preventDefault()
    _close()
    onOk()
  })
  document.body.appendChild(_dialog)
  _dialog.showModal()
  _applyButton.focus()
  return _dialog
}
