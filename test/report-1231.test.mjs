// 필터 뒤 처음부터, 끈 자리의 컬럼 너비, 가려진 틀린 칸, 밖에서 거르기 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser|File|Blob)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', 'requestAnimationFrame', 'cancelAnimationFrame', ...domNames]) {
  Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.CSS = dom.window.CSS ?? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.PointerEvent ??= dom.window.PointerEvent
document.elementFromPoint ??= () => null
dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }

/** jsdom은 크기를 재지 않는다: 표 폭과 칸 크기를 정해 준다 */
let hostWidth = 1200
const isShown = (el) => !el.closest('[hidden]')
Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return hostWidth } })
Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return isShown(this) ? 100 : 0 } })
Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return isShown(this) ? 30 : 0 } })
dom.window.HTMLElement.prototype.getBoundingClientRect = function () { const w = isShown(this) ? 100 : 0; return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: 30, width: w, height: 30 } }

const { CombGrid } = await import('../dist/index.js')
const { edit, editOf } = await import('../dist/edit/index.js')
const { filterRows, normalizeDateText } = await import('../dist/core/filter.js')
const { spareWidthPlace } = await import('../dist/core/spareWidth.js')

const make = (options) => new CombGrid(document.body.appendChild(document.createElement('div')), { rowKey: 'id', settings: false, ...options })
const keysOf = (grid) => [...grid.view.table.querySelectorAll('tbody tr.cg-row')].map((tr) => tr.dataset.key).join()
const id = { key: 'id', title: '번호' }
const name = { key: 'name', title: '이름', editable: true, required: true, filter: true }
const wait = () => new Promise((resolve) => setTimeout(resolve))

test('날짜와 시각 사이의 T는 빈칸과 같게 거른다', () => {
  assert.equal(normalizeDateText('2026-12-15T10:00:00'), '2026-12-15 10:00:00')
  assert.equal(normalizeDateText('2026-12-15 10:00'), '2026-12-15 10:00')
  const _rows = ['2026-12-15T09:00:00', '2026-12-15T11:00:00', '2026-12-15 09:30', '2026-12-15 10:30'].map((at, i) => ({ id: i + 1, at }))
  const _find = (text) => filterRows(_rows, [{ key: 'at', title: '때', filter: 'date' }], { at: { text } }).map((r) => r.id)
  assert.deepEqual(_find('>=2026-12-15 10:00'), [2, 4])
  assert.deepEqual(_find('2026-12-15'), [1, 2, 3, 4])
})

test('필터를 바꾸면 표가 맨 위로 간다 (호스트가 필터를 쥐어도)', () => {
  for (const _options of [{}, { filters: {} }, { filterMode: 'server' }]) {
    const _grid = make({ columns: [id, name], rows: Array.from({ length: 500 }, (_, i) => ({ id: i + 1, name: `이름${i}` })), height: 200, virtual: 60, ..._options })
    let _tops = 0
    const _toTop = _grid.view.toTop
    _grid.view.toTop = function () { _tops++; return _toTop.call(this) }
    _grid.view.scroll.scrollTop = 3000
    _grid.setFilter('name', { text: '9' })
    assert.equal(_tops, 1)
    assert.equal(_grid.view.scroll.scrollTop, 0)
    _grid.setSort([{ key: 'id', direction: 'DESC' }])
    assert.equal(_tops, 1)
    _grid.destroy()
  }
})

test('남는 자리: 사용자가 정한 너비가 있으면 끝 컬럼만 늘린다', () => {
  const _of = (...list) => spareWidthPlace(list.map(([width, ownWidth, more], i) => ({ column: { key: String(i), title: '', ...more }, visible: true, width: ownWidth ?? width, ownWidth })))
  assert.equal(_of([80], [160], [100]), 'all')
  assert.equal(_of([80], [160, 200], [100]), 2)
  assert.equal(_of([80], [160, 200], [undefined]), 'all')
  assert.equal(_of([80], [160], [100, 120]), 'none')
  assert.equal(_of([undefined, undefined, { type: 'check' }], [80, 90], [100]), 2)
  assert.equal(_of([80], [160, 200], [100, undefined, { resizable: false }]), 'none')
})

test('컬럼 너비를 끌면 비율대로 늘어나 있던 다른 컬럼은 지금 폭으로 남는다', () => {
  const _grid = make({ columns: [{ ...id, width: 30 }, { ...name, width: 40 }, { key: 'c', title: '끝', width: 50 }], rows: [{ id: 1 }] })
  const _grip = _grid.view.table.querySelector('thead th[data-col="1"] .cg-resize')
  _grip.setPointerCapture = () => {}
  for (const [type, x] of [['pointerdown', 100], ['pointermove', 150], ['pointerup', 150]]) _grip.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, button: 0, pointerType: 'mouse' }))
  const _widths = Object.fromEntries(_grid.getSettings().columns.map((c) => [c.key, c.width]))
  assert.ok(_widths.id > 30 && _widths.name === _widths.id + 50)
  assert.equal(_widths.c, undefined)
  assert.equal(_grid.view.table.querySelector('thead th[data-col="2"]').style.width, '')
  _grid.destroy()
})

test('틀린 칸이 필터에 가려졌으면 알리고, 보이는 것이 있으면 그리로 간다', async () => {
  const _saved = []
  const _grid = make({ columns: [id, name], rows: [{ id: 1, name: 'ㄱ' }, { id: 2, name: 'ㄴ' }, { id: 3, name: 'ㄷ' }], locale: 'ko', plugins: [edit({ onSave: (x) => { _saved.push(x) } })] })
  const _mode = editOf(_grid)
  _mode.start()
  _grid.setCellText({ rowKey: '2', colKey: 'name' }, '')
  _grid.setFilter('name', { text: 'ㄱ' })
  assert.equal(await _mode.save(), false)
  assert.match(_grid.view.toast.textContent, /1개.*가려져/)
  _grid.clearFilters()
  _grid.setCellText({ rowKey: '3', colKey: 'name' }, '')
  const _off = _grid.addRowFilter((row) => row.id !== 2)
  assert.equal(await _mode.save(), false)
  assert.deepEqual(_grid.getActiveCell(), { rowKey: '3', colKey: 'name' })
  _off()
  assert.equal(_saved.length, 0)
  _grid.destroy()
})

test('편집을 버리는 물음은 [계속 편집]에 포커스가 있다', async () => {
  const _grid = make({ columns: [id, name], rows: [{ id: 1, name: 'ㄱ' }], locale: 'ko', plugins: [edit({ onSave() {} })] })
  editOf(_grid).start()
  _grid.setCellText({ rowKey: '1', colKey: 'name' }, 'ㄴ')
  _grid.view.wrap.querySelector('.cg-edit-cancel').click()
  await wait()
  assert.equal(document.activeElement.closest('dialog')?.classList.contains('cg-confirm'), true)
  assert.equal(document.activeElement.textContent, _grid.editMode.texts.keep)
  document.activeElement.click()
  await wait()
  assert.equal(_grid.getRows()[0].name, 'ㄴ')
  _grid.destroy()
})

test('addRowFilter: 필터, 검색과 겹치고 풀린다. 고정 행은 남는다', () => {
  const _grid = make({ columns: [id, name], rows: [1, 2, 3, 4, 5].map((n) => ({ id: n, name: n % 2 ? '홀' : '짝' })), isPinned: (row) => row.id === 1 })
  const _limit = { min: 3 }
  const _off = _grid.addRowFilter((row) => row.id >= _limit.min)
  assert.equal(keysOf(_grid), '1,3,4,5')
  _grid.setFilter('name', { text: '짝' })
  assert.deepEqual(_grid.getFilteredRows().map((r) => _grid.getRowKey(r)), ['1', '4'])
  _limit.min = 5
  _grid.refresh()
  assert.equal(keysOf(_grid), '1')
  assert.equal(_grid.getRows().length, 5)
  _off()
  _off()
  assert.equal(keysOf(_grid), '1,2,4')
  _grid.destroy()
})

test('페이지를 스크롤하는 표: 처음으로 올릴 때 머리글부터, 스크롤하는 상자의 위쪽 끝 아래에 놓는다', async () => {
  const { RowScroll } = await import('../dist/view/RowScroll.js')
  /** 상자(위쪽 끝 boxTop) 안에 표(위쪽 끝 tableTop, 머리글 72px)를 두고, 올린 뒤 상자가 움직인 px를 돌려준다 */
  const _moved = ({ boxTop, tableTop, bodyLine, headLine, lead = 0 }) => {
    const _box = document.body.appendChild(document.createElement('div'))
    _box.style.overflowY = 'auto'
    const _scroll = _box.appendChild(document.createElement('div'))
    const _table = _scroll.appendChild(document.createElement('table'))
    Object.defineProperty(_table.createTHead(), 'offsetHeight', { value: 72 })
    _table.getBoundingClientRect = () => ({ top: tableTop })
    _box.getBoundingClientRect = () => ({ top: boxTop })
    for (const [name, value] of [['scrollHeight', 9000], ['clientHeight', 400], ['clientTop', 0], ['scrollTop', 5000]]) Object.defineProperty(_box, name, { value, writable: true })
    _box.scrollTo = undefined
    const _rows = new RowScroll(_scroll, _table, () => bodyLine)
    _rows.refresh()
    _rows.showStart(headLine, lead)
    _box.remove()
    return _box.scrollTop - 5000
  }
  // 머리글을 띄우지 않는 표: 첫 줄이 아니라 머리글이 화면 위에 오게
  assert.equal(_moved({ boxTop: -9999, tableTop: -3000, bodyLine: 0, headLine: 0 }), -3000)
  // 머리글이 잘렸어도 첫 줄이 보이면 그대로
  assert.equal(_moved({ boxTop: -9999, tableTop: -40, bodyLine: 0, headLine: 0 }), 0)
  // 상자 안: 머리글 위의 띠까지 상자의 위쪽 끝 아래에
  assert.equal(_moved({ boxTop: 60, tableTop: -3000, bodyLine: 98, headLine: 26, lead: 26 }), -3086)
  // 붙을 자리(stickyTop)가 상자보다 아래면 그 자리에
  assert.equal(_moved({ boxTop: 60, tableTop: -3000, bodyLine: 198, headLine: 126, lead: 26 }), -3126)
})

test('addRowFilter: 조건이 던지면 걸리지 않고 표는 그대로 쓸 수 있다', () => {
  const _grid = make({ columns: [id, name], rows: [1, 2, 3].map((n) => ({ id: n, name: `이름${n}` })) })
  assert.throws(() => _grid.addRowFilter(() => { throw new Error('조건 오류') }), /조건 오류/)
  _grid.refresh()
  assert.equal(keysOf(_grid), '1,2,3')
  _grid.destroy()
})

test('addRowFilter: 걸 때와 풀 때는 첫 페이지의 첫 행부터, refresh는 보던 자리 그대로', () => {
  const _rows = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, name: `이름${i}` }))
  const _grid = make({ columns: [id, name], rows: _rows, paging: { pageSize: 20 }, height: 200 })
  let _tops = 0, _pageEvents = 0
  const _toTop = _grid.view.toTop
  _grid.view.toTop = function () { _tops++; return _toTop.call(this) }
  _grid.on('pageChange', () => _pageEvents++)
  const _limit = { max: 150 }
  _grid.setPage(5)
  _pageEvents = 0
  _grid.view.scroll.scrollTop = 300
  const _off = _grid.addRowFilter((row) => row.id <= _limit.max)
  assert.deepEqual([_grid.getPage(), _tops, _grid.view.scroll.scrollTop, keysOf(_grid).split(',')[0]], [1, 1, 0, '1'])
  // 조건이 바뀌어 refresh: 페이지와 스크롤을 지킨다
  _grid.setPage(4)
  _grid.view.scroll.scrollTop = 120
  _limit.max = 100
  _grid.refresh()
  assert.deepEqual([_grid.getPage(), _tops, _grid.view.scroll.scrollTop, keysOf(_grid).split(',')[0]], [4, 1, 120, '61'])
  // 풀 때도 처음부터. 두 번 풀면 아무 일도 없다
  _off()
  assert.deepEqual([_grid.getPage(), _tops, _grid.view.scroll.scrollTop, _grid.getFilteredRows().length], [1, 2, 0, 200])
  _grid.setPage(3)
  _grid.view.scroll.scrollTop = 80
  _off()
  assert.deepEqual([_grid.getPage(), _tops, _grid.view.scroll.scrollTop], [3, 2, 80])
  // 조건이 던지면 페이지와 스크롤도 걸기 전 그대로
  assert.throws(() => _grid.addRowFilter(() => { throw new Error('조건 오류') }), /조건 오류/)
  assert.deepEqual([_grid.getPage(), _tops, _grid.view.scroll.scrollTop, keysOf(_grid).split(',')[0]], [3, 2, 80, '41'])
  _grid.destroy()
})

test('addRowFilter: 서버가 나눈 페이지는 그대로 두고 자료를 다시 부르지 않는다', () => {
  for (const _paging of [{ mode: 'server', pageSize: 20, total: 200 }, { mode: 'server', pageSize: 20, total: 200, page: 4 }]) {
    const _calls = []
    const _grid = make({
      columns: [id, name], rows: Array.from({ length: 20 }, (_, i) => ({ id: 61 + i, name: `이름${i}` })), paging: _paging, height: 200,
      onPageChange: () => _calls.push('page'), onFilterChange: () => _calls.push('filter'), onSortChange: () => _calls.push('sort'),
    })
    if (_paging.page === undefined) _grid.setPage(4)
    _calls.length = 0
    let _tops = 0
    const _toTop = _grid.view.toTop
    _grid.view.toTop = function () { _tops++; return _toTop.call(this) }
    _grid.view.scroll.scrollTop = 150
    const _off = _grid.addRowFilter((row) => row.id % 2 === 0)
    assert.deepEqual([_grid.getPage(), _tops, _grid.view.scroll.scrollTop, keysOf(_grid).split(',').length, _calls], [4, 1, 0, 10, []])
    _off()
    assert.deepEqual([_grid.getPage(), _tops, keysOf(_grid).split(',').length, _calls], [4, 2, 20, []])
    _grid.destroy()
    _off()
  }
})

test('isCellEditing과 closeEditor', () => {
  const _grid = make({ columns: [id, name], rows: [{ id: 1, name: 'ㄱ' }] })
  const _open = () => _grid.view.table.querySelector('td[data-col="1"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
  const _type = (text) => { const _input = _grid.view.table.querySelector('.cg-editor'); _input.value = text; _input.dispatchEvent(new Event('input', { bubbles: true })) }
  assert.equal(_grid.isCellEditing(), false)
  _grid.closeEditor()
  _open()
  assert.equal(_grid.isCellEditing(), true)
  _type('ㄴ')
  _grid.closeEditor(false)
  assert.deepEqual([_grid.isCellEditing(), _grid.getRows()[0].name], [false, 'ㄱ'])
  _open()
  _type('ㄷ')
  _grid.closeEditor()
  assert.equal(_grid.getRows()[0].name, 'ㄷ')
  _grid.destroy()
})
