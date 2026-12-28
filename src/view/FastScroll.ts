/**
 * 큰 표에서 세로 스크롤바를 멀리 끌 때: 끄는 동안은 몇 번째 행인지만 보이고, 멈추면 그 자리를 그린다.
 * 그린 행은 가던 방향으로 미끄러져 들어온다 (한순간에 바뀌면 옮겨 온 것을 알아채기 어렵다).
 */

/** 이만큼 멈춰 있으면 그린다 ms */
const SETTLE = 100
/** 마지막으로 움직인 뒤 말풍선이 남아 있는 시간 ms */
const TIP_STAY = 900
const GLIDE_MIN = 100
const GLIDE_MAX = 300
const THUMB_MIN = 36

export interface FastScrollTarget {
  /** 스크롤바를 가진 상자: 표 상자, 페이지 전체를 스크롤하면 바깥 상자나 문서 */
  scroller(): Element
  /** 보이는 높이 px */
  height(): number
  /** 표가 화면에 보이는지 (페이지 전체를 스크롤하면 표를 지나칠 수 있다) */
  isInView(): boolean
  /** 지금 보이는 줄이 하나도 그려져 있지 않은지 */
  isFar(): boolean
  /** 말풍선 글자 */
  label(): string
  /** 지금 자리를 그린다. 돌려주는 값 = 전에 그린 자리에서 몇 줄 옮겨 왔는지 (위로 가면 음수) */
  draw(): number
  /** 보이는 자리의 위(-1)나 아래(1)에 더 그려 둔 높이 px */
  spare(side: 1 | -1): number
  body(): HTMLElement | null
  /** 본문 안에 있지만 미끄러질 때도 제자리에 있을 칸 (고정한 행) */
  fixed(): HTMLElement[]
  /** 그 칸을 이미 내려 둔 px */
  fixedShift(): number
  /** 스크롤바를 잡았다 */
  hold(): void
  /** 스크롤바를 놓았다 */
  release(): void
}

/** 미끄러지는 시간 ms: 멀리 왔을수록 길게. 50줄까지 0.1초, 5만 줄부터 0.3초 */
export function glideTime(lines: number): number {
  const _far = Math.log10(Math.max(1, Math.abs(lines) / 50)) / 3
  return Math.round(GLIDE_MIN + (GLIDE_MAX - GLIDE_MIN) * Math.min(1, _far))
}

/** 스크롤바를 뺀 안쪽의 위와 오른쪽 끝 (화면 좌표). 문서는 스크롤하면 자리가 바뀌므로 창으로 센다 */
function boxOf(box: Element): { top: number; right: number } {
  if (box === document.documentElement || box === document.scrollingElement) return { top: 0, right: box.clientWidth }
  const { top: _top, left: _left } = box.getBoundingClientRect()
  return { top: _top + box.clientTop, right: _left + box.clientLeft + box.clientWidth }
}

export class FastScroll {
  private isPressed = false
  private timer = 0
  private tipTimer = 0
  private glide: Animation | null = null
  /** 본문이 밀린 만큼 고정한 칸을 되돌리는 움직임 */
  private stays: Animation[] = []
  private readonly tip: HTMLDivElement

  constructor(private readonly scroll: HTMLElement, private readonly target: FastScrollTarget) {
    this.tip = document.createElement('div')
    this.tip.className = 'cg-scroll-tip'
    this.tip.setAttribute('aria-hidden', 'true')
    this.tip.hidden = true
    window.addEventListener('pointerdown', this.onPress, true)
  }

  /** 스크롤바를 잡고 있는지 */
  get isHeld(): boolean {
    return this.isPressed
  }

  get el(): HTMLElement {
    return this.tip
  }

  /** 스크롤했을 때. true면 멈출 때까지 그리지 않는다 */
  handle(): boolean {
    if (!this.isPressed) return false
    if (this.target.isInView()) this.showTip()
    window.clearTimeout(this.timer)
    if (!this.target.isFar()) return false
    this.stopGlide()
    this.timer = window.setTimeout(this.settle, SETTLE)
    return true
  }

  destroy(): void {
    this.isPressed = false
    this.unlisten()
    window.clearTimeout(this.timer)
    window.clearTimeout(this.tipTimer)
    this.stopGlide()
    window.removeEventListener('pointerdown', this.onPress, true)
  }

  /** 세로 스크롤바를 눌렀는지. 스크롤바를 누르면 스크롤 칸 자신이 이벤트를 받는다 (창의 스크롤바는 html) */
  private readonly onPress = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return
    const _box = this.target.scroller()
    if (event.target !== _box || event.clientX < boxOf(_box).right) return
    this.isPressed = true
    this.target.hold()
    window.addEventListener('pointerup', this.release, true)
    window.addEventListener('pointermove', this.onMove, true)
    window.addEventListener('wheel', this.release, { capture: true, passive: true })
    window.addEventListener('keydown', this.release, true)
  }

  /** 스크롤바에서 뗀 것을 알려 주지 않는 브라우저: 단추를 누르지 않고 움직이면 뗀 것이다 */
  private readonly onMove = (event: PointerEvent): void => {
    if (!event.buttons) this.release()
  }

  /** 잡고 있던 것을 끝낸다. 아직 안 그린 자리가 있으면 바로 그린다 */
  readonly release = (): void => {
    if (!this.isPressed) return
    this.isPressed = false
    this.unlisten()
    window.clearTimeout(this.timer)
    this.settle()
    this.target.release()
  }

  private unlisten(): void {
    window.removeEventListener('pointerup', this.release, true)
    window.removeEventListener('pointermove', this.onMove, true)
    window.removeEventListener('wheel', this.release, true)
    window.removeEventListener('keydown', this.release, true)
  }

  private readonly settle = (): void => {
    if (!this.target.isFar()) return
    const _lines = this.target.draw()
    if (_lines) this.slide(_lines)
  }

  /** 위아래로 더 그려 둔 만큼만 밀어 두었다가 제자리로: 미끄러지는 동안에도 빈 곳이 없다. moved = 옮겨 온 px (그보다 많이 밀지 않는다) */
  slide(lines: number, moved = Infinity): void {
    const _body = this.target.body()
    if (!_body?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const _side = lines > 0 ? -1 : 1
    const _shift = Math.floor(Math.min(this.target.spare(_side), this.target.height() * 0.9, moved))
    if (_shift < 1) return
    this.stopGlide()
    // 밀린 본문이 표 밖으로 나온 만큼 전체 높이가 늘면, 스크롤바를 잡고 있는 브라우저가 스크롤 자리를 다시 옮긴다
    this.scroll.classList.add('cg-gliding')
    const _timing = { duration: glideTime(lines), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }
    const _from = (shift: number, rest = 0) => [{ transform: `translateY(${rest + shift}px)` }, { transform: rest ? `translateY(${rest}px)` : 'translateY(0)' }]
    const _rest = this.target.fixedShift()
    this.glide = _body.animate(_from(-_side * _shift), _timing)
    this.stays = this.target.fixed().map((cell) => cell.animate(_from(_side * _shift, _rest), _timing))
    this.glide.onfinish = () => this.stopGlide()
  }

  private stopGlide(): void {
    this.glide?.cancel()
    this.glide = null
    for (const _stay of this.stays.splice(0)) _stay.cancel()
    this.scroll.classList.remove('cg-gliding')
  }

  /** 스크롤바 손잡이 옆에 */
  private showTip(): void {
    const { scroll, tip } = this
    const _box = this.target.scroller()
    const _isInner = _box === scroll
    // 표 안 스크롤바는 머리글과 합계 줄 사이에만 있다
    const _head = _isInner ? parseFloat(scroll.style.getPropertyValue('--cg-head-height')) || 0 : 0
    const _foot = _isInner ? parseFloat(scroll.style.getPropertyValue('--cg-foot-height')) || 0 : 0
    const _track = _box.clientHeight - _head - _foot
    const _thumb = Math.max(THUMB_MIN, _track * _box.clientHeight / _box.scrollHeight)
    const _ratio = _box.scrollTop / Math.max(1, _box.scrollHeight - _box.clientHeight)
    tip.textContent = this.target.label()
    tip.hidden = false
    const _view = boxOf(_box)
    const _wrap = (tip.offsetParent ?? scroll).getBoundingClientRect()
    tip.style.top = `${Math.round(_view.top - _wrap.top + _head + _thumb / 2 + _ratio * (_track - _thumb))}px`
    tip.style.left = `${Math.round(_view.right - _wrap.left - 8)}px`
    window.clearTimeout(this.tipTimer)
    this.tipTimer = window.setTimeout(() => { tip.hidden = true }, TIP_STAY)
  }
}
