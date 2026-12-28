/**
 * 보기 설정 겹치기 (DOM 없음). 항목마다 따로 따진다:
 *   이 표에서 고른 값 → 사용자의 기본값 → 개발자가 정한 값 → 그리드 기본값(여기서는 "없음")
 * 표 설정의 dev에 든 항목은 사용자의 기본값을 건너뛴다.
 */
import { normalizeAppearance, PRESET_LIMIT, PRESET_NAME_LIMIT, type Appearance, type AppearanceKey, type AppearancePreset, type SharedAppearance, type TableAppearance } from './appearance.js'

/** 겹치는 항목 전부 */
export const APPEARANCE_KEYS: AppearanceKey[] = [
  'theme', 'colors', 'fontSize', 'font', 'density', 'striped', 'sortIndicator', 'floatingHeader', 'freezable', 'rightFreeze', 'rowFreeze',
  'scrollMode', 'summaryPosition', 'currentRow', 'gridLines', 'lineTone', 'cellText', 'oneLine', 'fitMax', 'headWeight', 'headFontSize', 'headFont', 'bodyWeight', 'headWrap',
  'negativeRed', 'emptyMark', 'dateFormat', 'enterMove', 'askConfirm', 'pagerPosition', 'pagingStyle', 'cardSize', 'cardLabel', 'sortColor', 'viewSwitch',
  'rowHeight', 'handleSize', 'toolbarStyle', 'toolbarLabel', 'tools', 'toolOrder', 'rowNumbers', 'radius', 'sortIcon', 'rowMark',
]

type Values = Record<string, unknown>

/** 겹친 결과. 색은 테마와 한 벌이라, 위 단계에서 테마를 정했으면 아래 단계의 색은 따라오지 않는다 */
export function layerAppearance(developer: Partial<Appearance> | undefined, shared: Appearance, table: TableAppearance | undefined): Appearance {
  const _result: Appearance = { v: 1 }
  const _dev = new Set<string>(table?.dev ?? [])
  const _t = (table ?? {}) as Values
  const _s = shared as unknown as Values
  const _d = (developer ?? {}) as Values
  for (const key of APPEARANCE_KEYS) {
    if (key === 'colors') continue
    const _value = _t[key] !== undefined ? _t[key] : !_dev.has(key) && _s[key] !== undefined ? _s[key] : _d[key]
    if (_value !== undefined) (_result as unknown as Values)[key] = _value
  }
  const _isTableTheme = table?.theme !== undefined || _dev.has('theme')
  const _isSharedTheme = !_isTableTheme && shared.theme !== undefined
  const _colors = {
    ...(!_isSharedTheme && table?.theme === undefined ? developer?.colors : undefined),
    ...(!_isTableTheme && !_dev.has('colors') ? shared.colors : undefined),
    ...table?.colors,
  }
  if (Object.keys(_colors).length) _result.colors = _colors
  return _result
}

/**
 * 표 설정 다듬기. dev가 없는 값은 "표 하나가 보기 설정 한 벌을 통째로 갖던" 예전 모양이라,
 * 거기에 없는 항목은 개발자가 정한 값으로 본다 (그때 보이던 모양 그대로)
 */
export function normalizeTableAppearance(raw: unknown): TableAppearance {
  const { locale: _locale, ..._values } = normalizeAppearance(raw)
  const _result: TableAppearance = _values
  const _raw = (raw as { dev?: unknown } | null)?.dev
  _result.dev = Array.isArray(_raw) ? APPEARANCE_KEYS.filter((k) => _raw.includes(k) && _result[k] === undefined) : missingKeys(_values)
  return _result
}

const missingKeys = (values: Appearance): AppearanceKey[] => APPEARANCE_KEYS.filter((k) => values[k] === undefined)

/** 표에서 항목 바꾸기. 값이 undefined면 "기본"(사용자의 기본값을 따라감). 남은 것이 없으면 undefined */
export function patchTableAppearance(table: TableAppearance | undefined, patch: Partial<Appearance>): TableAppearance | undefined {
  const _next = { ...(table ?? { v: 1 }), v: 1 } as TableAppearance
  const _dev = new Set(_next.dev ?? [])
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'v' || key === 'locale') continue
    _dev.delete(key as AppearanceKey)
    if (value === undefined) delete (_next as unknown as Values)[key]
    else (_next as unknown as Values)[key] = value
  }
  _next.dev = [..._dev]
  const _clean = normalizeTableAppearance(_next)
  return APPEARANCE_KEYS.some((k) => _clean[k] !== undefined) || _clean.dev!.length ? _clean : undefined
}

/** 세팅의 값을 표에 그대로 옮긴 모양: 세팅에 없는 항목은 개발자가 정한 값 */
export function tableFromValues(values: Appearance): TableAppearance {
  const { locale: _locale, ..._values } = normalizeAppearance(values)
  return { ..._values, dev: missingKeys(_values) }
}

/**
 * 표에서 고른 값 (안 골랐으면 undefined). 개발자 값으로 묶인 항목은 사용자의 기본값이 따로 있을 때만
 * 지금 값(개발자가 안 정했으면 fallback)을 고른 것으로 본다
 */
export function ownValue<K extends AppearanceKey>(key: K, table: TableAppearance | undefined, shared: Appearance, now: Appearance, fallback?: Appearance[K]): Appearance[K] | undefined {
  if (table?.[key] !== undefined) return table[key]
  if (table?.dev?.includes(key) && shared[key] !== undefined) return now[key] ?? fallback
  return undefined
}

// ------------------------------------------------------------------ 세팅 목록

/** 예전에 저장한 "모든 표 공통" 값에는 목록이 없다: 그 값을 기본값으로 쓰는 세팅 하나로 보인다 */
export const LEGACY_PRESET_ID = 'mine'

export function presetsOf(shared: SharedAppearance, legacyName: string): { presets: AppearancePreset[]; star?: string } {
  if (shared.presets) return { presets: shared.presets, star: shared.star }
  const { locale: _locale, presets: _presets, star: _star, ..._values } = shared
  if (!APPEARANCE_KEYS.some((k) => _values[k] !== undefined)) return { presets: [] }
  return { presets: [{ id: LEGACY_PRESET_ID, name: legacyName, values: _values }], star: LEGACY_PRESET_ID }
}

/** 목록·기본값 세팅 → 저장할 모양 (항목들 = 기본값 세팅의 값) */
export function sharedFrom(presets: AppearancePreset[], star: string | undefined, locale: string | undefined): SharedAppearance {
  const _starred = presets.find((p) => p.id === star)
  return {
    ...(_starred?.values ?? {}),
    v: 1,
    ...(locale ? { locale } : {}),
    presets: presets.slice(0, PRESET_LIMIT),
    ...(_starred ? { star: _starred.id } : {}),
  }
}

/** 이름 다듬기: 빈 이름이면 fallback, 같은 이름이 있으면 뒤에 번호 */
export function presetName(name: string, presets: AppearancePreset[], fallback: string, ownId?: string): string {
  const _base = (name.trim() || fallback).slice(0, PRESET_NAME_LIMIT)
  const _used = new Set(presets.filter((p) => p.id !== ownId).map((p) => p.name))
  if (!_used.has(_base)) return _base
  for (let i = 2; ; i++) {
    const _next = `${_base.slice(0, PRESET_NAME_LIMIT - 5)} (${i})`
    if (!_used.has(_next)) return _next
  }
}
