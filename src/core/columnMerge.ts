import { isFormattable } from './columnFormat.js'
import { isNumeric } from './edit.js'
import type { AnyRow, CombGridColumn } from './types.js'

/** 사용자가 컬럼마다 켜고 끄는 같은 값 합치기 (DOM 없음). 개발자가 정한 컬럼은 그대로 두고, 바꾼 컬럼만 새로 만든다 */

const listOf = (by: string | string[] | undefined): string[] => (by === undefined ? [] : Array.isArray(by) ? by : [by])

/**
 * 사용자가 합치기를 바꿀 수 있는 컬럼인지. 개발자가 mergeSame을 켠 컬럼은 끌 수 있다.
 * 새로 켜는 것은 글자 컬럼만: 우연히 같은 금액이 합쳐지면 한 건처럼 보이고, render로 그린 칸은 글자가 스크롤을 따라오지 않아 긴 묶음이 빈칸처럼 보인다.
 * 트리는 부모와 자식의 값이 이어져 있어 개발자가 켠 컬럼만
 */
export const canPickMerge = (column: CombGridColumn<any>, isTree = false): boolean =>
  column.mergeable !== false && isFormattable(column) && (!!column.mergeSame || (!isTree && !column.render && !isNumeric(column as CombGridColumn<AnyRow>)))

/**
 * 사용자가 새로 켠 컬럼이 끊기는 기준: 그 컬럼의 mergeBy, 없으면 같은 표의 다른 컬럼이 쓰는 mergeBy, 그것도 없으면 값만.
 * 기준이 없으면 다른 계약의 같은 값이 한 칸으로 합쳐진다
 */
function mergeByFor<R>(column: CombGridColumn<R>, columns: CombGridColumn<R>[]): string[] {
  const _by = listOf(column.mergeBy ?? columns.find((c) => c.key !== column.key && listOf(c.mergeBy).length)?.mergeBy)
  return _by.filter((key) => key !== column.key)
}

/** 개발자가 정한 컬럼 + 사용자가 고른 합치기. 바꾼 것이 없으면 받은 컬럼 그대로. columns = 개발자가 정한 컬럼 모두 */
export function applyMergePick<R>(column: CombGridColumn<R>, isOn: boolean | undefined, columns: CombGridColumn<R>[], isTree: boolean): CombGridColumn<R> {
  if (isOn === undefined || isOn === !!column.mergeSame || !canPickMerge(column, isTree)) return column
  if (!isOn) return { ...column, mergeSame: false }
  const _by = mergeByFor(column, columns)
  return { ...column, mergeSame: true, ...(_by.length ? { mergeBy: _by } : {}) }
}

/** 지금 합쳐 보이는 컬럼인지. 사용자가 바꿀 수 없게 한 컬럼(mergeable: false)은 표 전체를 꺼도 정한 대로 */
export const isMergedColumn = (column: CombGridColumn<any>, isOn: boolean): boolean => !!column.mergeSame && (isOn || column.mergeable === false)
