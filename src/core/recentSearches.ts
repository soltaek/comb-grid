/** 최근 검색어. 이 브라우저(localStorage)에만 남는다. DOM 없음 */
const PREFIX = 'comb-grid:search:'
const RECENT_MAX = 10

/** 저장 이름이 없는 표와 저장소를 못 쓰는 브라우저는 화면을 닫을 때까지만 기억한다 */
export class RecentSearches {
  private memory: string[] = []

  /** 최근 것부터. 다른 표나 탭이 바꾼 것도 보이게 부를 때마다 읽는다 */
  list(id: string | null): string[] {
    if (!id) return this.memory
    try {
      const _saved: unknown = JSON.parse(globalThis.localStorage?.getItem(PREFIX + id) ?? '[]')
      return Array.isArray(_saved) ? _saved.filter((text): text is string => typeof text === 'string' && text !== '').slice(0, RECENT_MAX) : []
    } catch {
      return this.memory
    }
  }

  /** 맨 위에 더한다. 대소문자만 다른 것은 하나로 */
  add(id: string | null, text: string): void {
    const _text = text.trim().replace(/\s+/g, ' ')
    if (_text) this.save(id, [_text, ...this.without(id, _text)].slice(0, RECENT_MAX))
  }

  remove(id: string | null, text: string): void {
    this.save(id, this.without(id, text))
  }

  private without(id: string | null, text: string): string[] {
    return this.list(id).filter((one) => one.toLowerCase() !== text.toLowerCase())
  }

  private save(id: string | null, texts: string[]): void {
    this.memory = texts
    if (!id) return
    try {
      if (texts.length) globalThis.localStorage?.setItem(PREFIX + id, JSON.stringify(texts))
      else globalThis.localStorage?.removeItem(PREFIX + id)
    } catch {
      // 저장 못 해도 검색은 계속 쓴다
    }
  }
}
