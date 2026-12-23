/**
 * 머리글 거르기. DOM 없음.
 * - text: 포함 검색 (대소문자 무시, 띄어 쓴 낱말은 모두 들어 있어야)
 * - number: 범위 글 "10~20" · "10~" · "~20" · ">10" · ">=10" · "<5" · "<=5" · "15"(같음). 쉼표 써도 됨
 * - date: 범위 글 "2025-01-01~2025-03-31" · "2025-01~2025-03"(달 단위) · "2025-12"(그 달) · ">=2025-06". 20250101·2025.01.01도 받음
 * - select: 고른 값 중 하나 (값 목록은 칸 options 또는 행에서 자동)
 */
import { cellValue } from './columns.js'
import { convertText, optionLabel } from './edit.js'
import { imageText } from './images.js'
import { sparkText } from './cellCharts.js'
import type { AnyRow, CombGridColumn } from './types.js'
import { compareText } from '../i18n/index.js'

export type FilterKind = 'text' | 'number' | 'date' | 'select'

/** 칸 하나의 거르기 값: 입력 글(text·number·date) 또는 고른 값(select) */
export interface ColumnFilter {
  text?: string
  values?: string[]
  /** 뺀 값 (목록이 길어 잘렸을 때: 목록 밖 값은 남긴다) */
  except?: string[]
}

/** 목록 거르기 값 목록 최대 개수 (넘으면 잘리고, 고름은 "뺀 값" 방식이 된다) */
export const FILTER_LIST_LIMIT = 500

/** 칸 키 → 거르기 값 */
export type GridFilters = Record<string, ColumnFilter>

/** 거르기 종류 (칸 filter 옵션이 없거나 false면 null) */
export function filterKindOf(column: CombGridColumn<any>): FilterKind | null {
  const _filter = column.filter
  if (!_filter) return null
  if (column.type === 'check' || column.type === 'radio' || column.type === 'button') return null
  if (_filter !== true) return _filter
  if (column.editor === 'select' || column.editor === 'checkbox') return 'select'
  if (column.editor === 'number' || column.editor === 'money') return 'number'
  if (column.editor === 'date') return 'date'
  return 'text'
}

/** 걸려 있는지 */
export function isFilterActive(filter: ColumnFilter | undefined): boolean {
  return !!filter && ((filter.text ?? '').trim() !== '' || filter.values !== undefined || !!filter.except?.length)
}

/** 걸린 거르기만 남김 */
export function activeFilters(filters: GridFilters | undefined): GridFilters {
  const _result: GridFilters = {}
  for (const [key, filter] of Object.entries(filters ?? {})) if (isFilterActive(filter)) _result[key] = filter
  return _result
}

/** 값 목록을 options에서 가져오는 컬럼인지: 목록 편집 칸이거나, 목록으로 거르는데 options를 준 칸 */
function hasOptionList(column: CombGridColumn<any>): boolean {
  return column.editor === 'select' || (!!column.options?.length && column.editor !== 'checkbox' && filterKindOf(column) === 'select')
}

/** 화면 글자 (포함 검색·목록 값): 목록은 이름, 참거짓은 Y/N */
export function filterTextOf<R>(column: CombGridColumn<R>, row: R): string {
  const _value = cellValue(column, row)
  if (_value === null || _value === undefined) return ''
  if (hasOptionList(column)) return optionLabel(column as CombGridColumn<AnyRow>, _value)
  if (column.editor === 'image') return imageText(_value)
  if (column.spark) return sparkText(_value)
  if (typeof _value === 'boolean') return _value ? 'Y' : 'N'
  // 참거짓 칸 값이 1/0·'Y'/'N' 같은 글이어도 목록(Y·N)과 맞게
  if (column.editor === 'checkbox') {
    const _bool = convertText(column as CombGridColumn<AnyRow>, String(_value)).value
    if (typeof _bool === 'boolean') return _bool ? 'Y' : 'N'
  }
  return String(_value)
}

/** 숫자 값: 원래 값이 숫자면 그것, 아니면 글에서 쉼표를 빼고 */
function numberOf<R>(column: CombGridColumn<R>, row: R): number | null {
  const _raw = (row as Record<string, unknown> | null)?.[column.key]
  if (typeof _raw === 'number') return _raw
  const _value = cellValue(column, row)
  if (typeof _value === 'number') return _value
  if (_value === null || _value === undefined) return null
  const _text = String(_value).replace(/[,\s원₩]/g, '')
  if (!/^[-+]?\d*\.?\d+$/.test(_text)) return null
  return Number(_text)
}

/** 날짜 글 다듬기: 20250101 · 2025.01.01 · 2025/1/1 → 2025-01-01 (달까지만이면 2025-01) */
export function normalizeDateText(text: string): string {
  const _text = text.trim()
  const _compact = /^(\d{4})(\d{2})(\d{2})?$/.exec(_text)
  if (_compact) return _compact[3] ? `${_compact[1]}-${_compact[2]}-${_compact[3]}` : `${_compact[1]}-${_compact[2]}`
  const _parts = /^(\d{4})[-./](\d{1,2})(?:[-./](\d{1,2}))?/.exec(_text)
  if (_parts) {
    const _month = _parts[2].padStart(2, '0')
    const _rest = _text.slice(_parts[0].length)
    return _parts[3] ? `${_parts[1]}-${_month}-${_parts[3].padStart(2, '0')}${_rest}` : `${_parts[1]}-${_month}`
  }
  return _text
}

/** Date → 현지 날짜 'YYYY-MM-DD' (시각이 0시가 아니면 ' HH:MM'까지) */
function localDateText(date: Date): string {
  const _pad = (n: number) => String(n).padStart(2, '0')
  const _day = `${date.getFullYear()}-${_pad(date.getMonth() + 1)}-${_pad(date.getDate())}`
  return date.getHours() || date.getMinutes() ? `${_day} ${_pad(date.getHours())}:${_pad(date.getMinutes())}` : _day
}

/** 범위 글 → { min, max, minOpen, maxOpen } (못 읽으면 null) */
export interface FilterRange<T> {
  min?: T
  max?: T
  /** 초과(>)·미만(<): 끝 값을 빼고 */
  minOpen?: boolean
  maxOpen?: boolean
  /** 같음 (숫자) / 앞부분 같음 (날짜) */
  equal?: T
}

export function parseRange<T>(text: string, parse: (part: string) => T | null): FilterRange<T> | null {
  const _text = text.trim()
  if (!_text) return null
  const _op = /^(>=|<=|>|<|=)\s*(.+)$/.exec(_text)
  if (_op) {
    const _value = parse(_op[2])
    if (_value === null) return null
    if (_op[1] === '=') return { equal: _value }
    if (_op[1][0] === '>') return { min: _value, minOpen: _op[1] === '>' }
    return { max: _value, maxOpen: _op[1] === '<' }
  }
  const _tilde = _text.indexOf('~')
  if (_tilde >= 0) {
    const _left = _text.slice(0, _tilde).trim()
    const _right = _text.slice(_tilde + 1).trim()
    const _range: FilterRange<T> = {}
    if (_left) { const _min = parse(_left); if (_min === null) return null; _range.min = _min }
    if (_right) { const _max = parse(_right); if (_max === null) return null; _range.max = _max }
    return _range.min === undefined && _range.max === undefined ? null : _range
  }
  const _value = parse(_text)
  return _value === null ? null : { equal: _value }
}

const parseNumber = (part: string): number | null => {
  const _text = part.replace(/[,\s원₩]/g, '')
  return /^[-+]?\d*\.?\d+$/.test(_text) ? Number(_text) : null
}

/** 날짜 범위 줄임: "2025-01~03" → "2025-01~2025-03", "2025-01-05~20" → "2025-01-05~2025-01-20" (오른쪽이 왼쪽 연·월을 물려받음) */
export function expandDateRange(text: string): string {
  const _match = /^\s*(\d{4})([-./])(\d{1,2})(?:\2(\d{1,2}))?\s*~\s*(\d{1,2})\s*$/.exec(text)
  if (!_match) return text
  const [, _year, , _month, _day, _right] = _match
  const _left = _day ? `${_year}-${_month}-${_day}` : `${_year}-${_month}`
  return _day ? `${_left}~${_year}-${_month}-${_right}` : `${_left}~${_year}-${_right}`
}

const parseDate = (part: string): string | null => {
  const _text = normalizeDateText(part)
  return /^\d{4}(-\d{2}){0,2}( \d{2}:\d{2}(:\d{2})?)?$/.test(_text) ? _text : null
}

/** 거르기 글이 맞는 형식인지 (입력 칸에 틀림 표시용) */
export function isFilterTextValid(kind: FilterKind, text: string): boolean {
  if (!text.trim() || kind === 'text' || kind === 'select') return true
  return kind === 'number' ? parseRange(text, parseNumber) !== null : parseRange(expandDateRange(text), parseDate) !== null
}

/** 거르기 하나를 판정하는 함수로 (못 읽는 글이면 null = 거르지 않음) */
export function compileFilter<R>(column: CombGridColumn<R>, filter: ColumnFilter): ((row: R) => boolean) | null {
  const _kind = filterKindOf(column) ?? 'text'
  if (filter.values !== undefined) {
    const _set = new Set(filter.values)
    return (row) => _set.has(filterTextOf(column, row))
  }
  if (filter.except?.length) {
    const _out = new Set(filter.except)
    return (row) => !_out.has(filterTextOf(column, row))
  }
  const _text = (filter.text ?? '').trim()
  if (!_text) return null
  if (_kind === 'number') {
    const _range = parseRange(_text, parseNumber)
    if (!_range) return null
    return (row) => {
      const _value = numberOf(column, row)
      if (_value === null) return false
      if (_range.equal !== undefined) return _value === _range.equal
      if (_range.min !== undefined && (_range.minOpen ? _value <= _range.min : _value < _range.min)) return false
      if (_range.max !== undefined && (_range.maxOpen ? _value >= _range.max : _value > _range.max)) return false
      return true
    }
  }
  if (_kind === 'date') {
    const _range = parseRange(expandDateRange(_text), parseDate)
    if (!_range) return null
    return (row) => {
      const _raw = cellValue(column, row)
      if (_raw === null || _raw === undefined || _raw === '') return false
      // Date는 현지 날짜로 (toISOString은 UTC라 한국 시간에서 하루 어긋난다)
      const _value = _raw instanceof Date ? localDateText(_raw) : normalizeDateText(String(_raw))
      if (_range.equal !== undefined) return _value.startsWith(_range.equal)
      // 달·연 단위 끝 값은 그 기간 끝까지 들어간다 ("~2025-03" = 3월 31일까지)
      if (_range.min !== undefined && (_range.minOpen ? !(_value > _range.min + '\uffff') : _value < _range.min)) return false
      if (_range.max !== undefined && (_range.maxOpen ? !(_value < _range.max) : _value > _range.max + '\uffff')) return false
      return true
    }
  }
  const _words = _text.toLowerCase().split(/\s+/)
  return (row) => {
    const _value = filterTextOf(column, row).toLowerCase()
    return _words.every((w) => _value.includes(w))
  }
}

/** 행 거르기. keep = 늘 남길 행(위에 고정한 행 등) */
export function filterRows<R>(rows: R[], columns: CombGridColumn<R>[], filters: GridFilters | undefined, keep?: (row: R) => boolean): R[] {
  const _tests: ((row: R) => boolean)[] = []
  for (const [key, filter] of Object.entries(filters ?? {})) {
    const _column = columns.find((c) => c.key === key)
    if (!_column || !isFilterActive(filter)) continue
    const _test = compileFilter(_column, filter)
    if (_test) _tests.push(_test)
  }
  if (!_tests.length) return rows
  return rows.filter((row) => (keep?.(row) ?? false) || _tests.every((test) => test(row)))
}

/** 목록 거르기의 값 목록: 칸 options 이름, 아니면 행에서 모은 글(가나다순, 최대 limit개). 빈 값은 ''. 잘렸으면 truncated */
export function filterOptionsOf<R>(column: CombGridColumn<R>, rows: R[], limit = FILTER_LIST_LIMIT): string[] & { truncated?: boolean } {
  if (column.options?.length && hasOptionList(column)) return column.options.map((o) => (typeof o === 'object' ? o.label : String(o)))
  if (column.editor === 'checkbox') return ['Y', 'N']
  const _set = new Set<string>()
  let _truncated = false
  for (const row of rows) {
    _set.add(filterTextOf(column, row))
    if (_set.size > limit) { _truncated = true; break }
  }
  const _list: string[] & { truncated?: boolean } = [..._set].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : compareText(a, b))).slice(0, limit)
  if (_truncated) _list.truncated = true
  return _list
}
