import { closeOnBackdrop } from '../view/popup.js'
import { addSheetGrip } from '../view/SheetGrip.js'
import { ADDED_TYPES, COLUMN_TITLE_LIMIT, type AddedColumnType } from './addedColumns.js'

export interface ColumnFormOptions {
  /** 창 제목 */
  heading: string
  /** 처음 값. 없으면 새 컬럼 (종류도 고른다) */
  title?: string
  /** 쓸 수 없는 이름 (이미 있는 컬럼) */
  used: readonly string[]
  /** 새 컬럼이 들어갈 자리의 목록과 처음 값 */
  places?: { start: string; list: { value: string; text: string }[] }
  texts: { name: string; type: string; place: string; types: Record<AddedColumnType, string>; empty: string; used: string; ok: string; cancel: string }
}

export interface ColumnFormAnswer {
  title: string
  type: AddedColumnType
  /** places에서 고른 값 */
  place: string
}

/** 컬럼 이름과 종류, 자리를 묻는 창. 취소하면 null */
export function openColumnForm({ heading, title, used, places, texts }: ColumnFormOptions, windows?: Set<() => void>): Promise<ColumnFormAnswer | null> {
  return new Promise((resolve) => {
    const _dialog = document.createElement('dialog')
    _dialog.className = 'cg-sheet cg-confirm cg-column-form'
    _dialog.setAttribute('aria-label', heading)
    const _form = document.createElement('form')
    _form.method = 'dialog'
    _form.noValidate = true
    const _heading = Object.assign(document.createElement('p'), { className: 'cg-column-form-title', textContent: heading })
    const _field = (label: string, control: HTMLElement) => {
      const _label = document.createElement('label')
      _label.className = 'cg-sheet-field'
      _label.append(Object.assign(document.createElement('span'), { textContent: label }), control)
      return _label
    }
    const _name = Object.assign(document.createElement('input'), { type: 'text', value: title ?? '', maxLength: COLUMN_TITLE_LIMIT, autocomplete: 'off' })
    const _type = document.createElement('select')
    _type.append(...ADDED_TYPES.map((type) => new Option(texts.types[type], type)))
    const _place = document.createElement('select')
    _place.append(...(places?.list ?? []).map(({ value, text }) => new Option(text, value)))
    _place.value = places?.start ?? ''
    const _error = Object.assign(document.createElement('p'), { className: 'cg-column-form-error', hidden: true })
    _error.setAttribute('role', 'alert')
    const _foot = document.createElement('div')
    _foot.className = 'cg-sheet-foot'
    const _cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: texts.cancel, className: 'cg-sheet-cancel' })
    _foot.append(_cancel, Object.assign(document.createElement('button'), { type: 'submit', textContent: texts.ok, className: 'cg-sheet-apply' }))
    _form.append(_heading, _field(texts.name, _name), ...(title === undefined ? [_field(texts.type, _type)] : []), ...(places ? [_field(texts.place, _place)] : []), _error, _foot)
    _dialog.appendChild(_form)

    let _done = false
    const _close = (answer: ColumnFormAnswer | null) => {
      if (_done) return
      _done = true
      windows?.delete(_dismiss)
      _dialog.close()
      _dialog.remove()
      resolve(answer)
    }
    const _dismiss = () => _close(null)
    const _tell = (message: string) => {
      _error.textContent = message
      _error.hidden = !message
      _name.setAttribute('aria-invalid', String(!!message))
    }
    windows?.add(_dismiss)
    addSheetGrip(_dialog, _dismiss)
    _cancel.addEventListener('click', _dismiss)
    _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _dismiss() })
    _name.addEventListener('input', () => _tell(''))
    _form.addEventListener('submit', (event) => {
      event.preventDefault()
      const _title = _name.value.trim()
      _tell(!_title ? texts.empty : used.includes(_title) ? texts.used : '')
      if (_error.hidden) _close({ title: _title, type: _type.value as AddedColumnType, place: _place.value })
      else _name.focus()
    })
    closeOnBackdrop(_dialog, _dismiss)
    document.body.appendChild(_dialog)
    _dialog.showModal()
    _name.focus()
    _name.select()
  })
}
