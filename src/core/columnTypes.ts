import type { AnyRow, CombGridColumn, ColumnTypeDefinition } from './types.js'

/**
 * 컬럼 타입 등록 (DOM 없음).
 * 타입 = 컬럼 기본값 묶음 + 그리는 법. 컬럼 { type: 'link' }이면 등록한 기본값 위에 컬럼에 적은 값을 덮는다.
 * 정의가 JSON(관리자 컬럼 정의)이어도 "type": "link"처럼 이름만 적으면 된다.
 * 그리드 안의 판단(편집·검사·선택)은 바탕 종류(data·check·radio·button)로 하므로, 합친 뒤 type은 바탕 종류가 된다.
 */

/** 이름만으로 바탕 종류인 것 (등록 없이 그대로) */
const BASE_TYPES = new Set(['data', 'check', 'radio'])

const registry = new Map<string, ColumnTypeDefinition<any>>()

/** 앱 전체에서 쓸 컬럼 타입 등록 (같은 이름이면 바꿈) */
export function defineColumnType<R = AnyRow>(name: string, definition: ColumnTypeDefinition<R>): void {
  if (!name || BASE_TYPES.has(name)) throw new Error(`CombGrid: '${name}' cannot be used as a column type name`)
  registry.set(name, definition)
}

/** 등록한 타입 정의 (없으면 undefined) */
export function getColumnType<R = AnyRow>(name: string): ColumnTypeDefinition<R> | undefined {
  return registry.get(name)
}

const warned = new Set<string>()

/** 타입 이름 → 바탕까지 펼친 기본값 (type은 바탕 종류). 그리드 타입이 먼저, 고리는 8단계까지 */
function flatten<R>(name: string, local: Record<string, ColumnTypeDefinition<R>> | undefined, depth = 0): ColumnTypeDefinition<R> | null {
  const _definition = local?.[name] ?? (registry.get(name) as ColumnTypeDefinition<R> | undefined)
  if (!_definition || depth > 8) return null
  const _base = _definition.type
  // 바탕이 자기 이름(기본 제공 button처럼)이거나 바탕 종류면 여기서 끝
  if (!_base || _base === name || BASE_TYPES.has(_base)) return { ..._definition, type: _base ?? 'data' }
  const _parent = flatten(_base, local, depth + 1)
  if (!_parent) return { ..._definition, type: 'data' }
  return { ..._parent, ..._definition, ...mergeNested(_parent, _definition), type: _parent.type, cellClassName: joinClass(_parent.cellClassName, _definition.cellClassName) }
}

/** image·spark 옵션은 통째로 덮지 않고 적은 항목만 덮는다 (타입에 크기, 컬럼에 올리기 함수를 따로 적을 수 있게) */
const mergeNested = <R>(base: ColumnTypeDefinition<R>, over: ColumnTypeDefinition<R>) => ({
  ...(base.image && over.image ? { image: { ...base.image, ...over.image } } : {}),
  ...(base.spark && over.spark ? { spark: { ...base.spark, ...over.spark } } : {}),
})

const joinClass = (...names: (string | undefined)[]) => names.filter(Boolean).join(' ') || undefined

/**
 * 컬럼 정의 펼치기: 등록 타입이면 기본값 위에 컬럼 값을 덮고, cellClassName에 cg-type-이름을 더한다.
 * 타입이 없거나 바탕 종류면 같은 객체를 그대로 돌려준다. 모르는 타입은 data로 (콘솔에 한 번 알림)
 */
export function expandColumns<R = AnyRow>(columns: CombGridColumn<R>[], local?: Record<string, ColumnTypeDefinition<R>>): CombGridColumn<R>[] {
  return columns.map((column) => {
    const _name = column.type
    if (!_name || BASE_TYPES.has(_name)) return column
    const _definition = flatten(_name, local)
    if (!_definition) {
      if (!warned.has(_name)) {
        warned.add(_name)
        console.warn(`CombGrid: unknown column type '${_name}' (${column.key}), treated as 'data'`)
      }
      return { ...column, type: 'data' }
    }
    const _expanded = {
      ..._definition,
      ...column,
      ...mergeNested(_definition, column),
      type: _definition.type,
      cellClassName: joinClass(_definition.cellClassName, column.cellClassName, `cg-type-${_name}`),
    } as CombGridColumn<R>
    // 이미지 칸은 그림만큼만 (너비가 없으면 표의 남는 폭을 나눠 가져 넓게 벌어진다)
    if (_expanded.editor === 'image' && _expanded.width === undefined) _expanded.width = (_expanded.image?.width ?? 40) + 24
    if (_expanded.spark && _expanded.width === undefined) _expanded.width = (_expanded.spark.width ?? 100) + 24
    return _expanded
  })
}
