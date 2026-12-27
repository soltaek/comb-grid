import type { CombGridTexts } from '../core/types.js'
import { icon } from '../icons.js'
import { openHeaderMenu, type HeaderMenuItem } from './HeaderMenu.js'

export interface ToolsCornerTarget {
  wrap: HTMLElement
  /** 숨긴 툴바의 버튼 상자 */
  toolbar: HTMLElement
  /** 검색칸 */
  search: HTMLElement
  /** 검색칸을 툴바의 제자리로 돌려놓는다 */
  putBack(): void
}

/**
 * 툴바를 숨긴 표(toolbarStyle: 'none')의 ☰: 행 번호의 모서리 칸에 있고, 숨긴 툴바의 버튼을 메뉴로 보인다.
 * 검색칸은 고르면 ☰ 아래에 레이어로 띄운다. 닫아도 찾은 것은 그대로다
 */
export class ToolsCorner {
  private layer: HTMLDivElement | null = null
  private menu: { close(): void } | null = null

  constructor(private readonly target: ToolsCornerTarget) {}

  build(texts: CombGridTexts): HTMLButtonElement {
    const _button = document.createElement('button')
    _button.type = 'button'
    _button.className = 'cg-corner-tool'
    _button.title = texts.tableMenu
    _button.setAttribute('aria-label', texts.tableMenu)
    _button.setAttribute('aria-haspopup', 'menu')
    _button.setAttribute('aria-expanded', 'false')
    _button.append(icon('menu'))
    // 모서리 칸의 전체 선택, 오른쪽 클릭 메뉴, 표의 키 처리에 닿지 않게
    for (const _name of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu', 'keydown']) _button.addEventListener(_name, (event) => event.stopPropagation())
    _button.addEventListener('click', (event) => {
      event.stopPropagation()
      this.closeSearch()
      this.menu = openHeaderMenu(_button, this.items(texts), texts.tableMenu, undefined, 'left')
    })
    return _button
  }

  /** 툴바에 보이는 것 그대로. 고르면 그 버튼을 누른다 */
  private items(texts: CombGridTexts): HeaderMenuItem[] {
    const { search, toolbar } = this.target
    const _copy = (from: Element) => from.querySelector('svg')?.cloneNode(true) as SVGElement | undefined
    const _tools = [...toolbar.querySelectorAll<HTMLButtonElement>('.cg-tool')].filter((tool) => !tool.hidden)
    return [
      ...(search.hidden ? [] : [{ label: texts.searchPlaceholder, icon: _copy(search), run: () => this.openSearch() }]),
      ..._tools.map((tool) => ({ label: tool.querySelector('.cg-tool-label')?.textContent || tool.title, icon: _copy(tool), run: () => tool.click() })),
    ]
  }

  private openSearch(): void {
    const { wrap, search } = this.target
    const _button = wrap.querySelector('.cg-corner-tool')
    if (!_button || this.layer) return
    const _at = _button.getBoundingClientRect(), _box = wrap.getBoundingClientRect()
    this.layer = document.createElement('div')
    this.layer.className = 'cg-search-layer'
    this.layer.style.left = `${_at.left - _box.left}px`
    this.layer.style.top = `${_at.bottom - _box.top + 4}px`
    this.layer.append(search)
    this.layer.addEventListener('keydown', this.onKey, true)
    document.addEventListener('pointerdown', this.onDown, true)
    wrap.append(this.layer)
    search.querySelector('input')?.focus({ preventScroll: true })
  }

  closeSearch(): void {
    const _layer = this.layer
    if (!_layer) return
    this.layer = null
    document.removeEventListener('pointerdown', this.onDown, true)
    this.target.putBack()
    _layer.remove()
  }

  close(): void {
    this.closeSearch()
    this.menu?.close()
    this.menu = null
  }

  private readonly onDown = (event: PointerEvent): void => {
    if (!this.layer?.contains(event.target as Node)) this.closeSearch()
  }

  /** 글자가 있으면 Esc는 검색칸이 받아 지운다 */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.isComposing || this.target.search.querySelector('input')?.value) return
    event.preventDefault()
    event.stopPropagation()
    this.closeSearch()
    this.target.wrap.querySelector<HTMLElement>('.cg-corner-tool')?.focus()
  }
}
