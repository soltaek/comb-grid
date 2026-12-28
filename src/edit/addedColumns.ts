import type { AnyRow, CombGridColumn } from '../core/types.js'

/** 사용자가 더한 컬럼의 종류 */
export type AddedColumnType = 'text' | 'number' | 'date' | 'checkbox'

/** 사용자가 더한 컬럼 (저장할 수 있는 JSON). 값은 행의 key 필드에 들어간다 */
export interface AddedColumn {
  key: string
  title: string
  type: AddedColumnType
  /** 이 컬럼 바로 뒤에 놓는다. null이면 맨 앞, 없거나 그 컬럼이 없어졌으면 맨 끝 */
  after?: string | null
}

export const ADDED_TYPES: readonly AddedColumnType[] = ['text', 'number', 'date', 'checkbox']
/** 사용자가 적는 컬럼 이름의 최대 글자 수 */
export const COLUMN_TITLE_LIMIT = 100

/** 저장해 둔 목록을 믿을 수 있는 모양으로 (모양이 틀린 것과 키가 겹치는 것은 버린다) */
export function normalizeAdded(raw: unknown): AddedColumn[] {
  if (!Array.isArray(raw)) return []
  const _used = new Set<string>()
  return raw.flatMap((entry): AddedColumn[] => {
    if (!entry || typeof entry !== 'object') return []
    const { key, title, type, after } = entry as Record<string, unknown>
    if (typeof key !== 'string' || !key || typeof title !== 'string' || _used.has(key)) return []
    _used.add(key)
    return [{ key, title, type: ADDED_TYPES.find((t) => t === type) ?? 'text', ...(typeof after === 'string' || after === null ? { after } : {}) }]
  })
}

/**
 * 사용자가 더한 컬럼을 정의에 끼운다: after 컬럼 바로 뒤, null이면 맨 앞, 그 컬럼이 없어졌으면 맨 끝.
 * 같은 묶음의 두 컬럼 사이면 그 묶음에 넣는다 (묶음 머리글이 둘로 갈라지지 않게)
 */
export function insertAdded<R = AnyRow>(columns: CombGridColumn<R>[], added: readonly AddedColumn[]): CombGridColumn<R>[] {
  if (!added.length) return columns
  const _list = [...columns]
  const _hasFilter = columns.some((c) => !!c.filter)
  for (const { key, title, type, after } of added) {
    if (_list.some((c) => c.key === key)) continue
    const _found = after === undefined ? -1 : _list.findIndex((c) => c.key === after)
    const _at = after === null ? 0 : _found < 0 ? _list.length : _found + 1
    const _group = _list[_at - 1]?.group
    const _isInside = !!_group && !!_list[_at] && JSON.stringify(_list[_at].group) === JSON.stringify(_group)
    _list.splice(_at, 0, {
      key,
      title,
      width: type === 'checkbox' ? 80 : 120,
      editable: true,
      newVisible: true,
      ...(type === 'text' ? {} : { editor: type }),
      ...(_hasFilter ? { filter: true } : {}),
      ...(_isInside ? { group: _group } : {}),
    } as CombGridColumn<R>)
  }
  return _list
}

/** 겹치지 않는 키: col1, col2 … (지운 컬럼의 값이 행에 남아 있을 수 있어 행에 있는 이름도 피한다) */
export function newColumnKey(columns: readonly CombGridColumn<any>[], rows: readonly unknown[]): string {
  const _used = new Set(columns.map((c) => c.key))
  for (const _row of rows) if (_row && typeof _row === 'object') for (const _name of Object.keys(_row)) _used.add(_name)
  for (let i = 1; ; i++) if (!_used.has(`col${i}`)) return `col${i}`
}
