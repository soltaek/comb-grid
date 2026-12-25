/**
 * 슬라이서의 계산 부분. DOM 없음.
 * 원본 행과 항목마다 고른 값을 들고, 거른 행과 값마다의 건수를 돌려준다.
 * 같은 항목 안의 여러 값은 "또는", 항목끼리는 "그리고"로 거른다.
 * 본체의 함수는 import하지 않고 body로 받는다: 스크립트 태그용 파일이 본체의 언어 등록소를 같이 쓰고, 문구를 또 담지 않게.
 */
import type { AnyRow } from '../core/types.js'
import { slicerTexts } from './texts.js'

/** 본체에서 빌려 쓰는 함수 */
export interface SlicerBody {
  currentLocale(): string
  onLocaleChange(listener: () => void): () => void
  formatNumber(value: number): string
  defaultCompare(a: unknown, b: unknown): number
  isBlank(value: unknown): boolean
}

/** 거를 항목 */
export interface SlicerField<R = AnyRow> {
  /** 원본 행의 필드 이름. value를 주면 겹치지 않는 아무 이름이나 된다 */
  key: string
  /** 화면에 보일 이름 (기본 key) */
  title?: string
  /** 거를 값 (기본 row[key]. 예: 날짜에서 연도만) */
  value?: (row: R) => unknown
  /** 값 → 보일 글자 (기본: 글자 그대로) */
  text?: (value: unknown) => string
  /** 값의 순서 (기본: 숫자는 크기, 글자는 자연 정렬). 빈 값은 늘 맨 뒤 */
  compare?: (a: unknown, b: unknown) => number
}

export interface SlicerSetOptions<R = AnyRow> {
  fields: (string | SlicerField<R>)[]
}

/** 고를 수 있는 값 하나 */
export interface SlicerItem {
  /** 값을 구분하는 글자. 빈 값은 '' */
  key: string
  text: string
  /** 다른 항목에서 고른 것까지만 적용한 건수 (자기 항목의 선택은 빼고 센다) */
  count: number
  selected: boolean
}

/** 항목 키 → 고른 값. 걸린 항목만 들어 있다. JSON으로 저장할 수 있다 */
export type SlicerState = Record<string, string[]>

/** 바뀐 내용 (확인·디버그용). 값 자체는 들어 있지 않다 */
export interface SlicerChange {
  reason: 'select' | 'clear' | 'rows' | 'state'
  /** 고르거나 지운 항목. 여러 항목이 한꺼번에 바뀌었으면 없다 */
  field?: string
  /** 지금 고른 값의 수 (field가 있으면 그 항목만) */
  selected: number
  /** 거른 뒤 행 수 */
  rows: number
  /** 원본 행 수 */
  total: number
  /** 계산에 걸린 시간 (ms) */
  elapsed: number
}

/** 항목 하나의 값 사전. 행마다 값을 번호로 바꿔 두어, 고를 때는 번호만 비교한다 */
interface Column<R> {
  field: SlicerField<R>
  /** 행 번호 → 값 번호 */
  codes: Int32Array
  /** 값 번호 → 키, 원래 값 */
  keys: string[]
  values: unknown[]
  indexOf: Map<string, number>
  /** 값 번호 → 건수 */
  counts: Int32Array
  /** 값 번호를 보일 순서로. 언어가 바뀌면 다시 정한다 */
  order: number[] | null
  orderLocale: string
  /** 고른 값 중 자료에서 사라진 것의 원래 값 */
  missing: Map<string, unknown>
}

/** 날짜를 그 지역 시각의 날까지만 글자로. 잘못된 날짜는 빈 값 */
function dateText(date: Date): string {
  if (Number.isNaN(date.getTime())) return ''
  const _two = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${_two(date.getMonth() + 1)}-${_two(date.getDate())}`
}

export class SlicerCore<R = AnyRow> {
  readonly fields: readonly SlicerField<R>[]
  private source: R[] = []
  private filtered: R[] = []
  private columns = new Map<string, Column<R>>()
  /** 항목 키 → 고른 값의 키. 아무것도 안 고른 항목은 없다 */
  private chosen = new Map<string, Set<string>>()
  private listeners = new Set<(change: SlicerChange) => void>()

  constructor(rows: readonly R[], options: SlicerSetOptions<R>, readonly body: SlicerBody) {
    this.fields = options.fields.map((f) => (typeof f === 'string' ? { key: f } : f))
    const _keys = new Set(this.fields.map((f) => f.key))
    if (_keys.size !== this.fields.length) throw new Error('CombGrid: slicer field keys must be unique')
    this.load(rows)
    this.compute()
  }

  /** 거른 행. 다음에 바뀔 때까지 같은 배열이다 */
  get rows(): R[] {
    return this.filtered
  }

  /** 거른 행을 받을 곳을 잇는다. 바로 한 번 부르고, 바뀔 때마다 부른다. 끊는 함수를 돌려준다 */
  connect(apply: (rows: R[]) => void): () => void {
    const _stop = this.subscribe(() => apply(this.filtered))
    apply(this.filtered)
    return _stop
  }

  /** 바뀔 때 부를 함수. 끊는 함수를 돌려준다 */
  subscribe(listener: (change: SlicerChange) => void): () => void {
    // 같은 함수를 두 번 이어도 따로 끊을 수 있게 감싼다
    const _own = (change: SlicerChange) => listener(change)
    this.listeners.add(_own)
    return () => { this.listeners.delete(_own) }
  }

  /** 그 항목에서 고른 값을 바꾼다. 빈 배열이면 전체 */
  select(field: string, values: readonly unknown[]): void {
    this.columnOf(field)
    if (this.choose(field, values)) this.changed('select', field)
  }

  /** 고른 것을 지운다. 항목을 안 주면 모두 */
  clear(field?: string): void {
    if (field !== undefined) {
      this.columnOf(field)
      if (this.chosen.delete(field)) this.changed('clear', field)
      return
    }
    if (!this.chosen.size) return
    this.chosen.clear()
    this.changed('clear')
  }

  /** 원본을 바꾼다. 고른 값은 새 자료에 없어도 그대로 둔다 */
  setRows(rows: readonly R[]): void {
    const _start = performance.now()
    this.load(rows)
    this.changed('rows', undefined, _start)
  }

  /** 항목의 값 목록 (값 순서, 빈 값은 맨 뒤) */
  itemsOf(field: string): SlicerItem[] {
    const _column = this.columnOf(field)
    const _chosen = this.chosen.get(field)
    const _items = this.orderOf(_column).map((code): SlicerItem => {
      const _key = _column.keys[code]
      return { key: _key, text: this.textOf(_column, _key, _column.values[code]), count: _column.counts[code], selected: _chosen?.has(_key) ?? false }
    })
    // 자료에 없는 고른 값도 건수 0으로 보인다: 안 보이면 왜 걸러졌는지 알 수 없다
    const _gone = [..._chosen ?? []].filter((key) => !_column.indexOf.has(key)).sort(this.body.defaultCompare)
      .map((key): SlicerItem => ({ key, text: this.goneText(_column, key), count: 0, selected: true }))
    if (!_gone.length) return _items
    const _end = _items.at(-1)?.key === '' ? _items.length - 1 : _items.length
    return [..._items.slice(0, _end), ..._gone, ..._items.slice(_end)]
  }

  /** 고른 것 (걸린 항목만) */
  getState(): SlicerState {
    return Object.fromEntries([...this.chosen].map(([key, values]) => [key, [...values]]))
  }

  /** 고른 것을 통째로 바꾼다. 모르는 항목과 배열이 아닌 값은 건너뛴다 (예전에 저장한 값일 수 있다) */
  setState(state: SlicerState | null | undefined): void {
    let _isChanged = false
    for (const { key } of this.fields) {
      const _values: unknown = state && Object.hasOwn(state, key) ? state[key] : []
      if (this.choose(key, Array.isArray(_values) ? _values : [])) _isChanged = true
    }
    if (_isChanged) this.changed('state')
  }

  /** 같은 값인지 비교하는 글자 */
  private keyOf(value: unknown): string {
    if (this.body.isBlank(value)) return ''
    return value instanceof Date ? dateText(value) : String(value)
  }

  private columnOf(field: string): Column<R> {
    const _column = this.columns.get(field)
    if (!_column) throw new Error(`CombGrid: unknown slicer field '${field}'`)
    return _column
  }

  /** 고른 값을 바꾸고, 달라졌는지 돌려준다 */
  private choose(field: string, values: readonly unknown[]): boolean {
    const _next = new Set(values.map((value) => this.keyOf(value)))
    const _now = this.chosen.get(field)
    if (_next.size === (_now?.size ?? 0) && [..._next].every((key) => _now!.has(key))) return false
    if (_next.size) this.chosen.set(field, _next)
    else this.chosen.delete(field)
    return true
  }

  private load(rows: readonly R[]): void {
    // 부른 쪽이 나중에 배열을 고쳐도 값 번호와 어긋나지 않게 따로 담는다
    this.source = [...rows]
    for (const field of this.fields) this.columns.set(field.key, this.readColumn(field, this.columns.get(field.key)))
  }

  private readColumn(field: SlicerField<R>, before: Column<R> | undefined): Column<R> {
    const _codes = new Int32Array(this.source.length)
    const _keys: string[] = []
    const _values: unknown[] = []
    const _indexOf = new Map<string, number>()
    this.source.forEach((row, i) => {
      const _value = field.value ? field.value(row) : (row as Record<string, unknown>)[field.key]
      const _key = this.keyOf(_value)
      let _code = _indexOf.get(_key)
      if (_code === undefined) {
        _code = _keys.length
        _indexOf.set(_key, _code)
        _keys.push(_key)
        _values.push(_value)
      }
      _codes[i] = _code
    })
    const _missing = new Map<string, unknown>()
    for (const key of this.chosen.get(field.key) ?? []) {
      if (_indexOf.has(key) || !before) continue
      const _old = before.indexOf.get(key)
      if (_old !== undefined) _missing.set(key, before.values[_old])
      else if (before.missing.has(key)) _missing.set(key, before.missing.get(key))
    }
    return { field, codes: _codes, keys: _keys, values: _values, indexOf: _indexOf, counts: new Int32Array(_keys.length), order: null, orderLocale: '', missing: _missing }
  }

  private orderOf(column: Column<R>): number[] {
    const _locale = this.body.currentLocale()
    if (column.order && column.orderLocale === _locale) return column.order
    const _compare = column.field.compare ?? this.body.defaultCompare
    const { keys: _keys, values: _values } = column
    column.order = _keys.map((_, code) => code).sort((a, b) => {
      if (_keys[a] === '' || _keys[b] === '') return _keys[a] === '' ? 1 : -1
      return _compare(_values[a], _values[b])
    })
    column.orderLocale = _locale
    return column.order
  }

  private textOf(column: Column<R>, key: string, value: unknown): string {
    if (key === '') return slicerTexts(this.body.currentLocale()).blank
    return column.field.text ? column.field.text(value) : key
  }

  /** 자료에 없는 값의 글자. 원래 값을 모르면(저장했던 것을 되살린 때) 키로 만들어 보고, 안 되면 키를 그대로 */
  private goneText(column: Column<R>, key: string): string {
    if (column.missing.has(key)) return this.textOf(column, key, column.missing.get(key))
    try {
      return this.textOf(column, key, key)
    } catch {
      return key
    }
  }

  /** 거른 행과 건수를 한 번에 센다. 한 항목에서만 걸린 행은 그 항목의 건수에만 들어간다 */
  private compute(): void {
    const _columns = this.fields.map((f) => this.columns.get(f.key)!)
    const _count = _columns.length
    const _hits = _columns.map(({ field, keys }) => {
      const _chosen = this.chosen.get(field.key)
      return _chosen ? Uint8Array.from(keys, (key) => (_chosen.has(key) ? 1 : 0)) : null
    })
    for (const column of _columns) column.counts.fill(0)
    const _rows: R[] = []
    for (let i = 0; i < this.source.length; i++) {
      let _failed = -1
      let _isOut = false
      for (let c = 0; c < _count; c++) {
        const _hit = _hits[c]
        if (!_hit || _hit[_columns[c].codes[i]]) continue
        if (_failed >= 0) { _isOut = true; break }
        _failed = c
      }
      if (_isOut) continue
      if (_failed >= 0) {
        _columns[_failed].counts[_columns[_failed].codes[i]]++
        continue
      }
      _rows.push(this.source[i])
      for (let c = 0; c < _count; c++) _columns[c].counts[_columns[c].codes[i]]++
    }
    this.filtered = _rows
  }

  private changed(reason: SlicerChange['reason'], field?: string, start = performance.now()): void {
    this.compute()
    const _sizes = field === undefined ? [...this.chosen.values()].map((set) => set.size) : [this.chosen.get(field)?.size ?? 0]
    const _change: SlicerChange = {
      reason, field, selected: _sizes.reduce((sum, n) => sum + n, 0),
      rows: this.filtered.length, total: this.source.length, elapsed: performance.now() - start,
    }
    // 부르는 동안 끊긴 곳은 건너뛴다
    for (const listener of [...this.listeners]) if (this.listeners.has(listener)) listener(_change)
  }
}
