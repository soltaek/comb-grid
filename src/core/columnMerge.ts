import { isFormattable } from './columnFormat.js'
import { cellValue } from './columns.js'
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

/**
 * 그 컬럼의 합치기를 끊는 앞쪽 컬럼: 보이는 순서로 앞에 있는, 지금 합쳐 보이는 컬럼. 앞 묶음이 끝나면 뒤 컬럼도 끊는다(같은 품목이라도 거래처가 바뀌면 다른 칸).
 * 합치지 않는 컬럼(번호·금액)은 보지 않는다. 보면 맨 앞에 번호가 있는 표는 아무것도 합쳐지지 않는다. columns = 보이는 컬럼을 보이는 순서로
 */
export const mergeParents = <R>(column: CombGridColumn<R>, columns: CombGridColumn<R>[], isOn: boolean): CombGridColumn<R>[] =>
  columns.slice(0, Math.max(0, columns.findIndex((c) => c.key === column.key))).filter((c) => isMergedColumn(c, isOn))

/**
 * 합치기를 견줄 열쇠를 만드는 함수: 이어진 두 행의 열쇠가 같으면 한 칸이다. 화면과 엑셀이 함께 쓴다.
 * null = 합치지 않는다 (그 칸이나 앞쪽 합친 컬럼의 칸이 빈 값). all = mergeBy가 가리키는 숨은 컬럼까지
 */
export function mergeKeyer<R>(column: CombGridColumn<R>, columns: CombGridColumn<R>[], all: CombGridColumn<R>[], isOn: boolean): (row: R) => string | null {
  const _chain = [...mergeParents(column, columns, isOn), column]
  const _by = [...new Set(_chain.flatMap((c) => listOf(c.mergeBy)))].flatMap((key) => all.find((c) => c.key === key) ?? [])
  return (row) => {
    const _values = _chain.map((c) => cellValue(c, row))
    if (_values.some((v) => v === null || v === undefined || v === '')) return null
    return [..._values, ..._by.map((c) => cellValue(c, row))].map((v) => String(v ?? '')).join('\u0001')
  }
}

/** 서버에서 엑셀을 만들 때 넘길 기준: 앞쪽 합친 컬럼과 모든 mergeBy. 값과 이것만 견주면 화면과 같다 */
export function mergeByKeys<R>(column: CombGridColumn<R>, columns: CombGridColumn<R>[], isOn: boolean): string[] {
  const _parents = mergeParents(column, columns, isOn)
  return [...new Set([..._parents.map((c) => c.key), ...[..._parents, column].flatMap((c) => listOf(c.mergeBy))])].filter((key) => key !== column.key)
}
