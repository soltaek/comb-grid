/** 이만큼 움직여야 끌기로 본다 (그전에는 누르기) */
const DRAG_START = 5

/**
 * 여러 줄로 놓인 단추([data-sort])를 끌어서 순서를 바꾼다. 컬럼 목록의 끌기와 같게 잡은 단추가 떠서 포인터를 따라오고 이웃이 자리를 비킨다.
 * 잡은 단추는 문서에서 떼지 않고 이웃만 옮긴다: 누른 요소를 떼면 손가락 끌기가 끊긴다. ←→ 키로도 한 칸씩 옮긴다
 */
export function sortChips(box: HTMLElement, changed: (order: string[]) => void, cancelled: () => void): void {
  const _chips = () => [...box.querySelectorAll<HTMLElement>(':scope > [data-sort]')]
  const _order = () => _chips().map((x) => x.dataset.sort!)

  /** 잡은 단추가 to번째가 되게 이웃을 옮긴다 */
  const _put = (el: HTMLElement, to: number) => {
    const _all = _chips()
    const _from = _all.indexOf(el)
    if (to < _from) el.after(..._all.slice(to, _from))
    else if (to > _from) el.before(..._all.slice(_from + 1, to + 1))
  }

  box.addEventListener('pointerdown', (event) => {
    const _el = (event.target as Element).closest<HTMLElement>('[data-sort]')
    if (event.button !== 0 || !_el || !box.contains(_el)) return
    const _before = _order()
    const [_left, _top] = [_el.offsetLeft, _el.offsetTop]
    let _isDragging = false
    const _move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return
      const [_dx, _dy] = [e.clientX - event.clientX, e.clientY - event.clientY]
      if (!_isDragging) {
        if (Math.hypot(_dx, _dy) < DRAG_START) return
        _isDragging = true
        _el.classList.add('cg-dragging')
      }
      e.preventDefault()
      // 글 읽는 순서로 포인터보다 앞에 있는 이웃의 수가 새 자리
      _put(_el, _chips().filter((x) => {
        if (x === _el) return false
        const r = x.getBoundingClientRect()
        return r.bottom < e.clientY || (r.top <= e.clientY && r.left + r.width / 2 < e.clientX)
      }).length)
      _el.style.transform = `translate(${_left + _dx - _el.offsetLeft}px, ${_top + _dy - _el.offsetTop}px)`
    }
    const _end = (isDrop: boolean) => {
      window.removeEventListener('pointermove', _move, true)
      window.removeEventListener('pointerup', _up, true)
      window.removeEventListener('pointercancel', _cancel, true)
      window.removeEventListener('keydown', _key, true)
      if (!_isDragging) return
      _el.classList.remove('cg-dragging')
      _el.style.transform = ''
      // 놓으며 나는 click이 단추를 켜고 끄지 않게
      const _stop = (e: Event) => { e.preventDefault(); e.stopPropagation() }
      window.addEventListener('click', _stop, true)
      window.setTimeout(() => {
        window.removeEventListener('click', _stop, true)
        if (!box.isConnected) return
        const _after = _order()
        if (isDrop && _after.join() !== _before.join()) changed(_after)
        else cancelled()
      })
    }
    const _up = (e: PointerEvent) => { if (e.pointerId === event.pointerId) _end(true) }
    const _cancel = (e: PointerEvent) => { if (e.pointerId === event.pointerId) _end(false) }
    const _key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !_isDragging) return
      e.preventDefault() // 창은 닫지 않는다
      e.stopPropagation()
      _end(false)
    }
    window.addEventListener('pointermove', _move, true)
    window.addEventListener('pointerup', _up, true)
    window.addEventListener('pointercancel', _cancel, true)
    window.addEventListener('keydown', _key, true)
  })

  box.addEventListener('keydown', (event) => {
    const _el = (event.target as Element).closest<HTMLElement>('[data-sort]')
    if (!_el || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    const _all = _chips()
    const _to = _all.indexOf(_el) + (event.key === 'ArrowLeft' ? -1 : 1)
    if (_to < 0 || _to >= _all.length) return
    _put(_el, _to)
    changed(_order())
  })
}
