/**
 * CombGrid 피벗 진입점 `comb-grid/pivot` — 행 목록을 행·열로 묶어 집계한 표로 바꾼다. (시험 단계: 옵션이 바뀔 수 있음)
 *
 *   import { pivot } from 'comb-grid/pivot'
 *   new CombGrid(el, { ...pivot(sales, { rows: ['region', 'store'], columns: ['year', 'quarter'], values: ['amount'] }) })
 *   grid.setOptions(pivot(sales, { rows: ['store'], columns: ['year'], values: ['amount'] }))   // 모양 바꾸기
 *
 * - 그리드 옵션(rows·columns·tree·summaryRows …)을 만들어 줄 뿐이라 정렬·고정·엑셀 저장·보기 설정은 그대로 쓴다.
 * - 본체(src/의 나머지)는 이 폴더를 import하지 않는다. 쓰는 화면만 불러온다.
 * - 소계·합계는 아래 줄을 다시 더하지 않고 원본 행으로 계산한다 (평균·개수·최대가 맞게).
 * - 서버가 미리 집계한 행을 주어도 된다. 합·최소·최대는 그대로 맞고, 평균·개수는 원본 행이 있어야 맞는다.
 * - 단계 단추(대 | 중 | 소)와 분류 이름을 눌러 들어가기는 `comb-grid/pivot/levels`.
 * - 숫자를 누르면 원본 보기: `pressable: true` + onCellClick에서 `pivotCell(rows, row, column.key)`가 그 칸의 조건을 알려 준다. 목록은 쓰는 화면이 보인다.
 *   목록 그리드의 필터로 보이려면 `pivotFilters(cell, rows, columns)`가 조건을 컬럼 필터로 바꿔 준다.
 */
import { currentLocale, formatNumber } from '../i18n/index.js'
import { decimalPlaces, isBlank } from '../core/edit.js'
import { filterKindOf, filterRows, filterTextOf, normalizeDateText, type GridFilters } from '../core/filter.js'
import { defaultCompare } from '../core/sort.js'
import { roundTo, toNumber } from '../core/summary.js'
import type { AnyRow, CombGridColumn, CombGridOptions, SummaryKind } from '../core/types.js'

/** 날짜에서 묶을 단위 */
export type PivotDateUnit = 'year' | 'quarter' | 'month'

/** 행·열로 묶을 항목 */
export interface PivotField<R = AnyRow> {
  /** 원본 행의 필드 이름 */
  key: string
  /** 화면에 보일 이름 (기본 key) */
  title?: string
  /** 묶을 값 (기본 row[key]. 예: 날짜에서 연도만) */
  value?: (row: R) => unknown
  /** 묶은 값 → 보일 글자 (기본: 글자 그대로) */
  text?: (value: unknown) => string
  /** 묶은 값의 순서 (기본: 숫자는 크기, 글자는 자연 정렬, 빈 값은 뒤) */
  compare?: (a: unknown, b: unknown) => number
  /**
   * 큰 것부터 이만큼만 따로 보이고 나머지는 "기타" 한 줄(columns면 한 열)로 묶는다 (같은 부모 안에서).
   * 크기는 첫 번째 값 항목의 합계로 본다. 나머지가 하나뿐이면 묶지 않는다
   */
  top?: number
  /** 원본 컬럼의 키와 날짜 단위 (pivotDate가 채운다. pivotFilters가 어느 컬럼을 거를지 안다) */
  column?: string
  unit?: PivotDateUnit
}

/** 집계할 항목 */
export interface PivotValue<R = AnyRow> {
  key: string
  /** 머리글 (기본 key) */
  title?: string
  /** 계산 방법 (기본 sum) */
  summary?: SummaryKind
  /** 계산에 쓸 값 (기본 row[key]) */
  value?: (row: R) => unknown
  /**
   * 숫자 대신 비율(%)로: total = 총합계에서, column = 그 열의 합계에서, row = 그 줄의 합계에서 차지하는 비율. 합계·개수만 된다.
   * 행의 값은 12.3처럼 숫자라 정렬·엑셀 계산이 되고, 화면에만 %를 붙인다
   */
  percent?: 'total' | 'column' | 'row'
  /** 보일 소수 자릿수 최대 (기본: 비율은 1, 평균은 2, 나머지는 제한 없음) */
  decimals?: number
  /** 칸 너비 px */
  width?: number
}

export interface PivotTexts {
  /** 오른쪽 합계 열 */
  total: string
  /** 맨 아래 합계 줄 */
  grandTotal: string
  /** 묶을 값이 비어 있을 때 */
  blank: string
  /** top에서 밀린 나머지. 뒤에 묶은 개수가 붙는다 */
  others: string
}

export interface PivotOptions<R = AnyRow> {
  /** 세로로 묶을 항목 (바깥 → 안쪽). 두 개 이상이면 바깥 항목이 소계 줄이 되고 접고 펼 수 있다 */
  rows: (string | PivotField<R>)[]
  /** 가로로 펼칠 항목 (바깥 → 안쪽) */
  columns?: (string | PivotField<R>)[]
  /** 집계할 항목 */
  values: (string | PivotValue<R>)[]
  /** 오른쪽 합계 열 (기본 true, columns가 있을 때만) */
  rowTotal?: boolean
  /** 맨 아래 합계 줄 (기본 true) */
  grandTotal?: boolean
  /** 처음에 펼칠지 (기본 true) */
  expanded?: boolean
  /** 가로로 펼칠 값의 최대 수 (기본 60). 넘으면 뒤쪽 열을 그리지 않는다. 합계에는 들어간다 */
  maxColumns?: number
  /** 숫자 칸이 누를 수 있어 보이게 (기본 false). 누름은 그리드의 onCellClick으로 받는다 */
  pressable?: boolean
  texts?: Partial<PivotTexts>
}

/** "기타" 줄의 묶은 값: 따로 보인 값(except)을 뺀 나머지 전부 */
export class PivotOthers {
  constructor(readonly except: unknown[], readonly count: number) {}
}

/** 피벗 표의 행 하나. 그 밖의 필드는 열 키 → 집계 값 */
export interface PivotRow {
  key: string
  parent: string | null
  label: string
  /** 묶은 원래 값 (바깥 → 안쪽). "기타" 줄은 PivotOthers. 원본 행을 다시 찾을 때는 pivotCell을 쓴다 */
  path: unknown[]
  [column: string]: unknown
}

/** 칸 하나를 만든 조건 하나: 항목 = 값, 또는 except가 있으면 그 값들이 아닌 것 */
export interface PivotCondition {
  key: string
  title: string
  /** 묶은 원래 값 ("기타"면 undefined) */
  value: unknown
  /** 화면에 보인 글자 */
  text: string
  except?: unknown[]
  /** 날짜를 단위로 묶은 항목이면 원본 컬럼의 키와 단위 */
  column?: string
  unit?: PivotDateUnit
}

/** 행 하나가 어느 원본을 묶은 것인지 */
export interface PivotGroup<R = AnyRow> {
  /** 행 항목 → 열 항목 순서. 소계·합계 열이면 그만큼 적다 */
  conditions: PivotCondition[]
  /** 여기에 들어간 원본 행인지. 원본을 브라우저가 가지고 있으면 data.filter(cell.match) */
  match: (row: R) => boolean
}

/** 숫자 칸 하나가 어느 원본에서 나왔는지 */
export interface PivotCell<R = AnyRow> extends PivotGroup<R> {
  /** 집계한 항목의 키 */
  valueKey: string
}

/** 만든 결과 요약 (확인·디버그용) */
export interface PivotInfo {
  sourceRows: number
  rows: number
  columns: number
  /** maxColumns를 넘어 그리지 않은 열 묶음 수 */
  hiddenColumns: number
  /** top에 밀려 "기타"로 묶은 값의 수 */
  others: number
  elapsed: number
}

export type PivotResult = Required<Pick<CombGridOptions<PivotRow>, 'rowKey' | 'rows' | 'columns' | 'summaryRows' | 'defaultFreeze' | 'rowClassName' | 'isLast'>> & Pick<CombGridOptions<PivotRow>, 'tree'>

const TEXTS: Record<string, PivotTexts> = {
  ko: { total: '합계', grandTotal: '총합계', blank: '(빈 값)', others: '기타' },
  en: { total: 'Total', grandTotal: 'Grand total', blank: '(blank)', others: 'Others' },
  zh: { total: '合计', grandTotal: '总计', blank: '(空)', others: '其他' },
}

const LABEL = 'label'
/** 합계 열의 경로. 값에 든 '*'는 바꿔 쓰므로 겹치지 않는다 */
const TOTAL = '*'
const INFO = Symbol.for('comb-grid.pivot')
/** 행 목록에 붙이는, 칸·행 → 조건 찾기 (pivotCell, pivotGroup) */
const FIND = Symbol.for('comb-grid.pivot.cell')
interface Finder<R> {
  cell(row: PivotRow, columnKey: string): PivotCell<R> | undefined
  group(row: PivotRow): PivotGroup<R>
}
const finderOf = <R>(rows: readonly unknown[] | undefined) => (rows as { [FIND]?: Finder<R> } | undefined)?.[FIND]

/** 묶은 값 → 키 조각. 같은 글자면 같은 묶음, 빈 값은 '%', "기타"는 '%*' (값에 든 %와 *는 바꿔 쓰므로 겹치지 않는다) */
const OTHERS = '%*'
const keyPart = (value: unknown) => (value instanceof PivotOthers ? OTHERS : isBlank(value) ? '%' : plainText(value).replace(/[%/*]/g, (c) => '%' + c.charCodeAt(0).toString(16)))

function plainText(value: unknown): string {
  if (!(value instanceof Date)) return String(value)
  const _two = (n: number) => String(n).padStart(2, '0')
  return `${value.getFullYear()}-${_two(value.getMonth() + 1)}-${_two(value.getDate())}`
}

/** 한 칸의 집계. 종류와 상관없이 같이 모은다 */
class Cell {
  private count = 0
  private numbers = 0
  private sum = 0
  private places = 0
  /** 숫자의 최소·최대 */
  private low = Infinity
  private high = -Infinity
  /** 글자(날짜 등)의 최소·최대. 숫자가 하나도 없을 때만 쓴다 */
  private first: string | null = null
  private last: string | null = null

  add(raw: unknown, number: number | null, places: number): void {
    if (isBlank(raw)) return
    this.count++
    if (number !== null) {
      this.numbers++
      this.sum += number
      if (places > this.places) this.places = places
      this.low = Math.min(this.low, number)
      this.high = Math.max(this.high, number)
      return
    }
    const _text = plainText(raw)
    this.addTexts(_text, _text)
  }

  private addTexts(first: string | null, last: string | null): void {
    if (first !== null && (this.first === null || defaultCompare(first, this.first) < 0)) this.first = first
    if (last !== null && (this.last === null || defaultCompare(last, this.last) > 0)) this.last = last
  }

  merge(other: Cell): void {
    this.count += other.count
    this.numbers += other.numbers
    this.sum += other.sum
    this.places = Math.max(this.places, other.places)
    this.low = Math.min(this.low, other.low)
    this.high = Math.max(this.high, other.high)
    this.addTexts(other.first, other.last)
  }

  result(kind: SummaryKind): unknown {
    if (kind === 'count') return this.count
    if (kind === 'min') return this.numbers ? this.low : this.first
    if (kind === 'max') return this.numbers ? this.high : this.last
    if (!this.numbers) return null
    const _sum = roundTo(this.sum, this.places)
    return kind === 'avg' ? _sum / this.numbers : _sum
  }
}

/** 행 묶음 또는 열 묶음 하나 */
interface Group {
  key: string
  value: unknown
  children: Map<string, Group>
  /** 행 묶음에서만: 열 경로 → 값 항목 순서대로의 집계 */
  cells: Map<string, Cell[]>
}

const newGroup = (key: string, value: unknown): Group => ({ key, value, children: new Map(), cells: new Map() })

function childOf(group: Group, value: unknown): Group {
  const _part = keyPart(value)
  let _child = group.children.get(_part)
  if (!_child) group.children.set(_part, (_child = newGroup(group.key ? `${group.key}/${_part}` : _part, value)))
  return _child
}

/** 자식 묶음을 값 순서로. "기타"는 맨 뒤 */
const sorted = <R>(group: Group, field: PivotField<R>) => [...group.children.values()].sort((a, b) => {
  const _last = Number(a.value instanceof PivotOthers) - Number(b.value instanceof PivotOthers)
  return _last || (field.compare ?? defaultCompare)(a.value, b.value)
})

/** from의 집계와 자식을 into에 더한다 */
function mergeGroup(into: Group, from: Group): void {
  for (const [path, cells] of from.cells) {
    const _mine = into.cells.get(path)
    if (_mine) cells.forEach((cell, i) => _mine[i].merge(cell))
    else into.cells.set(path, cells.map((cell) => { const _copy = new Cell(); _copy.merge(cell); return _copy }))
  }
  for (const child of from.children.values()) mergeGroup(childOf(into, child.value), child)
}

/** top을 넘는 자식 묶음을 "기타" 하나로 (안쪽 단계까지). 묶은 값의 수를 돌려준다 */
function groupOthers<R>(group: Group, fields: PivotField<R>[], level: number, kind: SummaryKind): number {
  if (level === fields.length) return 0
  let _merged = 0
  const _top = fields[level].top
  if (_top !== undefined && group.children.size > _top + 1) {
    const _sizes = new Map([...group.children.values()].map((child) => [child, child.cells.get(TOTAL)?.[0].result(kind) ?? null]))
    const _ranked = sorted(group, fields[level]).sort((a, b) => {
      const _a = _sizes.get(a), _b = _sizes.get(b)
      return _a === null || _b === null ? defaultCompare(_a, _b) : defaultCompare(_b, _a)
    })
    const _rest = _ranked.splice(_top)
    const _others = childOf(group, new PivotOthers(_ranked.map((child) => child.value), _rest.length))
    for (const child of _rest) {
      mergeGroup(_others, child)
      group.children.delete(keyPart(child.value))
    }
    _merged = _rest.length
  }
  for (const child of group.children.values()) _merged += groupOthers(child, fields, level + 1, kind)
  return _merged
}

/** 행 항목 이름을 이은 제목이 고정 핀과 겹치지 않는 폭. 너무 길면 줄을 바꾼다 */
function labelWidth(title: string): number {
  const _text = [...title].reduce((sum, char) => sum + (char.codePointAt(0)! > 0x2e7f ? 15 : 8), 0)
  return Math.min(280, Math.max(150, _text + 56))
}

/** 행 목록 → 피벗 표의 그리드 옵션 */
export function pivot<R = AnyRow>(data: readonly R[], options: PivotOptions<R>): PivotResult {
  const _start = Date.now()
  const _texts: PivotTexts = { ...(TEXTS[currentLocale().slice(0, 2)] ?? TEXTS.en), ...options.texts }
  const field = (f: string | PivotField<R>): PivotField<R> => (typeof f === 'string' ? { key: f } : f)
  const _rowFields = options.rows.map(field)
  const _columnFields = (options.columns ?? []).map(field)
  const _values = options.values.map((v): PivotValue<R> => (typeof v === 'string' ? { key: v } : v))
  if (!_rowFields.length || !_values.length) throw new Error('CombGrid: pivot needs at least one item in rows and in values')
  if (_values.some((v) => v.percent && !['sum', 'count'].includes(v.summary ?? 'sum'))) throw new Error('CombGrid: pivot percent works with sum and count only')
  const read = (item: PivotField<R> | PivotValue<R>, row: R) => (item.value ? item.value(row) : (row as Record<string, unknown>)[item.key])
  const textOf = (f: PivotField<R>, value: unknown) => {
    if (value instanceof PivotOthers) return `${_texts.others} (${formatNumber(value.count)})`
    return isBlank(value) ? _texts.blank : f.text ? f.text(value) : plainText(value)
  }

  // 원본 행을 한 번 훑으며 속한 묶음(총합계 → 바깥 → 안쪽)마다, 자기 열과 합계 열에 모은다
  const _root = newGroup('', null)
  const _columnRoot = newGroup('', null)
  const newCells = () => _values.map(() => new Cell())
  const _kind = _values[0].summary ?? 'sum'
  let _others = 0

  // 열에 top이 있으면 먼저 열끼리만 한 번 모아 어느 값이 "기타"인지 정한다. 열 묶음은 모든 행이 같이 써야 하기 때문이다
  let _columnPlan: Group | null = null
  if (_columnFields.some((f) => f.top !== undefined)) {
    _columnPlan = newGroup('', null)
    for (const row of data) {
      const _raw = read(_values[0], row)
      const _number = toNumber(_raw)
      let _group = _columnPlan
      for (const f of _columnFields) {
        _group = childOf(_group, read(f, row))
        if (!_group.cells.size) _group.cells.set(TOTAL, [new Cell()])
        _group.cells.get(TOTAL)![0].add(_raw, _number, _number === null ? 0 : decimalPlaces(_number))
      }
    }
    _others += groupOthers(_columnPlan, _columnFields, 0, _kind)
  }
  const columnOf = (row: R): Group => {
    let _column = _columnRoot
    let _plan = _columnPlan
    for (const f of _columnFields) {
      let _value = read(f, row)
      if (_plan) {
        _plan = _plan.children.get(keyPart(_value)) ?? _plan.children.get(OTHERS)!
        _value = _plan.value
      }
      _column = childOf(_column, _value)
    }
    return _column
  }

  for (const row of data) {
    const _column = columnOf(row)
    const _raws = _values.map((v) => read(v, row))
    const _numbers = _raws.map(toNumber)
    const _places = _numbers.map((n) => (n === null ? 0 : decimalPlaces(n)))
    const _paths = _columnFields.length ? [_column.key, TOTAL] : [TOTAL]
    let _group = _root
    for (let i = 0; ; i++) {
      for (const path of _paths) {
        let _cells = _group.cells.get(path)
        if (!_cells) _group.cells.set(path, (_cells = newCells()))
        for (let v = 0; v < _values.length; v++) _cells[v].add(_raws[v], _numbers[v], _places[v])
      }
      if (i === _rowFields.length) break
      _group = childOf(_group, read(_rowFields[i], row))
    }
  }

  _others += groupOthers(_root, _rowFields, 0, _kind)

  // 열: 묶음 값 순서대로. 값 항목이 하나면 맨 안쪽 묶음 값이 머리글, 여러 개면 값 항목 이름이 머리글
  const _leaves: { path: string; titles: string[] }[] = []
  /** 열 경로 → 묶은 원래 값 (바깥 → 안쪽) */
  const _columnValues = new Map<string, unknown[]>([[TOTAL, []]])
  const walkColumns = (group: Group, level: number, titles: string[], values: unknown[]) => {
    if (level === _columnFields.length) {
      _leaves.push({ path: group.key, titles })
      _columnValues.set(group.key, values)
    } else for (const child of sorted(group, _columnFields[level])) walkColumns(child, level + 1, [...titles, textOf(_columnFields[level], child.value)], [...values, child.value])
  }
  if (_columnFields.length) walkColumns(_columnRoot, 0, [], [])
  const _shown = _leaves.slice(0, options.maxColumns ?? 60)
  const _hidden = _leaves.length - _shown.length
  if (_hidden) console.warn(`CombGrid: pivot has ${_leaves.length} column groups, ${_hidden} not shown (maxColumns)`)
  if (!_columnFields.length) _shown.push({ path: TOTAL, titles: [] })
  else if (options.rowTotal !== false) _shown.push({ path: TOTAL, titles: [_texts.total] })

  const _single = _values.length === 1 && _columnFields.length > 0
  const _outputs = _shown.flatMap(({ path, titles }) => _values.map((value, index) => ({
    path, index, kind: value.summary ?? 'sum', value,
    // 같은 항목을 합계와 평균, 숫자와 비율로 함께 놓을 수 있게 계산 방법까지 키에 넣는다
    key: `${path}/${value.key}:${value.summary ?? 'sum'}${value.percent ? `%${value.percent}` : ''}`,
    title: _single ? titles[titles.length - 1] : value.title ?? value.key,
    groups: _single ? titles.slice(0, -1) : titles,
  })))
  const percentText = (value: unknown, decimals = 1) => (typeof value === 'number' ? `${formatNumber(value, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}%` : '')
  const classOf = (path: string) => [path === TOTAL && _columnFields.length ? 'cg-pivot-total' : '', options.pressable ? 'cg-pivot-press' : ''].filter(Boolean).join(' ')
  const _label = _rowFields.map((f) => f.title ?? f.key).join(' / ')
  const _columns: CombGridColumn<PivotRow>[] = [
    { key: LABEL, title: _label, hideable: false, movable: false, width: labelWidth(_label), card: 'title' },
    ..._outputs.map(({ path, key, title, groups, kind, value }): CombGridColumn<PivotRow> => ({
      // 열은 자료에 따라 생기므로, 저장된 컬럼 설정에 없는 새 열도 바로 보이게 한다
      key, title, editor: 'number', align: 'right', width: value.width ?? 100, firstDirection: 'DESC', newVisible: true,
      // 머리글 묶음은 두 단계까지라 더 깊은 단계는 이어 적는다
      ...(groups.length ? { group: groups.length > 2 ? [groups[0], groups.slice(1).join(' / ')] : groups } : {}),
      ...(value.decimals !== undefined || kind === 'avg' || value.percent ? { decimals: value.decimals ?? (value.percent ? 1 : 2) } : {}),
      // 원래 값(row[key])은 숫자라 정렬·엑셀은 숫자로 하고, 화면에만 %를 붙인다
      ...(value.percent ? { value: (row: PivotRow) => percentText(row[key], value.decimals), summaryFormat: (v: unknown) => percentText(v, value.decimals) } : {}),
      ...(classOf(path) ? { cellClassName: classOf(path) } : {}),
    })),
  ]

  const valuesOf = (group: Group) => {
    const _result: Record<string, unknown> = {}
    for (const { path, index, kind, key, value } of _outputs) {
      const _part = group.cells.get(path)?.[index].result(kind) ?? null
      if (!value.percent) { _result[key] = _part; continue }
      const _base = (value.percent === 'row' ? group : _root).cells.get(value.percent === 'column' ? path : TOTAL)?.[index].result(kind)
      _result[key] = typeof _part === 'number' && typeof _base === 'number' && _base !== 0 ? (_part / _base) * 100 : null
    }
    return _result
  }
  const _rows: PivotRow[] = []
  const walkRows = (group: Group, level: number, path: unknown[]) => {
    for (const child of sorted(group, _rowFields[level])) {
      const _path = [...path, child.value]
      _rows.push({ ...valuesOf(child), key: child.key, parent: level ? group.key : null, label: textOf(_rowFields[level], child.value), path: _path })
      if (level + 1 < _rowFields.length) walkRows(child, level + 1, _path)
    }
  }
  walkRows(_root, 0, [])

  const _info: PivotInfo = { sourceRows: data.length, rows: _rows.length, columns: _outputs.length, hiddenColumns: _hidden, others: _others, elapsed: Date.now() - _start }
  Object.defineProperty(_rows, INFO, { value: _info })
  const conditionOf = (f: PivotField<R>, value: unknown): PivotCondition => ({
    key: f.key, title: f.title ?? f.key, text: textOf(f, value),
    ...(f.column === undefined ? {} : { column: f.column }), ...(f.unit ? { unit: f.unit } : {}),
    ...(value instanceof PivotOthers ? { value: undefined, except: value.except } : { value }),
  })
  const rowPairs = (row: PivotRow) => row.path.map((value, i) => ({ f: _rowFields[i], value }))
  const groupOf = (pairs: { f: PivotField<R>; value: unknown }[]): PivotGroup<R> => {
    const _tests = pairs.map(({ f, value }) => {
      const _others = value instanceof PivotOthers
      return { f, others: _others, parts: new Set((_others ? value.except : [value]).map(keyPart)) }
    })
    return {
      conditions: pairs.map(({ f, value }) => conditionOf(f, value)),
      match: (source) => _tests.every((t) => t.parts.has(keyPart(read(t.f, source))) !== t.others),
    }
  }
  const _finder: Finder<R> = {
    cell(row, columnKey) {
      const _output = _outputs.find((o) => o.key === columnKey)
      if (!_output || isBlank(row[columnKey])) return undefined
      return { valueKey: _output.value.key, ...groupOf([...rowPairs(row), ..._columnValues.get(_output.path)!.map((value, i) => ({ f: _columnFields[i], value }))]) }
    },
    group: (row) => groupOf(rowPairs(row)),
  }
  Object.defineProperty(_rows, FIND, { value: _finder })
  return {
    rowKey: 'key',
    rows: _rows,
    columns: _columns,
    // 평평한 보기로 바꾸면 소계와 낱개가 섞여 보이므로 트리로 고정한다
    tree: _rowFields.length > 1 ? { parentKey: 'parent', column: LABEL, expanded: options.expanded ?? true, view: 'tree' } : undefined,
    summaryRows: options.grandTotal === false || !_rows.length ? [] : [{ label: _texts.grandTotal, values: valuesOf(_root) }],
    // 옆으로 넘겨도 어느 줄인지 보이게 첫 칸을 고정한다 (사용자가 풀 수 있다)
    defaultFreeze: 1,
    rowClassName: (row) => (row.path.length < _rowFields.length ? 'cg-pivot-group' : undefined),
    // 정렬해도 "기타"는 같은 묶음의 맨 아래에 남는다
    isLast: (row) => row.path[row.path.length - 1] instanceof PivotOthers,
  }
}

/**
 * 누른 숫자 칸이 어느 원본에서 나왔는지. rows = pivot()이 만든 행 목록.
 * 이름 칸이나 빈 칸이면 undefined.
 *   onCellClick: ({ row, column }) => { const cell = pivotCell(result.rows, row, column.key); if (cell) openList(cell.conditions) }
 */
export function pivotCell<R = AnyRow>(rows: readonly unknown[] | undefined, row: PivotRow, columnKey: string): PivotCell<R> | undefined {
  return finderOf<R>(rows)?.cell(row, columnKey)
}

/** 행 하나(소계·낱개)가 묶은 원본. 피벗 행이 아니면 undefined */
export function pivotGroup<R = AnyRow>(rows: readonly unknown[] | undefined, row: PivotRow): PivotGroup<R> | undefined {
  return finderOf<R>(rows)?.group(row)
}

const DATE_TEXTS: Record<string, (unit: PivotDateUnit, n: number) => string> = {
  ko: (unit, n) => `${n}${{ year: '년', quarter: '분기', month: '월' }[unit]}`,
  zh: (unit, n) => (unit === 'quarter' ? `第${n}季度` : `${n}${unit === 'year' ? '年' : '月'}`),
}
const englishDate = (unit: PivotDateUnit, n: number) => (unit === 'year' ? String(n) : unit === 'quarter' ? `Q${n}` : new Date(2000, n - 1).toLocaleString('en', { month: 'short' }))

/**
 * 날짜 컬럼을 연도·분기·월로 묶는 항목. Date와 '2025-01-31'·'20250131' 같은 글을 읽고, 날짜가 아니면 빈 값.
 *   pivot(sales, { rows: ['store'], columns: [pivotDate('day', 'year'), pivotDate('day', 'quarter')], values: ['amount'] })
 */
export function pivotDate<R = AnyRow>(key: string, unit: PivotDateUnit, title?: string): PivotField<R> {
  return {
    key: `${key}:${unit}`, title: title ?? key, column: key, unit,
    value: (row) => {
      const _raw = (row as Record<string, unknown>)[key]
      const _match = isBlank(_raw) ? null : /^(\d{4})-(\d{2})/.exec(normalizeDateText(plainText(_raw)))
      if (!_match || +_match[2] < 1 || +_match[2] > 12) return null
      return unit === 'year' ? +_match[1] : unit === 'month' ? +_match[2] : Math.ceil(+_match[2] / 3)
    },
    text: (value) => (DATE_TEXTS[currentLocale().slice(0, 2)] ?? englishDate)(unit, Number(value)),
  }
}

/**
 * 누른 숫자(pivotCell)의 조건을 목록 그리드의 필터로 바꾼다. rows = 피벗에 준 원본 행, columns = 목록 그리드의 컬럼.
 * exact가 false면 필터만으로는 더 많이 나온다 (글자 필터는 포함 검색이고, 여러 해의 1분기나 "기타"는 필터로 쓸 수 없는 때가 있다).
 * 그때는 행도 cell.match로 걸러서 준다.
 *   const { filters, exact } = pivotFilters(cell, rows, columns)
 *   list.setRows(exact ? rows : rows.filter(cell.match)); list.setFilters(filters)
 */
export function pivotFilters<R = AnyRow>(cell: PivotCell<R>, rows: readonly R[], columns: CombGridColumn<R>[]): { filters: GridFilters; exact: boolean } {
  const _filters: GridFilters = {}
  const _dates = new Map<string, Partial<Record<PivotDateUnit, number>>>()
  const _matched = rows.filter(cell.match)
  for (const { key, column: source, unit, value, except } of cell.conditions) {
    const _column = columns.find((c) => c.key === (source ?? key))
    const _kind = _column && filterKindOf(_column)
    if (!_column || !_kind) continue
    if (unit) {
      if (_kind === 'date' && typeof value === 'number') _dates.set(_column.key, { ..._dates.get(_column.key), [unit]: value })
      continue
    }
    const _text = (v: unknown) => filterTextOf(_column, { [_column.key]: v } as R)
    if (_kind === 'select') _filters[_column.key] = except ? { except: except.map(_text) } : { values: [_text(value)] }
    else if (!except && !isBlank(value)) _filters[_column.key] = { text: value instanceof Date ? plainText(value) : String(value) }
  }
  for (const [key, { year, quarter, month }] of _dates) {
    const _yearOf = pivotDate<R>(key, 'year').value!
    const _years = new Set(year === undefined ? _matched.map(_yearOf) : [year])
    if (_years.size !== 1) continue // 여러 해의 같은 분기·월은 날짜 범위 하나로 쓸 수 없다
    const _month = (n: number) => String(n).padStart(2, '0')
    const _year = [..._years][0]
    _filters[key] = { text: month ? `${_year}-${_month(month)}` : quarter ? `${_year}-${_month(quarter * 3 - 2)}~${_month(quarter * 3)}` : String(_year) }
  }
  const _found = filterRows(rows as R[], columns, _filters)
  return { filters: _filters, exact: _found.length === _matched.length && _found.every(cell.match) }
}

/**
 * 행과 열을 맞바꾼 옵션 (숫자는 같고 자리만 바뀐다). 항목에 붙은 top도 따라가고, 줄·열 기준 비율도 서로 바뀐다.
 * 열 항목이 없으면 바꿀 것이 없어 그대로 돌려준다
 */
export function swapPivot<R = AnyRow>(options: PivotOptions<R>): PivotOptions<R> {
  if (!options.columns?.length) return options
  const swapped = (v: string | PivotValue<R>) => (typeof v === 'string' || !v.percent || v.percent === 'total' ? v : { ...v, percent: v.percent === 'row' ? 'column' as const : 'row' as const })
  return { ...options, rows: options.columns, columns: options.rows, values: options.values.map(swapped) }
}

/** pivot()이 만든 행 목록의 요약 (열이 잘렸는지 화면에 알릴 때 등). 피벗 행이 아니면 undefined */
export function pivotInfo(rows: readonly unknown[] | undefined): PivotInfo | undefined {
  return (rows as { [INFO]?: PivotInfo } | undefined)?.[INFO]
}
