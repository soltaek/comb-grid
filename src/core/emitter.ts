/** 작은 이벤트 도구. 그리드마다 하나씩 (전역 없음) */
export class Emitter<E extends object> {
  private map = new Map<keyof E, Set<(payload: never) => void>>()

  on<K extends keyof E>(name: K, listener: (payload: E[K]) => void): () => void {
    let _listeners = this.map.get(name)
    if (!_listeners) this.map.set(name, (_listeners = new Set()))
    _listeners.add(listener as (payload: never) => void)
    return () => _listeners!.delete(listener as (payload: never) => void)
  }

  emit<K extends keyof E>(name: K, payload: E[K]): void {
    this.map.get(name)?.forEach((fn) => (fn as (data: E[K]) => void)(payload))
  }

  /** 그 이벤트를 듣는 곳이 있는지 */
  has<K extends keyof E>(name: K): boolean {
    return (this.map.get(name)?.size ?? 0) > 0
  }

  clear(): void {
    this.map.clear()
  }
}
