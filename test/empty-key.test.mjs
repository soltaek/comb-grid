// 키가 빈 새 행 시험 (jsdom). 실행: npm test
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
const make = (options = {}) => new CombGrid(document.body.appendChild(document.createElement('div')), {
  rowKey: 'id', settings: false, trackChanges: true, rows: [{ id: 1, name: '기존', qty: 1 }],
  createRow: () => ({ id: null, name: '', qty: null }),
  columns: [{ key: 'name', title: '품명', editable: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }],
  ...options,
})
const names = (grid) => grid.getRows().map((r) => r.name)

test('빈 키 새 행: 고치기·지우기가 그 행에만, id는 null 그대로', () => {
  const grid = make()
  const [a, b] = [grid.addRow(), grid.addRow()]
  assert.notEqual(a, b)
  grid.setCellText({ rowKey: b, colKey: 'name' }, '둘째')
  grid.setCellText({ rowKey: a, colKey: 'name' }, '첫째')
  assert.deepEqual(names(grid), ['기존', '첫째', '둘째'])
  assert.equal(JSON.stringify(grid.getChanges().added), '[{"id":null,"name":"첫째","qty":null},{"id":null,"name":"둘째","qty":null}]')
  grid.removeRows([b])
  assert.deepEqual(names(grid), ['기존', '첫째'])
  grid.undo()
  assert.deepEqual(names(grid), ['기존', '첫째', '둘째'])
  grid.removeRows([a])
  assert.deepEqual(names(grid), ['기존', '둘째'])
})

test('빈 키 새 행: 붙여넣기 오류는 틀린 행에만', () => {
  const grid = make({ rows: [] })
  grid.pasteText('가\t10\n나\t20\n다\t엉터리')
  assert.equal(grid.getErrors().length, 1)
  assert.equal(new Set([...document.body.lastElementChild.querySelectorAll('tr[data-key]')].map((tr) => tr.dataset.key)).size, 3)
})

test('빈 키 새 행: 호스트가 행을 가공해 돌려줘도 키가 남고, 복사한 행은 새 키', () => {
  const grid = make()
  const key = grid.addRow()
  grid.setCellText({ rowKey: key, colKey: 'name' }, '새 행')
  grid.setRows(grid.getRows().map((r) => ({ ...r, memo: 'x' })))
  grid.setCellText({ rowKey: key, colKey: 'qty' }, '5')
  assert.equal(grid.getRows()[1].qty, 5)
  const copy = grid.addRow({ ...grid.getRows()[1], name: '복사' })
  assert.notEqual(copy, key)
  grid.removeRows([copy])
  assert.deepEqual(names(grid), ['기존', '새 행'])
})

test('빈 키: 호스트가 넣은 행(얼린 객체, 함수 rowKey)도 구분한다', () => {
  const grid = make({ rowKey: (r) => r.id, rows: [Object.freeze({ id: null, name: 'a' }), Object.freeze({ name: 'b' }), Object.freeze({ id: '', name: 'c' })] })
  const keys = [...document.body.lastElementChild.querySelectorAll('tr[data-key]')].map((tr) => tr.dataset.key)
  assert.equal(new Set(keys).size, 3)
  grid.setCellText({ rowKey: keys[1], colKey: 'name' }, 'B')
  assert.deepEqual(names(grid), ['a', 'B', 'c'])
  assert.equal(grid.getChanges().modified.length, 1)
  assert.equal(grid.getChanges().added.length, 0)
})

test('트리: 키가 빈 새 부모 밑에 자식을 넣으면 그 부모에 붙는다', () => {
  const grid = make({ tree: { parentKey: 'pid' } })
  const parent = grid.addRow()
  grid.addRow()
  const child = grid.addChildRow(parent)
  assert.equal(grid.getParentKey(child), parent)
})

test('비어 있지 않은 겹친 키는 콘솔에 한 번만 알린다', () => {
  const original = console.warn
  const messages = []
  console.warn = (m) => messages.push(m)
  try {
    const grid = make({ createRow: () => ({ id: 0, name: '' }) })
    grid.addRow()
    assert.equal(messages.length, 0)
    grid.addRow()
    grid.addRow()
    const ok = make()
    ok.addRow()
    ok.addRow()
  } finally { console.warn = original }
  assert.equal(messages.length, 1)
  assert.match(messages[0], /duplicate row key "0"/)
})
