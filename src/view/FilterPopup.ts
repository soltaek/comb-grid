/**
 * 목록 거르기 고르기 창: 거르기 줄의 [전체 ▾] 단추 아래에 값 체크 목록.
 * 고르는 즉시 거른다(따로 확인 단추 없음). 값이 많으면 위에 찾기 칸. 바깥 누름·Esc로 닫힘.
 * 표가 다시 그려져 단추가 바뀌어도 창은 그대로 둔다(고르는 동안 행 수가 바뀌어도 닫히지 않게).
 */
export interface FilterPopupOptions {
  label: string
  /** 고를 값 ('' = 빈 값) */
  values: string[]
  /** 지금 고른 값 (undefined = 전체) */
  selected: string[] | undefined
  texts: { filterSelectAll: string; filterEmptyValue: string; filterSearch: string }
  /** 고름이 바뀜 (undefined = 전체 = 거르기 풀기) */
  change(values: string[] | undefined): void
}

let openPopup: { close(): void } | null = null

export function closeFilterPopup(): void {
  openPopup?.close()
}

export function openFilterPopup(button: HTMLElement, options: FilterPopupOptions): { close(): void } {
  openPopup?.close()
  const _all = options.values
  const _chosen = new Set(options.selected ?? _all)
  const _pop = document.createElement('div')
  _pop.className = 'cg-filter-pop'
  _pop.setAttribute('role', 'dialog')
  _pop.setAttribute('aria-label', options.label)

  let _search: HTMLInputElement | null = null
  if (_all.length > 12) {
    _search = document.createElement('input')
    _search.type = 'search'
    _search.className = 'cg-filter-pop-search'
    _search.placeholder = options.texts.filterSearch
    _search.setAttribute('aria-label', options.texts.filterSearch)
    _pop.appendChild(_search)
  }
  const _makeCheck = (text: string, className: string) => {
    const _label = document.createElement('label')
    _label.className = className
    const _box = document.createElement('input')
    _box.type = 'checkbox'
    const _span = document.createElement('span')
    _span.textContent = text
    _label.append(_box, _span)
    return { label: _label, box: _box }
  }
  const _allCheck = _makeCheck(options.texts.filterSelectAll, 'cg-filter-pop-all')
  _pop.appendChild(_allCheck.label)
  const _list = document.createElement('div')
  _list.className = 'cg-filter-pop-list'
  const _items = _all.map((value) => {
    const _item = _makeCheck(value === '' ? options.texts.filterEmptyValue : value, 'cg-filter-pop-item')
    if (value === '') _item.label.classList.add('cg-filter-pop-empty')
    _item.box.checked = _chosen.has(value)
    _item.box.addEventListener('change', () => {
      if (_item.box.checked) _chosen.add(value)
      else _chosen.delete(value)
      _emit()
    })
    _list.appendChild(_item.label)
    return { value, ..._item }
  })
  _pop.appendChild(_list)

  const _syncAll = () => {
    _allCheck.box.checked = _chosen.size === _all.length
    _allCheck.box.indeterminate = _chosen.size > 0 && _chosen.size < _all.length
  }
  const _emit = () => {
    _syncAll()
    options.change(_chosen.size === _all.length ? undefined : _all.filter((v) => _chosen.has(v)))
  }
  _allCheck.box.addEventListener('change', () => {
    // 찾기 중이면 보이는 값만 켜고 끈다
    const _shown = _items.filter((i) => !i.label.hidden)
    for (const item of _shown) {
      item.box.checked = _allCheck.box.checked
      if (_allCheck.box.checked) _chosen.add(item.value)
      else _chosen.delete(item.value)
    }
    _emit()
  })
  _search?.addEventListener('input', () => {
    const _word = _search!.value.trim().toLowerCase()
    for (const item of _items) item.label.hidden = !!_word && !item.value.toLowerCase().includes(_word)
  })
  _syncAll()
  document.body.appendChild(_pop)

  const _place = () => {
    if (!button.isConnected) return
    const _rect = button.getBoundingClientRect()
    const _width = _pop.offsetWidth
    const _height = _pop.offsetHeight
    let _left = _rect.left
    let _top = _rect.bottom + 4
    if (_left + _width > window.innerWidth - 4) _left = window.innerWidth - 4 - _width
    if (_left < 4) _left = 4
    if (_top + _height > window.innerHeight - 4) _top = Math.max(4, _rect.top - 4 - _height)
    _pop.style.left = `${_left + window.scrollX}px`
    _pop.style.top = `${_top + window.scrollY}px`
  }
  _place()
  button.setAttribute('aria-expanded', 'true')

  const _onDown = (event: PointerEvent) => {
    const _target = event.target as Node
    if (!_pop.contains(_target) && _target !== button && !button.contains(_target)) _close()
  }
  const _onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    _close()
    if (button.isConnected) button.focus()
  }
  const _onScroll = (event: Event) => {
    if (!_pop.contains(event.target as Node)) _place()
  }
  let _closed = false
  const _close = () => {
    if (_closed) return
    _closed = true
    _pop.remove()
    button.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', _onDown, true)
    document.removeEventListener('keydown', _onKey, true)
    window.removeEventListener('scroll', _onScroll, true)
    if (openPopup === _handle) openPopup = null
  }
  document.addEventListener('pointerdown', _onDown, true)
  document.addEventListener('keydown', _onKey, true)
  window.addEventListener('scroll', _onScroll, true)
  ;(_search ?? _allCheck.box).focus({ preventScroll: true })
  const _handle = { close: _close }
  openPopup = _handle
  return _handle
}
