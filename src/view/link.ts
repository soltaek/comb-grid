import type { AnyRow, CombGridColumn } from '../core/types.js'

/** 열어도 되는 주소만: 데이터에 든 javascript: 같은 주소는 링크로 만들지 않는다 */
function isSafeHref(href: string): boolean {
  try {
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(new URL(href, document.baseURI).protocol)
  } catch {
    return false
  }
}

/** 칸 글자를 링크로 감싼다 (컬럼 옵션 link). 주소가 없거나 글자가 빈 칸은 그대로 둔다 */
export function wrapLink<R = AnyRow>(content: HTMLElement, column: CombGridColumn<R>, row: R): void {
  const _href = column.link?.(row)
  if (!_href || !content.textContent || !isSafeHref(_href)) return
  const _link = document.createElement('a')
  _link.className = 'cg-link'
  _link.href = _href
  // 칸이 포커스를 받고 Enter로 연다. 끌면 링크가 아니라 칸 범위를 고르게 한다
  _link.tabIndex = -1
  _link.draggable = false
  if (column.linkNewTab) {
    _link.target = '_blank'
    _link.rel = 'noopener'
  }
  _link.append(...content.childNodes)
  content.appendChild(_link)
}
