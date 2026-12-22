/**
 * 아래에서 올라오는 창(cg-sheet)의 손잡이.
 * 휴대폰 바닥 창의 기본 모양 그대로: 손잡이를 끌면 창이 손가락을 따라 내려오고, 충분히(창 높이 1/4 또는 120px) 내리거나
 * 빠르게 튕기면 닫히고, 아니면 제자리로 돌아간다. 마우스로도 된다. 손잡이는 화면 읽기에서 빼고(닫기는 단추·Esc로)
 */
export function addSheetGrip(dialog: HTMLDialogElement, close: () => void): void {
  const _grip = document.createElement('div')
  _grip.className = 'cg-sheet-grip'
  _grip.setAttribute('aria-hidden', 'true')
  dialog.prepend(_grip)
  let _pointer = -1
  let _startY = 0
  let _startTime = 0
  let _distance = 0
  const _settle = (closing: boolean) => {
    _pointer = -1
    if (closing) {
      dialog.style.transition = 'transform 0.18s ease-in'
      dialog.style.transform = `translateY(${dialog.offsetHeight}px)`
      window.setTimeout(close, 170)
      return
    }
    dialog.style.transition = 'transform 0.18s ease-out'
    dialog.style.transform = ''
  }
  _grip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    _pointer = event.pointerId
    _startY = event.clientY
    _startTime = performance.now()
    _distance = 0
    dialog.style.transition = 'none'
    _grip.setPointerCapture(event.pointerId)
    event.preventDefault()
  })
  _grip.addEventListener('pointermove', (event) => {
    if (event.pointerId !== _pointer) return
    _distance = Math.max(0, event.clientY - _startY)
    dialog.style.transform = _distance ? `translateY(${_distance}px)` : ''
  })
  _grip.addEventListener('pointerup', (event) => {
    if (event.pointerId !== _pointer) return
    const _speed = _distance / Math.max(1, performance.now() - _startTime) // px/ms
    _settle(_distance > Math.min(120, dialog.offsetHeight / 4) || (_distance > 30 && _speed > 0.6))
  })
  _grip.addEventListener('pointercancel', (event) => {
    if (event.pointerId === _pointer) _settle(false)
  })
}
