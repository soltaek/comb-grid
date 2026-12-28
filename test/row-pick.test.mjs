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

const { CombGrid, normalizeSettings } = await import('../dist/index.js')
const { debug, CombGridDebug } = await import('../dist/debug/index.js')
const { edit, editOf } = await import('../dist/edit/index.js')

const COLUMNS = [{ key: 'group', title: '묶음', mergeSame: true }, { key: 'name', title: '이름', filter: true }, { key: 'amount', title: '금액', summary: 'sum' }]
const ROWS = Array.from({ length: 12 }, (_, i) => ({ id: `r${i + 1}`, group: `G${Math.floor(i / 3)}`, name: `이름${i + 1}`, amount: i + 1 }))
const _grids = []

function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, columns: COLUMNS, rows: ROWS, rowNumbers: true, height: 300, sortMode: 'client', filterMode: 'local', ...options })
  _grids.push(_grid)
  const _cell = (key) => _host.querySelector(`tr[data-key="${key}"] > td.cg-num`)
  const _fire = (target, type, init = {}) => {
    const _event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 30, clientY: 5, ...init })
    Object.defineProperty(_event, 'pointerType', { value: init.pointerType ?? 'mouse' })
    target.dispatchEvent(_event)
    return _event
  }
  return {
    grid: _grid, host: _host, cell: _cell, fire: _fire,
    press: (key, init) => { _fire(_cell(key), 'pointerdown', init); _fire(document, 'pointerup', init) },
    corner: () => _host.querySelector('thead .cg-num.cg-th'),
    all: () => _host.querySelector('.cg-pick-all'),
    kept: () => [..._host.querySelectorAll('thead tr.cg-keep')].map((tr) => `${tr.cells[0].textContent}:${tr.dataset.key}`),
    list: () => [..._host.querySelectorAll('tbody tr.cg-row')].map((tr) => `${tr.cells[0].textContent}:${tr.dataset.key}`),
    bar: () => [..._host.querySelectorAll('.cg-pick-bar button')].map((b) => b.dataset.pick),
    tool: (name) => _host.querySelector(`.cg-pick-bar button[data-pick="${name}"]`).click(),
    menu: (key) => { _fire(key ? _cell(key) : _host.querySelector('.cg-pick-all'), 'contextmenu', { button: 2 }); return [...document.querySelectorAll('.cg-head-menu-item')].map((b) => b.textContent) },
    item: (text) => [...document.querySelectorAll('.cg-head-menu-item')].find((b) => b.textContent === text).click(),
    key: (key, init = {}) => _host.querySelector('.cg-scroll').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })),
  }
}
/** 모으거나 뺀 뒤 잠깐 누름을 받지 않는 시간 */
const rest = () => new Promise((done) => setTimeout(done, 420))

afterEach(() => {
  for (const _grid of _grids.splice(0)) _grid.destroy()
  document.body.replaceChildren()
})

test('번호 누르기: 그 행만, Ctrl은 더하고 빼기, Shift는 범위, 셀을 누르거나 Esc면 풀기', () => {
  const t = makeGrid()
  const _seen = []
  t.grid.on('rowPickChange', (e) => _seen.push(e.keys.join()))
  t.press('r2')
  assert.deepEqual(t.grid.getPickedRows(), ['r2'])
  t.press('r5', { ctrlKey: true })
  t.press('r3', { ctrlKey: true })
  assert.deepEqual(t.grid.getPickedRows(), ['r2', 'r3', 'r5']) // 화면 순서
  t.press('r5', { ctrlKey: true })
  assert.deepEqual(t.grid.getPickedRows(), ['r2', 'r3'])
  t.press('r8')
  t.press('r6', { shiftKey: true })
  assert.deepEqual(t.grid.getPickedRows(), ['r6', 'r7', 'r8'])
  assert.equal(t.host.querySelectorAll('tbody tr[data-picked]').length, 3)
  t.fire(t.host.querySelector('tr[data-key="r1"] td.cg-td'), 'pointerdown')
  assert.deepEqual(t.grid.getPickedRows(), [])
  t.press('r4')
  t.key('Escape')
  assert.deepEqual(t.grid.getPickedRows(), [])
  assert.equal(_seen[0], 'r2')
  assert.equal(_seen.at(-1), '')
  assert.deepEqual(t.grid.getSelected?.() ?? [], []) // 체크박스 선택과 따로
})

test('✓: 누를 때마다 더하고 빼기, 셀을 눌러도 풀리지 않는다', () => {
  const t = makeGrid({ defaultAppearance: { rowMark: 'check' } })
  t.press('r2', { clientX: 5 })
  assert.deepEqual(t.bar().slice(0, 2), ['keep', 'strike']) // 한 행이어도 버튼 줄
  t.press('r4') // 번호를 눌러도 더하기
  assert.deepEqual(t.grid.getPickedRows(), ['r2', 'r4'])
  t.fire(t.host.querySelector('tr[data-key="r1"] td.cg-td'), 'pointerdown')
  assert.deepEqual(t.grid.getPickedRows(), ['r2', 'r4'])
  t.press('r2', { clientX: 5 })
  t.press('r4', { clientX: 5 })
  assert.deepEqual(t.bar(), [])
})

test('손가락: 누름은 더하고 빼기, 스크롤을 막지 않는다', () => {
  const t = makeGrid()
  assert.equal(t.fire(t.cell('r1'), 'pointerdown', { pointerType: 'touch' }).defaultPrevented, false)
  assert.deepEqual(t.grid.getPickedRows(), [])
  t.fire(t.cell('r1'), 'click')
  t.fire(t.cell('r3'), 'pointerdown', { pointerType: 'touch' })
  t.fire(t.cell('r3'), 'click')
  assert.deepEqual(t.grid.getPickedRows(), ['r1', 'r3'])
})

test('모서리: 모두 고르고 풀기, 페이지로 나누면 그 페이지', () => {
  const t = makeGrid({ paging: { pageSize: 5 } })
  t.fire(t.corner(), 'pointerdown') // 머리글의 빈 곳은 아무 일도 하지 않는다
  assert.deepEqual(t.grid.getPickedRows(), [])
  t.fire(t.all(), 'pointerdown')
  assert.equal(t.grid.getPickedRows().length, 5)
  assert.ok('all' in t.corner().dataset)
  t.fire(t.all(), 'pointerdown')
  assert.equal(t.grid.getPickedRows().length, 0)
  t.press('r2')
  t.grid.setPage(2) // 화면에서 사라진 행은 빠진다
  assert.deepEqual(t.grid.getPickedRows(), [])
})

test('버튼 줄: 취소선과 색은 고른 채로 이어서, 설정에 저장', () => {
  const t = makeGrid()
  const _marks = []
  t.grid.on('markChange', (e) => _marks.push(e))
  t.press('r1')
  assert.deepEqual(t.bar(), [])
  t.press('r2', { shiftKey: true })
  assert.deepEqual(t.bar(), ['keep', 'strike', 'color:yellow', 'color:green', 'color:red', 'color:', 'clear'])
  t.tool('strike')
  t.tool('color:green')
  assert.deepEqual(t.grid.getPickedRows(), ['r1', 'r2'])
  assert.deepEqual(t.grid.getStruck(), ['r1', 'r2'])
  assert.deepEqual(t.grid.getRowColors(), { r1: 'green', r2: 'green' })
  assert.equal(t.host.querySelector('tr[data-key="r2"]').dataset.color, 'green')
  assert.deepEqual(t.grid.getSettings().marks, { strike: ['r1', 'r2'], color: { r1: 'green', r2: 'green' } })
  assert.deepEqual(_marks.at(-1), { strike: ['r1', 'r2'], color: { r1: 'green', r2: 'green' } })
  // 합친 칸은 묶음의 행 모두일 때만
  const _merged = () => t.host.querySelector('tr[data-key="r1"] td.cg-merged')
  assert.equal(_merged().dataset.color, undefined)
  assert.equal('struck' in _merged().dataset, false)
  t.grid.setRowColor(['r3'], 'green')
  t.grid.toggleStrike(['r3'], true)
  assert.equal(_merged().dataset.color, 'green')
  assert.ok('struck' in _merged().dataset)
  t.tool('color:')
  assert.deepEqual(t.grid.getRowColors(), { r3: 'green' })
  t.key('5', { ctrlKey: true, code: 'Digit5' })
  assert.deepEqual(t.grid.getStruck(), ['r3'])
  t.tool('clear')
  assert.deepEqual(t.grid.getPickedRows(), [])
})

test('설정 읽기: 모르는 색은 버리고 취소선과 색을 따로 둔다', () => {
  assert.deepEqual(normalizeSettings({ v: 1, marks: { color: { a: 'red', b: 'blue', c: 3 } } }).marks, { color: { a: 'red' } })
  assert.deepEqual(normalizeSettings({ v: 1, marks: { strike: ['a', 'a'] } }).marks, { strike: ['a'] })
})

test('모아 두기: 원래 번호 그대로 머리글 밑으로, 목록에서는 빠지고 합계와 전체 행은 그대로', async () => {
  const t = makeGrid()
  const _seen = []
  t.grid.on('rowKeepChange', (e) => _seen.push(e.keys.join()))
  const _sum = () => t.host.querySelector('tfoot').textContent
  const _before = _sum()
  t.press('r5')
  t.press('r3', { ctrlKey: true })
  t.tool('keep')
  assert.deepEqual(t.kept(), ['3:r3', '5:r5'])
  assert.deepEqual(t.list().slice(0, 4), ['1:r1', '2:r2', '4:r4', '6:r6'])
  assert.equal(_sum(), _before)
  assert.deepEqual(t.grid.getPickedRows(), []) // 모으면 풀린다
  assert.deepEqual(_seen, ['r3,r5'])
  assert.equal(t.grid.getSettings()?.marks, undefined)
  t.fire(t.cell('r7'), 'dblclick') // 바로 이은 누름은 받지 않는다
  assert.equal(t.kept().length, 2)
  await rest()
  t.fire(t.cell('r7'), 'dblclick')
  assert.deepEqual(t.kept(), ['3:r3', '5:r5', '7:r7'])
  await rest()
  t.fire(t.cell('r3'), 'dblclick')
  assert.deepEqual(t.kept(), ['5:r5', '7:r7'])
  assert.equal(t.list()[2], '3:r3')
  t.grid.setSort([{ key: 'amount', direction: 'desc' }]) // 정렬하면 새 순서의 번호
  assert.deepEqual(t.kept(), ['8:r5', '6:r7'])
  t.grid.setFilter('name', { text: '이름1' }) // 필터에 안 걸리면 –
  assert.deepEqual(t.kept(), ['–:r5', '–:r7'])
  t.grid.setKeptRows([])
  assert.deepEqual(t.kept(), [])
})

test('모아 두기: 표 높이의 절반을 넘으면 알리고 하나도 모으지 않는다', () => {
  const t = makeGrid()
  t.press('r1')
  t.press('r6', { shiftKey: true })
  t.tool('keep')
  assert.deepEqual(t.kept(), [])
  assert.match(t.host.ownerDocument.querySelector('.cg-toast').textContent, /5행까지/)
})

test('모은 행: 체크와 단추, 행 누름은 되고 셀 선택은 하지 않는다', () => {
  const _clicks = []
  const t = makeGrid({ columns: [{ key: '_c', type: 'check', title: '' }, ...COLUMNS, { key: 'go', type: 'button', title: '', buttons: [{ name: 'go', text: '가기' }] }], onRowClick: (row) => _clicks.push(row.id) })
  const _buttons = []
  t.grid.on('buttonClick', (e) => _buttons.push(e.rowKey ?? e.row.id))
  t.grid.setKeptRows(['r4'])
  const _tr = () => t.host.querySelector('tr.cg-keep')
  _tr().querySelector('input').click()
  assert.deepEqual(t.grid.getSelected().map?.((r) => r.id ?? r) ?? t.grid.getSelected(), ['r4'])
  assert.ok(_tr().classList.contains('cg-selected'))
  _tr().querySelector('button[data-cg-button]').click()
  assert.deepEqual(_buttons, ['r4'])
  t.fire(_tr().querySelectorAll('td.cg-td')[2], 'pointerdown')
  _tr().querySelectorAll('td.cg-td')[2].click()
  assert.equal(t.host.querySelector('.cg-active'), null)
  assert.deepEqual(_clicks, ['r4'])
})

test('서버가 페이지를 나누는 표: 다른 페이지로 가도 모은 행이 남는다', () => {
  const t = makeGrid({ rows: ROWS.slice(0, 4), paging: { mode: 'server', pageSize: 4, total: 12 } })
  t.grid.setKeptRows(['r2'])
  t.grid.setOptions({ rows: ROWS.slice(4, 8) })
  assert.deepEqual(t.kept(), ['–:r2'])
  assert.equal(t.list().length, 4)
})

test('지운 행은 모은 행에서도 빠지고, 행 번호를 끄면 원래 자리로', () => {
  const t = makeGrid()
  t.grid.setKeptRows(['r2', 'r3'])
  t.grid.removeRows(['r2'])
  assert.deepEqual(t.grid.getKeptRows(), ['r3'])
  t.grid.setAppearance({ rowNumbers: false })
  assert.equal(t.host.querySelector('tr.cg-keep'), null)
  assert.equal(t.host.querySelectorAll('tbody tr.cg-row').length, 11)
  assert.equal(t.host.querySelector('.cg-wrap').classList.contains('cg-pick'), false)
  t.grid.setAppearance({ rowNumbers: true })
  assert.deepEqual(t.kept(), ['2:r3'])
})

test('오른쪽 클릭 메뉴: 같은 묶음, 취소선, 개발자가 더한 항목', () => {
  const _ran = []
  const t = makeGrid({ rowMenu: (rows, keys) => [{ label: `보내기 ${keys.length}`, run: (r, k) => _ran.push([r.length, k.join()]) }] })
  let _items = t.menu('r2')
  assert.deepEqual(t.grid.getPickedRows(), ['r2']) // 고르지 않은 행이면 그 행만
  assert.deepEqual(_items, ['모아 두기', '복사', '제목 포함 복사', '같은 묶음 모두 선택', '취소선 긋기', '행 번호로 이동 (Ctrl+G)', '보내기 1'])
  assert.equal(document.querySelectorAll('.cg-head-menu-colors .cg-pick-color').length, 4)
  t.item('같은 묶음 모두 선택')
  assert.deepEqual(t.grid.getPickedRows(), ['r1', 'r2', 'r3'])
  _items = t.menu('r3')
  assert.ok(!_items.includes('같은 묶음 모두 선택'))
  t.item('보내기 3')
  assert.deepEqual(_ran, [[3, 'r1,r2,r3']])
  _items = t.menu() // 모서리: 모두 고르고, 모아 두기는 없다
  assert.equal(t.grid.getPickedRows().length, 12)
  assert.ok(!_items.includes('모아 두기'))
})

test('오른쪽 클릭 메뉴의 행 추가, 복제, 삭제는 편집 모드에서만, 되돌리기 한 번에', () => {
  const t = makeGrid({ plugins: [edit({ rowEdit: true, onSave() {} })] })
  assert.ok(!t.menu('r2').includes('행 복제'))
  editOf(t.grid).start()
  t.press('r2')
  t.press('r3', { shiftKey: true })
  t.menu('r2')
  t.item('행 복제')
  assert.equal(t.grid.getRows().length, 14)
  assert.deepEqual(t.grid.getRows().slice(3, 5).map((r) => r.name), ['이름2', '이름3'])
  assert.equal(new Set(t.grid.getRows().map((r) => r.id)).size, 14)
  t.grid.undo()
  assert.equal(t.grid.getRows().length, 12)
  t.menu('r2')
  t.item('행 삭제 (2행)')
  assert.equal(t.grid.getRows().length, 10)
})

test('복사: 고른 행을 화면 순서로', () => {
  const t = makeGrid()
  t.grid.setPickedRows(['r3', 'r1'])
  const _event = new Event('copy', { bubbles: true, cancelable: true })
  let _text = ''
  Object.defineProperty(_event, 'clipboardData', { value: { setData: (_type, text) => { _text = text } } })
  t.host.querySelector('.cg-scroll').dispatchEvent(_event)
  assert.equal(_text.trim().split(/\r?\n/).join('|'), 'G0\t이름1\t1|G0\t이름3\t3')
  assert.equal(_event.defaultPrevented, true)
})

test('끄기: rowPick, rowKeep, marks', () => {
  const _off = makeGrid({ rowPick: false })
  _off.press('r1')
  assert.deepEqual(_off.grid.getPickedRows(), [])
  const _noKeep = makeGrid({ rowKeep: false, marks: false })
  _noKeep.press('r1')
  _noKeep.press('r2', { shiftKey: true })
  assert.deepEqual(_noKeep.bar(), ['clear'])
  assert.deepEqual(_noKeep.menu('r1'), ['복사', '제목 포함 복사', '같은 묶음 모두 선택', '행 번호로 이동 (Ctrl+G)'])
})

test('여섯 자리 번호는 줄이고, 디버그에 남는다', () => {
  const t = makeGrid({ paging: { mode: 'server', pageSize: 12, total: 300000, page: 8335 }, plugins: [debug({ name: 'pick', enabled: true })] })
  assert.ok(t.cell('r1').classList.contains('cg-num-long'))
  t.press('r1')
  t.grid.setKeptRows(['r1'])
  const _log = JSON.stringify(CombGridDebug.copy ? CombGridDebug.copy('pick') : '')
  assert.match(_log, /행 번호로 1행 고름/)
  assert.match(_log, /모아 둔 행 r1/)
})
