/** 컬럼 너비의 합이 표 상자보다 좁을 때 남는 자리 (DOM 없음) */
import { isSelectColumn } from './selection.js'
import type { ResolvedColumn } from './types.js'

/** 선택 컬럼은 폭이 늘 같아 세지 않는다 */
const isCounted = (resolved: ResolvedColumn<any>): boolean => !isSelectColumn(resolved.column)

/** 모든 컬럼의 너비가 px로 정해졌는지 */
export const isAllSized = (visible: readonly ResolvedColumn<any>[]): boolean => visible.every((v) => !isCounted(v) || typeof v.width === 'number')

/**
 * 남는 자리를 받을 곳.
 * - 'all': 브라우저가 나눈다. 너비 없는 컬럼이 있으면 그 컬럼이, 없으면 모든 컬럼이 비율대로 늘어난다
 * - 컬럼 번호: 그 컬럼만 늘어난다
 * - 'none': 비워 둔다 (표가 상자보다 좁아진다)
 *
 * 사용자가 너비를 정한 표에서 모두 비율대로 늘리면, 끌어 놓은 컬럼이 놓은 자리보다 넓어진다.
 * 그래서 끝 컬럼만 늘리고, 끝 컬럼의 너비도 사용자가 정했으면 비워 둔다
 */
export function spareWidthPlace(visible: readonly ResolvedColumn<any>[]): 'all' | 'none' | number {
  if (!isAllSized(visible) || !visible.some((v) => v.ownWidth !== undefined)) return 'all'
  const _last = visible.reduce((last, v, i) => (isCounted(v) && v.column.resizable !== false ? i : last), -1)
  return _last < 0 || visible[_last].ownWidth !== undefined ? 'none' : _last
}
