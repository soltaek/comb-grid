/**
 * 트리 (부모-자식 행) 계산. DOM 없음.
 * 데이터는 평평한 rows + 행마다 부모 키. 부모가 없거나 못 찾으면(다른 쪽에 있음·지워짐) 맨 위 행으로 본다.
 * 부모를 따라가다 제자리로 돌아오는 행(순환)도 끊어서 맨 위 행으로 본다 — 잘못된 데이터로 행이 사라지지 않게.
 */

export interface TreeIndex<R> {
  /** 맨 위 행 (rows 순서) */
  roots: R[]
  /** 부모 키 → 자식 행 (rows 순서) */
  children: Map<string, R[]>
  /** 행 키 → 부모 키 (맨 위 행은 없음) */
  parent: Map<string, string>
  /** 행 키 → 깊이 (맨 위 = 0) */
  level: Map<string, number>
  /** 행 키 → 행 */
  byKey: Map<string, R>
}

/** rows로 트리 색인 만들기 */
export function buildTreeIndex<R>(rows: R[], keyOf: (row: R) => string, parentOf: (row: R) => string | null | undefined): TreeIndex<R> {
  const _byKey = new Map<string, R>()
  for (const _row of rows) _byKey.set(keyOf(_row), _row)
  const _parent = new Map<string, string>()
  for (const _row of rows) {
    const _key = keyOf(_row)
    const _raw = parentOf(_row)
    const _p = _raw === null || _raw === undefined || _raw === '' ? '' : String(_raw)
    if (_p && _p !== _key && _byKey.has(_p)) _parent.set(_key, _p)
  }
  // 순환 끊기: 부모를 따라 올라가다 이미 지나온 행을 만나면 그 행의 부모를 지운다
  for (const _start of _parent.keys()) {
    const _seen = new Set<string>([_start])
    let _at = _start
    while (_parent.has(_at)) {
      const _next = _parent.get(_at)!
      if (_seen.has(_next)) {
        _parent.delete(_at)
        break
      }
      _seen.add(_next)
      _at = _next
    }
  }
  const _children = new Map<string, R[]>()
  const _roots: R[] = []
  for (const _row of rows) {
    const _p = _parent.get(keyOf(_row))
    if (_p === undefined) _roots.push(_row)
    else {
      const _list = _children.get(_p)
      if (_list) _list.push(_row)
      else _children.set(_p, [_row])
    }
  }
  const _level = new Map<string, number>()
  const _walk = (list: R[], depth: number) => {
    for (const _row of list) {
      const _key = keyOf(_row)
      _level.set(_key, depth)
      const _kids = _children.get(_key)
      if (_kids) _walk(_kids, depth + 1)
    }
  }
  _walk(_roots, 0)
  return { roots: _roots, children: _children, parent: _parent, level: _level, byKey: _byKey }
}

/**
 * 트리 순서로 펼치기: 부모 다음에 자식들(깊이 우선).
 * sortSiblings: 같은 부모 아래 형제끼리만 정렬. isCollapsed: 접힌 부모의 자식은 뺀다(없으면 모두)
 */
export function flattenTree<R>(
  index: TreeIndex<R>,
  keyOf: (row: R) => string,
  options: { roots?: R[]; sortSiblings?: (list: R[]) => R[]; isCollapsed?: (key: string) => boolean } = {},
): R[] {
  const _out: R[] = []
  const _sort = options.sortSiblings ?? ((list: R[]) => list)
  const _walk = (list: R[]) => {
    for (const _row of _sort(list)) {
      _out.push(_row)
      const _key = keyOf(_row)
      const _kids = index.children.get(_key)
      if (_kids && !options.isCollapsed?.(_key)) _walk(_kids)
    }
  }
  _walk(options.roots ?? index.roots)
  return _out
}

/** 남길 행 + 그 조상들 (all 순서). 거르기에 걸린 자식이 있으면 부모도 보이게 */
export function withAncestors<R>(kept: R[], all: R[], keyOf: (row: R) => string, index: TreeIndex<R>): R[] {
  const _want = new Set(kept.map(keyOf))
  for (const _row of kept) {
    let _p = index.parent.get(keyOf(_row))
    while (_p !== undefined && !_want.has(_p)) {
      _want.add(_p)
      _p = index.parent.get(_p)
    }
  }
  return all.filter((r) => _want.has(keyOf(r)))
}

/** 자손 키 모두 (자기 빼고, 깊이 우선) */
export function descendantKeys<R>(index: TreeIndex<R>, keyOf: (row: R) => string, key: string): string[] {
  const _out: string[] = []
  const _walk = (k: string) => {
    for (const _child of index.children.get(k) ?? []) {
      const _ck = keyOf(_child)
      _out.push(_ck)
      _walk(_ck)
    }
  }
  _walk(key)
  return _out
}

/** 자손 수 (자기 빼고) */
export function descendantCount<R>(index: TreeIndex<R>, keyOf: (row: R) => string, key: string): number {
  return descendantKeys(index, keyOf, key).length
}
