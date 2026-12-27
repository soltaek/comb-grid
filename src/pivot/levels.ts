/**
 * CombGrid 피벗의 단계 보기 `comb-grid/pivot/levels`. (시험 단계: 옵션이 바뀔 수 있음)
 *
 *   import { PivotLevels } from 'comb-grid/pivot/levels'
 *   const grid = new CombGrid(el, { rowKey: 'key', rows: [], columns: [], sortMode: 'client' })
 *   const levels = new PivotLevels(barEl, { grid, rows: sales, pivot: { rows: ['large', 'medium', 'small'], values: ['amount'] } })
 *
 * - 단계 단추(대 | 중 | 소): 누르면 그 단계까지 한 번에 펼치거나 접는다. 단추는 pivot.rows의 수만큼 생긴다.
 * - 분류 이름을 누르면 그 아래만 보인다. 위에 지금 위치(전체 › 대 › 중)가 나오고, 누르면 그 자리로 돌아간다.
 * - 들어가면 그 안의 자료로 다시 집계한다: 합계와 비율(%)도 보이는 것 안에서 센다.
 * - 숫자를 누르면 onNumber로 그 숫자의 조건을 준다. 들어간 단계의 조건까지 들어 있다.
 */
import type { CombGrid } from '../CombGrid.js'
import type { AnyRow, CombGridOptions } from '../core/types.js'
import { currentLocale, onLocaleChange } from '../i18n/index.js'
import { pivot, pivotCell, pivotGroup, type PivotCell, type PivotCondition, type PivotOptions, type PivotRow } from './index.js'

export interface PivotLevelsOptions<R = AnyRow> {
  /** 피벗을 보일 그리드. 행과 컬럼은 PivotLevels가 넣는다 */
  grid: CombGrid<any>
  /** 원본 행 */
  rows: readonly R[]
  /** pivot()에 주는 옵션 */
  pivot: PivotOptions<R>
  /** 숫자 칸을 누름 */
  onNumber?: (cell: PivotCell<R>) => void
  /** 만든 옵션을 그리드에 넣는 방법 (기본 grid.setOptions). 그리드 옵션을 따로 들고 있는 화면에서 쓴다 */
  apply?: (options: Partial<CombGridOptions<any>>) => void
}

const TEXTS: Record<string, { all: string; levels: string; path: string }> = {
  ko: { all: '전체', levels: '단계', path: '위치' },
  en: { all: 'All', levels: 'Level', path: 'Location' },
  zh: { all: '全部', levels: '层级', path: '位置' },
}

/** 들어간 단계 하나 */
interface Step<R> {
  condition: PivotCondition
  match: (row: R) => boolean
}

export class PivotLevels<R = AnyRow> {
  readonly element = document.createElement('div')
  private options: PivotLevelsOptions<R>
  private readonly stepsEl = document.createElement('div')
  private readonly pathEl = document.createElement('nav')
  private path: Step<R>[] = []
  private shown: PivotRow[] = []
  /** 새로 만든 행이 그리드에 들어가면 펼칠 단계 */
  private wanted: number | undefined
  private readonly stops: (() => void)[]

  constructor(host: HTMLElement, options: PivotLevelsOptions<R>) {
    this.options = options
    this.element.className = 'cg-levels'
    this.stepsEl.className = 'cg-levels-steps'
    this.stepsEl.setAttribute('role', 'group')
    this.pathEl.className = 'cg-levels-path'
    this.element.append(this.stepsEl, this.pathEl)
    this.element.addEventListener('click', (event) => this.onPress(event))
    host.append(this.element)
    this.build()
    this.stops = [
      options.grid.on('cellClick', ({ row, column }) => this.onCell(row as PivotRow, column.key)),
      options.grid.on('render', () => {
        this.expandShown()
        this.markLevel()
      }),
      onLocaleChange(() => this.build(this.level ?? undefined)),
    ]
  }

  /** 지금 펼친 단계 (0 = 맨 위). 행마다 다르게 펼쳤으면 null */
  get level(): number | null {
    return this.names.length > 1 ? this.options.grid.getExpandedLevel() : 0
  }

  /** 들어간 단계의 조건 (바깥 → 안쪽). 전체를 보고 있으면 빈 배열 */
  get conditions(): PivotCondition[] {
    return this.path.map((step) => step.condition)
  }

  /** 그 단계까지 펼친다 (0 = 지금 보이는 맨 위 단계만) */
  showLevel(level: number): void {
    this.wanted = level
    this.expandShown()
    this.note(`단계 ${level + 1}/${this.names.length}`)
  }

  /** 들어간 단계를 이만큼만 남기고 돌아간다 (0 = 전체) */
  goTo(depth: number): void {
    if (depth < 0 || depth >= this.path.length) return
    this.path = this.path.slice(0, depth)
    this.build(0)
    this.note(`돌아가기 깊이 ${depth}`)
  }

  /** 원본이나 모양을 바꾼다. 펼친 단계는 유지하고, 들어간 자리는 행 항목이 그대로일 때만 유지한다 */
  update(next: { rows?: readonly R[]; pivot?: PivotOptions<R> }): void {
    const _before = this.fieldKeys().join('\n')
    const _level = this.wanted ?? this.level
    const _isDeepest = _level === this.names.length - 1
    this.options = { ...this.options, ...next }
    if (this.fieldKeys().join('\n') !== _before) this.path = []
    const _last = this.names.length - 1
    this.build(_level === null ? undefined : _isDeepest ? _last : Math.min(_level, _last))
  }

  /** 단추 줄을 지우고 그리드와의 연결을 푼다. 그리드는 그대로 둔다 */
  destroy(): void {
    for (const stop of this.stops.splice(0)) stop()
    this.element.remove()
  }

  private fieldKeys(): string[] {
    return this.options.pivot.rows.map((f) => (typeof f === 'string' ? f : f.key))
  }

  /** 지금 보이는 단계의 이름 */
  private get names(): string[] {
    return this.options.pivot.rows.slice(this.path.length).map((f) => (typeof f === 'string' ? f : f.title ?? f.key))
  }

  private note(text: string): void {
    this.options.grid.note('피벗', text)
  }

  /** 들어간 자리의 자료로 피벗을 다시 만들어 그리드에 넣는다 */
  private build(level?: number): void {
    const { grid: _grid, rows: _rows, pivot: _pivot } = this.options
    const _inside = this.path.length ? _rows.filter((row) => this.path.every((step) => step.match(row))) : _rows
    const _result = pivot(_inside, { ..._pivot, rows: _pivot.rows.slice(this.path.length) })
    const [_label, ..._numbers] = _result.columns
    this.shown = _result.rows
    this.drawBar()
    const _options = { ..._result, columns: [{ ..._label, cellClassName: 'cg-pivot-drill' }, ..._numbers] }
    this.wanted = level
    if (this.options.apply) this.options.apply(_options)
    else _grid.setOptions(_options)
    this.expandShown()
    this.markLevel()
  }

  /** 정한 단계까지 펼친다. apply로 넣는 화면은 늦게 그리므로 새 행이 그리드에 들어간 뒤에 한다 */
  private expandShown(): void {
    const { grid: _grid } = this.options
    const _level = this.wanted
    if (_level === undefined) return
    if (this.shown.length && !this.shown.includes(_grid.getRows()[0])) return
    this.wanted = undefined
    _grid.expandToLevel(_level)
  }

  private drawBar(): void {
    const _texts = TEXTS[currentLocale().slice(0, 2)] ?? TEXTS.en
    const button = (className: string, text: string, index: number) => {
      const _button = document.createElement('button')
      _button.type = 'button'
      _button.className = className
      _button.textContent = text
      _button.dataset.index = String(index)
      return _button
    }
    this.stepsEl.setAttribute('aria-label', _texts.levels)
    this.stepsEl.hidden = this.names.length < 2
    this.stepsEl.replaceChildren(...this.names.map((name, i) => button('cg-levels-step', name, i)))
    this.pathEl.setAttribute('aria-label', _texts.path)
    this.pathEl.hidden = !this.path.length
    this.pathEl.replaceChildren(...[_texts.all, ...this.path.map((step) => step.condition.text)].map((text, i) => button('cg-levels-crumb', text, i)))
    this.pathEl.lastElementChild!.setAttribute('aria-current', 'true')
  }

  private markLevel(): void {
    const _level = this.level
    for (const [i, button] of [...this.stepsEl.children].entries()) button.setAttribute('aria-pressed', String(i === _level))
  }

  private onPress(event: MouseEvent): void {
    const _button = (event.target as Element).closest<HTMLElement>('button[data-index]')
    if (!_button) return
    const _index = Number(_button.dataset.index)
    if (_button.parentElement === this.stepsEl) this.showLevel(_index)
    else if (_index < this.path.length) {
      this.goTo(_index)
      // 누른 단추가 다시 그려져 사라지므로 포커스를 지금 위치로 옮긴다
      const _next = this.pathEl.hidden ? this.stepsEl.firstElementChild : this.pathEl.lastElementChild
      ;(_next as HTMLElement | null)?.focus()
    }
  }

  private onCell(row: PivotRow, columnKey: string): void {
    if (!this.shown.includes(row)) return
    if (columnKey === 'label') {
      if (row.path.length < this.names.length) this.enter(row)
      return
    }
    const _cell = pivotCell<R>(this.shown, row, columnKey)
    if (!_cell || !this.options.onNumber) return
    const _path = this.path
    this.options.onNumber({
      ..._cell,
      conditions: [...this.conditions, ..._cell.conditions],
      match: (source) => _path.every((step) => step.match(source)) && _cell.match(source),
    })
  }

  /** 그 분류 안으로 들어간다. 두 단계 아래를 눌렀으면 사이의 단계도 위치에 남는다 */
  private enter(row: PivotRow): void {
    const _chain: PivotRow[] = []
    for (let _at: PivotRow | undefined = row; _at; _at = this.shown.find((r) => r.key === _at!.parent)) _chain.unshift(_at)
    this.path = [...this.path, ..._chain.map((r): Step<R> => {
      const { conditions: _conditions, match: _match } = pivotGroup<R>(this.shown, r)!
      return { condition: _conditions[_conditions.length - 1], match: _match }
    })]
    this.build(0)
    this.note(`들어가기 깊이 ${this.path.length}, ${this.shown.length}행`)
  }
}
