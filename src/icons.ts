/**
 * 그리드 아이콘 한 벌.
 * 모양은 Lucide(https://lucide.dev, ISC 사용 허가) 아이콘을 따랐다 — 패키지에 기대지 않고 쓰는 것만 여기 둔다.
 * 24칸 그림, 선은 currentColor. 다른 아이콘으로 바꾸려면 CombGrid.setIcons({ filter: '<svg …>…</svg>' }) (일부만 줘도 됨)
 */
export type IconName =
  | 'columns'
  | 'settings'
  | 'filter'
  | 'oneLine'
  | 'download'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronsLeft'
  | 'chevronsRight'
  | 'expandAll'
  | 'collapseAll'
  | 'close' | 'search'
  | 'goRow'
  | 'menu'
  | 'grip'
  | 'moreVertical'
  | 'freeze'
  | 'cards'
  | 'table'
  | 'webzine'
  | 'gallery'
  | 'imageAdd'
  | 'imageOff'
  | 'hide'
  | 'pin'
  | 'undo'
  | 'edit'
  | 'addRow'
  | 'addColumn'
  | 'bold' | 'italic' | 'alignLeft' | 'alignCenter' | 'alignRight'

/** 아이콘 안쪽 그림 (svg 태그 안). 바깥 svg는 icon()이 붙인다 */
const BUILT_IN: Record<IconName, string> = {
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  // hash
  addRow: '<rect x="4" y="4" width="16" height="8" rx="1"/><path d="M12 4v8"/><path d="M12 15v6"/><path d="M9 18h6"/>',
  addColumn: '<rect x="4" y="4" width="8" height="16" rx="1"/><path d="M4 12h8"/><path d="M15 12h6"/><path d="M18 9v6"/>',
  goRow: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="M16 3l-2 18"/>',
  // pin
  pin: '<path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l3 3.2v3H6v-3z"/>',
  // pencil
  edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  // undo-2
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  // bold, italic, text-align-start·center·end
  bold: '<path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"/>',
  italic: '<path d="M19 4h-9"/><path d="M14 20H5"/><path d="M15 4 9 20"/>',
  alignLeft: '<path d="M21 6H3"/><path d="M15 12H3"/><path d="M17 18H3"/>',
  alignCenter: '<path d="M21 6H3"/><path d="M17 12H7"/><path d="M19 18H5"/>',
  alignRight: '<path d="M21 6H3"/><path d="M21 12H9"/><path d="M21 18H7"/>',
  // columns-3
  columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  // sliders-horizontal
  settings: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
  // funnel
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
  // move-horizontal
  oneLine: '<path d="m18 8 4 4-4 4"/><path d="M2 12h20"/><path d="m6 8-4 4 4 4"/>',
  // download
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  // chevrons-up-down, chevrons-down-up
  expandAll: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
  collapseAll: '<path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronsLeft: '<path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/>',
  chevronsRight: '<path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/>',
  // search
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  // x
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  // grip-vertical
  grip: '<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
  // ellipsis-vertical
  moreVertical: '<circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>',
  freeze: '<path d="M3 12h18"/><path d="m7 8-4 4 4 4"/><path d="m17 8 4 4-4 4"/>',
  // layout-grid
  cards: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  // table
  table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
  // layout-list
  webzine: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/><path d="M14 4h7"/><path d="M14 9h7"/><path d="M14 15h7"/><path d="M14 20h7"/>',
  // image
  gallery: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  // image-plus
  imageAdd: '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/>',
  // image-off
  imageOff: '<path d="m2 2 20 20"/><path d="M10.41 10.41a2 2 0 1 1-2.83-2.83"/><path d="M13.5 13.5 6 21"/><path d="m18 12 3 3"/><path d="M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59"/><path d="M21 15V5a2 2 0 0 0-2-2H9"/>',
  // eye
  hide: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
}

/** 개발자가 바꾼 아이콘: 안쪽 그림이나 svg 통째 */
const custom: Partial<Record<IconName, string>> = {}

/** 아이콘 바꾸기 (페이지 전체, 다음 그림부터). 값은 svg 안쪽 그림 또는 '<svg …>' 통째. 빈 값이면 기본으로 */
export function setIcons(icons: Partial<Record<IconName, string | null>>): void {
  for (const [_name, _value] of Object.entries(icons) as [IconName, string | null][]) {
    if (_value) custom[_name] = _value
    else delete custom[_name]
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** 아이콘 하나 (aria-hidden: 뜻은 단추 이름·설명이 맡는다). 크기는 CSS가 정한다 */
export function icon(name: IconName, className = 'cg-icon'): SVGSVGElement {
  const _source = custom[name] ?? BUILT_IN[name]
  const _holder = document.createElement('div')
  _holder.innerHTML = /^\s*<svg[\s>]/i.test(_source) ? _source : `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24">${_source}</svg>`
  const _svg = (_holder.querySelector('svg') ?? document.createElementNS(SVG_NS, 'svg')) as SVGSVGElement
  if (!/^\s*<svg[\s>]/i.test(_source)) {
    _svg.setAttribute('fill', 'none')
    _svg.setAttribute('stroke', 'currentColor')
    _svg.setAttribute('stroke-width', '2')
    _svg.setAttribute('stroke-linecap', 'round')
    _svg.setAttribute('stroke-linejoin', 'round')
  }
  _svg.setAttribute('aria-hidden', 'true')
  _svg.setAttribute('focusable', 'false')
  _svg.classList.add(className)
  return _svg
}

/** innerHTML로 넣을 곳용 (트리 화살표처럼 글자로 쓰던 자리) */
export function iconHtml(name: IconName, className = 'cg-icon'): string {
  return icon(name, className).outerHTML
}
