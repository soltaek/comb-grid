/**
 * 표 위에 뜨는 것들의 공통 부분: 작은 목록(필터 목록·머리글 메뉴)을 붙이고 놓기, 창의 바깥 누름으로 닫기.
 */

/**
 * 떠 있는 것을 붙일 곳: 표가 사이트의 창 안에 있으면 그 창, 아니면 문서.
 * 열린 <dialog>는 맨 위 층이고 바깥을 막으므로, 문서에 붙이면 창 뒤에 가려지고 눌리지도 않는다
 */
export function popupLayer(anchor: Element | null | undefined): HTMLElement {
  const _window = anchor?.closest<HTMLElement>('dialog[open], [popover], [role="dialog"], [aria-modal="true"]')
  if (_window) return _window
  const _full = document.fullscreenElement as HTMLElement | null | undefined
  return _full && _full !== document.documentElement && _full.contains(anchor ?? null) ? _full : document.body
}

/** 붙이고 맨 위 층에 띄운다: 사이트 창의 z-index가 더 높거나 창이 넘친 것을 잘라도 다 보인다 (없는 브라우저는 z-index로) */
export function showPopup(popup: HTMLElement, anchor: Element): void {
  popupLayer(anchor).appendChild(popup)
  if (typeof popup.showPopover !== 'function') return
  popup.setAttribute('popover', 'manual')
  popup.showPopover()
}

/** 단추 아래에 놓는다 (align = 단추의 어느 끝에 맞출지). 화면 밖으로 나가면 안으로, 아래가 모자라면 단추 위로 */
export function placePopup(popup: HTMLElement, anchor: { getBoundingClientRect(): Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> }, align: 'left' | 'right'): void {
  const _rect = anchor.getBoundingClientRect()
  const _width = popup.offsetWidth
  const _height = popup.offsetHeight
  let _left = align === 'left' ? _rect.left : _rect.right - _width
  let _top = _rect.bottom + 4
  if (_left + _width > window.innerWidth - 4) _left = window.innerWidth - 4 - _width
  if (_left < 4) _left = 4
  if (_top + _height > window.innerHeight - 4) _top = Math.max(4, _rect.top - 4 - _height)
  // left·top의 기준은 붙인 곳마다 다르다: 0에 놓고 잰 자리만큼 뺀다
  popup.style.left = '0px'
  popup.style.top = '0px'
  const _origin = popup.getBoundingClientRect()
  popup.style.left = `${_left - _origin.left}px`
  popup.style.top = `${_top - _origin.top}px`
}

/** 창의 바깥(배경)을 누르면 닫는다. 안에서 누른 채 밖에서 놓은 것(글자를 끌어 고르기)은 바깥 누름이 아니다 */
export function closeOnBackdrop(dialog: HTMLDialogElement, close: () => void): void {
  let _isInside = false
  dialog.addEventListener('pointerdown', (event) => { _isInside = event.target !== dialog }, true)
  dialog.addEventListener('pointerup', (event) => { if (event.target !== dialog) _isInside = true }, true)
  dialog.addEventListener('click', (event) => { if (event.target === dialog && !_isInside) close() })
}
