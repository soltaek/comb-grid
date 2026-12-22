// 회사 버그 리포트 (12-21 두 번째) 고친 것 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.Option = dom.window.Option
g.Event = dom.window.Event
g.CustomEvent = dom.window.CustomEvent
g.CSS = dom.window.CSS ?? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
dom.window.ResizeObserver ??= g.ResizeObserver

const { CombGrid, getLocale, filterRows, optionLabel, convertText } = await import('../dist/index.js')
const { defineCombGridElement } = await import('../dist/element.js')
const host = () => document.body.appendChild(document.createElement('div'))

test('CG-B04: 목록에 없는 값의 select 편집창을 열고 그냥 나가도 값이 남는다', () => {
  const columns = [{ key: 'id', title: '번호' }, { key: 'code', title: '코드', editor: 'select', editable: true, options: ['A', 'B'] }]
  const grid = new CombGrid(host(), { rowKey: 'id', rows: [{ id: 1, code: 'Z' }], trackChanges: true, settings: false, columns })
  const td = document.querySelector('td.cg-td[data-col="1"]')
  td.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true }))
  const select = document.querySelector('select.cg-editor')
  assert.ok(select, '편집창이 열려야 한다')
  assert.equal(select.value, 'Z')
  select.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  assert.equal(grid.getRows()[0].code, 'Z')
  assert.equal(grid.getChanges().modified.length, 0)
  grid.destroy()
})

test('CG-B05: 가운데 빈 줄이 있는 범위를 붙이면 엑셀처럼 그 자리가 빈 행', () => {
  const columns = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true }, { key: 'qty', title: '수량', editor: 'number', editable: true }]
  const rows = [{ id: 1, name: '', qty: null }, { id: 2, name: '원래', qty: 5 }, { id: 3, name: '', qty: null }]
  const grid = new CombGrid(host(), { rowKey: 'id', rows, settings: false, columns })
  grid.focusCell({ rowKey: '1', colKey: 'name' })
  grid.pasteText('가\t10\n\n다\t30')
  const after = grid.getRows()
  assert.deepEqual(after.map((r) => [r.name, r.qty]), [['가', 10], ['', null], ['다', 30]])
  grid.destroy()
})

test('CG-B06: 값 종류가 500개를 넘으면 "뺀 값" 방식이라 목록 밖 값의 행이 남는다', () => {
  const columns = [{ key: 'id', title: '번호' }, { key: 'v', title: '값', filter: 'select' }]
  const rows = Array.from({ length: 600 }, (_, i) => ({ id: i, v: `값${String(i).padStart(3, '0')}` }))
  assert.equal(filterRows(rows, columns, { v: { except: ['값000'] } }).length, 599)
  const grid = new CombGrid(host(), { rowKey: 'id', rows, settings: false, columns, filterRow: true })
  const button = document.querySelector('.cg-filter-pick')
  button.click()
  const first = document.querySelector('.cg-filter-pop-item input')
  first.click()
  const filter = grid.getFilters().v
  assert.ok(filter.except && !filter.values, `except 방식이어야 한다: ${JSON.stringify(filter)}`)
  assert.equal(filterRows(rows, columns, grid.getFilters()).length, 599)
  document.body.click()
  grid.destroy()
})

test('CG-B07: 목록 칸 옵션 값이 숫자여도 이름이 보이고 붙여넣기가 된다', () => {
  const column = { key: 'k', title: '종류', editor: 'select', options: [{ value: 1, label: '하나' }, { value: 2, label: '둘' }] }
  assert.equal(optionLabel(column, 1), '하나')
  assert.deepEqual(convertText(column, '둘'), { value: 2 })
  assert.deepEqual(convertText(column, '1'), { value: 1 })
})

test('CG-B10: Date 값 날짜 거르기는 현지 날짜로', () => {
  const columns = [{ key: 'd', title: '날짜', editor: 'date', filter: true }]
  const rows = [{ d: new Date(2025, 0, 1) }, { d: new Date(2025, 0, 2) }]
  assert.equal(filterRows(rows, columns, { d: { text: '2025-01-01' } }).length, 1)
})

test('CG-B11: 체크 칸 값이 1/0 숫자여도 Y를 고르면 걸린다', () => {
  const columns = [{ key: 'b', title: '사용', editor: 'checkbox', filter: true }]
  const rows = [{ b: 1 }, { b: 0 }, { b: 1 }, { b: 'Y' }]
  assert.equal(filterRows(rows, columns, { b: { values: ['Y'] } }).length, 3)
})

test('CG-B12: 함수 rowKey가 숫자를 돌려줘도 부모를 찾고, addChildRow는 부모의 원래 값', () => {
  const columns = [{ key: 'name', title: '이름' }]
  const rows = [{ id: 1, pid: null, name: '부모' }, { id: 2, pid: 1, name: '자식' }]
  const grid = new CombGrid(host(), { rowKey: (r) => r.id, rows, settings: false, columns, tree: { parentKey: 'pid' } })
  assert.equal(grid.getParentKey('2'), '1')
  grid.destroy()
  const grid2 = new CombGrid(host(), { rowKey: 'id', rows: [{ id: 5, pid: null, name: '부모' }], settings: false, columns, tree: { parentKey: 'pid' } })
  grid2.addChildRow('5', { id: 6, name: '새 자식' })
  assert.strictEqual(grid2.getRows().find((r) => r.id === 6).pid, 5)
  grid2.destroy()
})

test('CG-B13: <comb-grid>가 pageChange·filterChange 등도 요소 이벤트로 낸다', () => {
  defineCombGridElement()
  const el = document.createElement('comb-grid')
  el.setAttribute('row-key', 'id')
  document.body.appendChild(el)
  el.options = { paging: { pageSize: 1 }, settings: false }
  el.columns = [{ key: 'id', title: '번호', filter: true }]
  el.rows = [{ id: 1 }, { id: 2 }, { id: 3 }]
  const got = []
  for (const name of ['pagechange', 'filterchange']) el.addEventListener(name, () => got.push(name))
  el.grid.setPage(2)
  el.grid.setFilter('id', { text: '1' })
  assert.deepEqual(got, ['pagechange', 'filterchange'])
  el.remove()
})

test('CG-B14: pageSize가 pageSizes 목록에 없으면 목록에 넣는다', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: i }))
  const box = host()
  const grid = new CombGrid(box, { rowKey: 'id', rows, settings: false, columns: [{ key: 'id', title: '번호' }], paging: { pageSize: 30, pageSizes: [20, 50] } })
  assert.equal(grid.getPageSize(), 30)
  const select = box.querySelector('.cg-pager-size select')
  assert.ok(select, '쪽 크기 콤보가 있어야 한다')
  assert.equal(select.value, '30')
  grid.destroy()
})

test('CG-F07: 한국어 문구는 "페이지"이고, 묶음 이동 단추에는 실제 묶음 크기가 들어간다', () => {
  for (const [_name, _text] of Object.entries(getLocale('ko').texts)) {
    assert.doesNotMatch(String(_text), /(^|[^오른왼])쪽/, _name)
  }
  const rows = Array.from({ length: 400 }, (_, i) => ({ id: i }))
  const box = host()
  const grid = new CombGrid(box, { rowKey: 'id', rows, columns: [{ key: 'id', title: '번호' }], paging: { pageSize: 10, blockSize: 5 } })
  const _labels = [...box.querySelectorAll('.cg-page-nav')].map((b) => b.title)
  assert.deepEqual(_labels, ['첫 페이지', '이전 5페이지', '다음 5페이지', '마지막 페이지'])
  grid.destroy()
})
