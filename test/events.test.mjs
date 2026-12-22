// 이벤트 보강 시험 (jsdom): 두 번 누름·편집 시작/끝·칸 값 바뀜·키·복사·너비. 실행: npm test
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

const { CombGrid } = await import('../dist/index.js')
const { defineCombGridElement } = await import('../dist/element.js')
const host = () => document.body.appendChild(document.createElement('div'))
const columns = () => [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true }, { key: 'qty', title: '수량', editor: 'number', editable: true }]
const rows = () => [{ id: 1, name: '가', qty: 1 }, { id: 2, name: '나', qty: 2 }]
const td = (root, row, col) => root.querySelector(`tbody tr[data-row="${row}"] td.cg-td[data-col="${col}"]`)
const dbl = (el) => el.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true }))
const key = (el, k, init = {}) => {
  const event = new dom.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
  el.dispatchEvent(event)
  return event
}
/** jsdom에 ClipboardEvent가 없어 clipboardData를 붙인 Event로 */
const clip = (el, type) => {
  const data = {}
  const event = new dom.window.Event(type, { bubbles: true, cancelable: true })
  event.clipboardData = { setData: (t, v) => { data[t] = v }, getData: (t) => data[t] ?? '' }
  el.dispatchEvent(event)
  return data
}

test('편집 칸이 아닌 칸 두 번 누름 = cellDblClick → rowDblClick, 편집 칸은 편집만', () => {
  const h = host()
  const log = []
  const grid = new CombGrid(h, {
    rowKey: 'id', rows: rows(), settings: false, columns: columns(),
    onCellDblClick: (e) => log.push(['option-cell', e.column.key, e.value]),
    onRowDblClick: (row, rowKey) => log.push(['option-row', rowKey]),
  })
  grid.on('cellDblClick', (e) => log.push(['cell', e.rowKey, e.column.key]))
  grid.on('rowDblClick', (e) => log.push(['row', e.rowKey]))
  dbl(td(h, 1, 0))
  assert.deepEqual(log, [['cell', '2', 'id'], ['option-cell', 'id', 2], ['row', '2'], ['option-row', '2']])
  log.length = 0
  dbl(td(h, 0, 1))
  assert.deepEqual(log, [])
  assert.ok(h.querySelector('input.cg-editor'), '편집 칸은 편집창이 열린다')
  grid.destroy()
})

test('편집창: cellEditStart → (확정) cellChange → cellEditEnd, Esc는 cancelled', () => {
  const h = host()
  const log = []
  const grid = new CombGrid(h, { rowKey: 'id', rows: rows(), settings: false, columns: columns(), onCellChange: (changes, reason) => log.push(['change', reason, changes.map((c) => [c.rowKey, c.column.key, c.oldValue, c.value])]) })
  grid.on('cellEditStart', (e) => log.push(['start', e.rowKey, e.column.key, e.value]))
  grid.on('cellEditEnd', (e) => log.push(['end', e.rowKey, e.column.key, e.cancelled]))
  dbl(td(h, 0, 1))
  const input = h.querySelector('input.cg-editor')
  input.value = '다'
  key(input, 'Enter')
  assert.deepEqual(log, [['start', '1', 'name', '가'], ['change', 'edit', [['1', 'name', '가', '다']]], ['end', '1', 'name', false]])
  log.length = 0
  dbl(td(h, 1, 1))
  const input2 = h.querySelector('input.cg-editor')
  input2.value = '바꿈'
  key(input2, 'Escape')
  assert.deepEqual(log, [['start', '2', 'name', '나'], ['end', '2', 'name', true]])
  assert.equal(grid.getRows()[1].name, '나')
  grid.destroy()
})

test('cellChange: 붙여넣기는 바뀐 칸을 모아 한 번, 새 행은 빼고, 되돌리기도 알림', () => {
  const h = host()
  const calls = []
  const grid = new CombGrid(h, { rowKey: 'id', rows: rows(), settings: false, columns: columns() })
  grid.on('cellChange', (e) => calls.push(e))
  grid.focusCell({ rowKey: '1', colKey: 'name' })
  grid.pasteText('A\t10\n나\t20\nC\t30')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].reason, 'paste')
  // 2행 이름은 같은 값이라 안 바뀜, 3행은 새 행이라 뺀다
  assert.deepEqual(calls[0].changes.map((c) => [c.rowKey, c.column.key, c.oldValue, c.value]), [['1', 'name', '가', 'A'], ['1', 'qty', 1, 10], ['2', 'qty', 2, 20]])
  grid.undo()
  assert.equal(calls.length, 2)
  assert.equal(calls[1].reason, 'undo')
  assert.deepEqual(calls[1].changes.map((c) => [c.rowKey, c.column.key, c.value]), [['1', 'name', '가'], ['1', 'qty', 1], ['2', 'qty', 2]])
  grid.destroy()
})

test('cellKeyDown: 호스트가 preventDefault하면 그리드가 그 키를 처리하지 않는다', () => {
  const h = host()
  const seen = []
  let block = true
  const grid = new CombGrid(h, { rowKey: 'id', rows: rows(), settings: false, columns: columns(), onCellKeyDown: (event, cell) => { seen.push([event.key, cell?.rowKey, cell?.colKey]); if (block) event.preventDefault() } })
  grid.focusCell({ rowKey: '1', colKey: 'name' })
  key(td(h, 0, 1), 'Delete')
  assert.equal(grid.getRows()[0].name, '가')
  block = false
  key(td(h, 0, 1), 'Delete')
  assert.equal(grid.getRows()[0].name, '')
  assert.deepEqual(seen, [['Delete', '1', 'name'], ['Delete', '1', 'name']])
  grid.destroy()
})

test('cellCopy: 글을 바꾸면 그 글을 복사, cancel이면 복사·잘라내기 안 함', () => {
  const h = host()
  let mode = 'change'
  const seen = []
  const grid = new CombGrid(h, {
    rowKey: 'id', rows: rows(), settings: false, columns: columns(),
    onCellCopy: (e) => { seen.push([e.text, e.cut]); if (mode === 'change') e.text = `[${e.text}]`; else e.cancel() },
  })
  grid.focusCell({ rowKey: '1', colKey: 'name' })
  assert.equal(clip(td(h, 0, 1), 'copy')['text/plain'], '[가]')
  mode = 'cancel'
  assert.equal(clip(td(h, 0, 1), 'cut')['text/plain'], undefined)
  assert.equal(grid.getRows()[0].name, '가', '막은 잘라내기는 지우지 않는다')
  assert.deepEqual(seen, [['가', false], ['가', true]])
  grid.destroy()
})

test('columnResize: 너비를 바꾸면 키와 너비 (null = 기본 너비)', () => {
  const h = host()
  const seen = []
  const grid = new CombGrid(h, { rowKey: 'id', rows: rows(), settings: false, columns: columns(), onColumnResize: (k, w) => seen.push([k, w]) })
  grid.on('columnResize', (e) => seen.push(['event', e.key, e.width]))
  const column = grid.getColumns().find((c) => c.column.key === 'name').column
  grid.handleResizeEnd(column, 140)
  grid.handleResizeEnd(column, null)
  assert.deepEqual(seen, [['event', 'name', 140], ['name', 140], ['event', 'name', null], ['name', null]])
  grid.destroy()
})

test('<comb-grid>: 새 이벤트도 소문자 DOM 이벤트로', () => {
  defineCombGridElement()
  const el = document.createElement('comb-grid')
  el.setAttribute('row-key', 'id')
  el.options = { settings: false }
  el.columns = columns()
  el.rows = rows()
  document.body.appendChild(el)
  const seen = []
  for (const name of ['celldblclick', 'rowdblclick', 'cellchange']) el.addEventListener(name, (e) => seen.push([name, e.detail.rowKey ?? e.detail.reason]))
  dbl(td(el, 0, 0))
  el.grid.focusCell({ rowKey: '1', colKey: 'name' })
  el.grid.pasteText('X')
  assert.deepEqual(seen, [['celldblclick', '1'], ['rowdblclick', '1'], ['cellchange', 'paste']])
  el.remove()
})
