import { en } from './en.js'
import { ko } from './ko.js'
import { zh } from './zh.js'
import type { CombGridLocale, CombGridLocaleInput } from './types.js'

export type { CombGridLocale, CombGridLocaleInput } from './types.js'
export { en, ko, zh }

/**
 * 언어 등록소: 페이지에 언어 하나 (모든 표가 같은 언어). 기본 ko.
 * setLocale로 바꾸면 듣는 쪽(떠 있는 모든 그리드)이 다시 그린다
 */
const registry = new Map<string, CombGridLocale>([[ko.code, ko], [en.code, en], [zh.code, zh]])
let currentCode = ko.code
let version = 0
const listeners = new Set<() => void>()

/** 언어 파일 등록 (같은 코드면 바꿔 끼움). 빠진 칸은 영어로 채운다 */
export function addLocale(input: CombGridLocaleInput): CombGridLocale {
  const _base = registry.get(input.code) ?? en
  const _locale: CombGridLocale = {
    ..._base,
    ...input,
    intl: input.intl ?? (_base === en ? input.code : _base.intl),
    texts: { ..._base.texts, ...input.texts },
    themes: { ..._base.themes, ...input.themes },
    colors: { ..._base.colors, ...input.colors },
    sortColors: { ..._base.sortColors, ...input.sortColors },
  }
  registry.set(_locale.code, _locale)
  version++
  if (_locale.code === currentCode) notify()
  return _locale
}

/** 등록된 언어 목록 (설정 창 고르기용) */
export function getLocales(): CombGridLocale[] {
  return [...registry.values()]
}

/** 언어 파일 (코드를 안 주면 지금 언어, 없는 코드면 지금 언어) */
export function getLocale(code?: string): CombGridLocale {
  return (code ? registry.get(code) ?? registry.get(code.split('-')[0]) : undefined) ?? registry.get(currentCode) ?? ko
}

/** 지금 언어 코드 */
export function currentLocale(): string {
  return currentCode
}

/**
 * 페이지 언어 바꾸기 → 떠 있는 모든 그리드가 다시 그림. 'en-US'처럼 주면 'en'으로 찾는다. 없는 언어면 false.
 * 'auto' = 브라우저 언어 중 등록된 첫 언어 (기본은 아님: 한국 사이트가 영어 브라우저에서 갑자기 영어가 되지 않게)
 */
export function setLocale(code: string): boolean {
  if (code === 'auto') {
    const _wanted = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]
    const _found = _wanted.find((c) => c && (registry.has(c) || registry.has(c.split('-')[0])))
    return _found ? setLocale(_found) : false
  }
  const _locale = registry.get(code) ?? registry.get(code.split('-')[0])
  if (!_locale) return false
  if (_locale.code === currentCode) return true
  currentCode = _locale.code
  version++
  notify()
  return true
}

/**
 * 언어의 주인: 'user'(기본) = 설정 창에서 고른 언어를 사용자 보기 설정에 저장하고 따름.
 * 'site' = 사이트 상단 언어 바꾸기가 주인 (linkLocale): 저장된 사용자 언어는 안 씀, 설정 창에서 고르면 사이트에 알리기만
 */
let owner: 'user' | 'site' = 'user'
let sitePick: ((code: string) => void) | null = null

/**
 * 사이트 언어에 연동: CombGrid.linkLocale(siteLang, (code) => site.changeLanguage(code)).
 * 사이트에서 언어를 바꿀 때는 CombGrid.setLocale(lang)을 부른다. onPick을 안 주면 설정 창의 언어 고르기가 숨는다
 */
export function linkLocale(code: string, onPick?: (code: string) => void): boolean {
  owner = 'site'
  sitePick = onPick ?? null
  return setLocale(code)
}

/** 설정 창에 언어 고르기를 보일지 (사이트가 주인인데 알릴 곳이 없으면 숨김) */
export function localePickable(): boolean {
  return owner === 'user' || !!sitePick
}

/** 설정 창에서 언어를 골랐을 때: 사용자가 주인이면 저장하고 바꿈, 사이트가 주인이면 사이트에 알림 */
export function pickLocale(code: string, saveForUser: (code: string) => void): void {
  if (owner === 'site') {
    sitePick?.(code)
    return
  }
  saveForUser(code)
  setLocale(code)
}

/** 저장된 사용자 언어 적용 (사이트가 주인이면 안 씀) */
export function applyUserLocale(code: string | undefined): void {
  if (owner === 'user' && code) setLocale(code)
}

/** 언어가 바뀌면 부를 함수 (끊는 함수를 돌려줌) */
export function onLocaleChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(): void {
  for (const _listener of [...listeners]) _listener()
}

/** 숫자 모양·정렬에 쓰는 Intl 코드 (지금 언어) */
export function intlCode(): string {
  return getLocale().intl
}

/** 숫자를 지금 언어 모양으로 (1,234) */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return value.toLocaleString(intlCode(), options)
}

let collatorFor = ''
let collator: Intl.Collator | null = null
/** 글자 비교 (한글 가나다·숫자 크기순, 대소문자 무시) — 지금 언어 기준 */
export function compareText(a: string, b: string): number {
  const _code = intlCode()
  if (!collator || collatorFor !== _code) {
    collator = new Intl.Collator(_code, { numeric: true, sensitivity: 'base' })
    collatorFor = _code
  }
  return collator.compare(a, b)
}

let wordsVersion = -1
let yesWords = new Set<string>()
let noWords = new Set<string>()
/** 예/아니요로 알아들을 낱말: 등록된 모든 언어의 낱말 (언어가 바뀌어도 붙여 넣은 값이 안 깨지게) */
export function booleanWords(): { yes: Set<string>; no: Set<string> } {
  if (wordsVersion !== version) {
    yesWords = new Set([...registry.values()].flatMap((l) => l.yes.map((w) => w.toLowerCase())))
    noWords = new Set([...registry.values()].flatMap((l) => l.no.map((w) => w.toLowerCase())))
    wordsVersion = version
  }
  return { yes: yesWords, no: noWords }
}

/** 글꼴 값이 어느 언어 파일엔가 있는지 (보기 설정 저장값 확인용) */
export function isKnownFont(value: string): boolean {
  return [...registry.values()].some((l) => l.fonts.some((f) => f.value === value))
}
