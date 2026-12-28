import { isNumeric } from './edit.js'
import { isImageColumn } from './images.js'
import type { AnyRow, CombGridColumn } from './types.js'

/** 줄 수를 정하지 않은 글자 컬럼에 보일 줄 수: 아주 긴 글 하나가 행을 화면만큼 키우지 않게 */
const DEFAULT_LINES = 3

/** 그리드가 글자로 그리는 컬럼인지. 숫자와 직접 그리는 칸(render, 그림, 작은 선)은 줄 수를 정하지 않으면 자르지 않는다 */
const isPlainText = (column: CombGridColumn<any>): boolean =>
  !column.render && !column.spark && !column.bar && !isImageColumn(column) && !isNumeric(column as CombGridColumn<AnyRow>)

/** 줄 수를 정하지 않았을 때 보일 줄 수 (0 = 모두). isClip = 설정 "긴 글자"가 한 줄 */
export const defaultLinesOf = (column: CombGridColumn<any>, isClip: boolean): number => (isClip ? 1 : isPlainText(column) ? DEFAULT_LINES : 0)
