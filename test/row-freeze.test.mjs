// 행 고정: 보이는 행만 그리는 큰 표에서도 고정한 행은 늘 그려 두고 위에 붙인다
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
const heightOf = (el) => (el.tagName === 'TR' ? (el.classList.contains('cg-pad') ? parseFloat(el.cells[0].style.height) || 0 : 30) : el.classList.contains('cg-merged') ? el.rowSpan * 30 : 0)
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetHeight', { get() { return heightOf(this) }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetTop', { get() { return this.tagName === 'TR' && this.parentElement ? [...this.parentElement.rows].slice(0, this.sectionRowIndex).reduce((sum, tr) => sum + heightOf(tr), 0) : 0 }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'scrollHeight', { get() { return this.classList.contains('cg-scroll') ? [...this.querySelectorAll('tr')].reduce((sum, tr) => sum + heightOf(tr), 0) : 0 }, configurable: true })
const _rectOf = _dom.window.Element.prototype.getBoundingClientRect
_dom.window.Element.prototype.getBoundingClientRect = function () { return this.tagName === 'TR' ? { ..._rectOf.call(this), height: heightOf(this) } : _rectOf.call(this) }

const { CombGrid } = await import('../dist/index.js')

const rowsOf = (count, kindOf = (i) => `종류${i}`) => Array.from({ length: count }, (_, i) => ({ id: `r${i + 1}`, name: `이름${i + 1}`, kind: kindOf(i) }))
const _grids = []
function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(_host, {
    rowKey: 'id', columns: [{ key: 'name', title: '이름' }, { key: 'kind', title: '종류' }], rows: rowsOf(5000), height: 600, settings: false,
    defaultAppearance: { rowFreeze: true }, defaultFreezeRows: 3, sortMode: 'client', filterMode: 'local', ...options,
  })
  _grids.push(grid)
  const scroll = _host.querySelector('.cg-scroll')
  return {
    grid, host: _host, scroll,
    to: async (top) => {
      scroll.scrollTop = top
      scroll.dispatchEvent(new Event('scroll'))
      await new Promise((r) => setTimeout(r, 40)) // 스크롤은 다음 화면을 그릴 때 처리한다
    },
    drawn: () => [..._host.querySelectorAll('tbody > tr')].map((tr) => (tr.classList.contains('cg-pad') ? '빈 줄' : tr.dataset.key)),
    frozen: () => [..._host.querySelectorAll('tr.cg-frozen-row')].map((tr) => tr.dataset.key),
  }
}
afterEach(() => {
  for (const _grid of _grids.splice(0)) _grid.destroy()
  document.body.innerHTML = ''
})

test('멀리 내려가도 고정한 행은 그대로 있고, 그 사이는 빈 줄 하나', async () => {
  const { to, drawn, frozen, host } = makeGrid()
  assert.deepEqual(frozen(), ['r1', 'r2', 'r3'])
  assert.equal(host.querySelector('.cg-row-freeze-bar').hidden, false)
  const _first = host.querySelector('tr[data-key="r1"]')
  await to(60000)
  assert.deepEqual(frozen(), ['r1', 'r2', 'r3'])
  assert.deepEqual(drawn().slice(0, 4), ['r1', 'r2', 'r3', '빈 줄'])
  assert.ok(drawn().includes('r2001'))
  const _keys = drawn().filter((key) => key !== '빈 줄')
  assert.equal(new Set(_keys).size, _keys.length, '같은 행을 두 번 그리지 않는다')
  assert.equal(host.querySelector('tr[data-key="r1"]'), _first, '고정한 행은 새로 만들지 않는다')
  await to(0)
  assert.equal(drawn()[3], 'r4')
})

test('빈 줄 높이는 고정한 행만큼 빼서 뒤 행의 자리가 그대로', async () => {
  const { to, host, scroll } = makeGrid()
  await to(60000)
  const _tr = host.querySelector('tr[data-key="r2001"]')
  assert.equal(_tr.offsetTop, 60000)
  assert.equal(scroll.scrollTop, 60000)
})

test('고정하지 않았거나 끄면 전처럼 보이는 행만', async () => {
  const { grid, to, drawn, frozen } = makeGrid({ defaultFreezeRows: 0 })
  await to(60000)
  assert.equal(drawn()[0], '빈 줄')
  grid.setFreezeRows(2)
  assert.deepEqual(frozen(), ['r1', 'r2'])
  grid.setFreezeRows(0)
  assert.equal(drawn()[0], '빈 줄')
  assert.deepEqual(frozen(), [])
})

test('정렬하면 새로 맨 위에 온 행을 고정한다', async () => {
  const { grid, to, frozen } = makeGrid()
  await to(60000)
  grid.setSort([{ key: 'name', direction: 'DESC' }])
  assert.deepEqual(frozen(), ['r5000', 'r4999', 'r4998'])
})

test('아주 많은 행을 고정해도 표 높이에 들어가는 만큼만 고정하고 모두 그리지 않는다', async () => {
  const { to, drawn, frozen } = makeGrid({ defaultFreezeRows: 3000 })
  const _count = frozen().length
  assert.ok(_count > 5 && _count < 20, `고정 ${_count}`)
  await to(60000)
  assert.equal(frozen().length, _count)
  assert.ok(drawn().length < 250, `그린 줄 ${drawn().length}`)
})

test('합친 칸은 고정선에서 나누고, 고정한 묶음을 멀리 있는 행과 합치지 않는다', async () => {
  const { grid, to, frozen, host } = makeGrid({ rows: rowsOf(5000, () => '모두 같음'), columns: [{ key: 'name', title: '이름' }, { key: 'kind', title: '종류', mergeSame: true }] })
  const _span = (key) => { const _td = host.querySelector(`tr[data-key="${key}"] td[data-col="1"]`); return _td.classList.contains('cg-merged-hidden') ? 0 : _td.rowSpan }
  assert.deepEqual(frozen(), ['r1', 'r2', 'r3'])
  assert.deepEqual([_span('r1'), _span('r2'), _span('r3')], [3, 0, 0])
  assert.ok(_span('r4') > 10)
  await to(60000)
  assert.deepEqual(frozen(), ['r1', 'r2', 'r3'])
  assert.equal(_span('r1'), 3)
  const _after = host.querySelector('tbody > tr.cg-pad').nextElementSibling
  assert.equal(_after.querySelector('td[data-col="1"]').classList.contains('cg-merged-hidden'), false)
  await to(0)
  grid.setFreezeRows(3000) // 표 높이에 들어가는 만큼만 고정하고, 나누는 자리도 거기
  assert.equal(_span('r1'), frozen().length)
  grid.setFreezeRows(0)
  assert.ok(_span('r1') > 10)
})

test('긴 묶음의 글자는 위에서 시작하고, 어디로 스크롤해도 그대로. 짧은 묶음은 가운데', async () => {
  const _columns = [{ key: 'name', title: '이름' }, { key: 'kind', title: '종류', mergeSame: true }]
  const _long = makeGrid({ rows: rowsOf(5000, (i) => `묶음${Math.floor(i / 40)}`), columns: _columns, defaultFreezeRows: 0 })
  const _cells = (host) => [...host.querySelectorAll('tbody td.cg-merged')].map((td) => td.classList.contains('cg-merged-long'))
  for (const _top of [0, 1000, 1170, 60000, 0]) { // 그린 범위에 묶음이 몇 행만 걸쳐도 묶음 전체로 정한다
    await _long.to(_top)
    assert.ok(_cells(_long.host).length > 0 && _cells(_long.host).every(Boolean), `자리 ${_top}`)
  }
  _long.grid.setMerge(false)
  assert.equal(_long.host.querySelector('.cg-merged-long'), null)
  const _short = makeGrid({ rows: rowsOf(5000, (i) => `묶음${Math.floor(i / 3)}`), columns: _columns, defaultFreezeRows: 0 })
  assert.ok(_cells(_short.host).length > 5 && !_cells(_short.host).some(Boolean))
})

test('번호로 찾아간 행이 고정한 행에 가리지 않고, 고정한 행으로 가면 스크롤하지 않는다', async () => {
  const { grid, to, scroll } = makeGrid({ rowNumbers: true })
  await to(60000)
  grid.goToRow(1990)
  assert.ok(scroll.scrollTop + 90 <= 1989 * 30, `자리 ${scroll.scrollTop}`)
  const _at = scroll.scrollTop
  grid.goToRow(2)
  assert.equal(scroll.scrollTop, _at)
})

test('고정한 행의 칸을 고치는 동안 스크롤해도 고치던 것이 남는다', async () => {
  const { grid, to, host } = makeGrid({ columns: [{ key: 'name', title: '이름', editable: true }, { key: 'kind', title: '종류' }] })
  const _td = host.querySelector('tr[data-key="r2"] td[data-col="0"]')
  _td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  const _input = host.querySelector('tr[data-key="r2"] input')
  assert.ok(_input)
  await to(60000)
  assert.equal(host.querySelector('tr[data-key="r2"] input'), _input)
  grid.destroy()
  _grids.length = 0
})
