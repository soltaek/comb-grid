/**
 * 머리글 ⋮ 메뉴 (columnSelect 등). 단추 아래에 작은 목록을 띄운다.
 * 바깥을 누르거나 Esc·Tab이면 닫힌다. ↑↓로 고르고 Enter·Space로 실행. 나중에 정렬·숨기기·고정 같은 항목도 여기에 붙인다.
 */
export interface HeaderMenuItem {
  label: string
  /** 여럿 중 하나를 고르는 항목: 지금 고른 것인지 */
  checked?: boolean
  /** 따로 켜고 끄는 항목 (checked와 함께. 여럿 중 하나가 아님) */
  multiple?: boolean
  /** 위에 나누는 선 */
  separated?: boolean
  run(): void
}

let openMenu: { close(): void } | null = null

export function openHeaderMenu(button: HTMLElement, items: HeaderMenuItem[], label: string): { close(): void } {
  openMenu?.close()
  const _menu = document.createElement('div')
  _menu.className = 'cg-head-menu-list'
  _menu.setAttribute('role', 'menu')
  _menu.setAttribute('aria-label', label)
  const _buttons = items.map((item) => {
    const _item = document.createElement('button')
    _item.type = 'button'
    _item.className = 'cg-head-menu-item'
    _item.setAttribute('role', item.checked === undefined ? 'menuitem' : item.multiple ? 'menuitemcheckbox' : 'menuitemradio')
    if (item.checked !== undefined) _item.setAttribute('aria-checked', String(item.checked))
    if (item.separated) _item.dataset.separated = ''
    _item.tabIndex = -1
    _item.textContent = item.label
    _item.addEventListener('click', (event) => {
      event.stopPropagation()
      _close()
      item.run()
    })
    return _item
  })
  _menu.append(..._buttons)
  document.body.appendChild(_menu)

  // 자리: 단추 아래 오른쪽 끝 맞춤, 화면 밖으로 나가면 안으로
  const _rect = button.getBoundingClientRect()
  const _width = _menu.offsetWidth
  const _height = _menu.offsetHeight
  let _left = _rect.right - _width
  let _top = _rect.bottom + 4
  if (_left < 4) _left = 4
  if (_left + _width > window.innerWidth - 4) _left = window.innerWidth - 4 - _width
  if (_top + _height > window.innerHeight - 4) _top = Math.max(4, _rect.top - 4 - _height)
  _menu.style.left = `${_left + window.scrollX}px`
  _menu.style.top = `${_top + window.scrollY}px`
  button.setAttribute('aria-expanded', 'true')

  const _onDown = (event: PointerEvent) => {
    if (!_menu.contains(event.target as Node) && event.target !== button && !button.contains(event.target as Node)) _close()
  }
  const _onKey = (event: KeyboardEvent) => {
    const _index = _buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') { event.preventDefault(); _close(); button.focus() }
    else if (event.key === 'ArrowDown') { event.preventDefault(); _buttons[(_index + 1) % _buttons.length]?.focus() }
    else if (event.key === 'ArrowUp') { event.preventDefault(); _buttons[(_index - 1 + _buttons.length) % _buttons.length]?.focus() }
    else if (event.key === 'Tab') _close()
  }
  const _onScroll = (event: Event) => {
    if (!_menu.contains(event.target as Node)) _close()
  }
  let _closed = false
  const _close = () => {
    if (_closed) return
    _closed = true
    _menu.remove()
    button.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', _onDown, true)
    document.removeEventListener('keydown', _onKey, true)
    window.removeEventListener('scroll', _onScroll, true)
    if (openMenu === _handle) openMenu = null
  }
  document.addEventListener('pointerdown', _onDown, true)
  document.addEventListener('keydown', _onKey, true)
  window.addEventListener('scroll', _onScroll, true)
  _buttons[0]?.focus({ preventScroll: true })
  const _handle = { close: _close }
  openMenu = _handle
  return _handle
}
