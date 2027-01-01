/**
 * 본문이 세로로 얼마나 지나갔는지 읽고 옮긴다.
 * 표 안에서 스크롤하면 표 상자를, 페이지 전체를 스크롤하면 바깥(스크롤하는 상자나 창)을 움직인다.
 * 어느 쪽이든 top은 같은 뜻이다: 머리글 바로 아래에 보이는 본문의 자리 px (0 = 첫 줄)
 */
export class RowScroll {
  /** 세로로 넘친 것을 자르거나 스크롤하는 바깥 상자 (가까운 것부터) */
  private boxes: HTMLElement[] = []

  /** bodyLine = 페이지 전체를 스크롤할 때 본문이 보이기 시작하는 화면 높이 (붙어 있는 머리글의 아래) */
  constructor(private readonly scroll: HTMLElement, private readonly table: HTMLTableElement, private readonly bodyLine: () => number) {}

  get isInner(): boolean {
    return this.scroll.classList.contains('cg-scroll-y')
  }

  /** 바깥 상자를 다시 찾는다 (그릴 때마다: 놓인 자리나 모양이 바뀔 수 있다) */
  refresh(): void {
    this.boxes = []
    if (this.isInner) return
    const { body, documentElement: _root } = document
    // body의 overflow는 html에 정한 것이 없으면 창의 것이 된다
    const _isBodyBox = getComputedStyle(_root).overflowY !== 'visible'
    for (let _box = this.scroll.parentElement; _box && _box !== _root; _box = _box.parentElement) {
      if (_box === body && !_isBodyBox) continue
      if (getComputedStyle(_box).overflowY !== 'visible') this.boxes.push(_box)
    }
  }

  get top(): number {
    return this.isInner ? this.scroll.scrollTop : Math.max(0, this.passed())
  }

  set top(value: number) {
    if (this.isInner) { this.scroll.scrollTop = value; return }
    const _passed = this.passed()
    if (value <= 0 && _passed <= 0) return // 표의 처음이 이미 보인다
    this.moveBy(value - _passed)
  }

  /**
   * 페이지 전체를 스크롤하는 표에서 표의 처음이 머리글부터 보이게 올린다. 첫 줄이 지나갔을 때만.
   * headLine = 머리글이 놓일 화면 높이, lead = 머리글 위에 같이 보일 띠의 높이.
   * 스크롤하는 상자 안이면 상자의 위쪽 끝 아래에 놓는다 (그 위는 상자에 잘려 보이지 않는다)
   */
  showStart(headLine: number, lead = 0): void {
    if (this.isInner) return
    const _boxTop = Math.max(-Infinity, ...this.scrollers().map((box) => box.getBoundingClientRect().top + box.clientTop))
    const _tableTop = this.table.getBoundingClientRect().top
    if (_tableTop + (this.table.tHead?.offsetHeight ?? 0) >= Math.max(this.bodyLine(), _boxTop)) return
    this.moveBy(_tableTop - Math.max(headLine, _boxTop + lead))
  }

  /** 바깥 상자를 안쪽부터 움직여 표를 rest px만큼 위로 보낸다 (음수면 아래로) */
  private moveBy(rest: number): void {
    let _rest = rest
    for (const _box of [...this.scrollers(), document.scrollingElement ?? document.documentElement]) {
      if (Math.abs(_rest) < 0.5) return
      const _before = _box.scrollTop
      // 페이지에 부드러운 스크롤을 켜 두었어도 바로 옮긴다
      if (_box.scrollTo) _box.scrollTo({ top: _before + _rest, behavior: 'instant' })
      else _box.scrollTop = _before + _rest
      _rest -= _box.scrollTop - _before
    }
  }

  /** 보이는 높이 px (머리글 포함) */
  get height(): number {
    if (this.isInner) return this.scroll.clientHeight
    const _bottom = this.scrollers().reduce((min, box) => Math.min(min, box.getBoundingClientRect().top + box.clientTop + box.clientHeight), window.innerHeight)
    return Math.max(0, _bottom - this.bodyLine() + (this.table.tHead?.offsetHeight ?? 0))
  }

  /** 보이는 곳의 위와 아래 (화면 좌표, 머리글 포함) */
  get view(): { top: number; bottom: number } {
    const _top = this.isInner ? this.scroll.getBoundingClientRect().top : Math.max(this.table.getBoundingClientRect().top, this.bodyLine() - (this.table.tHead?.offsetHeight ?? 0))
    return { top: _top, bottom: _top + this.height }
  }

  /** 스크롤을 만드는 전체 높이 px */
  get total(): number {
    return this.isInner ? this.scroll.scrollHeight : this.table.offsetHeight
  }

  /** 끝까지 내렸을 때의 top */
  get end(): number {
    if (this.isInner) return this.scroll.scrollHeight - this.scroll.clientHeight
    const _box = this.scroller
    return this.top + Math.max(0, _box.scrollHeight - _box.clientHeight - _box.scrollTop)
  }

  /** 스크롤바를 가진 상자 (창이면 문서) */
  get scroller(): Element {
    return this.isInner ? this.scroll : this.scrollers()[0] ?? document.scrollingElement ?? document.documentElement
  }

  get isInView(): boolean {
    if (this.isInner) return true
    const { top: _top, bottom: _bottom } = this.table.getBoundingClientRect()
    return _top < this.bodyLine() - (this.table.tHead?.offsetHeight ?? 0) + this.height && _bottom > this.bodyLine()
  }

  /** 지나간 본문 px. 표가 아직 아래에 있으면 음수 */
  private passed(): number {
    return this.bodyLine() - this.table.getBoundingClientRect().top - (this.table.tHead?.offsetHeight ?? 0)
  }

  /** 지금 넘쳐서 스크롤되는 바깥 상자 */
  private scrollers(): HTMLElement[] {
    return this.boxes.filter((box) => box.scrollHeight > box.clientHeight + 1)
  }
}
