/**
 * 행 묶음 (DOM 없음): 같은 값을 가진 행을 제목 아래로 모은다.
 * 자료 행 사이에 제목을 섞지 않고, "몇 번째 행 앞에 어떤 제목이 오는지"(RowGroupMark)만 따로 돌려준다.
 */

/** 묶을 수 있는 최대 단계 */
export const MAX_ROW_GROUPS = 3

const KEY_SEPARATOR = '\u0001'

/** 묶음 하나 */
export interface RowGroup<R> {
  /** 바깥부터 이은 값 (rowGroupKey) */
  key: string
  /** 바깥 → 안쪽 값 글자 */
  path: string[]
  /** 0 = 맨 바깥 */
  level: number
  /** 이 묶음의 행 모두 (화면 순서) */
  rows: R[]
  /** 안쪽 묶음 (맨 안쪽이면 빈 배열) */
  children: RowGroup<R>[]
}

/** 제목 줄 자리: before번째 행 앞 */
export interface RowGroupMark<R> {
  group: RowGroup<R>
  before: number
  collapsed: boolean
}

/** 값 경로 → 묶음 키 */
export const rowGroupKey = (path: string[]): string => path.join(KEY_SEPARATOR)

/** 행을 묶음으로 나눈다. 묶음 순서는 처음 나온 순서, 묶음 안의 행 순서는 그대로 */
export function groupRows<R>(rows: R[], textsOf: ((row: R) => string)[], parent: string[] = []): RowGroup<R>[] {
  const _level = parent.length
  const _textOf = textsOf[_level]
  if (!_textOf) return []
  const _found = new Map<string, R[]>()
  for (const _row of rows) {
    const _text = _textOf(_row)
    const _list = _found.get(_text)
    if (_list) _list.push(_row)
    else _found.set(_text, [_row])
  }
  return [..._found].map(([text, list]) => {
    const _path = [...parent, text]
    return { key: rowGroupKey(_path), path: _path, level: _level, rows: list, children: groupRows(list, textsOf, _path) }
  })
}

/** 묶음 순서대로 모든 행 (접은 것도) */
export function groupedRows<R>(groups: RowGroup<R>[]): R[] {
  const _result: R[] = []
  const _walk = (list: RowGroup<R>[]) => {
    for (const _group of list) {
      if (_group.children.length) _walk(_group.children)
      else for (const _row of _group.rows) _result.push(_row)
    }
  }
  _walk(groups)
  return _result
}

/** 펼친 제목까지 모두 (저장용) */
export function groupMarks<R>(groups: RowGroup<R>[], offset = 0): RowGroupMark<R>[] {
  return arrangeGroups([], groups, () => false).marks.map((m) => ({ ...m, before: m.before + offset }))
}

/** 이 행이 페이지를 나누는 단위로 몇 번째인지 (0부터, arrangeGroups와 같은 셈). 없거나 접은 묶음 안이면 -1 */
export function unitOfRow<R>(pinned: R[], groups: RowGroup<R>[], isCollapsed: (key: string) => boolean, row: R): number {
  let _unit = pinned.indexOf(row)
  if (_unit >= 0) return _unit
  _unit = pinned.length
  const _find = (list: RowGroup<R>[]): boolean => list.some((group) => {
    if (isCollapsed(group.key)) { _unit++; return false }
    if (group.children.length) return _find(group.children)
    const _at = group.rows.indexOf(row)
    _unit += _at < 0 ? group.rows.length : _at
    return _at >= 0
  })
  return _find(groups) ? _unit : -1
}

export interface GroupedPage<R> {
  /** 화면에 보일 행 */
  rows: R[]
  marks: RowGroupMark<R>[]
  /** 이 페이지에 든 행 (접은 묶음의 행 포함): 합계용 */
  pageRows: R[]
  /** 페이지를 나누는 단위 수: 보이는 행 + 접은 묶음(하나로 셈) */
  units: number
  /** 앞 페이지들에 보이는 행 수 (접은 묶음의 행은 빼고) */
  rowsBefore: number
  /** 실제로 보이는 페이지 (1부터) */
  page: number
}

/**
 * 접힘과 페이지를 넣어 보일 행과 제목 자리를 정한다. pinned = 묶지 않고 맨 위에 둘 행.
 * 접은 묶음은 한 줄로 센다: 모두 접어도 제목이 한 페이지에 몰리지 않는다.
 * 페이지가 묶음 중간에서 시작하면 그 묶음 제목을 다시 보인다
 */
export function arrangeGroups<R>(pinned: R[], groups: RowGroup<R>[], isCollapsed: (key: string) => boolean, paging?: { page: number; size: number }): GroupedPage<R> {
  const _countUnits = (list: RowGroup<R>[]): number => list.reduce((sum, g) => sum + (isCollapsed(g.key) ? 1 : g.children.length ? _countUnits(g.children) : g.rows.length), 0)
  const _units = pinned.length + _countUnits(groups)
  const _page = paging ? Math.min(Math.max(1, paging.page), Math.max(1, Math.ceil(_units / paging.size))) : 1
  const _from = paging ? (_page - 1) * paging.size : 0
  const _to = paging ? _from + paging.size : Infinity
  const _rows: R[] = []
  const _pageRows: R[] = []
  const _marks: RowGroupMark<R>[] = []
  const _drawn = new Set<string>()
  let _unit = 0
  let _before = 0
  const _isInPage = () => _unit >= _from && _unit < _to
  const _add = (row: R) => { _rows.push(row); _pageRows.push(row) }
  const _open = (path: RowGroup<R>[]) => {
    for (const _group of path) {
      if (_drawn.has(_group.key)) continue
      _drawn.add(_group.key)
      _marks.push({ group: _group, before: _rows.length, collapsed: false })
    }
  }
  const _walk = (list: RowGroup<R>[], path: RowGroup<R>[]) => {
    for (const _group of list) {
      if (_unit >= _to) return
      if (isCollapsed(_group.key)) {
        if (_isInPage()) {
          _open(path)
          _marks.push({ group: _group, before: _rows.length, collapsed: true })
          for (const _row of _group.rows) _pageRows.push(_row)
        }
        _unit++
        continue
      }
      const _path = [...path, _group]
      if (_group.children.length) { _walk(_group.children, _path); continue }
      for (const _row of _group.rows) {
        if (_isInPage()) { _open(_path); _add(_row) }
        else if (_unit < _from) _before++
        _unit++
      }
    }
  }
  for (const _row of pinned) {
    if (_isInPage()) _add(_row)
    else if (_unit < _from) _before++
    _unit++
  }
  _walk(groups, [])
  return { rows: _rows, marks: _marks, pageRows: _pageRows, units: _units, rowsBefore: _before, page: _page }
}
