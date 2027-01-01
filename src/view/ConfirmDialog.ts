import { addSheetGrip } from './SheetGrip.js'
import { closeOnBackdrop } from './popup.js'
/**
 * 단추 확인 대화창 (브라우저 confirm 대신): 그리드 편집창(cg-sheet)과 같은 모양, 휴대폰에서는 아래에서 올라온다.
 * Esc·[취소] = 아니오, [확인]·Enter = 예. 확인 단추에 포커스(브라우저 confirm과 같게).
 * focus: 'cancel' = [취소]에 포커스. 되돌릴 수 없는 일이라 Enter 한 번으로 실행되면 안 될 때
 * windows = 열려 있는 동안 취소로 닫는 함수를 넣어 둘 곳
 */
export function openConfirm(text: string, options: { ok: string; cancel: string; danger?: boolean; focus?: 'ok' | 'cancel' }, windows?: Set<() => void>): Promise<boolean> {
  return new Promise((resolve) => {
    const _dialog = document.createElement('dialog')
    _dialog.className = 'cg-sheet cg-confirm'
    _dialog.setAttribute('aria-label', text)
    const _form = document.createElement('form')
    _form.method = 'dialog'
    const _message = Object.assign(document.createElement('p'), { className: 'cg-confirm-text', textContent: text })
    const _foot = document.createElement('div')
    _foot.className = 'cg-sheet-foot'
    const _cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: options.cancel, className: 'cg-sheet-cancel' })
    const _ok = Object.assign(document.createElement('button'), { type: 'submit', textContent: options.ok, className: options.danger ? 'cg-sheet-apply cg-danger' : 'cg-sheet-apply' })
    _foot.append(_cancel, _ok)
    _form.append(_message, _foot)
    _dialog.appendChild(_form)
    let _done = false
    const _close = (answer: boolean) => {
      if (_done) return
      _done = true
      windows?.delete(_dismiss)
      _dialog.close()
      _dialog.remove()
      resolve(answer)
    }
    const _dismiss = () => _close(false)
    windows?.add(_dismiss)
    addSheetGrip(_dialog, _dismiss)
    _cancel.addEventListener('click', _dismiss)
    _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _dismiss() })
    _form.addEventListener('submit', (event) => { event.preventDefault(); _close(true) })
    // 바깥(배경)을 누르면 아니오
    closeOnBackdrop(_dialog, _dismiss)
    document.body.appendChild(_dialog)
    _dialog.showModal()
    ;(options.focus === 'cancel' ? _cancel : _ok).focus()
  })
}

/**
 * 여러 갈래 묻기: 단추를 고르면 그 value, 취소·Esc·바깥 누름이면 null.
 * 예) 자식이 있는 행 지우기 — [이 행만] [함께 지우기] [취소]. 마지막 단추에 포커스
 */
export function openChoice(text: string, choices: { value: string; text: string; danger?: boolean; primary?: boolean }[], cancel: string, windows?: Set<() => void>): Promise<string | null> {
  return new Promise((resolve) => {
    const _dialog = document.createElement('dialog')
    _dialog.className = 'cg-sheet cg-confirm'
    _dialog.setAttribute('aria-label', text)
    const _form = document.createElement('form')
    _form.method = 'dialog'
    const _message = Object.assign(document.createElement('p'), { className: 'cg-confirm-text', textContent: text })
    const _foot = document.createElement('div')
    _foot.className = 'cg-sheet-foot'
    let _done = false
    const _close = (answer: string | null) => {
      if (_done) return
      _done = true
      windows?.delete(_dismiss)
      _dialog.close()
      _dialog.remove()
      resolve(answer)
    }
    const _dismiss = () => _close(null)
    windows?.add(_dismiss)
    const _cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: cancel, className: 'cg-sheet-cancel' })
    _cancel.addEventListener('click', _dismiss)
    const _buttons = choices.map((choice) => {
      const _button = Object.assign(document.createElement('button'), { type: 'button', textContent: choice.text, className: choice.danger ? 'cg-sheet-apply cg-danger' : choice.primary ? 'cg-sheet-apply' : 'cg-sheet-cancel' })
      _button.addEventListener('click', () => _close(choice.value))
      return _button
    })
    _foot.append(_cancel, ..._buttons)
    _form.append(_message, _foot)
    _form.addEventListener('submit', (event) => event.preventDefault())
    _dialog.appendChild(_form)
    addSheetGrip(_dialog, _dismiss)
    _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _dismiss() })
    closeOnBackdrop(_dialog, _dismiss)
    document.body.appendChild(_dialog)
    _dialog.showModal()
    _buttons[_buttons.length - 1]?.focus()
  })
}
