import { cellValue } from './columns.js'
import { decimalPlaces, isBlank, isDateColumn, valueText } from './edit.js'
import type { AnyRow, CombGridColumn, SummaryKind } from './types.js'
import { formatNumber } from '../i18n/index.js'

/**
 * 합계 행 계산 (DOM 없음).
 * 숫자는 원래 값 row[key]로 계산한다: 칸 값(value)으로 "1,234원"처럼 꾸몄어도 합이 맞게.
 * 원래 값이 글자면 쉼표를 빼고 숫자로 읽어 보고, 숫자가 아니면 건너뛴다(개수는 센다).
 */

/** 계산에 쓸 숫자 (숫자가 아니면 null) */
export function numberOf<R>(column: CombGridColumn<R>, row: R): number | null {
  const _raw = (row as Record<string, unknown> | null)?.[column.key]
  return toNumber(_raw !== undefined ? _raw : cellValue(column, row))
}

/** 합계와 평균에 넣을 숫자. summaryText: false면 글자로 적힌 숫자는 null */
export function summaryNumberOf<R>(column: CombGridColumn<R>, row: R): number | null {
  if (column.summaryText !== false) return numberOf(column, row)
  const _raw = (row as Record<string, unknown> | null)?.[column.key]
  return typeof (_raw !== undefined ? _raw : cellValue(column, row)) === 'string' ? null : numberOf(column, row)
}

/** 값 → 숫자. 글자는 쉼표를 빼고 읽고, 숫자가 아니면 null */
export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const _text = value.replace(/,/g, '').trim()
    if (_text === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(_text)) return null
    return Number(_text)
  }
  return null
}

/** 칸 하나의 합계 값. 값이 하나도 없으면 null (빈 칸으로 보임) */
export function summarize<R = AnyRow>(column: CombGridColumn<R>, rows: R[]): unknown {
  const _kind = column.summary
  if (!_kind) return null
  if (typeof _kind === 'function') return _kind(rows)
  if (_kind === 'count') return rows.filter((r) => !isBlank(cellValue(column, r))).length
  const _isRange = _kind === 'min' || _kind === 'max'
  // 날짜 칸은 "20261225"처럼 숫자로 읽히는 글자라도 날짜로 본다
  const _numbers = _isRange && isDateColumn(column) ? [] : rows.map((r) => summaryNumberOf(column, r)).filter((n): n is number => n !== null)
  if (_isRange) {
    if (_numbers.length) return _numbers.reduce((a, b) => (_kind === 'min' ? Math.min(a, b) : Math.max(a, b)))
    // 날짜처럼 글자로 크기를 비교하는 칸 (YYYY-MM-DD)
    const _texts = rows.map((r) => valueText(cellValue(column, r))).filter((t) => t.trim() !== '').sort()
    return _texts.length ? (_kind === 'min' ? _texts[0] : _texts[_texts.length - 1]) : null
  }
  if (!_numbers.length) return null
  const _sum = sumOf(_numbers)
  return _kind === 'avg' ? _sum / _numbers.length : _sum
}

/** 소수 더하기 오차(0.1 + 0.2)를 줄인다: 가장 긴 소수 자릿수에서 반올림. 행이 많을 수 있어 배열을 인자로 펼치지 않는다 */
export function sumOf(numbers: number[]): number {
  let _sum = 0
  let _places = 0
  for (const n of numbers) {
    _sum += n
    _places = Math.max(_places, decimalPlaces(n))
  }
  return roundTo(_sum, _places)
}

/** 소수 자릿수에서 반올림. 자릿수가 아주 길면(1e-12 등) 앞의 15자리만 남긴다 */
export function roundTo(value: number, places: number): number {
  if (places > 10) return Number(value.toPrecision(15))
  const _scale = 10 ** places
  return Math.round(value * _scale) / _scale
}

/** 합계 값 → 화면 글자. 칸의 summaryFormat이 이긴다. 숫자는 천 단위 쉼표, 평균은 소수 둘째 자리까지(금액은 정수) */
export function formatSummary<R = AnyRow>(column: CombGridColumn<R>, value: unknown, kind: SummaryKind | 'custom' = 'custom'): string {
  if (column.summaryFormat) return column.summaryFormat(value)
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    const _decimals = column.decimals ?? (column.editor === 'money' ? 0 : kind === 'avg' ? 2 : 10)
    return formatNumber(value, { maximumFractionDigits: _decimals, useGrouping: column.comma !== false })
  }
  return valueText(value)
}
