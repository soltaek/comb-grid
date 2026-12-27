// 두 번째 전체 점검에서 고친 것 시험 (jsdom). 실행: npm test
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
const { filterRows, filterTextOf } = await import('../dist/core/filter.js')
const { defaultCompare, sortRows } = await import('../dist/core/sort.js')
const { formatSummary, summarize } = await import('../dist/core/summary.js')

const make = (options) => new CombGrid(document.body.appendChild(document.createElement('div')), { rowKey: 'id', settings: false, ...options })
const cell = (rowKey, colKey) => ({ rowKey, colKey })
const tableOf = (grid) => grid.view.table
const wrapOf = (grid) => grid.view.wrap
const tdOf = (grid, rowKey, col) => tableOf(grid).querySelector(`tr[data-key="${rowKey}"] td[data-col="${col}"]`)
const textsOf = (grid, col) => [...tableOf(grid).querySelectorAll(`tbody tr.cg-row td[data-col="${col}"]`)].map((td) => td.textContent)
const day = (y, m, d) => new Date(y, m - 1, d)
const id = { key: 'id', title: '번호' }

// ---- 값: Date, NaN, 글자로 된 숫자

const dayColumn = { key: 'day', title: '날짜', editor: 'date', editable: true, filter: 'text' }
const dayRows = () => [day(2026, 12, 25), day(2026, 2, 5), day(2025, 11, 3), null].map((d, i) => ({ id: i + 1, day: d }))

test('Date 값은 복사, 편집창, 필터에서도 YYYY-MM-DD', () => {
  const _grid = make({ columns: [id, dayColumn], rows: dayRows() })
  assert.equal(_grid.textOf({ day: day(2026, 12, 25) }, dayColumn), '2026-12-25')
  assert.equal(_grid.copyTextOf({ day: day(2026, 12, 25) }, dayColumn), '2026-12-25')
  assert.equal(_grid.textOf({ day: new Date(NaN) }, dayColumn), '')
  assert.equal(filterTextOf(dayColumn, { day: day(2026, 12, 25) }), '2026-12-25')
  assert.deepEqual(filterRows(dayRows(), [dayColumn], { day: { text: '2026-12' } }).map((r) => r.id), [1])
  assert.deepEqual(filterRows(dayRows(), [dayColumn], { day: { text: 'Dec' } }), [])
  _grid.destroy()
})

test('Date 값의 합계(min, max)와 행 묶음 이름', () => {
  assert.equal(summarize({ ...dayColumn, summary: 'max' }, dayRows()), '2026-12-25')
  assert.equal(summarize({ ...dayColumn, summary: 'min' }, dayRows()), '2025-11-03')
  const _grid = make({ columns: [id, { ...dayColumn, groupable: true }], rows: dayRows(), groupBy: 'day' })
  assert.deepEqual(_grid.getRowGroups().map((x) => x.path[0]), ['2026-12-25', '2026-02-05', '2025-11-03', ''])
  _grid.destroy()
})

test('Date 칸을 글자로 고친 뒤에도 날짜순으로 정렬된다', () => {
  const _grid = make({ columns: [id, dayColumn], rows: dayRows(), sortMode: 'client' })
  _grid.setCellText(cell('2', 'day'), '2026-07-05')
  assert.equal(_grid.getRows()[1].day, '2026-07-05')
  _grid.setSort([{ key: 'day', direction: 'ASC' }])
  assert.deepEqual(textsOf(_grid, 1), ['2025-11-03', '2026-07-05', '2026-12-25', ''])
  _grid.destroy()
})

test('NaN과 없는 날짜는 빈 값처럼 뒤로 가고 나머지 순서를 깨지 않는다', () => {
  const _rows = [5, NaN, 1, 4, NaN, 2, 3].map((n) => ({ n }))
  const _column = { key: 'n', title: '수' }
  assert.deepEqual(sortRows(_rows, [{ key: 'n', direction: 'ASC' }], [_column]).map((r) => r.n), [1, 2, 3, 4, 5, NaN, NaN])
  assert.deepEqual(sortRows(_rows, [{ key: 'n', direction: 'DESC' }], [_column]).map((r) => r.n), [5, 4, 3, 2, 1, NaN, NaN])
  const _days = [day(2026, 5, 1), new Date(NaN), day(2025, 1, 1), new Date(NaN), day(2026, 1, 1)].map((n) => ({ n }))
  assert.deepEqual(sortRows(_days, [{ key: 'n', direction: 'ASC' }], [_column]).map((r) => r.n.getFullYear()), [2025, 2026, 2026, NaN, NaN])
  assert.ok(defaultCompare(day(2026, 3, 5), '2026-06-01') < 0)
})

test('숫자 형식 컬럼은 글자로 온 숫자도 크기로 정렬한다', () => {
  const _rows = ['1,234', '99', '-5', '1.5', '20', '', '1,000', '미정'].map((n) => ({ n }))
  const _of = (column, direction) => sortRows(_rows, [{ key: 'n', direction }], [{ key: 'n', title: '금액', ...column }]).map((r) => r.n)
  assert.deepEqual(_of({ editor: 'money' }, 'ASC').slice(0, 6), ['-5', '1.5', '20', '99', '1,000', '1,234'])
  assert.deepEqual(_of({ editor: 'money' }, 'DESC').filter((n) => /^[-\d]/.test(n)), ['1,234', '1,000', '99', '20', '1.5', '-5'])
  assert.equal(_of({ editor: 'money' }, 'DESC').at(-1), '')
  // compare를 준 컬럼은 칸 값을 그대로 받는다
  const _seen = new Set()
  _of({ editor: 'money', compare: (a, b) => { _seen.add(typeof a); return String(a).localeCompare(String(b)) } }, 'ASC')
  assert.deepEqual([..._seen], ['string'])
  // 숫자 형식이 아닌 컬럼은 지금까지처럼 글자 순서
  assert.deepEqual(sortRows([{ n: 'A10' }, { n: 'A2' }], [{ key: 'n', direction: 'ASC' }], [{ key: 'n', title: '코드' }]).map((r) => r.n), ['A2', 'A10'])
})

test('8자리 날짜의 합계는 숫자가 아니라 날짜', () => {
  const _column = { key: 'd', title: '날짜', editor: 'date', summary: 'max' }
  const _rows = ['20261225', '20260105', ''].map((d) => ({ d }))
  assert.equal(formatSummary(_column, summarize(_column, _rows), 'max'), '20261225')
  assert.equal(summarize({ ..._column, summary: 'count' }, _rows), 2)
})

test('합계 줄의 날짜도 사용자가 고른 날짜 모양을 따른다', () => {
  const _grid = make({
    columns: [id, { ...dayColumn, summary: 'max' }], rows: dayRows(), summaryRows: [{ label: '마감', values: { day: '2026-12-31' } }], defaultAppearance: { dateFormat: 'dot' },
  })
  assert.deepEqual([...tableOf(_grid).tFoot.rows].map((row) => row.cells[1].textContent), ['2026.12.25', '2026.12.31'])
  _grid.destroy()
})

test('숫자 범위 필터는 숫자가 아닌 값(NaN)을 넣지 않는다', () => {
  const _column = { key: 'n', title: '수', editor: 'number', filter: 'number' }
  assert.deepEqual(filterRows([{ n: 50 }, { n: NaN }, { n: 150 }], [_column], { n: { text: '>=100' } }).map((r) => r.n), [150])
})

test("체크박스 컬럼: 'Y', 1처럼 온 값도 한 번 누르면 온 모양대로 꺼진다", () => {
  const _rows = () => [{ id: 1, yes: 'Y' }, { id: 2, yes: 'N' }, { id: 3, yes: 1 }, { id: 4, yes: true }]
  const _columns = [{ ...id, card: 'title' }, { key: 'yes', title: '여부', editor: 'checkbox', editable: true, cardInline: true }]
  const _grid = make({ columns: _columns, rows: _rows() })
  for (const key of ['1', '2', '3', '4']) _grid.view.toggleBool(tdOf(_grid, key, 1))
  assert.deepEqual(_grid.getRows().map((r) => r.yes), ['N', 'Y', 0, false])
  _grid.destroy()
  hostWidth = 400
  const _cards = make({ columns: _columns, rows: _rows(), cardView: true, defaultView: 'card' })
  assert.deepEqual([...wrapOf(_cards).querySelectorAll('.cg-card input.cg-card-input')].map((x) => x.checked), [true, false, true, true])
  _cards.destroy()
  hostWidth = 1200
})

// ---- 다시 그리기

test('행 안을 직접 고친 뒤 refresh()와 setRows()가 칸을 다시 그린다', () => {
  const _rows = [{ id: 1, n: 1 }, { id: 2, n: 2 }]
  const _grid = make({ columns: [id, { key: 'n', title: '수', editor: 'number', summary: 'sum' }], rows: _rows })
  _rows[0].n = 100
  _grid.refresh()
  assert.deepEqual(textsOf(_grid, 1), ['100', '2'])
  _rows[1].n = 7
  _grid.setRows(_rows)
  assert.deepEqual(textsOf(_grid, 1), ['100', '7'])
  _rows[1].n = 8
  _grid.setRows([..._rows])
  assert.deepEqual(textsOf(_grid, 1), ['100', '8'])
  _grid.destroy()
})

test('refresh()는 칸 함수가 보는 바깥 값도 다시 읽고, 머리글은 새로 만들지 않는다', () => {
  let _isOn = false
  const _grid = make({ columns: [id, { key: 'name', title: '이름', editable: () => _isOn, render: ({ row }) => (_isOn ? '켬 ' : '끔 ') + row.name }], rows: [{ id: 1, name: 'a' }] })
  const _head = tableOf(_grid).tHead
  _isOn = true
  _grid.refresh()
  assert.equal(tdOf(_grid, '1', 1).textContent, '켬 a')
  assert.ok(tdOf(_grid, '1', 1).classList.contains('cg-editable'))
  assert.equal(tableOf(_grid).tHead, _head)
  _grid.destroy()
})

test('그냥 다시 그릴 때는 바뀌지 않은 행을 그대로 쓴다', () => {
  const _grid = make({ columns: [id, { key: 'name', title: '이름', editable: true }], rows: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] })
  const _kept = tdOf(_grid, '2', 1)
  _grid.setCellText(cell('1', 'name'), 'c')
  assert.equal(tdOf(_grid, '1', 1).textContent, 'c')
  assert.equal(tdOf(_grid, '2', 1), _kept)
  _grid.destroy()
})

test('트리: 같은 배열에 행을 넣고 setRows()하면 보인다', () => {
  const _rows = [{ id: 1, up: null }, { id: 2, up: 1 }]
  const _grid = make({ columns: [id], rows: _rows, tree: { parentKey: 'up' } })
  _rows.push({ id: 3, up: 1 }, { id: 4, up: null })
  _grid.setRows(_rows)
  assert.deepEqual(textsOf(_grid, 0).map((t) => t.replace(/\D/g, '')), ['1', '2', '3', '4'])
  _grid.destroy()
})

// ---- 화면

test('불러오는 중에 문구를 바꾸면 도는 표시는 두고 글자만 바뀐다', () => {
  const _grid = make({ columns: [id], rows: [{ id: 1 }], loading: true, texts: { loading: '불러오는 중' } })
  const _mark = wrapOf(_grid).querySelector('.cg-loading-mark')
  _grid.setOptions({ texts: { loading: '조회 중' } })
  assert.equal(wrapOf(_grid).querySelector('.cg-loading-mark'), _mark)
  assert.equal(_mark.textContent, '조회 중')
  assert.ok(_mark.querySelector('.cg-loading-spin'))
  _grid.destroy()
})

test('고정 손잡이는 고정한 칸이 없어도 이름이 있고, 문구가 바뀌면 따라 바뀐다', () => {
  const _grid = make({ columns: [id, { key: 'name', title: '이름' }], rows: [{ id: 1, name: 'a' }] })
  const _handle = () => _grid.view.freezeHandle.getAttribute('aria-label')
  assert.match(_handle(), /\(0\)$/)
  _grid.setOptions({ texts: { freezeLabel: '칸 고정하기' } })
  assert.equal(_handle(), '칸 고정하기 (0)')
  _grid.destroy()
})

test('선택 칸의 이름 같은 행 안의 문구도 바꾸면 따라 바뀐다', () => {
  const _grid = make({ columns: [{ key: 'check', title: '', type: 'check' }, id], rows: [{ id: 1 }] })
  _grid.setOptions({ texts: { selectRow: '고르기' } })
  assert.equal(tableOf(_grid).querySelector('tbody input').getAttribute('aria-label'), '고르기')
  _grid.destroy()
})

test('표 안 스크롤의 합계 줄은 다시 그려도 붙는 자리를 잃지 않는다', () => {
  const _column = { key: 'n', title: '수', editor: 'number', editable: true, summary: 'sum' }
  const _grid = make({ columns: [id, _column], rows: [{ id: 1, n: 1 }, { id: 2, n: 2 }], summaryRows: [{ label: '전체', values: { n: 9 } }], height: 200 })
  const _bottoms = () => [...tableOf(_grid).tFoot.rows].map((row) => row.cells[0].style.bottom)
  assert.deepEqual(_bottoms(), ['30px', '0px'])
  _grid.setCellText(cell('1', 'n'), '5')
  assert.equal(tableOf(_grid).tFoot.rows[0].cells[1].textContent, '7')
  assert.deepEqual(_bottoms(), ['30px', '0px'])
  _grid.setOptions({ summaryRows: [] })
  assert.deepEqual(_bottoms(), ['0px'])
  _grid.setOptions({ height: undefined })
  assert.deepEqual(_bottoms(), [''])
  _grid.destroy()
})

test('카드에서 표로 바꾸면 도구 줄이 바로 표에 붙는 모양으로 돌아온다', () => {
  const _grid = make({ columns: [id, { key: 'name', title: '이름' }], rows: [{ id: 1, name: 'a' }], toolbar: ['excel'], cardView: true, defaultAppearance: { toolbarStyle: 'bar', viewSwitch: true } })
  const _isBar = () => wrapOf(_grid).classList.contains('cg-tools-bar')
  assert.ok(_isBar())
  _grid.setWideView('card')
  assert.ok(wrapOf(_grid).classList.contains('cg-card-view'), '카드로 바뀌어야 시험이 된다')
  _grid.view.layoutFreeze(true) // 크기가 바뀌면 브라우저가 부르는 것
  assert.ok(!_isBar())
  _grid.setWideView('table')
  assert.ok(!wrapOf(_grid).classList.contains('cg-table-hidden'))
  assert.ok(_isBar())
  _grid.destroy()
})

test('컬럼 폭을 끌다가 제자리에 놓거나 끌기가 끊기면 폭이 그대로다', () => {
  const _grid = make({ columns: [id, { key: 'name', title: '이름' }], rows: [{ id: 1, name: 'a' }], resizable: true })
  const _th = () => tableOf(_grid).querySelector('thead th[data-col="1"]')
  const _before = [_th().style.width, _th().style.minWidth]
  const _drag = (...steps) => {
    const _grip = _th().querySelector('.cg-resize')
    _grip.setPointerCapture = () => {}
    for (const [type, x] of steps) _grip.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, button: 0, pointerType: 'mouse' }))
  }
  const _saved = () => _grid.getSettings()?.columns?.find((c) => c.key === 'name')?.width
  _drag(['pointerdown', 100], ['pointermove', 150], ['pointermove', 100], ['pointerup', 100])
  assert.deepEqual([_th().style.width, _th().style.minWidth], _before)
  _drag(['pointerdown', 100], ['pointermove', 180], ['pointercancel', 180])
  assert.deepEqual([_th().style.width, _th().style.minWidth], _before)
  assert.equal(_saved(), undefined)
  _drag(['pointerdown', 100], ['pointermove', 180], ['pointerup', 180])
  assert.ok(_saved() > 100)
  _grid.destroy()
})

test('카드의 자세히 창은 트리 합계를 카드와 같게 보인다', () => {
  hostWidth = 400
  const _grid = make({
    columns: [{ key: 'name', title: '이름', card: 'title' }, { key: 'n', title: '수량', editor: 'number', treeSum: 'children' }],
    rows: [{ id: 1, up: null, name: '상자', n: 0 }, { id: 2, up: 1, name: 'ㄱ', n: 3 }, { id: 3, up: 1, name: 'ㄴ', n: 4 }],
    tree: { parentKey: 'up' }, cardView: true, defaultView: 'card', cardDetail: true,
  })
  wrapOf(_grid).querySelector('.cg-card').click()
  assert.equal(document.querySelector('dialog.cg-detail dl').textContent, '이름상자수량7')
  document.querySelector('dialog.cg-detail').remove()
  _grid.destroy()
  hostWidth = 1200
})

test('가상 스크롤의 전체 줄 수에 머리글 줄과 합계 줄도 들어간다', () => {
  const _grid = make({
    columns: [{ ...id, group: '묶음' }, { key: 'n', title: '수', editor: 'number', summary: 'sum', filter: true, group: '묶음' }],
    rows: Array.from({ length: 500 }, (_, i) => ({ id: i + 1, n: i })), virtual: 100, height: 200, filterRow: true,
  })
  const _table = tableOf(_grid)
  assert.equal(Number(_table.getAttribute('aria-rowcount')), _table.tHead.rows.length + 500 + 1)
  assert.equal(_table.tFoot.rows[0].getAttribute('aria-rowindex'), _table.getAttribute('aria-rowcount'))
  _grid.destroy()
})

// ---- 오류와 사용자 표시

test('getErrors()는 다른 페이지, 접은 행, 필터로 빠진 행의 오류도 화면 순서로 준다', () => {
  const _columns = [id, { key: 'name', title: '이름', editable: true, required: true, filter: true }, { key: 'n', title: '수', editable: true }]
  const _names = (grid) => grid.getErrors().map((e) => e.rowKey)
  const _rows = [1, 2, 3, 4, 5].map((n) => ({ id: n, name: n % 2 ? '' : `이름${n}`, n }))
  const _paged = make({ columns: _columns, rows: _rows, paging: { pageSize: 2 }, sortMode: 'client', defaultSort: [{ key: 'id', direction: 'DESC' }] })
  assert.deepEqual(_paged.validate().map((e) => e.rowKey), ['5', '3', '1'])
  assert.deepEqual(_names(_paged), ['5', '3', '1'])
  _paged.destroy()
  const _filtered = make({ columns: _columns, rows: _rows })
  _filtered.validate()
  _filtered.setFilter('name', { text: '이름' })
  assert.deepEqual(_names(_filtered), ['1', '3', '5'])
  _filtered.destroy()
  const _tree = make({ columns: _columns, rows: [{ id: 1, up: null, name: 'a' }, { id: 2, up: 1, name: '' }], tree: { parentKey: 'up', expanded: false } })
  _tree.setErrors([{ rowKey: '2', colKey: 'name', message: '이름이 없습니다' }])
  _tree.collapseAll?.()
  assert.deepEqual(_names(_tree), ['2'])
  _tree.destroy()
})

test('키 칸을 고치면 취소선도 새 키로 옮기고 알린다', () => {
  const _seen = []
  const _grid = make({ columns: [{ ...id, editable: true }, { key: 'name', title: '이름' }], rows: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }], onMarkChange: (strike) => _seen.push(strike) })
  _grid.toggleStrike(['a'])
  _grid.setCellText(cell('a', 'id'), 'z')
  assert.deepEqual(_grid.getStruck(), ['z'])
  assert.deepEqual(_seen, [['a'], ['z']])
  assert.ok(tableOf(_grid).querySelector('tr[data-key="z"]').classList.contains('cg-struck'))
  _grid.destroy()
})

test('엑셀 저장: 시트 이름 앞뒤의 작은따옴표를 빼고, _x0041_ 꼴 글자는 그대로 남긴다', async () => {
  const { xlsxParts } = await import('../dist/core/xlsx.js')
  const _parts = (sheetName) => xlsxParts({ columns: [{ key: 'a', title: '코드', width: 100 }], headerRows: 1, body: [[{ value: 'A_x0041_x0042_B', text: '' }]], foot: [], merges: [], freeze: 0, sheetName })
  const _name = (sheetName) => /<sheet name="([^"]*)"/.exec(_parts(sheetName)['xl/workbook.xml'])[1]
  assert.equal(_name("'견적'"), '견적')
  assert.equal(_name('가'.repeat(30) + "'나"), '가'.repeat(30))
  assert.equal(_name("철수's 표"), "철수's 표")
  assert.equal(_name("''"), 'Sheet1')
  assert.ok(_parts('표')['xl/worksheets/sheet1.xml'].includes('>A_x005F_x0041_x005F_x0042_B<'))
})

test('저장: 없는 날짜(Invalid Date)는 화면처럼 빈 칸', async () => {
  const { exportCellOf } = await import('../dist/core/export.js')
  assert.deepEqual(exportCellOf({ key: 'd', title: '날짜', editor: 'date' }, { d: new Date('x') }), { value: null, text: '' })
})

test('표가 창 안에 있으면 필터 목록과 ⋮ 메뉴를 그 창에 붙인다', async () => {
  const { popupLayer } = await import('../dist/view/popup.js')
  const _box = document.createElement('dialog')
  const _button = _box.appendChild(document.createElement('button'))
  document.body.append(_box)
  assert.equal(popupLayer(_button), document.body)
  _box.setAttribute('open', '')
  assert.equal(popupLayer(_button), _box)
  _box.remove()
})

test('설정 창: 안에서 누른 채 밖에서 놓으면 닫히지 않고, 바깥을 누르면 닫힌다', () => {
  const _grid = make({ columns: [id], rows: [{ id: 1 }] })
  _grid.openSettings()
  const _dialog = document.querySelector('dialog[open]')
  const _fire = (target, type) => target.dispatchEvent(new window.MouseEvent(type, { bubbles: true }))
  _fire(_dialog.querySelector('button'), 'pointerdown')
  _fire(_dialog, 'pointerup')
  _fire(_dialog, 'click')
  assert.ok(document.querySelector('dialog[open]'))
  for (const type of ['pointerdown', 'pointerup', 'click']) _fire(_dialog, type)
  assert.equal(document.querySelector('dialog[open]'), null)
  _grid.destroy()
})
