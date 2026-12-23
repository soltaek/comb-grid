import { isSelectColumn } from '../core/selection.js'
import type { AnyRow, CombGridColumn } from '../core/types.js'
import { icon } from '../icons.js'

/** 화면에 그릴 묶음 제목 한 줄 */
export interface RowGroupView {
  key: string
  /** 바깥부터의 값 글자 */
  path: string[]
  /** 0 = 맨 바깥 */
  level: number
  /** 이 번호의 행 앞에 온다 */
  before: number
  expanded: boolean
  /** 묶은 컬럼 이름 */
  name: string
  label: string
  /** 행 수 글자 */
  count: string
  /** 컬럼 키 → 합계 글자. 처음 부를 때 계산한다 */
  sums(): Record<string, string>
}

interface GroupTexts { treeExpand: string; treeCollapse: string }

const part = (className: string, text: string) => Object.assign(document.createElement('span'), { className, textContent: text })

/** 제목: 화살표 단추 + 컬럼 이름 + 값 + 행 수. extra = 제목 자리에 가려진 합계 */
export function buildGroupTitle(group: RowGroupView, texts: GroupTexts, extra: string[] = []): HTMLElement {
  const _title = document.createElement('span')
  _title.className = 'cg-group-title'
  _title.title = `${group.name}: ${group.label}`
  const _button = document.createElement('button')
  _button.type = 'button'
  _button.className = 'cg-tree-toggle'
  _button.setAttribute('aria-expanded', String(group.expanded))
  _button.setAttribute('aria-label', `${group.expanded ? texts.treeCollapse : texts.treeExpand}: ${group.name} ${group.label}`)
  _button.appendChild(icon('chevronRight'))
  _title.append(_button, part('cg-group-name', group.name), part('cg-group-label', group.label), part('cg-group-count', group.count), ...extra.map((text) => part('cg-group-extra', text)))
  return _title
}

/**
 * 제목 줄의 칸 채우기: 제목은 첫 합계 컬럼 앞까지 한 칸으로, 그 뒤는 합계 칸과 빈칸.
 * frozen = 왼쪽 고정 컬럼 수. 고정 경계에서 칸을 나눠야 고정한 컬럼과 같이 붙어 있을 수 있다 (0 = 나누지 않음)
 */
export function fillGroupRow<R = AnyRow>(tr: HTMLTableRowElement, group: RowGroupView, columns: CombGridColumn<R>[], texts: GroupTexts, frozen: number, alignOf: (column: CombGridColumn<R>) => string | undefined): void {
  const _sums = group.sums()
  const _first = Math.max(0, columns.findIndex((c) => !isSelectColumn(c)))
  let _titleEnd = _first
  while (_titleEnd + 1 < columns.length && !_sums[columns[_titleEnd + 1].key]) _titleEnd++
  if (frozen > _first && frozen <= _titleEnd) _titleEnd = frozen - 1

  const _cells: HTMLTableCellElement[] = []
  const _add = (from: number, to: number, className: string): HTMLTableCellElement => {
    const _td = document.createElement('td')
    _td.className = `cg-group-cell ${className}`.trim()
    _td.colSpan = to - from + 1
    _td.dataset.first = String(from)
    _td.dataset.last = String(to)
    _cells.push(_td)
    return _td
  }
  const _title = _add(0, _titleEnd, 'cg-group-head')
  _title.style.setProperty('--cg-group-level', String(group.level))
  const _box = document.createElement('div')
  _box.className = 'cg-group-box'
  _box.appendChild(buildGroupTitle(group, texts, _sums[columns[_first]?.key] ? [_sums[columns[_first].key]] : []))
  _title.appendChild(_box)

  let _from = _titleEnd + 1
  while (_from < columns.length) {
    const _text = _sums[columns[_from].key]
    if (_text) {
      const _td = _add(_from, _from, 'cg-group-sum')
      _td.dataset.col = String(_from)
      _td.textContent = _text
      const _align = alignOf(columns[_from]) ?? (/^[-+]?[\d,.]+$/.test(_text) ? 'right' : undefined)
      if (_align) _td.style.textAlign = _align
      _from++
      continue
    }
    let _to = _from
    while (_to + 1 < columns.length && _to + 1 !== frozen && !_sums[columns[_to + 1].key]) _to++
    _add(_from, _to, '')
    _from = _to + 1
  }
  tr.dataset.split = String(frozen)
  tr.replaceChildren(..._cells)
}

/** 카드 보기의 묶음 제목: 제목 아래에 합계를 이름과 함께 */
export function buildGroupCard<R = AnyRow>(group: RowGroupView, columns: CombGridColumn<R>[], texts: GroupTexts): HTMLElement {
  const _box = document.createElement('div')
  _box.className = 'cg-card-group'
  _box.dataset.group = group.key
  _box.style.setProperty('--cg-group-level', String(group.level))
  _box.appendChild(buildGroupTitle(group, texts))
  const _sums = group.sums()
  for (const _column of columns) {
    if (!_sums[_column.key]) continue
    const _item = part('cg-group-extra', '')
    _item.append(part('cg-card-summary-name', _column.label ?? _column.title), ' ', _sums[_column.key])
    _box.appendChild(_item)
  }
  return _box
}
