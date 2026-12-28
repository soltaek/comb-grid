/** 조합이 끝난 뒤 입력기가 같은 키를 다시 보내는지 기다리는 시간 */
const AFTER_COMPOSE = 40
/** 이만큼 기다려도 조합이 끝나지 않으면 끝낸다 */
const FORCE_COMPOSE = 100

/** Alt+Enter인지. 한글을 조합하는 중에는 key가 Process로 오므로 code도 본다 */
export const isAltEnter = (event: KeyboardEvent): boolean => event.altKey && (event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter')

/**
 * 입력칸 하나의 줄바꿈. 한글을 조합하는 중이면 그 글자를 마무리한 뒤에 바꾼다: 조합 중에 값을 고치면 글자가 겹치거나 빠진다.
 * 입력기에 따라 조합이 끝난 뒤 Alt+Enter가 한 번 더 오기도 하므로 한 번만 바꾼다
 */
export class LineBreaker {
  private isComposing = false
  private isWaiting = false
  private timer = 0

  /** hold = 안에서 포커스를 잃어도 입력을 끝내지 않는다 */
  constructor(private readonly el: HTMLElement, private readonly hold: (run: () => void) => void, private readonly breakLine: () => void) {
    el.addEventListener('compositionstart', () => { this.isComposing = true })
    el.addEventListener('compositionend', () => {
      this.isComposing = false
      if (this.isWaiting) this.wait(AFTER_COMPOSE)
    })
  }

  press(): void {
    if (this.isComposing) {
      if (this.isWaiting) return
      this.isWaiting = true
      this.wait(FORCE_COMPOSE)
      return
    }
    window.clearTimeout(this.timer)
    this.isWaiting = false
    this.breakLine()
  }

  private wait(time: number): void {
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      // 포커스를 옮기면 입력기가 조합하던 글자를 넣는다
      if (this.isComposing) this.hold(() => { this.el.blur(); this.el.focus() })
      this.isComposing = false
      this.press()
    }, time)
  }
}
