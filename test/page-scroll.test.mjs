// 페이지 전체를 스크롤하는 표: 행이 많으면 보이는 행만 그린다. 한 번에 볼지 페이지로 나눌지
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.open = false }
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
Object.defineProperty(_dom.window.HTMLElement.prototype, 'clientHeight', { get() { return this.classList.contains('cg-scroll') ? 300 : 0 }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetHeight', { get() { return this.tagName === 'TR' ? 30 : 0 }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetTop', { get() { return this.tagName === 'TR' ? this.rowIndex * 30 : 0 }, configurable: true })

const { CombGrid } = await import('../dist/index.js')

const rowsOf = (count) => Array.from({ length: count }, (_, i) => ({ id: `r${i + 1}`, name: `이름${i + 1}`, kind: i % 10 ? '나머지' : '열째' }))
const _grids = []
/** saved = 저장해 둔 보기 설정, 돌려주는 store.value = 지금 저장된 것 */
function makeGrid(options = {}, saved = { scrollMode: 'page' }) {
  const _host = document.body.appendChild(document.createElement('div'))
  const store = { value: saved && { v: 1, appearance: { v: 1, ...saved } } }
  const grid = new CombGrid(_host, {
    rowKey: 'id', columns: [{ key: 'name', title: '이름', filter: true }, { key: 'kind', title: '종류', filter: true }], height: 300, sortMode: 'client', filterMode: 'local',
    settingsId: 'page-scroll', settings: { load: () => store.value, save: (_, value) => { store.value = value } }, ...options,
  })
  _grids.push(grid)
  return { grid, store, drawn: () => _host.querySelectorAll('tbody tr.cg-row').length, isInner: () => _host.querySelector('.cg-scroll').classList.contains('cg-scroll-y') }
}
const button = (value) => document.querySelector(`dialog [data-key="scrollMode:${value}"]`)
const noteOf = () => button('page').closest('.cg-set-row').querySelector('.cg-set-note')?.textContent
afterEach(() => {
  for (const _grid of _grids.splice(0)) _grid.destroy()
  document.body.innerHTML = ''
})

test('페이지 전체를 스크롤해도 행이 2,000개를 넘으면 보이는 행만 그린다', () => {
  const { drawn, isInner, store } = makeGrid({ rows: rowsOf(50000) })
  assert.equal(isInner(), false)
  assert.ok(drawn() < 100, `그린 행 ${drawn()}`)
  assert.equal(store.value.appearance.scrollMode, 'page')
})

test('2,000개까지는 모두 그린다 (브라우저의 찾기와 인쇄)', () => {
  const { drawn, isInner } = makeGrid({ rows: rowsOf(2000) })
  assert.equal(isInner(), false)
  assert.equal(drawn(), 2000)
})

test('그리는 방식은 거르기 전의 행 수로 정한다', () => {
  const { grid, drawn, isInner } = makeGrid({ rows: rowsOf(3000) })
  grid.setSearch('나머지') // 2,700행
  assert.ok(drawn() < 100)
  grid.setSearch('')
  assert.ok(drawn() < 100)
  grid.setRows(rowsOf(300))
  assert.equal(drawn(), 300)
  assert.equal(isInner(), false)
})

test('페이지로 나눈 표는 한 페이지의 행 수로 정한다', () => {
  const _local = makeGrid({ rows: rowsOf(3000), paging: { pageSize: 50 } })
  assert.equal(_local.drawn(), 50)
  const _server = makeGrid({ rows: rowsOf(2500), paging: { mode: 'server', pageSize: 2500, pageSizes: [2500], total: 9000 } })
  assert.equal(_server.isInner(), false)
  assert.ok(_server.drawn() < 100)
})

test('높이를 정하지 않은 표도 같고, virtual: false면 모두 그린다', () => {
  const _noHeight = makeGrid({ rows: rowsOf(2100), height: undefined }, null)
  assert.equal(_noHeight.isInner(), false)
  assert.ok(_noHeight.drawn() < 100)
  const _all = makeGrid({ rows: rowsOf(2100), virtual: false })
  assert.equal(_all.drawn(), 2100)
})

test('설정 창: 행이 많아도 페이지 전체를 고를 수 있고, 행 고정을 켜도 스크롤은 그대로', () => {
  const { grid, isInner } = makeGrid({ rows: rowsOf(3000) }, null)
  grid.openSettings('page')
  assert.equal(button('page').disabled, false)
  assert.equal(noteOf(), undefined)
  button('page').click()
  assert.equal(isInner(), false)
  document.querySelector('dialog [data-key="rowFreeze:switch"]').click()
  assert.equal(isInner(), false)
  assert.equal(document.querySelector('.cg-row-freeze-bar').hidden, false, '페이지 전체에서도 행을 고정할 수 있다')
})

const mode = (value) => document.querySelector(`dialog [data-key="pageMode:${value}"]`)
const pager = () => document.querySelector('.cg-pager')
const all = { rows: rowsOf(120), paging: { pageSizes: [0, 20, 50] }, toolbar: ['settings'] }

test('보기 방식: 한 번에 스크롤하면 페이지 줄이 없고, 나누면 행 수를 고른다', () => {
  const { grid, drawn, store } = makeGrid(all, null)
  assert.equal(drawn(), 120)
  assert.equal(pager().hidden, true)
  grid.openSettings('page')
  assert.equal(mode('scroll').getAttribute('aria-pressed'), 'true')
  assert.equal(document.querySelector('dialog [data-key="pageSize:20"]'), null)
  mode('pages').click()
  assert.equal(drawn(), 20)
  assert.equal(pager().hidden, false)
  assert.equal(document.querySelector('dialog [data-key="pageSize:0"]'), null, '전체는 보기 방식에서 고른다')
  document.querySelector('dialog [data-key="pageSize:50"]').click()
  assert.equal(drawn(), 50)
  assert.equal(document.querySelectorAll('dialog [data-key="undo:pageSize"]').length, 1)
  document.querySelector('dialog [data-key="save"]').click()
  assert.equal(store.value.pageSize, 50)
  grid.openSettings('page')
  mode('scroll').click()
  assert.equal(drawn(), 120)
  assert.equal(document.querySelector('dialog [data-key="undo:pageSize"]'), null, '처음 값과 같으면 바꾼 것이 아니다')
})

test('보기 방식: 처음에 나눠 보는 표에서 한 번에 보고 되돌리기', () => {
  const { grid, drawn } = makeGrid({ ...all, paging: { pageSizes: [0, 20, 50], pageSize: 50 } }, null)
  grid.openSettings('page')
  mode('scroll').click()
  assert.equal(drawn(), 120)
  document.querySelector('dialog [data-key="undo:pageSize"]').click()
  assert.equal(drawn(), 50)
})

test('보기 방식: 설정 버튼이 없으면 페이지 줄을 남기고, 전체가 없는 표는 행 수만', () => {
  makeGrid({ ...all, toolbar: false }, null)
  assert.equal(pager().hidden, false)
  document.body.innerHTML = ''
  const { grid } = makeGrid({ ...all, paging: { pageSizes: [20, 50] } }, null)
  grid.openSettings('page')
  assert.equal(mode('scroll'), null)
  assert.ok(document.querySelector('dialog [data-key="pageSize:20"]'))
})
