// 회사 버그 리포트 (12-24) 고친 것 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.CSS = dom.window.CSS ?? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
dom.window.ResizeObserver ??= g.ResizeObserver

const { CombGrid } = await import('../dist/index.js')
const make = (options) => new CombGrid(document.body.appendChild(document.createElement('div')), { rowKey: 'id', settings: false, ...options })
const nameColumns = [{ key: 'id', title: 'ID' }, { key: 'name', title: '이름', editable: true, required: true }, { key: 'memo', title: '메모', editable: true }]
const cell = (rowKey, colKey) => ({ rowKey, colKey })

test('CG-B16: 값이 있던 행을 모두 비우면 필수 오류가 난다', () => {
  const grid = make({ columns: nameColumns, rows: [{ id: '1', name: '있음', memo: '글' }, { id: '2', name: '둘', memo: '' }] })
  grid.setCellText(cell('1', 'name'), '')
  grid.setCellText(cell('1', 'memo'), '')
  assert.equal(grid.getErrors().length, 1, '고친 바로 뒤에도 표시가 남는다')
  assert.deepEqual(grid.validate().map((e) => [e.rowKey, e.colKey]), [['1', 'name']])
  grid.undo(); grid.undo()
  assert.equal(grid.validate().length, 0, '되돌리면 오류도 없다')
  grid.destroy()
})

test('CG-B16: 빈 새 행과 처음부터 비어 있던 행은 그대로 건너뛴다', () => {
  const grid = make({ columns: nameColumns, rows: [{ id: '1', name: '', memo: '' }, { id: '2', name: '둘', memo: '' }], createRow: () => ({ id: null, name: '', memo: '' }) })
  const key = grid.addRow()
  assert.equal(grid.validate().length, 0)
  grid.setCellText(cell('1', 'memo'), '글')
  assert.deepEqual(grid.validate().map((e) => e.rowKey), ['1'], '하나라도 채우면 검사한다')
  grid.setCellText(cell('1', 'memo'), '')
  assert.equal(grid.validate().length, 0, '다시 비우면 건너뛴다')
  assert.equal(typeof key, 'string')
  grid.destroy()
})

const manyRows = Array.from({ length: 55 }, (_, i) => ({ id: String(i + 1) }))
const pagingGrid = (paging, rows = manyRows) => {
  const pages = []
  const grid = make({ columns: [{ key: 'id', title: 'ID' }], rows, paging: { pageSize: 10, pageSizes: [10], ...paging }, onPageChange: (page) => pages.push(page) })
  return { grid, pages }
}

test('CG-B17: 없는 페이지로 옮기면 실제로 간 페이지를 알린다 (local)', () => {
  const { grid, pages } = pagingGrid({ mode: 'local' })
  grid.setPage(99)
  assert.equal(grid.getPage(), 6)
  grid.setPage(100) // 이미 마지막
  grid.setPage(0)
  grid.setPage(-3)
  assert.deepEqual(pages, [6, 1])
  grid.destroy()
})

test('CG-B17: server는 total이 있으면 맞추고, 모르면 받은 값 그대로', () => {
  const known = pagingGrid({ mode: 'server', total: 55 }, manyRows.slice(0, 10))
  known.grid.setPage(99)
  assert.deepEqual(known.pages, [6])
  assert.equal(known.grid.getPage(), 6)
  known.grid.destroy()
  const unknown = pagingGrid({ mode: 'server' }, manyRows.slice(0, 10))
  unknown.grid.setPage(3)
  assert.deepEqual(unknown.pages, [3])
  unknown.grid.destroy()
  const limited = pagingGrid({ mode: 'server', total: 55, limit: { pages: 4 } }, manyRows.slice(0, 10))
  limited.grid.setPage(5)
  assert.deepEqual(limited.pages, [4])
  limited.grid.destroy()
})

test('CG-B12: rowKey 함수가 숫자를 돌려줘도 자식의 부모 칸은 숫자', () => {
  const grid = make({ rowKey: (r) => r.no, columns: [{ key: 'no', title: '번호' }], tree: { parentKey: 'pno', column: 'no' }, rows: [{ no: 1, pno: null }, { no: 2, pno: 1 }] })
  const key = grid.addChildRow('1', { no: 3 })
  assert.strictEqual(grid.getRows().find((r) => r.no === 3).pno, 1)
  assert.equal(grid.getParentKey(key), '1')
  grid.destroy()
})
