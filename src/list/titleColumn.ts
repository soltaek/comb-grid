import type { AnyRow, CellContext, CombGridColumn } from '../core/types.js'
import { listTexts, type ListTexts } from './texts.js'

/** 제목 컬럼에 붙는 표시. 무엇이 새 행이고 잠긴 행인지는 호스트가 정한다 */
export interface TitleColumnOptions<R = AnyRow> extends Omit<CombGridColumn<R>, 'render' | 'type'> {
  /** 행 주소. 주면 제목이 진짜 링크(<a>)가 되어 오른쪽 단추 메뉴·새 탭 열기가 된다 */
  href?: (row: R) => string | undefined
  /** 제목 앞 말머리 */
  tag?: (row: R) => string | null | undefined
  /** 제목 뒤 개수 (0이면 안 보임) */
  count?: (row: R) => number | null | undefined
  /** 새 행 표시 (N) */
  isNew?: (row: R) => boolean
  /** 자물쇠 표시 */
  isLocked?: (row: R) => boolean
  /** 첨부 파일 표시 */
  hasFile?: (row: R) => boolean
  /** 들여쓰기 단계 (0 = 없음). 1 이상이면 앞에 꺾인 화살표 */
  depth?: (row: R) => number
  /** 표시 문구 바꾸기 */
  texts?: Partial<ListTexts>
}

/** 표시를 붙인 제목 링크 (list 플러그인이 누름을 행 누름으로 잇는다) */
export const LINK_CLASS = 'cg-list-link'

// 그림은 Lucide(https://lucide.dev, ISC 사용 허가)의 corner-down-right · lock · paperclip
const ICONS = {
  reply: '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
  locked: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  file: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/>',
}

function mark(name: keyof typeof ICONS, label: string): HTMLElement {
  const _mark = document.createElement('span')
  _mark.className = `cg-list-mark cg-list-${name}`
  _mark.setAttribute('role', 'img')
  _mark.setAttribute('aria-label', label)
  _mark.title = label
  _mark.innerHTML = `<svg class="cg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`
  return _mark
}

/** 링크로 써도 되는 주소만: http(s)와 상대 주소. 아니면 '' (javascript: 등을 막는다) */
function safeHref(href: string | undefined): string {
  // 브라우저는 주소 안의 제어 글자를 무시하므로 같은 모양으로 만들어 본다
  const _href = (href ?? '').replace(/[\u0000-\u001f]/g, '').trim()
  const _scheme = /^([a-z][a-z0-9+.-]*):/i.exec(_href)?.[1].toLowerCase()
  return !_scheme || _scheme === 'http' || _scheme === 'https' ? _href : ''
}

/**
 * 제목 컬럼 만들기: [들여쓰기] [말머리] [자물쇠] 제목 [개수] [파일] [N].
 *   titleColumn({ key: 'title', title: '제목', href: (r) => `/items/${r.id}`, count: (r) => r.replies, isNew: (r) => r.isNew })
 * 보통 컬럼과 같은 옵션(width·sortable 등)도 함께 적는다. 정렬·필터·엑셀은 제목 글자만 쓴다
 */
export function titleColumn<R = AnyRow>(options: TitleColumnOptions<R>): CombGridColumn<R> {
  const { href, tag, count, isNew, isLocked, hasFile, depth, texts, ..._column } = options
  const _render = ({ row, column, locale }: CellContext<R>): Node => {
    const _texts = { ...listTexts(locale), ...texts }
    const _box = document.createElement('span')
    _box.className = 'cg-list-title'
    const _depth = Math.max(0, Math.floor(depth?.(row) ?? 0))
    if (_depth) {
      _box.style.paddingInlineStart = `${(Math.min(_depth, 6) - 1) * 16}px`
      _box.append(mark('reply', _texts.reply), ' ')
    }
    const _tag = tag?.(row)
    if (_tag) _box.append(Object.assign(document.createElement('span'), { className: 'cg-list-tag', textContent: _tag }), ' ')
    if (isLocked?.(row)) _box.append(mark('locked', _texts.locked), ' ')
    const _href = safeHref(href?.(row))
    const _name = document.createElement(_href ? 'a' : 'span')
    _name.className = _href ? LINK_CLASS : 'cg-list-text'
    if (_href) (_name as HTMLAnchorElement).href = _href
    _name.textContent = String((column.value ? column.value(row) : (row as Record<string, unknown>)[column.key]) ?? '')
    _box.append(_name)
    const _count = count?.(row) ?? 0
    if (_count > 0) {
      const _node = Object.assign(document.createElement('span'), { className: 'cg-list-count', textContent: `[${_count}]` })
      _node.title = _texts.count.replace('{n}', String(_count))
      _box.append(' ', _node)
    }
    if (hasFile?.(row)) _box.append(' ', mark('file', _texts.file))
    if (isNew?.(row)) {
      const _node = Object.assign(document.createElement('span'), { className: 'cg-list-new', textContent: 'N' })
      _node.setAttribute('role', 'img')
      _node.setAttribute('aria-label', _texts.isNew)
      _node.title = _texts.isNew
      _box.append(' ', _node)
    }
    return _box
  }
  const _result: CombGridColumn<R> = { card: 'title', hideable: false, ..._column, render: _render }
  if (href) hrefs.set(_result as object, href as (row: AnyRow) => string | undefined)
  return _result
}

const hrefs = new WeakMap<object, (row: AnyRow) => string | undefined>()

/** 제목 컬럼에 적은 행 주소 (listOptions가 rowHref로 쓴다) */
export function hrefOf<R>(columns: CombGridColumn<R>[]): ((row: R) => string | undefined) | undefined {
  for (const _column of columns) {
    const _href = hrefs.get(_column as object)
    if (_href) return (row) => safeHref(_href(row)) || undefined
  }
  return undefined
}
