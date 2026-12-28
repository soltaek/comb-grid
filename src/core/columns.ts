import { groupPath, MAX_GROUP_DEPTH } from './columnOrder.js'
import type { GridFilters } from './filter.js'
import { normalizeTableAppearance } from './layers.js'
import { MAX_ROW_GROUPS } from './rowGroup.js'
import { isSelectColumn } from './selection.js'
import { formatOf } from './columnFormat.js'
import type { AnyRow, ColumnFormat, ColumnSetting, CombGridColumn, GridSettings, GridView, ResolvedColumn, RowColor } from './types.js'

/** 보기 이름 모두 */
export const GRID_VIEWS: readonly GridView[] = ['table', 'webzine', 'card', 'gallery']

/** 표에 나오는 컬럼인지 (text 자리는 카드에서만) */
export const isTableColumn = (column: CombGridColumn<any>): boolean => column.card !== 'text'

/**
 * 합치기 규칙: ② 고를 수 있는 컬럼 + ③ 사용자 설정 → 화면에 쓸 컬럼 (DOM 없음)
 *
 * - 설정이 없으면: 정의 순서, 표시는 컬럼의 visible(기본 true)
 * - 설정이 있으면: 설정 순서 → 설정에 없는 컬럼은 정의 순서로 뒤에 "숨김"으로 붙음(관리자가 새로 내놓은 컬럼)
 * - 설정에만 있고 정의에 없는 키(관리자가 뺀 컬럼)는 버림
 * - hideable:false 컬럼은 항상 보임
 * - 보이는 컬럼이 하나도 없으면 기본 표시로 되돌림
 * - 선택 컬럼(check·radio)은 설정과 상관없이 정의 순서대로 맨 앞에, 항상 보임
 */
export function resolveColumns<R = AnyRow>(all: CombGridColumn<R>[], settings?: GridSettings | null, mode: 'all' | 'width' = 'all'): ResolvedColumn<R>[] {
  const _fixed: ResolvedColumn<R>[] = all.filter(isSelectColumn).map((c) => ({ column: c, visible: true, width: c.width }))
  const _data = all.filter((c) => !isSelectColumn(c))
  if (mode === 'width') {
    // 너비만 따름: 순서·보이기는 정의대로, 너비는 설정에 있으면 그것
    const _byKey = new Map((settings?.columns ?? []).map((s) => [s.key, s]))
    return [..._fixed, ..._data.map((c) => ({ column: c, visible: c.visible !== false || c.hideable === false, width: c.width, ...ownParts(_byKey.get(c.key)) }))]
  }
  return [..._fixed, ...resolveDataColumns(_data, settings)]
}

/** 사용자가 정한 것만: 너비·줄 수·표시 */
function ownParts(setting: ColumnSetting | undefined): { width?: number; ownWidth?: number; lines?: number; pinRight?: boolean; format?: ColumnFormat } {
  const _format = formatOf(setting)
  return {
    ...(_format ? { format: _format } : {}),
    ...(setting?.width !== undefined ? { width: setting.width, ownWidth: setting.width } : {}),
    ...(setting?.lines !== undefined ? { lines: setting.lines } : {}),
    ...(setting?.pinRight !== undefined ? { pinRight: setting.pinRight } : {}),
  }
}

/** 이 표에서 쓰는 묶음 (바깥 → 안쪽 이름): 사용자가 옮긴 것, 없으면 정의 */
export function groupOf<R>(resolved: ResolvedColumn<R>): string[] {
  return resolved.group ?? groupPath(resolved.column.group)
}

function resolveDataColumns<R>(columns: CombGridColumn<R>[], settings?: GridSettings | null): ResolvedColumn<R>[] {
  const _byKey = new Map(columns.map((c) => [c.key, c]))
  const _saved = settings?.columns?.filter((s) => _byKey.has(s.key)) ?? []
  const _defaults = (): ResolvedColumn<R>[] => columns.map((c) => ({ column: c, visible: c.visible !== false || c.hideable === false, width: c.width }))
  if (!_saved.length) return _defaults()

  // 옮긴 묶음은 정의에 아직 있는 이름일 때만 따른다 (개발자가 묶음 이름을 바꾸거나 없애면 정의대로)
  const _groupNames = new Set(columns.flatMap((c) => groupPath(c.group)))
  const _movedGroup = (setting: ColumnSetting, column: CombGridColumn<R>): { group?: string[] } => {
    const _group = setting.group
    if (!_group || !_group.every((name) => _groupNames.has(name)) || _group.join('\n') === groupPath(column.group).join('\n')) return {}
    return { group: groupPath(_group) }
  }

  const _used = new Set<string>()
  const _result: ResolvedColumn<R>[] = []
  for (const _setting of _saved) {
    if (_used.has(_setting.key)) continue
    _used.add(_setting.key)
    const _column = _byKey.get(_setting.key)!
    _result.push({ column: _column, visible: _setting.visible || _column.hideable === false, width: _column.width, ...ownParts(_setting), ..._movedGroup(_setting, _column) })
  }
  // 설정에 없는 칸 = 설정한 뒤에 새로 생긴 칸: 정의에서 바로 앞 칸 뒤에 넣는다(같은 묶음 근처에 오게). 앞 칸이 없으면 맨 앞.
  // 기본은 숨김(사용자가 고른 화면을 함부로 안 바꿈), newVisible이면 보임
  columns.forEach((_column, _index) => {
    if (_used.has(_column.key)) return
    _used.add(_column.key)
    const _visible = _column.hideable === false || (!!_column.newVisible && _column.visible !== false)
    const _entry: ResolvedColumn<R> = { column: _column, visible: _visible, width: _column.width, isNew: true }
    let _at = 0
    for (let _before = _index - 1; _before >= 0; _before--) {
      const _found = _result.findIndex((r) => r.column.key === columns[_before].key)
      if (_found >= 0) { _at = _found + 1; break }
    }
    _result.splice(_at, 0, _entry)
  })
  return _result.some((r) => r.visible) ? _result : _defaults()
}

/**
 * 화면 상태 → 저장할 설정 컬럼 (정의에 있는 것만, 순서 그대로)
 * 너비는 사용자가 정한 것만 저장한다. 그래야 관리자가 기본 너비를 바꾸면 따라간다.
 */
export function toColumnSettings<R = AnyRow>(resolved: ResolvedColumn<R>[]): ColumnSetting[] {
  return resolved.filter((r) => !isSelectColumn(r.column)).map((entry) => {
    const _setting: ColumnSetting = { key: entry.column.key, visible: entry.visible }
    const _width = entry.ownWidth ?? (typeof entry.width === 'number' && entry.width !== entry.column.width ? entry.width : undefined)
    if (_width !== undefined) _setting.width = _width
    if (entry.lines !== undefined) _setting.lines = entry.lines
    if (entry.group) _setting.group = [...entry.group]
    if (entry.pinRight !== undefined) _setting.pinRight = entry.pinRight
    return Object.assign(_setting, entry.format)
  })
}

/** 저장소에서 읽은 값을 믿을 수 있는 모양으로 다듬는다. 모양이 틀리면 null */
export function normalizeSettings(raw: unknown): GridSettings | null {
  if (!raw || typeof raw !== 'object') return null
  const _object = raw as Record<string, unknown>
  if (_object.v !== 1) return null
  const _result: GridSettings = { v: 1 }
  if (Array.isArray(_object.columns)) {
    _result.columns = _object.columns
      .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && typeof (c as Record<string, unknown>).key === 'string')
      .map((entry) => {
        const _setting: ColumnSetting = { key: entry.key as string, visible: entry.visible !== false }
        if (typeof entry.width === 'number' && entry.width > 0) _setting.width = entry.width
        if (typeof entry.lines === 'number' && [0, 1, 2, 3].includes(entry.lines)) _setting.lines = entry.lines
        if (Array.isArray(entry.group)) _setting.group = entry.group.filter((g): g is string => typeof g === 'string' && g !== '').slice(0, MAX_GROUP_DEPTH)
        if (typeof entry.pinRight === 'boolean') _setting.pinRight = entry.pinRight
        return Object.assign(_setting, formatOf(entry))
      })
  }
  if (Array.isArray(_object.sort)) {
    _result.sort = _object.sort
      .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && typeof (s as Record<string, unknown>).key === 'string')
      .map((s) => ({ key: s.key as string, direction: s.direction === 'DESC' ? 'DESC' : 'ASC' }))
  }
  if (typeof _object.freeze === 'number' && Number.isInteger(_object.freeze) && _object.freeze >= 0) _result.freeze = _object.freeze
  if (typeof _object.freezeRows === 'number' && Number.isInteger(_object.freezeRows) && _object.freezeRows >= 0) _result.freezeRows = _object.freezeRows
  const _viewOf = (value: unknown) => GRID_VIEWS.find((v) => v === value)
  const _view = _viewOf(_object.view)
  const _wideView = _viewOf(_object.wideView)
  if (_view) _result.view = _view
  if (_wideView) _result.wideView = _wideView
  if (typeof _object.pageSize === 'number' && Number.isInteger(_object.pageSize) && _object.pageSize >= 0) _result.pageSize = _object.pageSize
  if (_object.pagingStyle === 'block' || _object.pagingStyle === 'slide' || _object.pagingStyle === 'ellipsis') _result.pagingStyle = _object.pagingStyle
  if (typeof _object.filterRow === 'boolean') _result.filterRow = _object.filterRow
  if (typeof _object.floatingHeader === 'boolean') _result.floatingHeader = _object.floatingHeader
  if (typeof _object.groupHeader === 'boolean') _result.groupHeader = _object.groupHeader
  if (typeof _object.headerRows === 'number' && [1, 2, 3].includes(_object.headerRows)) _result.headerRows = _object.headerRows
  if (_object.treeView === 'tree' || _object.treeView === 'flat') _result.treeView = _object.treeView
  if (Array.isArray(_object.groupBy)) _result.groupBy = _object.groupBy.filter((k): k is string => typeof k === 'string').slice(0, MAX_ROW_GROUPS)
  if (typeof _object.merge === 'boolean') _result.merge = _object.merge
  if (typeof _object.summary === 'boolean') _result.summary = _object.summary
  if (_object.appearance && typeof _object.appearance === 'object') _result.appearance = normalizeTableAppearance(_object.appearance)
  const _marks = _object.marks as { strike?: unknown; color?: unknown } | undefined
  if (_marks && typeof _marks === 'object') {
    const _strike = Array.isArray(_marks.strike) ? [...new Set(_marks.strike.filter((k): k is string => typeof k === 'string'))].slice(-500) : []
    const _color = _marks.color && typeof _marks.color === 'object'
      ? Object.entries(_marks.color).filter((e): e is [string, RowColor] => e[1] === 'yellow' || e[1] === 'green' || e[1] === 'red').slice(-500)
      : []
    if (_strike.length || _color.length) _result.marks = { ...(_strike.length ? { strike: _strike } : {}), ...(_color.length ? { color: Object.fromEntries(_color) } : {}) }
  }
  if (_object.filters && typeof _object.filters === 'object' && !Array.isArray(_object.filters)) {
    const _filters: GridFilters = {}
    const _texts = (list: unknown[]) => list.filter((v): v is string => typeof v === 'string')
    for (const [key, raw] of Object.entries(_object.filters as Record<string, unknown>)) {
      if (!raw || typeof raw !== 'object') continue
      const _entry = raw as Record<string, unknown>
      if (typeof _entry.text === 'string' && _entry.text.trim()) _filters[key] = { text: _entry.text }
      else if (Array.isArray(_entry.values)) _filters[key] = { values: _texts(_entry.values) }
      else if (Array.isArray(_entry.except)) _filters[key] = { except: _texts(_entry.except) }
    }
    if (Object.keys(_filters).length) _result.filters = _filters
  }
  return _result
}

/** 컬럼의 셀 값 */
export function cellValue<R = AnyRow>(column: CombGridColumn<R>, row: R): unknown {
  return column.value ? column.value(row) : (row as Record<string, unknown> | null)?.[column.key]
}
