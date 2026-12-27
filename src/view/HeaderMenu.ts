import { placePopup, showPopup } from './popup.js'

/**
 * 머리글 ⋮ 메뉴 (columnSelect 등). 단추 아래에 작은 목록을 띄운다.
 * 바깥을 누르거나 Esc·Tab이면 닫힌다. ↑↓로 고르고 Enter·Space로 실행. 나중에 정렬·숨기기·고정 같은 항목도 여기에 붙인다.
 */
export interface HeaderMenuItem {
  label: string
  /** 이름 앞에 넣을 아이콘 */
  icon?: Element
  /** 여럿 중 하나를 고르는 항목: 지금 고른 것인지 */
  checked?: boolean
  /** 따로 켜고 끄는 항목 (checked와 함께. 여럿 중 하나가 아님) */
  multiple?: boolean
  /** 위에 나누는 선 */
  separated?: boolean
  run(): void
  /** 글자 대신 색 버튼 한 줄 (label은 줄 이름, run은 쓰지 않는다). color가 빈 글자면 지우기 */
  colors?: { color: string; label: string; run(): void }[]
  /** 접어 둔 항목들: 누르면 바로 아래에 펼친다 (run은 쓰지 않는다) */
  items?: HeaderMenuItem[]
}

let openMenu: { button?: HTMLElement; close(): void } | null = null

/** align = 단추의 어느 끝에 맞출지. at을 주면 단추 아래가 아니라 그 자리(화면 좌표)에 열고, 맨 위에 label을 제목으로 보인다 (오른쪽 클릭 메뉴) */
export function openHeaderMenu(button: HTMLElement, items: HeaderMenuItem[], label: string, at?: { x: number; y: number }, align: 'left' | 'right' = 'right'): { close(): void } {
  const _last = openMenu
  _last?.close()
  // 열어 둔 단추를 다시 누르면 닫기만 한다
  if (_last?.button === button) {
    button.focus({ preventScroll: true })
    return _last
  }
  const _menu = document.createElement('div')
  _menu.className = 'cg-head-menu-list'
  _menu.setAttribute('role', 'menu')
  _menu.setAttribute('aria-label', label)
  if (at) _menu.appendChild(Object.assign(document.createElement('p'), { className: 'cg-head-menu-title', textContent: label }))
  const _place = () => {
    if (at) placePopup(_menu, { getBoundingClientRect: () => ({ left: at.x, right: at.x, top: at.y, bottom: at.y - 4 }) }, 'left')
    else placePopup(_menu, button, align)
  }
  const _build = (item: HeaderMenuItem): HTMLButtonElement[] => {
    if (item.colors) {
      const _line = document.createElement('div')
      _line.className = 'cg-head-menu-colors'
      _line.setAttribute('role', 'group')
      _line.setAttribute('aria-label', item.label)
      _line.appendChild(Object.assign(document.createElement('span'), { textContent: item.label }))
      const _colors = item.colors.map(({ color, label: name, run }) => {
        const _color = document.createElement('button')
        _color.type = 'button'
        _color.className = 'cg-pick-color'
        _color.dataset.color = color
        _color.title = name
        _color.setAttribute('aria-label', name)
        _color.setAttribute('role', 'menuitem')
        _color.tabIndex = -1
        _color.addEventListener('click', (event) => {
          event.stopPropagation()
          _close()
          run()
        })
        return _color
      })
      _line.append(..._colors)
      _menu.appendChild(_line)
      return _colors
    }
    const _item = document.createElement('button')
    _item.type = 'button'
    _item.className = 'cg-head-menu-item'
    _item.setAttribute('role', item.checked === undefined ? 'menuitem' : item.multiple ? 'menuitemcheckbox' : 'menuitemradio')
    if (item.checked !== undefined) _item.setAttribute('aria-checked', String(item.checked))
    if (item.separated) _item.dataset.separated = ''
    _item.tabIndex = -1
    _item.textContent = item.label
    if (item.icon) {
      _item.classList.add('cg-head-menu-iconed')
      _item.prepend(item.icon)
    }
    _menu.appendChild(_item)
    if (item.items) {
      const _inner = item.items.flatMap(_build)
      const _open = (on: boolean) => {
        _item.setAttribute('aria-expanded', String(on))
        for (const _button of _inner) _button.hidden = !on
      }
      for (const _button of _inner) _button.classList.add('cg-head-menu-inner')
      _open(false)
      _item.addEventListener('click', (event) => {
        event.stopPropagation()
        _open(_item.getAttribute('aria-expanded') !== 'true')
        _place()
      })
      return [_item, ..._inner]
    }
    _item.addEventListener('click', (event) => {
      event.stopPropagation()
      _close()
      item.run()
    })
    return [_item]
  }
  const _all = items.flatMap(_build)
  showPopup(_menu, button)
  _place()
  if (!at) button.setAttribute('aria-expanded', 'true')

  const _onDown = (event: PointerEvent) => {
    if (!_menu.contains(event.target as Node) && (at || (event.target !== button && !button.contains(event.target as Node)))) _close()
  }
  const _onKey = (event: KeyboardEvent) => {
    const _buttons = _all.filter((b) => !b.hidden)
    const _index = _buttons.indexOf(document.activeElement as HTMLButtonElement)
    // Esc는 메뉴만 닫는다 (표가 든 사이트 창까지 닫히지 않게)
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); _close(); button.focus() }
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
    if (!at) button.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', _onDown, true)
    document.removeEventListener('keydown', _onKey, true)
    window.removeEventListener('scroll', _onScroll, true)
    if (openMenu === _handle) openMenu = null
  }
  document.addEventListener('pointerdown', _onDown, true)
  document.addEventListener('keydown', _onKey, true)
  window.addEventListener('scroll', _onScroll, true)
  _all[0]?.focus({ preventScroll: true })
  const _handle = { button: at ? undefined : button, close: _close }
  openMenu = _handle
  return _handle
}
