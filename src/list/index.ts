/**
 * CombGrid 목록 진입점 `comb-grid/list`: 고치는 표가 아니라 읽고 누르는 목록.
 *
 *   import { CombGrid } from 'comb-grid'
 *   import { listOptions, titleColumn } from 'comb-grid/list'
 *   new CombGrid(el, listOptions({
 *     rowKey: 'id', rows, list: { view: 'gallery', remember: 'photos' },
 *     columns: [{ key: 'photo', title: '사진', type: 'image' }, titleColumn({ key: 'title', title: '제목', href: (r) => `/photos/${r.id}` })],
 *   }))
 *
 * - 보기 네 가지: table(표) · webzine(왼쪽 그림 + 제목 + 요약) · card(카드) · gallery(바둑판). 사용자가 고른 보기는 설정에 저장된다
 * - 무엇이 고정된 행이고 새 행인지는 호스트가 정하고, 여기서는 모양만 맡는다
 * - 본체(src/의 나머지)는 이 폴더를 import하지 않는다 (test/model.test.mjs가 검사). 안 쓰는 화면의 번들 크기는 그대로다
 */
import type { CombGrid } from '../CombGrid.js'
import { isImageColumn } from '../core/images.js'
import type { AnyRow, CombGridColumn, CombGridOptions, CombGridPlugin, GridView, GridViewSet } from '../core/types.js'
import { markPlaceUsed, readListPlace, savePlace, type ListPlace } from './place.js'
import { hrefOf, LINK_CLASS } from './titleColumn.js'

export { titleColumn, type TitleColumnOptions } from './titleColumn.js'
export { clearListPlace, listNeighbors, moveListPlace, readListPlace, type ListNeighbors, type ListPlace } from './place.js'
export type { ListTexts } from './texts.js'

/** 플러그인 이름 (grid.hasPlugin(LIST_PLUGIN)) */
export const LIST_PLUGIN = 'list'

export interface ListOptions {
  /** 넓은 화면의 처음 보기 (기본 table) */
  view?: GridView
  /** 좁은 화면(기본 600px 아래, cardView로 바꿈)의 처음 보기. 기본: view와 같게, 표면 card */
  narrowView?: GridView
  /**
   * 사용자가 고를 수 있는 보기 (단추 순서). 기본: 표·카드에, 요약(card: 'text')이나 그림 컬럼이 있으면 웹진, 그림 컬럼이 있으면 갤러리도.
   * false면 단추 없이 정한 보기로만
   */
  views?: GridView[] | false
  /** 머리글이 없는 보기에서 정렬 고르기 (기본 true). 표에서 정렬할 수 있는 컬럼만 나온다 */
  sortPick?: boolean
  /**
   * 이 이름으로 보던 자리를 기억한다. 행을 열었다가 목록으로 돌아오면 페이지·정렬·필터·스크롤을 되돌리고 연 행을 표시한다.
   * 목록마다 다른 이름을 쓴다. 되돌린 값은 grid.getPage()·getSort()·getFilters()로 읽어 첫 조회에 쓴다(server 목록)
   */
  remember?: string
  /** 기억을 쓰는 시간(분, 기본 30). 지나면 처음부터 보인다 */
  rememberMinutes?: number
}

const ORDER: GridView[] = ['table', 'webzine', 'card', 'gallery']

function viewSetOf<R>(options: ListOptions): GridViewSet<R> {
  const _wide = options.view ?? 'table'
  const _narrow = options.narrowView ?? (_wide === 'table' ? 'card' : _wide)
  const _views = options.views
  return {
    wide: _wide,
    narrow: _narrow,
    switchable: _views !== false,
    sortPick: options.sortPick !== false,
    views(columns: CombGridColumn<R>[]) {
      const _hasImage = columns.some((c) => isImageColumn(c) && c.card !== 'hidden')
      const _hasText = columns.some((c) => c.card === 'text')
      const _allowed = new Set<GridView>(_views || ['table', 'card', ...(_hasImage || _hasText ? ['webzine' as const] : []), ...(_hasImage ? ['gallery' as const] : [])])
      // 처음 보기는 늘 고를 수 있어야 한다 (바꾼 뒤 돌아갈 수 있게)
      const _missing = [_wide, _narrow].filter((v) => !_allowed.has(v))
      return _views ? [...new Set([..._missing, ..._views])] : ORDER.filter((v) => _allowed.has(v) || _missing.includes(v))
    },
  }
}

// 그리드 안쪽 (같은 패키지라 이름을 안다)
interface Inner<R> {
  options: CombGridOptions<R>
  displayedRows: R[]
  rowKeyOf(row: R): string
  events: { has(name: string): boolean }
}

/** 목록 플러그인: 보기 단추, 제목 링크, 자리 기억. 옵션까지 한 번에 정하려면 listOptions */
export function list<R = AnyRow>(options: ListOptions = {}): CombGridPlugin<R> {
  return {
    name: LIST_PLUGIN,
    install(grid: CombGrid<R>, host: HTMLElement) {
      const _undo: (() => void)[] = []
      host.classList.add('cg-list')
      _undo.push(() => host.classList.remove('cg-list'))
      const _set = viewSetOf<R>(options)
      grid.setViews(_set)
      _undo.push(() => grid.setViews(null))
      grid.note('목록', `처음 보기 ${_set.wide}(넓은 화면)·${_set.narrow}(좁은 화면) · 고를 수 있는 보기 ${grid.getViews().join(', ') || '없음'}`)
      _undo.push(bindLinks(grid, host))
      if (options.remember) _undo.push(rememberPlace(grid, host, options.remember, options.rememberMinutes))
      return () => { for (const undo of _undo.reverse()) undo() }
    },
  }
}

/**
 * 제목 링크의 보통 누름은 행 누름으로 잇는다: onRowClick(화면 안 이동)이 받고, 없으면 rowHref로 간다.
 * Ctrl·가운데 단추·오른쪽 단추 메뉴는 브라우저의 링크 동작 그대로
 */
function bindLinks<R>(grid: CombGrid<R>, host: HTMLElement): () => void {
  const _inner = grid as unknown as Inner<R>
  const _onClick = (event: MouseEvent) => {
    const _link = (event.target as Element | null)?.closest?.(`.${LINK_CLASS}`)
    if (!_link || !host.contains(_link)) return
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      event.stopPropagation() // 새 탭·새 창: 행 누름으로 이어지지 않게
      return
    }
    // 행 누름을 받는 곳이 없으면 링크가 스스로 열린다
    if (!_inner.options.onRowClick && !_inner.options.rowHref && !_inner.events.has('rowClick')) return
    event.preventDefault()
    event.stopPropagation()
    _link.parentElement!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY }))
  }
  host.addEventListener('click', _onClick, true)
  return () => host.removeEventListener('click', _onClick, true)
}

/** 자리 기억: 행을 열 때 적고, 목록이 다시 만들어지면 되돌린다 */
function rememberPlace<R>(grid: CombGrid<R>, host: HTMLElement, name: string, minutes?: number): () => void {
  const _inner = grid as unknown as Inner<R>
  const _scroller = () => host.querySelector<HTMLElement>('.cg-scroll')
  let _isOff = false
  /** 연 행 표시 (다시 그려도 남게 그릴 때마다 붙인다) */
  let _lastKey: string | null = null
  let _pending: ListPlace | null = readListPlace(name, minutes)

  const _paint = () => {
    for (const _row of host.querySelectorAll('.cg-list-last')) _row.classList.remove('cg-list-last')
    if (_lastKey !== null) host.querySelector(`tr[data-key="${CSS.escape(_lastKey)}"], .cg-card[data-key="${CSS.escape(_lastKey)}"]`)?.classList.add('cg-list-last')
  }

  const _finish = (place: ListPlace) => {
    _lastKey = place.rowKey
    _paint()
    // 사이트가 첫 화면을 다 놓은 뒤에 옮긴다
    requestAnimationFrame(() => {
      if (_isOff) return
      markPlaceUsed(name)
      const _inside = _scroller()
      if (_inside) _inside.scrollTop = place.innerScroll
      window.scrollTo({ top: place.scroll })
      // 그새 행이 늘거나 화면 폭이 바뀌었으면 연 행이 보이게
      const _row = host.querySelector('.cg-list-last')
      const _rect = _row?.getBoundingClientRect()
      const _isHidden = !!_rect && (_rect.bottom < 0 || _rect.top > window.innerHeight)
      if (_isHidden) _row!.scrollIntoView({ block: 'center' })
      grid.note('자리 되돌림', `${place.page}페이지 · 스크롤 ${place.scroll}${_row ? (_isHidden ? ' · 연 행이 보이게 다시 맞춤' : '') : ' · 연 행이 이 페이지에 없음'}`, place.rowKey)
    })
  }

  if (_pending) {
    grid.restorePlace({ sort: _pending.sort, filters: _pending.filters, page: _pending.page })
    grid.note('자리 읽음', `${_pending.page}페이지 · 정렬 ${_pending.sort.length} · 필터 ${Object.keys(_pending.filters).length} · 행을 기다림`, _pending.rowKey)
  }
  const _onRender = () => {
    if (_pending && _inner.displayedRows.length && !_inner.options.loading) {
      const _place = _pending
      _pending = null
      // 행이 없을 때 그리면 local 페이지는 1로 돌아가 있다: 행이 온 지금 다시 맞춘다
      if (grid.getPage() !== _place.page) grid.restorePlace({ page: _place.page })
      _finish(_place)
      return
    }
    _paint()
  }
  const _offs = [
    grid.on('render', _onRender),
    grid.on('rowClick', ({ rowKey }) => {
      savePlace(name, {
        at: Date.now(),
        page: grid.getPage(),
        sort: grid.getSort(),
        filters: grid.getFilters(),
        scroll: Math.round(window.scrollY),
        innerScroll: Math.round(_scroller()?.scrollTop ?? 0),
        rowKey,
        keys: _inner.displayedRows.map((r) => _inner.rowKeyOf(r)),
      })
      _lastKey = rowKey
      _paint()
      grid.note('자리 기억', `${grid.getPage()}페이지 · 행 ${_inner.displayedRows.length}개`, rowKey)
    }),
    // 되돌리기 전에 사용자가 스스로 옮겼으면 그쪽을 따른다
    grid.on('pageChange', () => { _pending = null }),
    grid.on('filterChange', () => { _pending = null }),
    grid.on('sortChange', () => { _pending = null }),
  ]
  _onRender()
  return () => {
    _isOff = true
    for (const off of _offs) off()
  }
}

/** 그리드 옵션 + 목록 옵션. C = 컬럼 타입, S = 툴바 왼쪽 자리 타입 (React 부품에서 넓힌 것도 그대로 돌려준다) */
export interface ListGridOptions<R = AnyRow, C extends CombGridColumn<R> = CombGridColumn<R>, S = string> extends Omit<CombGridOptions<R>, 'columns' | 'toolbarStart'> {
  columns: C[]
  toolbarStart?: S
  list?: ListOptions
}

/**
 * 목록에 맞춘 그리드 옵션을 만든다. 적은 옵션이 늘 이긴다.
 * - 고치기 끔(readOnly), 누름 = 행 열기(select: 'none'), 페이지 나눔(20·50·100)
 * - 정렬: 페이지를 그리드가 나누면 client(전체 정렬), 서버가 나누면 server
 * - 그림을 눌러도 크게 보기 대신 행 열기 (image.zoom을 적으면 그대로)
 * - 행 주소(rowHref)를 안 적으면 titleColumn의 href를 쓴다
 * - isPinned인 행에 cg-list-pinned 클래스를 붙여 옅은 바탕으로 보인다
 */
export function listOptions<R = AnyRow, C extends CombGridColumn<R> = CombGridColumn<R>, S = string>(options: ListGridOptions<R, C, S>): Omit<CombGridOptions<R>, 'columns' | 'toolbarStart'> & { columns: C[]; toolbarStart?: S } {
  const { list: _list, plugins: _plugins, rowClassName: _rowClassName, ..._rest } = options
  const _isPinned = options.isPinned
  const _href = options.rowHref ?? hrefOf(options.columns)
  const _paging = options.paging === undefined ? { pageSizes: [20, 50, 100] } : options.paging
  const _isServer = typeof _paging === 'object' && _paging?.mode === 'server'
  return {
    readOnly: true,
    select: 'none',
    sortMode: _isServer ? 'server' : 'client',
    ..._rest,
    paging: _paging,
    columns: options.columns.map((c) => (c.type === 'image' && c.image?.zoom === undefined && !c.editable ? { ...c, image: { ...c.image, zoom: false } } : c)),
    ...(_href ? { rowHref: _href } : {}),
    rowClassName: (row) => [_isPinned?.(row) ? 'cg-list-pinned' : '', _rowClassName?.(row)].filter(Boolean).join(' ') || undefined,
    plugins: [...(_plugins ?? []), list<R>(_list)],
  }
}
