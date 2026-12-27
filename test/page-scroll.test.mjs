// 페이지 스크롤은 모든 행을 그린다: 행이 많으면 고를 수 없고, 저장해 둔 선택도 따르지 않는다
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

test('행이 2,000개를 넘으면 저장해 둔 페이지 스크롤을 따르지 않고 보이는 행만 그린다', () => {
  const { drawn, isInner, store } = makeGrid({ rows: rowsOf(2001) })
  assert.equal(isInner(), true)
  assert.ok(drawn() < 500, `그린 행 ${drawn()}`) // jsdom은 행 높이를 재지 못해 넉넉히 그린다
  assert.equal(store.value.appearance.scrollMode, 'page', '저장해 둔 선택은 지우지 않는다')
})

test('2,000개까지는 고른 대로 페이지 스크롤', () => {
  const { drawn, isInner } = makeGrid({ rows: rowsOf(2000) })
  assert.equal(isInner(), false)
  assert.equal(drawn(), 2000)
})

test('행을 나중에 넣거나 코드로 바꿔도 같고, 행이 줄면 다시 고른 대로', () => {
  const { grid, drawn, isInner } = makeGrid({ rows: [] }, null)
  grid.setAppearance({ scrollMode: 'page' })
  assert.equal(isInner(), false)
  grid.setRows(rowsOf(3000))
  assert.equal(isInner(), true)
  assert.ok(drawn() < 500)
  grid.setRows(rowsOf(300))
  assert.equal(isInner(), false)
  assert.equal(drawn(), 300)
})

test('거르기나 검색으로 행이 줄어도 스크롤 방식은 그대로', () => {
  const { grid, isInner } = makeGrid({ rows: rowsOf(3000) })
  grid.setSearch('열째')
  assert.equal(isInner(), true)
  grid.setSearch('')
  assert.equal(isInner(), true)
})

test('페이지로 나눈 표는 한 페이지의 행 수로 정한다', () => {
  const _local = makeGrid({ rows: rowsOf(3000), paging: { pageSize: 50 } })
  assert.equal(_local.isInner(), false)
  assert.equal(_local.drawn(), 50)
  const _server = makeGrid({ rows: rowsOf(2500), paging: { mode: 'server', pageSize: 2500, pageSizes: [2500], total: 9000 } })
  assert.equal(_server.isInner(), true)
})

test('개발자가 정한 것은 그대로: 높이가 없으면 페이지 스크롤, virtual: false면 고른 대로', () => {
  const _noHeight = makeGrid({ rows: rowsOf(2100), height: undefined }, null)
  assert.equal(_noHeight.isInner(), false)
  assert.equal(_noHeight.drawn(), 2100)
  const _all = makeGrid({ rows: rowsOf(2100), virtual: false })
  assert.equal(_all.isInner(), false)
})

test('설정 창: 고를 수 없으면 막고 까닭을 적는다. 저장해 둔 선택은 되돌릴 수 있다', () => {
  const { grid, store } = makeGrid({ rows: rowsOf(2001) })
  grid.openSettings('page')
  assert.equal(button('page').disabled, true)
  assert.equal(button('inner').getAttribute('aria-pressed'), 'true')
  assert.equal(noteOf(), '행이 2,000개를 넘는 표는 표 안에서만 스크롤합니다.')
  document.querySelector('dialog [data-key="undo:scrollMode"]').click()
  assert.equal(document.querySelector('dialog [data-key="undo:scrollMode"]'), null)
  document.querySelector('dialog [data-key="save"]').click()
  assert.equal(store.value?.appearance?.scrollMode, undefined)
})

test('설정 창: 행이 적으면 그대로 고를 수 있고 까닭도 없다', () => {
  const { grid, isInner } = makeGrid({ rows: rowsOf(100) }, null)
  grid.openSettings('page')
  assert.equal(button('page').disabled, false)
  assert.equal(noteOf(), undefined)
  button('page').click()
  assert.equal(isInner(), false)
})
