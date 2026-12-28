import type { CombGrid } from '../CombGrid.js'
import { isImageColumn } from '../core/images.js'
import type { AnyRow, CellAddress, CombGridColumn } from '../core/types.js'
import { innerOf, type Inner } from './inner.js'
import type { EditModeTexts } from './texts.js'

/** 늘렸을 때 보이는 줄 수 */
const OPEN_LINES = 4

/**
 * 표 위의 긴 입력창 (엑셀의 수식 입력줄 자리). 고른 셀의 값을 보이고, 여기서 고치면 셀에도 바로 보인다.
 * 셀 편집창에서 치는 것도 여기에 바로 비친다. 수식은 받지 않는다
 */
export class EditLine<R = AnyRow> {
  readonly el = document.createElement('div')
  private readonly name = document.createElement('span')
  private readonly input = document.createElement('textarea')
  private readonly toggle = document.createElement('button')
  private readonly inner: Inner<R>
  private readonly offs: (() => void)[] = []
  /** 여기서 고치는 중인 셀. start = 이 값 그대로면 고치지 않은 것 */
  private session: { cell: CellAddress; isText: boolean; start: string } | null = null
  /** 셀 위에 겹쳐 보이는 지금 글자 */
  private readonly preview = document.createElement('div')

  constructor(private readonly grid: CombGrid<R>, host: HTMLElement, private readonly texts: () => EditModeTexts) {
    this.inner = innerOf(grid)
    this.el.className = 'cg-edit-line'
    this.el.hidden = true
    this.name.className = 'cg-edit-line-name'
    this.input.className = 'cg-edit-line-input'
    this.input.rows = 1
    this.input.spellcheck = false
    this.input.readOnly = true
    this.toggle.type = 'button'
    this.toggle.className = 'cg-edit-line-toggle'
    this.toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
    // 늘리고 줄여도 입력하던 자리에 그대로 있게
    this.toggle.addEventListener('mousedown', (event) => event.preventDefault())
    this.toggle.addEventListener('click', () => this.setOpen(!this.isOpen))
    this.el.append(this.name, this.input, this.toggle)
    this.preview.className = 'cg-edit-preview'
    this.preview.setAttribute('aria-hidden', 'true')
    this.input.addEventListener('focus', () => this.begin())
    this.input.addEventListener('input', () => this.paint())
    this.input.addEventListener('keydown', (event) => this.handleKey(event))
    this.input.addEventListener('blur', () => { if (document.hasFocus()) this.commit() })
    const _onType = (event: Event) => {
      const _target = event.target as HTMLElement
      if (!this.el.hidden && _target.classList?.contains('cg-editor')) this.sync()
    }
    host.addEventListener('input', _onType)
    this.offs.push(
      () => host.removeEventListener('input', _onType),
      grid.on('render', () => this.sync()),
      grid.on('activeCellChange', () => this.sync()),
      grid.on('cellEditStart', () => this.sync()),
      grid.on('cellEditEnd', () => this.sync()),
    )
  }

  destroy(): void {
    for (const _off of this.offs) _off()
    this.preview.remove()
  }

  /** 켜고 끈다. 끄면 고치던 것을 확정한다 */
  show(isOn: boolean): void {
    if (this.el.hidden === !isOn) return
    this.commit()
    this.el.hidden = !isOn
  }

  /** 여기서 고치던 값을 셀에 넣는다 */
  commit(): void {
    const _session = this.session
    if (!_session) return
    this.session = null
    this.preview.remove()
    if (this.input.value !== _session.start) this.grid.setCellText(_session.cell, this.input.value)
    this.sync()
  }

  private get isOpen(): boolean {
    return this.input.rows > 1
  }

  private setOpen(isOpen: boolean): void {
    this.input.rows = isOpen ? OPEN_LINES : 1
    this.drawToggle()
  }

  private drawToggle(): void {
    const _label = this.isOpen ? this.texts().lineClose : this.texts().lineOpen
    this.toggle.setAttribute('aria-expanded', String(this.isOpen))
    this.toggle.setAttribute('aria-label', _label)
    this.toggle.title = _label
  }

  /** 지금 보일 셀의 행과 컬럼 */
  private target(): { cell: CellAddress; row: R; column: CombGridColumn<R> } | null {
    const _cell = this.inner.view.openEditor()?.cell ?? this.inner.activeCell
    if (!_cell) return null
    const _column = this.inner.options.columns.find((c) => c.key === _cell.colKey)
    const _row = (this.inner.options.rows ?? []).find((r) => this.inner.rowKeyOf(r) === _cell.rowKey)
    return _column && _row !== undefined ? { cell: _cell, row: _row, column: _column } : null
  }

  /** 고른 셀에 맞춘다. 여기서 고치는 중이면 셀 위의 글자만 다시 붙인다 (표를 다시 그리면 떨어지므로) */
  private sync(): void {
    if (this.el.hidden || this.inner.isDestroyed) return
    if (this.session) { this.paint(); return }
    this.drawToggle()
    const _target = this.target()
    const _texts = this.texts()
    if (!_target) {
      this.fill('', '', true)
      return
    }
    const { cell: _cell, row: _row, column: _column } = _target
    const _number = this.inner.view.cellElement(_cell)?.parentElement?.querySelector(':scope > .cg-num')?.textContent
    const _name = _number ? _texts.lineName.replace('{row}', _number).replace('{name}', () => _column.title) : _column.title
    const _editor = this.inner.view.openEditor()?.el
    // 목록, 체크박스, 이미지는 셀에서만 고른다. 여기서는 값만 보인다
    const _isPicked = _column.editor === 'select' || _column.editor === 'checkbox' || isImageColumn(_column)
    const _canType = !_isPicked && this.inner.canEdit(_row, _column)
    const _value = _editor instanceof HTMLSelectElement ? _editor.selectedOptions[0]?.text ?? '' : _editor?.value ?? (_canType ? this.inner.textOf(_row, _column) : this.inner.copyTextOf(_row, _column))
    if (_canType && (_column.editor ?? 'text') === 'text' && _column.maxLength !== undefined && !_column.setValue) this.input.maxLength = _column.maxLength
    else this.input.removeAttribute('maxlength')
    this.fill(_name, _value, !_canType)
  }

  private fill(name: string, value: string, isReadOnly: boolean): void {
    if (this.name.textContent !== name) {
      this.name.textContent = name
      this.name.title = name
    }
    this.input.setAttribute('aria-label', `${this.texts().lineLabel}${name ? `: ${name}` : ''}`)
    // 같은 값이면 두어 눌러 놓은 커서 자리가 남게 한다
    if (this.input.value !== value) this.input.value = value
    this.input.readOnly = isReadOnly
  }

  private begin(): void {
    if (this.session || this.input.readOnly) return
    const _target = this.target()
    if (!_target) return
    this.session = { cell: { ..._target.cell }, isText: (_target.column.editor ?? 'text') === 'text', start: this.input.value }
    this.paint()
  }

  /** 셀 위에 지금 글자를 겹친다 */
  private paint(): void {
    if (!this.session) return
    const _td = this.inner.view.cellElement(this.session.cell)
    if (!_td) { this.preview.remove(); return }
    this.preview.textContent = this.input.value
    if (this.preview.parentElement !== _td) _td.appendChild(this.preview)
  }

  private handleKey(event: KeyboardEvent): void {
    event.stopPropagation() // 표의 단축키로 이어지지 않게
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (this.session) this.input.value = this.session.start
      this.finish(0, 0)
    } else if (event.key === 'Tab') {
      event.preventDefault()
      this.finish(0, event.shiftKey ? -1 : 1)
    } else if (event.key === 'Enter' && event.altKey) {
      event.preventDefault()
      if (this.session?.isText) this.breakLine()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      // Enter 뒤에 갈 곳은 셀 편집창과 같다 (보기 설정)
      const _way = this.inner.view.lastRender?.state.display.enterMove ?? 'down'
      const _step = event.shiftKey ? -1 : 1
      this.finish(_way === 'down' ? _step : 0, _way === 'right' ? _step : 0)
    }
  }

  private breakLine(): void {
    this.input.setRangeText('\n', this.input.selectionStart, this.input.selectionEnd, 'end')
    if (!this.isOpen) this.setOpen(true)
    this.paint()
  }

  /** 확정하고 옆 셀로. 옮길 셀을 먼저 정한다: 확정하면 다시 정렬되어 자리가 바뀔 수 있다 */
  private finish(rowStep: number, colStep: number): void {
    if (this.session && (rowStep || colStep)) this.inner.view.moveActive(rowStep, colStep)
    this.commit()
    this.inner.view.focusActive()
  }
}
