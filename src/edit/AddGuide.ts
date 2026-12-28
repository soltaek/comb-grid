/** 들어갈 자리: 이름표의 글과, 표에 그을 선 (자리가 지금 그려져 있지 않으면 null) */
export interface AddPlace {
  text: string
  /** 이 요소의 아래(행)나 오른쪽(머리글)에 들어간다 */
  after: Element | null
}

/**
 * [행 추가] [컬럼 추가]에 마우스를 올리거나 키보드로 옮기면 들어갈 자리를 표에 선으로, 버튼 아래에 글로 보인다.
 * 손가락으로 누를 때는 나오지 않는다 (올려 두는 동작이 없다)
 */
export class AddGuide {
  private readonly line = document.createElement('div')
  private readonly tip = document.createElement('div')
  private shown: { button: HTMLElement; find: () => AddPlace; isColumn: boolean } | null = null

  /** panel = 편집 줄 (표의 바깥 상자 안에 있다) */
  constructor(private readonly panel: HTMLElement) {
    this.line.className = 'cg-add-line'
    this.tip.className = 'cg-add-tip'
    for (const _el of [this.line, this.tip]) _el.setAttribute('aria-hidden', 'true')
  }

  bind(button: HTMLElement, find: () => AddPlace, isColumn: boolean): void {
    const _show = () => {
      if (button.getAttribute('aria-disabled') === 'true') return
      if (!this.shown) window.addEventListener('scroll', this.draw, true)
      this.shown = { button, find, isColumn }
      this.draw()
    }
    const _hide = () => { if (this.shown?.button === button) this.hide() }
    button.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') _show() })
    button.addEventListener('pointerleave', () => { if (document.activeElement !== button || !button.matches(':focus-visible')) _hide() })
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) _show() })
    button.addEventListener('blur', _hide)
  }

  hide(): void {
    window.removeEventListener('scroll', this.draw, true)
    this.shown?.button.removeAttribute('aria-description')
    this.shown = null
    this.line.remove()
    this.tip.remove()
  }

  /** 지금 자리로 다시 그린다 (표를 다시 그리거나 스크롤한 뒤에도) */
  readonly draw = (): void => {
    const _wrap = this.panel.parentElement
    if (!this.shown) return
    const { button: _button, find: _find, isColumn: _isColumn } = this.shown
    if (!_wrap || this.panel.hidden || _button.hidden || _button.getAttribute('aria-disabled') === 'true') { this.hide(); return }
    const { text: _text, after: _after } = _find()
    const _base = _wrap.getBoundingClientRect()
    _button.setAttribute('aria-description', _text)
    this.tip.textContent = _text
    const _at = _button.getBoundingClientRect()
    this.tip.style.top = `${_at.bottom - _base.top + 5}px`
    this.tip.style.right = `${Math.max(0, _base.right - _at.right)}px`
    _wrap.append(this.tip)
    const _place = _after && this.measure(_wrap, _after, _isColumn)
    if (!_place) { this.line.remove(); return }
    this.line.classList.toggle('cg-add-column', _isColumn)
    Object.assign(this.line.style, { left: `${_place.left - _base.left}px`, top: `${_place.top - _base.top}px`, width: _isColumn ? '' : `${_place.length}px`, height: _isColumn ? `${_place.length}px` : '' })
    _wrap.append(this.line)
  }

  /** 선의 자리 (화면 좌표). 스크롤로 가려진 자리면 null */
  private measure(wrap: HTMLElement, after: Element, isColumn: boolean): { left: number; top: number; length: number } | null {
    const _box = wrap.querySelector('.cg-scroll')?.getBoundingClientRect()
    const _table = wrap.querySelector('.cg-table')
    if (!_box || !_table) return null
    const _bounds = _table.getBoundingClientRect()
    const _at = after.getBoundingClientRect()
    const _right = Math.min(_box.right, _bounds.right)
    const _bottom = Math.min(_box.bottom, _bounds.bottom, window.innerHeight)
    if (isColumn) {
      // 고정한 컬럼 밑에 들어가 있으면 긋지 않는다
      const _seen = document.elementFromPoint?.(_at.right - 3, _at.top + _at.height / 2)?.closest('th')
      if (_at.right > _right + 1 || _at.right <= _box.left || (_seen && _seen !== after)) return null
      return { left: _at.right - 1, top: _at.top, length: _bottom - _at.top }
    }
    const _head = [...wrap.querySelectorAll('.cg-table > thead th')].reduce((bottom, th) => Math.max(bottom, th.getBoundingClientRect().bottom), _box.top)
    const _foot = wrap.querySelector('.cg-table > tfoot td')?.getBoundingClientRect().top ?? _bottom
    if (_at.bottom < _head - 1 || _at.bottom > Math.min(_bottom, _foot) + 1) return null
    return { left: _box.left, top: _at.bottom - 1, length: _right - _box.left }
  }
}

/** 새로 들어온 칸을 잠깐 칠한다 */
export function flashCells(cells: Iterable<Element>): void {
  for (const _cell of cells) _cell.animate?.([{ backgroundColor: 'var(--cg-go-bg, #ffe9a8)' }, { backgroundColor: 'var(--cg-go-bg, #ffe9a8)', offset: 0.5 }, {}], { duration: 1400 })
}
