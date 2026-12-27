/**
 * 가상 스크롤의 줄 높이. 그려서 잰 줄은 잰 높이로, 아직 안 그린 줄은 짐작한 높이(base)로 자리를 계산한다.
 * 줄마다 높이가 달라도 자리 → 줄, 줄 → 자리를 빨리 찾게 누적 합(펜윅 트리)에는 base와의 차이만 담는다
 */
export class LineHeights {
  /** 줄 수 */
  count = 0
  /** 안 그린 줄의 높이 px */
  base = 33
  /** 잰 높이 (0 = 아직 안 잼) */
  private measured = new Float64Array(0)
  private tree = new Float64Array(1)

  /** 모두 안 잰 것으로 */
  reset(count: number, base = this.base): void {
    this.count = count
    this.base = base
    this.measured = new Float64Array(count)
    this.tree = new Float64Array(count + 1)
  }

  isMeasured(line: number): boolean {
    return this.measured[line] > 0
  }

  heightOf(line: number): number {
    return this.measured[line] || this.base
  }

  /** 잰 높이를 넣는다 */
  set(line: number, height: number): void {
    const _change = height - this.heightOf(line)
    this.measured[line] = height
    if (_change) for (let i = line + 1; i <= this.count; i += i & -i) this.tree[i] += _change
  }

  /** 줄이 시작하는 자리 px (줄 수를 넣으면 전체 높이) */
  offsetOf(line: number): number {
    let _sum = line * this.base
    for (let i = line; i > 0; i -= i & -i) _sum += this.tree[i]
    return _sum
  }

  /** 그 자리에 있는 줄 (밖이면 처음이나 마지막 줄) */
  lineAt(offset: number): number {
    let _line = 0
    let _left = offset
    for (let step = 1 << Math.max(0, 31 - Math.clz32(this.count)); step > 0; step >>= 1) {
      const _next = _line + step
      if (_next > this.count) continue
      const _height = step * this.base + this.tree[_next]
      if (_height <= _left) { _line = _next; _left -= _height }
    }
    return Math.max(0, Math.min(this.count - 1, _line))
  }
}
