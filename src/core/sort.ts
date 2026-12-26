import { cellValue } from './columns.js'
import { imageText } from './images.js'
import type { AnyRow, CombGridColumn, SortItem, SortMode } from './types.js'
import { isNumeric, valueText } from './edit.js'
import { numberOf, toNumber } from './summary.js'
import { compareText } from '../i18n/index.js'

/** 컬럼의 정렬 키 */
export const sortKeyOf = (c: CombGridColumn<AnyRow>) => c.sortKey ?? c.key

/**
 * 머리글을 눌렀을 때 다음 정렬 상태 (DOM 없음)
 * 같은 컬럼이면 방향을 뒤집고, 다른 컬럼이면 그 컬럼의 firstDirection(기본 ASC)으로 시작한다.
 * additive(다중 정렬, Shift+누름): 이미 있는 컬럼은 방향만 뒤집고, 없으면 뒤에 붙인다.
 *   이미 내림차순 다음에 또 누르면(처음 방향이 ASC일 때 ASC→DESC→빠짐) 그 컬럼은 정렬에서 빠진다.
 */
export function nextSort(current: SortItem[], column: CombGridColumn<AnyRow>, additive = false): SortItem[] {
  const _key = sortKeyOf(column)
  const _found = current.find((s) => s.key === _key)
  const _item: SortItem = _found
    ? { key: _key, direction: _found.direction === 'ASC' ? 'DESC' : 'ASC' }
    : { key: _key, direction: column.firstDirection ?? 'ASC' }
  if (!additive) return [_item]
  if (!_found) return [...current, _item]
  // 한 바퀴(처음 방향 → 반대 방향) 돈 컬럼은 빼서, Shift로 정렬을 하나씩 걷어 낼 수 있게
  const _first = column.firstDirection ?? 'ASC'
  if (_found.direction !== _first) return current.filter((s) => s.key !== _key)
  return current.map((s) => (s.key === _key ? _item : s))
}

/**
 * 머리글을 눌러 정렬할 수 있는 칸인지.
 * 칸의 sortable이 이긴다 → 그리드 sortable → 정렬 방식 기본값(page·client = 모든 칸, server = 안 함).
 * 서버 정렬은 서버가 허용한 칸만 받아야 하므로(아무 이름이나 받으면 SQL 위험) 칸마다 sortable: true로 켠다.
 * 선택(check·radio)·단추 칸은 늘 정렬 안 함.
 */
export function isSortable(column: CombGridColumn<AnyRow>, mode: SortMode, gridSortable?: boolean): boolean {
  if (mode === 'none') return false
  if (column.type === 'check' || column.type === 'radio' || column.type === 'button') return false
  return column.sortable ?? gridSortable ?? (mode === 'page' || mode === 'client')
}

/**
 * 정렬에 쓰는 값: 칸 값(value)으로 꾸몄어도("1,234", "12,000원") 원래 값 row[key]가 숫자·날짜·참거짓이면 그 값으로 비교한다.
 * 그래야 금액·수량이 글자 순서(1, 10, 2)가 아니라 크기 순서로 정렬된다. 숫자 형식(number·money) 칸은 "1,234" 같은 글자도 숫자로 읽는다.
 * 그 밖에는 칸 값. compare를 준 칸은 그 함수가 칸 값을 그대로 받는다.
 */
export function sortValueOf<R = AnyRow>(column: CombGridColumn<R>, row: R): unknown {
  if (column.value) {
    const _raw = (row as Record<string, unknown> | null)?.[column.key]
    if (typeof _raw === 'number' || typeof _raw === 'boolean' || _raw instanceof Date) return _raw
  }
  const _value = cellValue(column, row)
  if (typeof _value === 'string' && !column.compare && isNumeric(column as CombGridColumn<AnyRow>)) return toNumber(_value) ?? numberOf(column, row) ?? _value
  return column.editor === 'image' ? imageText(_value) : _value
}

/** 크기를 견줄 수 없는 값: 빈 값, NaN, 없는 날짜 */
const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v)) || (v instanceof Date && Number.isNaN(v.getTime()))

/** 기본 비교: 빈 값(NaN·없는 날짜 포함)은 뒤, 숫자·날짜는 크기, 나머지는 지금 언어의 글자 순서(한글 가나다)·숫자 자연 정렬 */
export function defaultCompare(a: unknown, b: unknown): number {
  if (isEmpty(a) || isEmpty(b)) return isEmpty(a) === isEmpty(b) ? 0 : isEmpty(a) ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)
  return compareText(valueText(a), valueText(b))
}

/**
 * 브라우저 정렬(page·client): 지금 가진 행을 정렬한 새 배열 (원본은 그대로). 안정 정렬.
 * 빈 값은 방향과 상관없이 늘 뒤에 둔다.
 * isPinned가 참인 행(상단 고정 글 등)은 정렬과 상관없이 맨 위에, isLast가 참인 행("기타" 줄 등)은 맨 아래에 원래 순서대로 둔다.
 */
export function sortRows<R = AnyRow>(
  rows: R[],
  sort: SortItem[],
  columns: CombGridColumn<R>[],
  isPinned?: (row: R) => boolean,
  isLast?: (row: R) => boolean,
  /** 비교할 값 (기본 sortValueOf). 화면에 원래 값과 다른 값을 보이는 칸(트리 합계)에 쓴다 */
  valueOf: (column: CombGridColumn<R>, row: R) => unknown = sortValueOf,
): R[] {
  if (isPinned) {
    const _pinned = rows.filter(isPinned)
    if (_pinned.length) return [..._pinned, ...sortRows(rows.filter((r) => !isPinned(r)), sort, columns, undefined, isLast, valueOf)]
  }
  if (isLast) {
    const _last = rows.filter(isLast)
    if (_last.length) return [...sortRows(rows.filter((r) => !isLast(r)), sort, columns, undefined, undefined, valueOf), ..._last]
  }
  const _plan = sort
    .map((s) => ({ s, c: columns.find((c) => sortKeyOf(c as CombGridColumn<AnyRow>) === s.key) }))
    .filter((p): p is { s: SortItem; c: CombGridColumn<R> } => !!p.c)
  if (!_plan.length) return rows
  return rows
    .map((row, i) => ({ row, i, values: _plan.map((p) => valueOf(p.c, row)) }))
    .sort((x, y) => {
      for (let p = 0; p < _plan.length; p++) {
        const { s: _sortItem, c: _column } = _plan[p]
        const _valueA = x.values[p]
        const _valueB = y.values[p]
        if (isEmpty(_valueA) || isEmpty(_valueB)) {
          if (isEmpty(_valueA) !== isEmpty(_valueB)) return isEmpty(_valueA) ? 1 : -1
          continue
        }
        const _result = (_column.compare ?? defaultCompare)(_valueA, _valueB)
        if (_result) return _sortItem.direction === 'ASC' ? _result : -_result
      }
      return x.i - y.i
    })
    .map((p) => p.row)
}
