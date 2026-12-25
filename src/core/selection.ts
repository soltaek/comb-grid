import type { AnyRow, CombGridColumn, SelectionMode } from './types.js'

/** 선택 컬럼(체크·라디오)인지. 선택 컬럼은 개인 설정(고르기·순서·너비)에서 빠지고 항상 맨 앞에 보인다 */
export const isSelectColumn = <R = AnyRow>(c: CombGridColumn<R>): boolean => c.type === 'check' || c.type === 'radio'

/** 컬럼 정의에서 선택 방식을 정한다: 체크 컬럼이 있으면 여러 개, 라디오면 하나, 없으면 선택 없음 */
export function selectionModeOf<R = AnyRow>(columns: CombGridColumn<R>[]): SelectionMode {
  const _column = columns.find(isSelectColumn)
  return _column ? (_column.type === 'check' ? 'multi' : 'single') : 'none'
}

/** 한 행 누름: 여러 개면 켜고 끄기, 하나면 그 행만 (라디오는 다시 눌러도 꺼지지 않음) */
export function toggleKey(selected: readonly string[], key: string, mode: SelectionMode): string[] {
  if (mode === 'none') return [...selected]
  if (mode === 'single') return [key]
  return selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]
}

/**
 * Shift+누름: 앞서 누른 행(anchor)부터 이번 행까지를 이번 행의 새 상태(on)로 맞춘다.
 * ordered = 화면에 보이는 순서의 선택 가능한 행 키
 */
export function rangeSelect(selected: readonly string[], ordered: readonly string[], anchor: string, key: string, shouldSelect: boolean): string[] {
  const _anchorIndex = ordered.indexOf(anchor)
  const _keyIndex = ordered.indexOf(key)
  if (_anchorIndex < 0 || _keyIndex < 0) return toggleKey(selected, key, 'multi')
  const _range = ordered.slice(Math.min(_anchorIndex, _keyIndex), Math.max(_anchorIndex, _keyIndex) + 1)
  return shouldSelect ? union(selected, _range) : without(selected, _range)
}

// 수만 행도 고를 수 있어 배열 대신 Set으로 찾는다
const union = (list: readonly string[], more: readonly string[]) => [...new Set([...list, ...more])]
const without = (list: readonly string[], remove: readonly string[]) => {
  const _remove = new Set(remove)
  return list.filter((k) => !_remove.has(k))
}

/** 머리글 "전체 선택" 상태 */
export function allState(selected: readonly string[], selectable: readonly string[]): 'none' | 'some' | 'all' {
  if (!selectable.length) return 'none'
  const _selected = new Set(selected)
  const _selectedCount = selectable.filter((k) => _selected.has(k)).length
  return _selectedCount === 0 ? 'none' : _selectedCount === selectable.length ? 'all' : 'some'
}

/** 머리글 "전체 선택" 누름: 모두 켜져 있으면 이 목록만 끄고, 아니면 이 목록을 모두 켠다 (다른 페이지에서 고른 것은 그대로) */
export function toggleAll(selected: readonly string[], selectable: readonly string[]): string[] {
  return allState(selected, selectable) === 'all' ? without(selected, selectable) : union(selected, selectable)
}
