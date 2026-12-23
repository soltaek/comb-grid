import type { GridFilters } from '../core/filter.js'
import type { SortItem } from '../core/types.js'

/**
 * 목록 자리 기억 (화면을 그리지 않음).
 * 행을 열 때 페이지·정렬·필터·스크롤과 화면에 있던 행 키를 브라우저 탭 안(sessionStorage)에 적어 둔다.
 * 다른 탭과 섞이지 않고, 탭을 닫으면 없어진다. 행의 값은 적지 않는다(키만).
 */
export interface ListPlace {
  /** 적은 때 (ms) */
  at: number
  page: number
  sort: SortItem[]
  filters: GridFilters
  /** 페이지 스크롤, 표 안 스크롤 */
  scroll: number
  innerScroll: number
  /** 연 행 */
  rowKey: string
  /** 화면에 있던 행 키 (순서대로). server 페이지면 그 페이지의 행만 */
  keys: string[]
  /** 목록이 이미 이 자리로 돌아왔는지 (한 번만 되돌린다) */
  used?: boolean
}

/** 열어 둔 행의 앞뒤 */
export interface ListNeighbors {
  prev: string | null
  next: string | null
  /** 기억한 행 중 몇 번째인지 (1부터) */
  index: number
  count: number
}

const PREFIX = 'cg-list:'
const MAX_KEYS = 1000

function storage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null // 저장소가 막힌 브라우저: 기억만 안 됨
  }
}

function load(name: string): ListPlace | null {
  try {
    const _raw = JSON.parse(storage()?.getItem(PREFIX + name) ?? 'null') as Partial<ListPlace> | null
    if (!_raw || typeof _raw.at !== 'number' || typeof _raw.page !== 'number' || typeof _raw.rowKey !== 'string' || !Array.isArray(_raw.keys)) return null
    return {
      at: _raw.at,
      page: Math.max(1, Math.floor(_raw.page)),
      sort: Array.isArray(_raw.sort) ? _raw.sort : [],
      filters: _raw.filters && typeof _raw.filters === 'object' ? _raw.filters : {},
      scroll: Number(_raw.scroll) || 0,
      innerScroll: Number(_raw.innerScroll) || 0,
      rowKey: _raw.rowKey,
      keys: _raw.keys.filter((k): k is string => typeof k === 'string'),
      ...(_raw.used ? { used: true } : {}),
    }
  } catch {
    return null
  }
}

export function savePlace(name: string, place: ListPlace): void {
  // 행이 많으면 연 행의 앞뒤만 남긴다
  const _at = Math.max(0, place.keys.indexOf(place.rowKey) - MAX_KEYS / 2)
  try {
    storage()?.setItem(PREFIX + name, JSON.stringify({ ...place, keys: place.keys.slice(_at, _at + MAX_KEYS) }))
  } catch {
    // 저장소가 가득 참: 기억만 안 됨
  }
}

/** 되돌릴 자리 (없거나, 이미 되돌렸거나, 오래됐으면 null). server 목록이 처음 조회할 페이지를 정할 때도 쓴다 */
export function readListPlace(name: string, minutes = 30): ListPlace | null {
  const _place = load(name)
  return _place && !_place.used && Date.now() - _place.at <= minutes * 60_000 ? _place : null
}

/** 되돌린 표시. 앞뒤 행 찾기에는 계속 쓴다 */
export function markPlaceUsed(name: string): void {
  const _place = load(name)
  if (_place) savePlace(name, { ..._place, used: true })
}

/** 기억 지우기 (예: 메뉴로 다시 들어온 목록은 처음부터 보이게) */
export function clearListPlace(name: string): void {
  try {
    storage()?.removeItem(PREFIX + name)
  } catch {
    // 지울 것이 없음
  }
}

/** 상세 화면의 이전·다음: 목록에 보이던 순서(정렬·필터 포함)로 앞뒤 행 키. 기억에 없는 행이면 null */
export function listNeighbors(name: string, rowKey: string | number): ListNeighbors | null {
  const _keys = load(name)?.keys ?? []
  const _index = _keys.indexOf(String(rowKey))
  if (_index < 0) return null
  return { prev: _keys[_index - 1] ?? null, next: _keys[_index + 1] ?? null, index: _index + 1, count: _keys.length }
}

/** 상세 화면에서 이전·다음으로 옮겼을 때 부른다. 목록으로 돌아가면 이 행을 표시한다 */
export function moveListPlace(name: string, rowKey: string | number): void {
  const _place = load(name)
  if (!_place || !_place.keys.includes(String(rowKey))) return
  savePlace(name, { ..._place, at: Date.now(), rowKey: String(rowKey), used: false })
}
