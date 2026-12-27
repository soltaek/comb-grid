// 행 묶음(groupBy)과 묶음 합계. 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

const { CombGrid } = await import('../dist/index.js')
const { arrangeGroups, groupedRows, groupRows } = await import('../dist/core/rowGroup.js')
const { toCsv } = await import('../dist/core/export.js')
const { xlsxParts } = await import('../dist/core/xlsx.js')

const ROWS = [
  { id: 1, kind: '가구', maker: '갑', name: '책상', n: 10 },
  { id: 2, kind: '사무', maker: '을', name: '펜', n: 1.1 },
  { id: 3, kind: '가구', maker: '을', name: '의자', n: 20 },
  { id: 4, kind: '사무', maker: '을', name: '자', n: 2.2 },
  { id: 5, kind: '', maker: '갑', name: '기타', n: 5 },
  { id: 6, kind: '가구', maker: '갑', name: '책장', n: 30 },
]
const COLUMNS = [
  { key: 'name', title: '이름' }, { key: 'kind', title: '분류', groupable: true }, { key: 'maker', title: '업체', groupable: true },
  { key: 'n', title: '수량', editor: 'number', summary: 'sum' },
]
const make = (options = {}) => {
  const box = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(box, { rowKey: 'id', settings: false, sortMode: 'client', rows: ROWS, columns: COLUMNS, groupBy: 'kind', ...options })
  /** 화면 줄: 자료 행은 키, 제목 줄은 [값 건수 합계] */
  const lines = () => [...box.querySelectorAll('tbody tr')].map((tr) => (tr.dataset.key ? tr.dataset.key : `[${tr.querySelector('.cg-group-label')?.textContent} ${tr.querySelector('.cg-group-count')?.textContent} ${tr.querySelector('.cg-group-sum')?.textContent ?? ''}]`)).join(' ')
  const title = (label) => [...box.querySelectorAll('tr.cg-row-group')].find((tr) => tr.querySelector('.cg-group-label').textContent === label)
  return { box, grid, lines, title }
}
const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))

test('행 묶음 계산: 처음 나온 순서, 접은 묶음은 한 줄, 페이지 중간이면 제목을 다시', () => {
  const groups = groupRows(ROWS, [(r) => r.kind])
  assert.deepEqual(groups.map((x) => [x.path[0], x.rows.map((r) => r.id)]), [['가구', [1, 3, 6]], ['사무', [2, 4]], ['', [5]]])
  assert.deepEqual(groupedRows(groups).map((r) => r.id), [1, 3, 6, 2, 4, 5])
  const page2 = arrangeGroups([], groups, () => false, { page: 2, size: 2 })
  assert.deepEqual(page2.rows.map((r) => r.id), [6, 2])
  assert.deepEqual(page2.marks.map((m) => [m.group.path[0], m.before]), [['가구', 0], ['사무', 1]])
  // 가구를 접으면: [가구] 2 / 4 5
  const closed = arrangeGroups([], groups, (key) => key === '가구', { page: 1, size: 2 })
  assert.equal(closed.units, 4)
  assert.deepEqual(closed.rows.map((r) => r.id), [2])
  assert.deepEqual(closed.pageRows.map((r) => r.id), [1, 3, 6, 2])
  // 줄어든 페이지 수를 넘으면 마지막 페이지로
  assert.equal(arrangeGroups([], groups, () => true, { page: 9, size: 2 }).page, 2)
})

test('제목 줄에 값·건수·묶음 합계, 표 합계는 그대로', () => {
  const { box, grid, lines } = make()
  assert.equal(lines(), '[가구 3건 60] 1 3 6 [사무 2건 3.3] 2 4 [(없음) 1건 5] 5')
  assert.equal(box.querySelector('tfoot .cg-summary-cell:last-child').textContent, '68.3')
  // 사용자가 합계를 끄면 묶음 합계도 안 보인다
  grid.setSummaryShown(false)
  assert.equal(lines(), '[가구 3건 ] 1 3 6 [사무 2건 ] 2 4 [(없음) 1건 ] 5')
  grid.destroy()
})

test('묶지 않으면 예전과 같다 (제목 줄 없음)', () => {
  const { grid, lines } = make({ groupBy: undefined })
  assert.equal(lines(), '1 2 3 4 5 6')
  assert.deepEqual(grid.getRowGroups(), [])
  grid.destroy()
})

test('누르면 접히고, 합계와 건수는 남고, 알림이 간다', () => {
  const seen = []
  const { box, grid, lines, title } = make()
  grid.on('groupToggle', (e) => seen.push(e))
  title('가구').querySelector('.cg-tree-toggle').focus()
  click(title('가구'))
  assert.equal(lines(), '[가구 3건 60] [사무 2건 3.3] 2 4 [(없음) 1건 5] 5')
  assert.equal(document.activeElement, title('가구').querySelector('.cg-tree-toggle'), '접은 뒤에도 단추에 포커스')
  assert.equal(title('가구').querySelector('.cg-tree-toggle').getAttribute('aria-expanded'), 'false')
  assert.equal(box.querySelector('tfoot .cg-summary-cell:last-child').textContent, '68.3')
  grid.toggleGroup('가구', true)
  assert.deepEqual(seen, [{ path: ['가구'], expanded: false }, { path: ['가구'], expanded: true }])
  grid.toggleGroup('가구', true)
  assert.equal(seen.length, 2, '이미 펼친 것은 그대로')
  grid.destroy()
})

test('모두 접어도 빈 표가 아니고, 다시 펼치면 돌아온다', () => {
  const { box, grid, lines } = make({ groupCollapsed: true })
  assert.equal(lines(), '[가구 3건 60] [사무 2건 3.3] [(없음) 1건 5]')
  assert.equal(box.querySelector('.cg-empty'), null)
  assert.ok(box.querySelector('tfoot'))
  grid.expandAll()
  assert.equal(lines(), '[가구 3건 60] 1 3 6 [사무 2건 3.3] 2 4 [(없음) 1건 5] 5')
  grid.collapseAll()
  assert.equal(lines(), '[가구 3건 60] [사무 2건 3.3] [(없음) 1건 5]')
  grid.destroy()
})

test('두 단계: 안쪽 묶음 합계, 바깥을 접으면 안쪽도 숨는다', () => {
  const { grid, lines, title } = make({ groupBy: ['kind', 'maker'] })
  assert.equal(lines(), '[가구 3건 60] [갑 2건 40] 1 6 [을 1건 20] 3 [사무 2건 3.3] [을 2건 3.3] 2 4 [(없음) 1건 5] [갑 1건 5] 5')
  click(title('가구'))
  assert.equal(lines(), '[가구 3건 60] [사무 2건 3.3] [을 2건 3.3] 2 4 [(없음) 1건 5] [갑 1건 5] 5')
  // 같은 이름의 안쪽 묶음도 따로 접힌다
  grid.toggleGroup(['사무', '을'])
  assert.equal(lines(), '[가구 3건 60] [사무 2건 3.3] [을 2건 3.3] [(없음) 1건 5] [갑 1건 5] 5')
  grid.destroy()
})

test('정렬: 묶음 순서와 묶음 안 순서가 정렬을 따른다', () => {
  const { grid, lines } = make({ defaultSort: [{ key: 'n', direction: 'ASC' }] })
  assert.equal(lines(), '[사무 2건 3.3] 2 4 [(없음) 1건 5] 5 [가구 3건 60] 1 3 6')
  grid.setSort([{ key: 'kind', direction: 'DESC' }])
  assert.equal(lines(), '[사무 2건 3.3] 2 4 [가구 3건 60] 1 3 6 [(없음) 1건 5] 5')
  grid.destroy()
})

test('상단 고정 행은 묶지 않고 맨 위, 합계에서도 빠진다', () => {
  const { grid, lines } = make({ isPinned: (r) => r.id === 6 })
  assert.equal(lines(), '6 [가구 2건 30] 1 3 [사무 2건 3.3] 2 4 [(없음) 1건 5] 5')
  grid.destroy()
})

test('페이지 넘김: 펼친 행으로 나누고, 접으면 페이지가 줄고, 건수 글자는 그대로', () => {
  const { box, grid, lines } = make({ paging: { mode: 'local', pageSizes: [2] } })
  assert.equal(lines(), '[가구 3건 60] 1 3')
  grid.setPage(3)
  assert.equal(lines(), '[사무 2건 3.3] 4 [(없음) 1건 5] 5')
  grid.collapseAll()
  assert.equal(lines(), '[(없음) 1건 5]')
  assert.equal(grid.getPage(), 2)
  assert.match(box.querySelector('.cg-pager').textContent, /6/)
  // 저장은 모든 페이지
  assert.equal(grid.getExportTable().body.length, 9)
  grid.destroy()
})

test('엑셀: 제목 줄과 합계 값, 개요 단계, 거르기 단추 없음. CSV에는 제목 줄이 없다', () => {
  const { grid } = make({ groupBy: ['kind', 'maker'], groupCollapsed: true })
  const table = grid.getExportTable()
  assert.deepEqual(table.groupBy, ['kind', 'maker'])
  assert.deepEqual(table.groupRows, [0, 1, 4, 6, 7, 10, 11])
  assert.deepEqual(table.rowLevels, [0, 1, 2, 2, 1, 2, 0, 1, 2, 2, 0, 1, 2])
  assert.deepEqual([table.body[0][0].value, table.body[0][3].value], ['분류: 가구 (3건)', 60])
  const sheet = xlsxParts(table)['xl/worksheets/sheet1.xml']
  assert.match(sheet, /<row r="4" outlineLevel="2">/)
  assert.ok(!sheet.includes('<autoFilter'))
  assert.equal(toCsv(table).trim().split('\r\n').length, 1 + 6 + 1)
  assert.deepEqual(grid.getExportLayout().groupBy, ['kind', 'maker'])
  grid.destroy()
})

test('같은 값 합치기는 제목 줄을 넘지 않는다 (화면·엑셀)', () => {
  const columns = COLUMNS.map((c) => (c.key === 'maker' ? { ...c, mergeSame: true } : c))
  const rows = [{ id: 1, kind: 'a', maker: '갑', n: 1 }, { id: 2, kind: 'a', maker: '갑', n: 1 }, { id: 3, kind: 'b', maker: '갑', n: 1 }]
  const { box, grid } = make({ columns, rows })
  assert.deepEqual([...box.querySelectorAll('tr.cg-row')].map((tr) => [tr.cells[2].rowSpan, tr.cells[2].classList.contains('cg-merged-hidden')]), [[2, false], [1, true], [1, false]])
  assert.deepEqual(grid.getExportTable().merges, [{ row: 1, col: 2, rowSpan: 2 }])
  grid.destroy()
})

test('사용자 설정: 묶기를 저장하고 되살리고, 초기화하면 개발자 값으로', () => {
  let saved = null
  const settings = { load: () => saved, save: (_id, value) => { saved = value } }
  const seen = []
  const first = make({ settings, settingsId: 'g', onGroupChange: (keys) => seen.push(keys) })
  first.grid.setGroupBy(['maker', 'maker'])
  assert.deepEqual(saved.groupBy, ['maker'])
  assert.equal(first.lines(), '[갑 3건 45] 1 5 6 [을 3건 23.3] 2 3 4')
  first.grid.setGroupBy([])
  assert.equal(first.lines(), '1 2 3 4 5 6')
  assert.deepEqual(seen, [['maker'], []])
  first.grid.destroy()
  const second = make({ settings, settingsId: 'g' })
  assert.deepEqual(second.grid.getGroupBy(), [])
  second.grid.resetSettings()
  assert.deepEqual(second.grid.getGroupBy(), ['kind'])
  second.grid.destroy()
})

test('머리글 메뉴: groupable 컬럼에만 단추, 고르면 묶이고 다시 고르면 풀린다', () => {
  const { box, grid } = make({ groupBy: undefined })
  const button = (col) => box.querySelector(`th[data-col="${col}"] .cg-head-menu`)
  assert.equal(button(0), null)
  const items = () => [...document.querySelectorAll('.cg-head-menu-item')].filter((i) => i.textContent.includes('묶'))
  click(button(1))
  assert.deepEqual(items().map((i) => i.textContent), ['이 컬럼으로 묶기'])
  click(items()[0])
  assert.deepEqual(grid.getGroupBy(), ['kind'])
  click(button(2))
  assert.deepEqual(items().map((i) => i.textContent), ['이 컬럼으로 묶기', '묶음 모두 펼치기', '묶음 모두 접기'])
  click(items()[0])
  assert.deepEqual(grid.getGroupBy(), ['kind', 'maker'])
  click(button(1))
  assert.equal(items()[0].getAttribute('aria-checked'), 'true')
  click(items()[0])
  assert.deepEqual(grid.getGroupBy(), ['maker'])
  grid.destroy()
})

test('트리 표·없는 컬럼·단추 컬럼이면 묶지 않는다', () => {
  const tree = make({ tree: { parentKey: () => null } })
  assert.equal(tree.lines(), '1 2 3 4 5 6')
  tree.grid.destroy()
  const none = make({ groupBy: ['nope'] })
  assert.equal(none.lines(), '1 2 3 4 5 6')
  none.grid.destroy()
})

test('접은 묶음에 행을 추가하거나 그 안의 칸으로 옮기면 펼쳐진다', () => {
  const { grid, lines } = make({ groupCollapsed: true, columns: COLUMNS.map((c) => ({ ...c, editable: true })) })
  grid.addRow({ id: 7, kind: '사무', n: 1 })
  assert.equal(lines(), '[가구 3건 60] [사무 3건 4.3] 2 4 7 [(없음) 1건 5]')
  grid.focusCell({ rowKey: '5', colKey: 'n' })
  assert.equal(lines(), '[가구 3건 60] [사무 3건 4.3] 2 4 7 [(없음) 1건 5] 5')
  assert.equal(document.activeElement.closest('tr')?.dataset.key, '5')
  grid.destroy()
})

test('거르기: 남은 행으로 묶음과 합계를 다시 낸다', () => {
  const { grid, lines } = make({ toolbar: ['filter'], columns: COLUMNS.map((c) => ({ ...c, ...(c.key === 'n' ? { filter: 'number' } : {}) })) })
  grid.setFilter('n', { text: '>=5' })
  assert.equal(lines(), '[가구 3건 60] 1 3 6 [(없음) 1건 5] 5')
  grid.destroy()
})

test('고치면 바로 다른 묶음으로 옮겨진다', () => {
  const { grid, lines } = make({ columns: COLUMNS.map((c) => ({ ...c, editable: true })) })
  grid.setRows(ROWS.map((r) => (r.id === 1 ? { ...r, kind: '사무' } : r)))
  assert.equal(lines(), '[사무 3건 13.3] 1 2 4 [가구 2건 50] 3 6 [(없음) 1건 5] 5')
  grid.destroy()
})

test('선택 칸이 있어도 제목은 왼쪽 끝부터, 전체 선택은 보이는 행만', () => {
  const { box, grid, title } = make({ columns: [{ key: 'c', title: '', type: 'check' }, ...COLUMNS] })
  assert.equal(title('가구').cells[0].colSpan, 4)
  grid.toggleGroup('가구')
  click(box.querySelector('th.cg-select input'))
  assert.deepEqual(grid.getSelected().sort(), ['2', '4', '5'])
  grid.destroy()
})
