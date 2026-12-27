import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
document.elementFromPoint ??= () => null
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

// jsdom은 배치를 계산하지 않는다: 행은 30, 표 안 스크롤 칸은 300으로 둔다. 번호 칸의 왼쪽은 0
Object.defineProperty(_dom.window.HTMLElement.prototype, 'clientHeight', { get() { return this.classList.contains('cg-scroll') ? 300 : 0 }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetHeight', { get() { return this.tagName === 'TR' ? 30 : 0 }, configurable: true })

const { CombGrid } = await import('../dist/index.js')
const { parseRowNumber } = await import('../dist/view/GoRow.js')

const ROWS = Array.from({ length: 250 }, (_, i) => ({ id: `r${i + 1}`, name: `이름${i + 1}`, amount: i % 7 }))
const _grids = []
function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, columns: [{ key: 'name', title: '이름', filter: true }, { key: 'amount', title: '금액' }], rows: ROWS.slice(0, 100), rowNumbers: true, height: 300, sortMode: 'client', filterMode: 'local', ...options })
  _grids.push(_grid)
  const _press = (target = _host.querySelector('td.cg-td')) => {
    const _event = new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', ctrlKey: true, bubbles: true, cancelable: true })
    target.dispatchEvent(_event)
    return _event.defaultPrevented
  }
  const _enter = (text) => {
    document.querySelector('.cg-go-input').value = text
    document.querySelector('.cg-go').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }
  return { host: _host, grid: _grid, press: _press, enter: _enter, active: () => _grid.getActiveCell()?.rowKey }
}
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren() })

test('적은 글에서 번호를 읽는다', () => {
  const _range = { from: 1, to: 10000 }
  assert.equal(parseRowNumber('1,234', _range), 1234)
  assert.equal(parseRowNumber(' １２ ', _range), 12)
  assert.equal(parseRowNumber('99999', _range), 10000)
  assert.equal(parseRowNumber('0', _range), 1)
  for (const _text of ['', 'abc', '-3', '1.5']) assert.equal(parseRowNumber(_text, _range), null)
})

test('Ctrl+G로 열고 번호를 넣으면 그 행으로 간다', () => {
  const { press, enter, active } = makeGrid()
  assert.equal(press(), true)
  assert.equal(document.querySelector('.cg-go-input').placeholder, '1 ~ 100')
  enter('글자')
  assert.equal(document.querySelector('.cg-go-input').getAttribute('aria-invalid'), 'true')
  enter('57')
  assert.equal(document.querySelector('.cg-go'), null)
  assert.equal(active(), 'r57')
})

test('행 번호를 끈 표, rowGo를 끈 표에서는 열리지 않고 브라우저의 Ctrl+G를 막지 않는다', () => {
  for (const _options of [{ rowNumbers: false }, { rowGo: false }]) {
    const { press, grid } = makeGrid(_options)
    assert.equal(press(), false)
    assert.equal(document.querySelector('.cg-go'), null)
    assert.equal(grid.goToRow(5), false)
  }
})

test('사용자가 행 번호를 끄고 켜면 따라간다', () => {
  const { press, grid } = makeGrid()
  grid.setTableAppearance({ rowNumbers: false })
  assert.equal(press(), false)
  grid.setTableAppearance({ rowNumbers: true })
  assert.equal(press(), true)
})

test('번호는 보이는 순서다: 정렬하고 거른 뒤', () => {
  const { grid, active } = makeGrid({ sort: [{ key: 'amount', direction: 'DESC' }] })
  grid.goToRow(1)
  assert.equal(active(), 'r7')
  grid.setFilters({ name: { value: '이름9' } })
  assert.equal(grid.goToRow(999), true)
  assert.match(active(), /^r9/)
})

test('큰 표에서 안 그린 행으로', () => {
  const { grid, host, active } = makeGrid({ rows: ROWS })
  grid.goToRow(200)
  assert.equal(active(), 'r200')
  assert.ok(host.querySelector('tr[data-key="r200"]'))
})

test('그리드가 나눈 다른 페이지의 번호', () => {
  const { grid, press, active } = makeGrid({ paging: { pageSize: 20, pageSizes: [20] } })
  press()
  assert.equal(document.querySelector('.cg-go-input').placeholder, '1 ~ 100')
  grid.goToRow(45)
  assert.equal(grid.getPage(), 3)
  assert.equal(active(), 'r45')
})

test('서버가 나눈 다른 페이지는 행이 들어온 뒤에', () => {
  const _pages = []
  const { grid, active } = makeGrid({ rows: ROWS.slice(0, 20), sortMode: 'server', paging: { mode: 'server', total: 250, page: 1, pageSize: 20, pageSizes: [20] }, onPageChange: (e) => _pages.push(e.page ?? e) })
  assert.equal(grid.goToRow(65), true)
  assert.equal(active(), undefined)
  grid.setOptions({ paging: { mode: 'server', total: 250, page: 4, pageSize: 20, pageSizes: [20] } })
  assert.equal(active(), undefined)
  grid.setRows(ROWS.slice(60, 80))
  assert.equal(active(), 'r65')
})

test('모아 둔 행의 번호면 활성 셀은 그대로', () => {
  const { grid, active } = makeGrid()
  grid.setKeptRows(['r3'])
  assert.equal(grid.goToRow(3), true)
  assert.equal(active(), undefined)
  grid.goToRow(4)
  assert.equal(active(), 'r4')
})

test('툴바 버튼: 적은 표에는 보이고, 행 번호를 끄면 숨는다', () => {
  const { host, grid } = makeGrid({ toolbar: ['goRow', 'settings'] })
  const _tools = () => [...host.querySelectorAll('.cg-tool')].filter((b) => !b.hidden).map((b) => b.dataset.tool)
  assert.deepEqual(_tools(), ['goRow', 'settings'])
  host.querySelector('.cg-tool-goRow').click()
  assert.ok(document.querySelector('.cg-go'))
  grid.setAppearance({ rowNumbers: false })
  assert.deepEqual(_tools(), ['settings'])
  grid.setAppearance({ rowNumbers: true })
  assert.deepEqual(_tools(), ['goRow', 'settings'])
  grid.setAppearance({ tools: { goRow: false } })
  assert.deepEqual(_tools(), ['settings'])
})

test('툴바 버튼: 안 적은 표에서는 사용자가 설정에서 켠다', () => {
  const { host, grid } = makeGrid({ toolbar: ['settings'] })
  assert.equal(host.querySelector('.cg-tool-goRow'), null)
  grid.setAppearance({ tools: { goRow: true } })
  assert.ok(host.querySelector('.cg-tool-goRow'))
  const _off = makeGrid({ toolbar: ['goRow', 'settings'], rowGo: false })
  assert.equal(_off.host.querySelector('.cg-tool-goRow'), null)
})
