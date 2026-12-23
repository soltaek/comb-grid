/**
 * 칸 순서 규칙: 묶음(group) 칸은 자기 묶음 안에서만 옮기고, 묶음 없는 칸은 묶음 가운데에 끼지 않는다.
 * 묶음을 통째로 옮길 때도 다른 묶음을 쪼개지 않고, 안쪽 묶음은 바깥 묶음 안에서만 옮긴다.
 * 묶음은 두 단계까지: group: 'A' 또는 ['A', 'B'] (바깥 → 안쪽). groupMove: 'free'면 규칙 없이 자유롭게. DOM 없음
 */
export interface OrderItem {
  key: string
  group?: string | readonly string[]
}

/** 묶음 단계 수 상한 (머리글은 묶음 2단 + 칸 제목 = 3단) */
export const MAX_GROUP_DEPTH = 2

let warnedDepth = false

/** 묶음 경로: 'A' → ['A'], ['A','B'] → 그대로, 없으면 []. 3단계 이상은 앞의 2개만 (개발 중 경고 한 번) */
export function groupPath(group: string | readonly string[] | undefined | null): string[] {
  if (!group) return []
  if (typeof group === 'string') return [group]
  const _path = group.filter((g) => typeof g === 'string' && g !== '')
  if (_path.length > MAX_GROUP_DEPTH && !warnedDepth) {
    warnedDepth = true
    console.warn(`[comb-grid] group supports up to ${MAX_GROUP_DEPTH} levels; using the first ${MAX_GROUP_DEPTH}:`, group)
  }
  return _path.slice(0, MAX_GROUP_DEPTH)
}

/** 묶음 한 덩어리: 목록에서 이어진 같은 묶음(level 단계까지 같은 경로) 칸 [start, end] (end 포함) */
export interface GroupRun {
  /** 그 단계의 묶음 이름 */
  group: string
  /** 바깥부터 그 단계까지 경로 */
  path: string[]
  level: number
  start: number
  end: number
}

const samePrefix = (a: string[], b: string[], length: number) => a.length >= length && b.length >= length && a.slice(0, length).every((x, i) => x === b[i])

/** level 단계(0 = 바깥) 묶음 덩어리들 */
export function groupRuns(list: OrderItem[], level = 0): GroupRun[] {
  const _paths = list.map((x) => groupPath(x.group))
  const _runs: GroupRun[] = []
  _paths.forEach((path, i) => {
    if (path.length <= level) return
    const _last = _runs[_runs.length - 1]
    if (_last && _last.end === i - 1 && samePrefix(_paths[i - 1], path, level + 1)) _last.end = i
    else _runs.push({ group: path[level], path: path.slice(0, level + 1), level, start: i, end: i })
  })
  return _runs
}

/**
 * 넣을 자리(insert 위치, 0..length) 고치기: prefix 묶음 안으로 자르고, level 단계 묶음 가운데면 가까운 묶음 끝으로
 * (아래로 옮기는 중이면 뒤 끝, 위면 앞 끝)
 */
function place(list: OrderItem[], to: number, prefix: string[], level: number, downward: boolean): number {
  let _to = Math.max(0, Math.min(list.length, to))
  if (prefix.length) {
    const _paths = list.map((x) => groupPath(x.group))
    const _in = _paths.map((p, i) => (samePrefix(p, prefix, prefix.length) ? i : -1)).filter((i) => i >= 0)
    if (_in.length) _to = Math.max(_in[0], Math.min(_in[_in.length - 1] + 1, _to))
  }
  for (const run of groupRuns(list, level)) {
    if (_to > run.start && _to <= run.end) return downward ? run.end + 1 : run.start
  }
  return _to
}

/**
 * from 칸을 to 자리로 옮긴 새 목록. to는 from을 뺀 목록에서 넣을 자리(0..length-1).
 * 규칙에 맞게 자리를 고쳐 넣는다 (묶음 칸은 자기 묶음 끝까지만)
 */
export function moveItem<T extends OrderItem>(list: T[], from: number, to: number, free = false): T[] {
  if (from < 0 || from >= list.length) return list
  const _rest = list.filter((_, i) => i !== from)
  const _item = list[from]
  let _to = Math.max(0, Math.min(_rest.length, to))
  if (!free) {
    const _path = groupPath(_item.group)
    // 혼자 남은 묶음 칸(같은 묶음이 더 없음)은 묶음 없는 칸처럼 (그 바깥 묶음 안에서)
    const _hasMates = _path.length > 0 && _rest.some((x) => samePrefix(groupPath(x.group), _path, _path.length))
    const _prefix = _hasMates ? _path : _path.slice(0, -1)
    _to = place(_rest, _to, _prefix, _prefix.length, _to >= from)
  }
  _rest.splice(_to, 0, _item)
  return _rest
}

/**
 * 묶음을 path로 바꾼 컬럼(들)을 list에 넣을 자리. to = 놓은 자리(0..length).
 * path 묶음이 이미 있으면 그 안으로, 안쪽 묶음이 아직 없으면 바깥 묶음 안에서 다른 묶음을 쪼개지 않는 자리로 고친다
 */
export function joinPosition(list: OrderItem[], path: string[], to: number): number {
  let _level = path.length
  while (_level > 0 && !list.some((x) => samePrefix(groupPath(x.group), path, _level))) _level--
  return place(list, to, path.slice(0, _level), _level, true)
}

/** item과 가장 안쪽까지 같은 묶음의 끝 다음 자리 (같은 묶음이 없으면 -1) */
function groupEnd(list: OrderItem[], item: OrderItem): number {
  const _path = groupPath(item.group)
  for (let level = _path.length; level > 0; level--) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (samePrefix(groupPath(list[i].group), _path, level)) return i + 1
    }
  }
  return -1
}

/** 숨긴 컬럼을 다시 보일 때 들어갈 자리: 자기 묶음의 끝, 묶음이 없거나 같은 묶음이 안 보이면 맨 뒤 */
export function shownPosition(shown: OrderItem[], item: OrderItem): number {
  const _end = groupEnd(shown, item)
  return _end < 0 ? shown.length : _end
}

/**
 * 보이는 컬럼만의 새 순서(shown)를 숨긴 것까지 든 전체 목록(all)에 옮긴다.
 * 숨긴 컬럼은 자기 묶음 끝에, 묶음이 없으면 원래 앞에 있던 컬럼 뒤에 (묶음 가운데는 피함)
 */
export function arrangeShown<T extends OrderItem>(all: T[], shown: T[]): T[] {
  const _shownKeys = new Set(shown.map((x) => x.key))
  const _result = [...shown]
  all.forEach((item, i) => {
    if (_shownKeys.has(item.key)) return
    let _to = groupEnd(_result, item)
    if (_to < 0) _to = place(_result, i ? _result.findIndex((x) => x.key === all[i - 1].key) + 1 : 0, [], 0, i > 0)
    _result.splice(_to, 0, item)
  })
  return _result
}

/**
 * 묶음 덩어리(start..end, level 단계)를 통째로 to 자리로. to는 덩어리를 뺀 목록에서 넣을 자리.
 * 바깥 묶음 안에서만, 같은 단계 다른 묶음 가운데면 그 묶음 끝으로
 */
export function moveRun<T extends OrderItem>(list: T[], start: number, end: number, to: number, free = false, level = 0): T[] {
  const _block = list.slice(start, end + 1)
  const _rest = [...list.slice(0, start), ...list.slice(end + 1)]
  let _to = Math.max(0, Math.min(_rest.length, to))
  if (!free) _to = place(_rest, _to, groupPath(list[start].group).slice(0, level), level, _to >= start)
  _rest.splice(_to, 0, ..._block)
  return _rest
}
