/**
 * 오른쪽 고정: 컬럼 순서는 그대로 두고, 가로로 스크롤해서 화면 밖으로 나가려는 쪽 끝에 붙인다.
 * 붙이는 일은 position: sticky가 하고, 여기서는 붙을 자리(left·right)와 지금 어느 쪽에 붙었는지를 정한다.
 */

/** 이보다 좁은 표에서는 붙이지 않는다 px: 붙은 컬럼이 자리를 다 차지한다 */
const MIN_WIDTH = 640

export interface PinLayout {
  /** 오른쪽 고정할 컬럼 자리 (보이는 순서, 오름차순. 왼쪽에 고정한 컬럼은 뺀 것) */
  indexes: number[]
  /** 컬럼마다 폭 */
  widths: number[]
  /** 행 번호 칸의 폭, 행 번호 + 왼쪽에 고정한 컬럼의 폭 */
  lead: number
  start: number
  /** 스크롤 칸 말고 남아야 하는 폭 */
  room: number
  heads: HTMLTableCellElement[]
  groupHeads: HTMLTableCellElement[]
  /** 컬럼 하나의 칸 모두 (머리글·필터 줄·본문·합계 줄) */
  cellsOf(index: number): HTMLElement[]
}

type Side = '' | 'left' | 'right'

interface Pin {
  index: number
  width: number
  /** 스크롤하지 않았을 때의 자리 */
  place: number
  left: number
  right: number
  look: string
}

const LOOKS = ['cg-stuck', 'cg-stuck-left', 'cg-stuck-right']

export class ColumnPins {
  private pins: Pin[] = []
  private last: PinLayout | null = null

  constructor(private scroll: HTMLElement, private tableOf: () => HTMLTableElement) {}

  /** 지금 붙일 수 있는 컬럼이 있는지 */
  get isOn(): boolean {
    return this.pins.length > 0
  }

  /** 오른쪽에 붙은 컬럼들의 폭 */
  get width(): number {
    return this.pins.reduce((sum, pin) => sum + pin.width, 0)
  }

  /** 표를 그렸거나 폭이 바뀌었을 때: 붙을 자리를 다시 정한다 */
  layout(next: PinLayout | null): void {
    const _wasOn = this.isOn
    const _total = next ? next.indexes.reduce((sum, i) => sum + next.widths[i], 0) : 0
    const _view = next ? this.scroll.clientWidth : 0
    this.last = next
    this.pins = !next || !next.indexes.length || _view < MIN_WIDTH || next.start + _total + next.room > _view ? [] : next.indexes.map((index) => ({
      index,
      width: next.widths[index],
      place: next.lead + next.widths.slice(0, index).reduce((a, b) => a + b, 0),
      left: next.start + next.indexes.filter((i) => i < index).reduce((sum, i) => sum + next.widths[i], 0),
      right: next.indexes.filter((i) => i > index).reduce((sum, i) => sum + next.widths[i], 0),
      look: '',
    }))
    if (!this.isOn && !_wasOn) return
    const _cells = new Set<HTMLElement>()
    for (const _pin of this.pins) {
      for (const _cell of next!.cellsOf(_pin.index)) {
        _cells.add(_cell)
        _cell.classList.remove(...LOOKS)
        _cell.classList.add('cg-pinned')
        _cell.style.left = `${_pin.left}px`
        _cell.style.right = `${_pin.right}px`
      }
    }
    for (const _cell of [...this.tableOf().querySelectorAll<HTMLElement>('.cg-pinned')]) {
      if (_cells.has(_cell)) continue
      _cell.classList.remove('cg-pinned', ...LOOKS)
      if (!_cell.classList.contains('cg-frozen')) _cell.style.left = ''
      _cell.style.right = ''
    }
    this.tableOf().querySelectorAll('.cg-pin-group').forEach((node) => node.remove())
    this.sync()
  }

  /** 가로로 스크롤했을 때: 붙은 쪽이 바뀐 컬럼만 선과 그림자를 바꾼다 */
  sync(): void {
    if (!this.isOn || !this.last) return
    const _offset = this.scroll.scrollLeft
    const _view = this.scroll.clientWidth
    const _sides = this.pins.map((pin): Side => {
      const _now = pin.place - _offset
      return _now < pin.left - 1 ? 'left' : _now + pin.width > _view - pin.right + 1 ? 'right' : ''
    })
    this.pins.forEach((pin, i) => {
      const _side = _sides[i]
      // 선은 붙은 덩어리의 스크롤 쪽 끝에만
      const _isEdge = _side === 'left' ? _sides[i + 1] !== 'left' : _side === 'right' && _sides[i - 1] !== 'right'
      const _look = !_side ? '' : _isEdge ? `cg-stuck cg-stuck-${_side}` : 'cg-stuck'
      if (_look === pin.look) return
      pin.look = _look
      for (const _cell of this.last!.cellsOf(pin.index)) {
        _cell.classList.remove(...LOOKS)
        if (_look) _cell.classList.add(..._look.split(' '))
      }
      this.nameGroup(pin, !!_side, _isEdge ? _side : '')
    })
  }

  /** 묶음 머리글은 여러 컬럼에 걸쳐 있어 붙일 수 없다: 붙은 컬럼 위에 그 컬럼의 묶음 이름을 따로 보인다 */
  private nameGroup(pin: Pin, on: boolean, edge: Side): void {
    const _head = this.last!.heads[pin.index]
    _head.querySelectorAll(':scope > .cg-pin-group').forEach((node) => node.remove())
    if (!on) return
    const _base = _head.getBoundingClientRect()
    // 묶음이 없는 컬럼은 제목 칸이 모든 줄을 차지하므로 여기 걸리지 않는다
    for (const _group of this.last!.groupHeads) {
      if (Number(_group.dataset.first) > pin.index || Number(_group.dataset.last) < pin.index) continue
      const _rect = _group.getBoundingClientRect()
      const _name = document.createElement('span')
      _name.className = `cg-pin-group${edge ? ` cg-stuck-${edge}` : ''}`
      _name.setAttribute('aria-hidden', 'true')
      _name.textContent = _group.textContent
      _name.style.top = `${_rect.top - _base.top - _head.clientTop}px`
      _name.style.height = `${_rect.height}px`
      _name.style.width = `${_base.width}px`
      _head.appendChild(_name)
    }
  }
}
