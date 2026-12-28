import { formatNumber } from '../i18n/index.js'
import { icon } from '../icons.js'
import type { PagingStyle } from '../core/types.js'
/**
 * 쪽 넘김 줄 (paging): 표 아래 [총 건수] [쪽 단추] [한 쪽에 N행].
 * - block(기본): 10쪽씩 묶음. « 처음 · ‹ 이전 묶음 · 1…10 · › 다음 묶음 · » 끝 (한국 업무 화면에 익숙한 방식)
 * - slide: 지금 쪽 앞뒤. « 처음 · ‹ 이전 쪽 · 4 5 [6] 7 8 · › 다음 쪽 · » 끝
 * - ellipsis: 첫 쪽과 끝 쪽을 늘 보임. ‹ 이전 쪽 · 1 … 5 [6] 7 … 55 · › 다음 쪽 (« »는 좁을 때만)
 * 단추는 숨기지 않고 끈다(쪽 번호 자리가 흔들리지 않게). 좁으면(compact) ‹ 6 / 758 › 로 줄인다.
 */
export interface PagerModel {
  page: number
  /** 쪽 수 (상한이 있으면 상한까지) */
  pages: number
  pageSize: number
  pageSizes: number[]
  style: PagingStyle
  blockSize: number
  /** 총 건수 글자 ("총 75,701건" / "1,000건 이상") */
  totalText: string
  /** 상한에 걸림: 조건을 좁히라는 안내 */
  overLimit: boolean
  /** 안내 옆 "조건 바꾸기" 단추 (콜백이 있을 때만) */
  hasLimitAction: boolean
  /** 지금 쪽을 다시 누르면 다시 조회 */
  activeReload: boolean
  texts: PagerTexts
}

export interface PagerTexts {
  pagerFirst: string
  pagerPrevBlock: string
  pagerNextBlock: string
  pagerPrev: string
  pagerNext: string
  pagerLast: string
  pagerPage: string
  pagerSize: string
  pagerSizeOption: string
  pagerSizeAll: string
  pagerTooMany: string
  pagerChangeConditions: string
  pagerLabel: string
}

export interface PagerHandlers {
  page(page: number): void
  pageSize(size: number): void
  limitAction(): void
}

const button = (text: string | Node, label: string, disabled: boolean, onClick: () => void, className = 'cg-page-nav') => {
  const _button = document.createElement('button')
  _button.type = 'button'
  _button.className = className
  _button.replaceChildren(text)
  _button.setAttribute('aria-label', label)
  _button.title = label
  _button.disabled = disabled
  _button.addEventListener('click', onClick)
  return _button
}

/** 줄임표 모양의 자리 수: 첫 쪽 · … · 앞 · 지금 · 뒤 · … · 끝 쪽 */
const ELLIPSIS_SLOTS = 7

/**
 * 보일 쪽 번호들. ellipsis는 번호가 건너뛴 곳이 … 자리다.
 * 쪽을 옮겨도 단추가 움직이지 않게 …까지 합친 자리 수가 늘 같고, 한 쪽만 건너뛸 때는 … 대신 그 번호가 나온다
 */
export function visiblePages(page: number, pages: number, style: PagingStyle, blockSize: number): number[] {
  if (pages < 1) return []
  if (style === 'ellipsis') {
    if (pages <= ELLIPSIS_SLOTS) return Array.from({ length: pages }, (_, i) => i + 1)
    const _run = ELLIPSIS_SLOTS - 2
    if (page < _run) return [...Array.from({ length: _run }, (_, i) => i + 1), pages]
    if (page > pages - _run + 1) return [1, ...Array.from({ length: _run }, (_, i) => pages - _run + 1 + i)]
    return [1, page - 1, page, page + 1, pages]
  }
  const _size = Math.max(1, blockSize)
  let _first: number
  let _last: number
  if (style === 'block') {
    _first = Math.floor((page - 1) / _size) * _size + 1
    _last = Math.min(pages, _first + _size - 1)
  } else {
    // 지금 쪽이 가운데 오게, 끝에 닿으면 반대쪽으로 채움
    _first = Math.max(1, page - Math.floor((_size - 1) / 2))
    _last = Math.min(pages, _first + _size - 1)
    _first = Math.max(1, _last - _size + 1)
  }
  return Array.from({ length: _last - _first + 1 }, (_, i) => _first + i)
}

export function renderPager(box: HTMLElement, model: PagerModel, handlers: PagerHandlers): void {
  const _t = model.texts
  const _focused = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focusKey : undefined
  box.replaceChildren()
  box.setAttribute('role', 'navigation')
  box.setAttribute('aria-label', _t.pagerLabel)

  const _total = document.createElement('span')
  _total.className = 'cg-pager-total'
  _total.textContent = model.totalText

  const _nav = document.createElement('div')
  _nav.className = 'cg-pager-pages'
  const { page: _page, pages: _pages } = model
  const _numbers = visiblePages(_page, _pages, model.style, model.blockSize)
  const _go = (n: number) => () => handlers.page(Math.min(Math.max(1, n), Math.max(1, _pages)))
  const _isBlock = model.style === 'block'
  const _prevTarget = _isBlock ? (_numbers[0] ?? 1) - 1 : _page - 1
  const _nextTarget = _isBlock ? (_numbers[_numbers.length - 1] ?? _pages) + 1 : _page + 1
  const _blockLabel = (text: string) => text.replace('{n}', String(model.blockSize))
  const _first = button(icon('chevronsLeft'), _t.pagerFirst, _page <= 1, _go(1))
  const _prev = button(icon('chevronLeft'), _isBlock ? _blockLabel(_t.pagerPrevBlock) : _t.pagerPrev, _prevTarget < 1, _go(_prevTarget))
  const _next = button(icon('chevronRight'), _isBlock ? _blockLabel(_t.pagerNextBlock) : _t.pagerNext, _nextTarget > _pages, _go(_nextTarget))
  const _last = button(icon('chevronsRight'), _t.pagerLast, _page >= _pages, _go(_pages))
  _first.dataset.focusKey = 'first'; _prev.dataset.focusKey = 'prev'; _next.dataset.focusKey = 'next'; _last.dataset.focusKey = 'last'
  const _list = document.createElement('span')
  _list.className = 'cg-pager-numbers'
  box.classList.toggle('cg-pager-ellipsis', model.style === 'ellipsis')
  let _before = 0
  for (const n of _numbers) {
    if (model.style === 'ellipsis' && n > _before + 1) {
      const _gap = document.createElement('span')
      _gap.className = 'cg-page-gap'
      _gap.textContent = '…'
      _list.appendChild(_gap)
    }
    _before = n
    const _isCurrent = n === _page
    const _number = button(formatNumber(n), _t.pagerPage.replace('{n}', formatNumber(n)), _isCurrent && !model.activeReload, () => handlers.page(n), 'cg-page')
    _number.dataset.focusKey = `p${n}`
    if (_isCurrent) _number.setAttribute('aria-current', 'page')
    _list.appendChild(_number)
  }
  // 좁은 화면: 번호 대신 "6 / 758"
  const _compact = document.createElement('span')
  _compact.className = 'cg-pager-compact-text'
  _compact.textContent = `${formatNumber(_page)} / ${formatNumber(Math.max(1, _pages))}`
  _nav.append(_first, _prev, _list, _compact, _next, _last)

  const _sizeLabel = document.createElement('label')
  _sizeLabel.className = 'cg-pager-size'
  if (model.pageSizes.length > 1) {
    const _select = document.createElement('select')
    _select.setAttribute('aria-label', _t.pagerSize)
    _select.dataset.focusKey = 'size'
    for (const n of model.pageSizes) {
      const _option = document.createElement('option')
      _option.value = String(n)
      _option.textContent = n ? _t.pagerSizeOption.replace('{n}', String(n)) : _t.pagerSizeAll
      _option.selected = n === model.pageSize
      _select.appendChild(_option)
    }
    _select.addEventListener('change', () => handlers.pageSize(Number(_select.value)))
    const _caption = document.createElement('span')
    _caption.textContent = _t.pagerSize
    _sizeLabel.append(_caption, _select)
  }

  const _row = document.createElement('div')
  _row.className = 'cg-pager-row'
  _row.append(_total, _nav, _sizeLabel)
  box.appendChild(_row)

  if (model.overLimit) {
    const _notice = document.createElement('div')
    _notice.className = 'cg-pager-limit'
    _notice.setAttribute('role', 'status')
    _notice.append(_t.pagerTooMany)
    if (model.hasLimitAction) _notice.append(' ', button(_t.pagerChangeConditions, _t.pagerChangeConditions, false, () => handlers.limitAction(), 'cg-pager-limit-action'))
    box.appendChild(_notice)
  }
  if (_focused) box.querySelector<HTMLElement>(`[data-focus-key="${_focused}"]:not(:disabled)`)?.focus()
}
