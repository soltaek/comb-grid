// 개발자가 정하는 처음 보기: 같은 값 합치기, 전체를 한 쪽에, 글자로 적힌 숫자의 합계
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLSelectElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.open = false }
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
Object.defineProperty(_dom.window.HTMLElement.prototype, 'clientHeight', { get() { return this.classList.contains('cg-scroll') ? 600 : 0 }, configurable: true })
const heightOf = (el) => (el.tagName === 'TR' ? (el.classList.contains('cg-pad') ? parseFloat(el.cells[0].style.height) || 0 : 30) : 0)
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetHeight', { get() { return heightOf(this) }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetTop', { get() { return this.tagName === 'TR' && this.parentElement ? [...this.parentElement.rows].slice(0, this.sectionRowIndex).reduce((sum, tr) => sum + heightOf(tr), 0) : 0 }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'scrollHeight', { get() { return this.classList.contains('cg-scroll') ? [...this.querySelectorAll('tr')].reduce((sum, tr) => sum + heightOf(tr), 0) : 0 }, configurable: true })
const _rectOf = _dom.window.Element.prototype.getBoundingClientRect
_dom.window.Element.prototype.getBoundingClientRect = function () { return this.tagName === 'TR' ? { ..._rectOf.call(this), height: heightOf(this) } : _rectOf.call(this) }

const { CombGrid } = await import('../dist/index.js')
const { summarize } = await import('../dist/core/summary.js')


const _grids = []
afterEach(() => { for (const _grid of _grids.splice(0)) _grid.destroy(); document.body.replaceChildren() })

const rowsOf = (count) => Array.from({ length: count }, (_, i) => ({ id: `r${i + 1}`, kind: i < 3 ? '가' : `나${i}`, amount: 1 }))
function makeGrid(options = {}, saved = null) {
  const _host = document.body.appendChild(document.createElement('div')), _store = { saved }
  const grid = new CombGrid(_host, {
    rowKey: 'id', columns: [{ key: 'kind', title: '종류', mergeSame: true }, { key: 'amount', title: '금액' }], rows: rowsOf(10), sortMode: 'client',
    settingsId: 'merge', settings: { load: () => _store.saved, save: (_id, settings) => { _store.saved = settings } }, ...options,
  })
  _grids.push(grid)
  return { grid, store: _store, span: () => _host.querySelector('tbody .cg-row').querySelector('td.cg-merged')?.rowSpan ?? 1 }
}

test('기본은 합쳐 보이고, 끄면 그 선택만 저장한다', () => {
  const { grid, store, span } = makeGrid()
  assert.deepEqual([grid.isMerged(), span()], [true, 3])
  grid.setMerge(false)
  assert.deepEqual([grid.isMerged(), span(), store.saved.merge], [false, 1, false])
  grid.setMerge(true)
  assert.deepEqual([grid.isMerged(), span(), store.saved], [true, 3, null])
})

test('defaultMerge: false면 꺼진 채로 시작하고, 켜면 저장한다', () => {
  const { grid, store, span } = makeGrid({ defaultMerge: false })
  assert.deepEqual([grid.isMerged(), span()], [false, 1])
  grid.setMerge(true)
  assert.deepEqual([grid.isMerged(), span(), store.saved.merge], [true, 3, true])
  grid.setMerge(false)
  assert.deepEqual([grid.isMerged(), span(), store.saved], [false, 1, null])
})

test('저장해 둔 선택이 defaultMerge를 이긴다', () => {
  assert.equal(makeGrid({ defaultMerge: false }, { v: 1, merge: true }).span(), 3)
  assert.equal(makeGrid({}, { v: 1, merge: false }).span(), 1)
})

test('보이는 행만 그리는 큰 표도 합친다', () => {
  assert.equal(makeGrid({ defaultMerge: false, rows: rowsOf(5000), height: 600 }, { v: 1, merge: true }).span(), 3)
})

test('summaryText: false면 글자로 적힌 숫자는 합계와 평균에서 빠지고 개수에는 든다', () => {
  const rows = [{ n: 1 }, { n: '1,000' }, { n: 3 }, { n: null }], of = (column) => summarize({ key: 'n', title: '', ...column }, rows)
  assert.equal(of({ summary: 'sum' }), 1004)
  assert.deepEqual(['sum', 'avg', 'max', 'count'].map((summary) => of({ summary, summaryText: false })), [4, 2, 3, 3])
})

test('쪽 크기 0은 전체를 한 쪽에 보이고, 고른 것을 저장한다', () => {
  const { grid, store } = makeGrid({ rows: rowsOf(130), rowNumbers: true, paging: { pageSizes: [0, 50, 100] } }), host = document.querySelector('.cg-pager') ?? document.body
  const shown = () => document.querySelectorAll('tbody .cg-row').length
  assert.deepEqual([grid.getPageSize(), shown()], [0, 130])
  assert.deepEqual([...host.querySelectorAll('.cg-pager-size option')].map((x) => x.textContent), ['전체', '50행', '100행'])
  grid.setPageSize(50)
  assert.deepEqual([shown(), store.saved.pageSize], [50, 50])
  grid.setPage(3)
  assert.equal(shown(), 30)
  assert.equal(grid.goToRow(60), true)
  assert.equal(grid.getPage(), 2)
  grid.setPageSize(0)
  assert.deepEqual([shown(), grid.getPage(), store.saved.pageSize], [130, 1, 0])
})

test('서버가 나누는 표에서는 전체(0)를 고를 수 없다', () => {
  const { grid } = makeGrid({ paging: { mode: 'server', pageSizes: [0, 20], total: 100 } })
  assert.equal(grid.getPageSize(), 20)
})

test('행이 많으면 카드로 볼 때는 전체를 골라 두었어도 쪽으로 나눈다', () => {
  const options = { paging: { pageSizes: [0, 50, 100] }, cardView: 1, defaultAppearance: { viewSwitch: true } }
  const { grid } = makeGrid({ ...options, rows: rowsOf(5000), height: 600 })
  assert.equal(grid.getPageSize(), 0)
  grid.setWideView('card')
  assert.equal(grid.getPageSize(), 50)
  assert.equal(document.querySelectorAll('.cg-card').length, 50)
  grid.setWideView('table')
  assert.equal(grid.getPageSize(), 0)
  assert.equal(makeGrid({ ...options, rows: rowsOf(150) }, { v: 1, wideView: 'card' }).grid.getPageSize(), 0)
})

test('범위 합계는 행 안의 값을 직접 바꾸고 refresh()하면 다시 센다', () => {
  const rows = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }], { grid } = makeGrid({ rows, columns: [{ key: 'n', title: '수', editor: 'number' }], rangeSummary: true, settings: false })
  grid.focusCell({ rowKey: 'a', colKey: 'n' })
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true }))
  const status = document.querySelector('.cg-status')
  assert.match(status.textContent, /합계 3\b/)
  rows[0].n = 10
  grid.refresh()
  assert.match(status.textContent, /합계 12\b/)
})
