import { normalizeSettings } from './columns.js'
import type { GridSettings, SettingsStore } from './types.js'

const PREFIX = 'comb-grid:'

/**
 * 읽은 값 다듬기. 보기 설정(appearance, appearance:묶음)은 표 설정과 모양이 달라 그대로 넘긴다
 * (받는 쪽이 보기 설정 규칙으로 다듬음)
 */
function cleanLoaded(id: string, raw: unknown): GridSettings | null {
  const _isAppearance = /^(http:)?appearance(:|$)/.test(id)
  if (_isAppearance) return raw && typeof raw === 'object' ? (raw as GridSettings) : null
  return normalizeSettings(raw)
}

/** 브라우저(localStorage)에 저장. 그 브라우저에만 남는다 */
export const localSettingsStore: SettingsStore = {
  load(id) {
    try {
      const _raw = globalThis.localStorage?.getItem(PREFIX + id)
      return _raw ? cleanLoaded(id, JSON.parse(_raw)) : null
    } catch {
      return null // 저장소가 없거나(사생활 보호 모드) 값이 깨졌으면 기본으로
    }
  },
  save(id, settings) {
    try {
      if (settings) globalThis.localStorage?.setItem(PREFIX + id, JSON.stringify(settings))
      else globalThis.localStorage?.removeItem(PREFIX + id)
    } catch {
      // 저장 못 해도 화면은 계속 쓴다
    }
  },
}

/** 저장하지 않음 */
export const noSettingsStore: SettingsStore = {
  load: () => null,
  save: () => {},
}

/** 옵션 값 → 저장소 */
export function pickStore(option: 'local' | false | SettingsStore | undefined): SettingsStore {
  if (option === false) return noSettingsStore
  if (option === undefined || option === 'local') return localSettingsStore
  return option
}

/** 지금 떠 있는 표들이 쓰는 저장 이름 */
const claims = new Map<string, Set<{ store: SettingsStore }>>()
/** 겹친다고 이미 알린 이름 (이름마다 한 번만) */
const toldIds = new Set<string>()

/**
 * 저장 이름을 쓴다고 알린다 (돌려주는 함수 = 그만 쓴다). 떠 있는 다른 표가 같은 저장소에 같은 이름을 쓰면 shared를 부른다:
 * 나중에 저장한 표가 앞의 표 설정을 덮어쓴다. 화면을 바꾸며 새 표를 먼저 만들고 옛 표를 없애는 때가 있어 조금 뒤에 다시 본다
 */
export function claimSettingsId(store: SettingsStore, id: string, shared: () => void): () => void {
  const _claim = { store }
  const _list = claims.get(id) ?? new Set<{ store: SettingsStore }>()
  claims.set(id, _list.add(_claim))
  const _isShared = () => _list.has(_claim) && [..._list].some((each) => each !== _claim && each.store === store)
  const _tell = () => {
    if (toldIds.has(id) || !_isShared()) return
    toldIds.add(id)
    shared()
  }
  const _timer = _isShared() ? setTimeout(_tell, 1000) : undefined
  return () => {
    clearTimeout(_timer)
    _list.delete(_claim)
    if (!_list.size && claims.get(id) === _list) claims.delete(id)
  }
}

/** 직접 만든 저장소가 돌려준 값도 같은 모양으로 다듬어 쓴다 */
export async function loadSettings(store: SettingsStore, id: string): Promise<GridSettings | null> {
  try {
    return normalizeSettings(await store.load(id))
  } catch {
    return null
  }
}

export interface HttpSettingsStoreOptions {
  /** 설정 하나의 주소. 예: (id) => `/api/user-config/grid:${id}` */
  url: (id: string) => string
  /** 더 붙일 머리말 (CSRF 토큰 등) */
  headers?: () => Record<string, string>
  /**
   * 이 브라우저에도 사본을 둘지 (기본 true). 켜 두면 두 번째 방문부터는 사본으로 바로 그려 깜빡이지 않고,
   * 서버 값은 뒤에서 받아 사본을 고쳐 둔다(다른 기기에서 바꾼 것은 다음 방문에 보임).
   * 끄면 매번 서버에서 받는다(처음 그린 뒤 설정이 와서 한 번 다시 그림).
   */
  cache?: boolean
  /** 저장을 모아서 보내는 시간 ms (기본 300). 키로 고정 컬럼을 여러 번 바꿔도 한 번만 보낸다 */
  debounce?: number
  /** fetch 바꾸기 (시험·다른 환경) */
  fetch?: typeof fetch
}

/**
 * 서버 저장소: GET으로 읽고 PUT(JSON, 지울 땐 null)으로 저장한다. 서버는 JSON을 그대로 저장·반환만 하면 된다.
 * 예) settings: httpSettingsStore({ url: (id) => `/api/user-config/grid:${id}` })
 * 주의: React에서는 컴포넌트 밖(모듈)에서 한 번만 만든다. 그릴 때마다 새로 만들면 설정을 다시 읽는다.
 */
export function httpSettingsStore(options: HttpSettingsStoreOptions): SettingsStore {
  const _doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a))
  const _cache = options.cache !== false
  const _wait = options.debounce ?? 300
  const _timers = new Map<string, ReturnType<typeof setTimeout>>()
  const _done = new Map<string, () => void>()
  const _cacheId = (id: string) => `http:${id}`
  /** 이 화면에서 저장한 횟수: 읽는 동안 저장했으면 늦게 온 옛 값으로 사본을 덮지 않는다 */
  const _saves = new Map<string, number>()

  const _fetchRemote = async (id: string): Promise<GridSettings | null> => {
    const _response = await _doFetch(options.url(id), { credentials: 'same-origin', headers: { Accept: 'application/json', ...options.headers?.() } })
    if (!_response.ok) throw new Error(`settings load ${_response.status}`)
    const _text = await _response.text()
    return _text ? cleanLoaded(id, JSON.parse(_text)) : null
  }

  // keepalive: 창을 닫는 중에도 브라우저가 끝까지 보낸다 (본문 64KB까지, 설정은 훨씬 작다)
  const _send = async (id: string, settings: GridSettings | null, keepalive = false) => {
    const _response = await _doFetch(options.url(id), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...options.headers?.() },
      body: JSON.stringify(settings),
      ...(keepalive ? { keepalive: true } : {}),
    })
    if (!_response.ok) throw new Error(`settings save ${_response.status}`)
  }

  // 밀린 저장 (디바운스 대기 중). 창을 닫거나 다른 탭으로 가면 바로 보낸다 (안 하면 대기 중에 닫은 마지막 변경이 빠진다)
  const _pending = new Map<string, GridSettings | null>()
  const _flush = () => {
    for (const [_id, _settings] of _pending) {
      clearTimeout(_timers.get(_id))
      _timers.delete(_id)
      _pending.delete(_id)
      const _resolve = _done.get(_id)
      _done.delete(_id)
      _send(_id, _settings, true).then(() => _resolve?.(), () => _resolve?.())
    }
  }
  let _isListening = false
  const _listen = () => {
    if (_isListening || typeof window === 'undefined') return
    _isListening = true
    window.addEventListener('pagehide', _flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') _flush()
    })
  }

  return {
    load(id) {
      const _started = _saves.get(id)
      const _keepCopy = (remote: GridSettings | null) => {
        if (_cache && !_timers.has(id) && _saves.get(id) === _started) localSettingsStore.save(_cacheId(id), remote)
      }
      if (_cache) {
        const _local = localSettingsStore.load(_cacheId(id)) as GridSettings | null
        if (_local) {
          // 사본으로 바로 그리고, 서버 값은 뒤에서 받아 사본만 고쳐 둔다
          _fetchRemote(id)
            .then(_keepCopy)
            .catch(() => {})
          return _local
        }
      }
      return _fetchRemote(id).then((remote) => {
        _keepCopy(remote)
        return remote
      })
    },
    save(id, settings) {
      _saves.set(id, (_saves.get(id) ?? 0) + 1)
      if (_cache) localSettingsStore.save(_cacheId(id), settings)
      const _prev = _timers.get(id)
      if (_prev) {
        clearTimeout(_prev)
        _done.get(id)?.() // 앞선 저장은 이번 저장에 합쳐졌으니 끝난 것으로
      }
      _listen()
      _pending.set(id, settings)
      return new Promise<void>((resolve, reject) => {
        _done.set(id, resolve)
        _timers.set(
          id,
          setTimeout(() => {
            _timers.delete(id)
            _done.delete(id)
            _pending.delete(id)
            _send(id, settings).then(resolve, reject)
          }, _wait),
        )
      })
    },
  }
}
