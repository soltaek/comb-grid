import type { SortColorName } from './appearance.js'
import { isNumeric } from './edit.js'
import { formatSummary } from './summary.js'
import type { AnyRow, ColumnFormat, CombGridColumn } from './types.js'

/**
 * 사용자가 컬럼마다 바꾸는 표시: 굵게·기울임·글자색·글자 위치·쉼표·합계 줄 (DOM 없음). 같은 값 합치기(merge)는 columnMerge.ts가 덮는다.
 * 개발자가 정한 컬럼은 그대로 두고, 화면에 쓸 때 사용자가 바꾼 항목만 덮은 컬럼을 만든다
 */

/** 글자색으로 고를 색. 이름은 언어 파일의 sortColors */
export const FORMAT_COLORS: { name: SortColorName; value: string }[] = [
  { name: 'gray', value: '#8a919c' },
  { name: 'blue', value: '#2f6fdb' },
  { name: 'green', value: '#2e9d5b' },
  { name: 'orange', value: '#e07b18' },
  { name: 'red', value: '#d64545' },
  { name: 'purple', value: '#7b4fd6' },
]

const ALIGNS = ['left', 'center', 'right'] as const
const SUMMARIES = ['none', 'sum', 'avg', 'count'] as const

export const isColorCode = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

/** 표시를 바꿀 수 있는 컬럼인지: 글자나 숫자가 나오는 컬럼 */
export const isFormattable = (column: CombGridColumn<any>): boolean =>
  (column.type ?? 'data') === 'data' && !column.image && !column.spark && column.editor !== 'checkbox' && column.editor !== 'image'

/** 저장된 값에서 표시만 골라 다듬는다. 모르는 값은 버리고, 남은 것이 없으면 undefined */
export function formatOf(raw: Partial<Record<keyof ColumnFormat, unknown>> | null | undefined): ColumnFormat | undefined {
  if (!raw) return undefined
  const _format: ColumnFormat = {}
  if (typeof raw.bold === 'boolean') _format.bold = raw.bold
  if (typeof raw.italic === 'boolean') _format.italic = raw.italic
  if (isColorCode(raw.color)) _format.color = raw.color.toLowerCase()
  const _align = ALIGNS.find((v) => v === raw.align)
  if (_align) _format.align = _align
  if (typeof raw.comma === 'boolean') _format.comma = raw.comma
  const _summary = SUMMARIES.find((v) => v === raw.summary)
  if (_summary) _format.summary = _summary
  if (typeof raw.merge === 'boolean') _format.merge = raw.merge
  return Object.keys(_format).length ? _format : undefined
}

/** 합계가 아닌 값은 합계 줄에서 이름을 붙인다 (합계로 읽히지 않게) */
export interface SummaryNames {
  avg: string
  count: string
}

/** 개발자가 정한 컬럼 + 사용자가 바꾼 표시. 바꾼 것이 없으면 받은 컬럼 그대로 */
export function applyFormat<R>(column: CombGridColumn<R>, format: ColumnFormat | undefined, names: SummaryNames): CombGridColumn<R> {
  if (!format || !isFormattable(column)) return column
  const { summary: _summary, comma: _comma, merge: _merge, ..._look } = format
  const _next: CombGridColumn<R> = { ...column, ..._look }
  const _isNumber = isNumeric(column as CombGridColumn<AnyRow>)
  if (_comma !== undefined && _isNumber) _next.comma = _comma
  if (_summary === undefined || (!_isNumber && (_summary === 'sum' || _summary === 'avg'))) return _next
  if (_summary === 'none') {
    delete _next.summary
    delete _next.summaryFormat
    return _next
  }
  if (_summary === column.summary) return _next
  _next.summary = _summary
  delete _next.summaryFormat
  if (_summary !== 'sum') {
    const _plain = { ..._next }
    _next.summaryFormat = (value) => (value === null || value === undefined ? '' : `${names[_summary]} ${formatSummary(_plain, value, _summary)}`)
  }
  return _next
}

/** 굵게·기울임·글자색을 칸에 입힌다. 색은 클래스와 변수로: 취소선·음수처럼 뜻이 있는 색이 이긴다 */
export function paintFormat(node: HTMLElement, column: CombGridColumn<any>): void {
  if (column.bold) node.classList.add('cg-bold')
  if (column.italic) node.classList.add('cg-italic')
  if (!column.color) return
  node.classList.add('cg-colored')
  node.style.setProperty('--cg-cell-color', column.color)
}
