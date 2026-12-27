// 편집 모드 시험 (jsdom): 보기 → [편집] → [저장]·[취소]. 실행: npm test
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const _names = Object.getOwnPropertyNames(_dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const _name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'Option', 'CustomEvent', 'Event', ..._names]) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }

const { CombGrid } = await import('../dist/index.js')
const { defineCombGridElement } = await import('../dist/element.js')

const _grids = []
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren() })
const ROWS = () => [{ id: 'a', name: '가', qty: 1 }, { id: 'b', name: '나', qty: 2 }, { id: 'c', name: '다', qty: 3 }]
const COLUMNS = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true, required: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function make(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _log = []
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, rows: ROWS(), columns: COLUMNS, editMode: true, onEditModeChange: (e) => _log.push(e), ...options })
  _grids.push(_grid)
  const _buttons = () => [..._host.querySelectorAll('.cg-edit-bar:not([hidden]) button')]
  return {
    host: _host, grid: _grid, log: _log,
    labels: () => _buttons().map((b) => b.textContent).join(),
    press: (name) => _buttons().find((b) => b.dataset.edit === name).click(),
    td: (row, col) => _host.querySelector(`tbody tr[data-row="${row}"] td.cg-td[data-col="${col}"]`),
    names: () => _grid.getRows().map((r) => r.name).join(),
    set: (key, col, text) => _grid.view.handlers.edit({ rowKey: key, colKey: col }, text),
    answer: (yes) => document.querySelector(yes ? '.cg-confirm .cg-sheet-apply' : '.cg-confirm .cg-sheet-cancel').click(),
  }
}
const open = (td) => td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))

test('켜지 않은 표는 지금처럼: 단추가 없고 바로 고친다', () => {
  const { host, td, labels, grid } = make({ editMode: undefined })
  assert.equal(labels(), '')
  assert.equal(host.querySelector('.cg-view-bar').hidden, true)
  assert.equal(grid.startEdit(), false)
  open(td(0, 1))
  assert.ok(host.querySelector('.cg-editor'))
})

test('보기에서는 어떤 길로도 고칠 수 없다', () => {
  const { host, grid, td, labels, set, names } = make()
  assert.equal(labels(), '편집')
  open(td(0, 1))
  assert.equal(host.querySelector('.cg-editor'), null)
  set('a', 'name', '바뀜')
  assert.equal(grid.paste?.('x') ?? null, null)
  td(0, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
  td(0, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
  assert.equal(host.querySelector('.cg-editor'), null)
  assert.equal(names(), '가,나,다')
  assert.equal(host.querySelector('th.cg-required'), null)
})

test('편집을 누르면 고칠 수 있고, 저장은 바뀐 행을 한 번에 넘긴다', async () => {
  const _saved = []
  const { host, grid, td, labels, press, set, log } = make({ onEditSave: (changes) => { _saved.push(changes) } })
  press('start')
  assert.equal(grid.isEditing(), true)
  assert.equal(labels(), '저장,취소')
  assert.ok(host.querySelector('th.cg-required'))
  open(td(0, 1))
  host.querySelector('.cg-editor').value = '가나'
  set('b', 'qty', '20')
  grid.addRow({ id: 'n1', name: '새것', qty: 9 })
  grid.removeRows(['c'])
  assert.equal(await grid.saveEdit(), true)
  assert.equal(_saved.length, 1)
  assert.deepEqual(_saved[0].modified, [{ id: 'a', name: '가나', qty: 1 }, { id: 'b', name: '나', qty: 20 }], '열린 편집창의 값도')
  assert.deepEqual(_saved[0].added.map((r) => r.id), ['n1'])
  assert.deepEqual(_saved[0].removed.map((r) => r.id), ['c'])
  assert.equal(labels(), '편집')
  assert.deepEqual(log.map((e) => [e.editing, e.reason]), [[true, 'start'], [false, 'save']])
  assert.equal(log[1].changes, _saved[0])
  assert.deepEqual(grid.getChanges(), { added: [], modified: [], removed: [] })
  assert.equal(grid.undo(), false, '저장한 것은 되돌리기로 풀리지 않는다')
})

test('바뀐 것이 없으면 저장을 부르지 않고 보기로', async () => {
  let _calls = 0
  const { grid, press } = make({ onEditSave: () => { _calls++ } })
  press('start')
  assert.equal(await grid.saveEdit(), true)
  assert.equal(_calls, 0)
  assert.equal(grid.isEditing(), false)
})

test('저장하는 동안 고칠 수 없고 두 번 눌러도 한 번만', async () => {
  let _finish, _calls = 0
  const { host, grid, td, press, set, labels, names } = make({ onEditSave: () => { _calls++; return new Promise((resolve) => { _finish = resolve }) } })
  press('start')
  set('a', 'name', '하나')
  press('save')
  assert.equal(labels(), '저장 중…,취소')
  press('save')
  press('cancel')
  assert.equal(await grid.saveEdit(), false)
  assert.equal(grid.cancelEdit(), false)
  open(td(1, 1))
  assert.equal(host.querySelector('.cg-editor'), null)
  assert.equal(_calls, 1)
  _finish()
  await wait()
  assert.equal(labels(), '편집')
  assert.equal(names(), '하나,나,다')
})

test('저장하지 못하면 고친 것을 둔 채 편집을 잇는다: false, 오류 목록, 던진 오류', async () => {
  const _answers = [() => false, () => [{ rowKey: 'a', colKey: 'name', message: '이미 있는 이름' }], () => { throw new Error('끊김') }, () => Promise.reject(new Error('끊김'))]
  const { host, grid, press, set, names, labels } = make({ onEditSave: () => _answers.shift()() })
  press('start')
  set('a', 'name', '하나')
  assert.equal(await grid.saveEdit(), false)
  assert.equal(await grid.saveEdit(), false)
  assert.deepEqual(grid.getErrors(), [{ rowKey: 'a', colKey: 'name', message: '이미 있는 이름' }])
  await assert.rejects(grid.saveEdit(), /끊김/)
  const _error = console.error, _seen = []
  console.error = (e) => _seen.push(e.message)
  press('save')
  await wait()
  console.error = _error
  assert.deepEqual(_seen, ['끊김'])
  assert.match(host.querySelector('.cg-toast').textContent, /저장하지 못했습니다/)
  assert.equal(grid.isEditing(), true)
  assert.equal(labels(), '저장,취소')
  assert.equal(names(), '하나,나,다')
  assert.equal(grid.getChanges().modified.length, 1)
})

test('바뀐 행의 틀린 칸만 저장을 막는다', async () => {
  let _calls = 0
  const { grid, press, set } = make({ rows: [...ROWS(), { id: 'old', name: '', qty: 7 }], onEditSave: () => { _calls++ } })
  press('start')
  set('a', 'name', '')
  assert.equal(await grid.saveEdit(), false)
  assert.equal(_calls, 0)
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'a', colKey: 'name' })
  set('a', 'name', '고침')
  assert.equal(await grid.saveEdit(), true, '손대지 않은 옛 행의 빈 이름은 막지 않는다')
  assert.equal(_calls, 1)
})

test('취소: 바뀐 행이 있으면 묻고, 시작할 때로 돌아간다', async () => {
  const _reasons = []
  const { grid, press, set, names, labels, answer, log } = make({ onRowsChange: (rows, reason) => _reasons.push(reason) })
  press('start')
  set('a', 'name', '하나')
  grid.addRow({ id: 'n1', name: '새것', qty: 9 })
  grid.removeRows(['b'])
  press('cancel')
  assert.match(document.querySelector('.cg-confirm-text').textContent, /바뀐 행 3개/)
  answer(false)
  await wait()
  assert.equal(grid.isEditing(), true)
  assert.equal(names(), '하나,다,새것')
  press('cancel')
  answer(true)
  await wait()
  assert.equal(names(), '가,나,다')
  assert.equal(labels(), '편집')
  assert.equal(_reasons.at(-1), 'cancel')
  assert.equal(log.at(-1).reason, 'cancel')
  assert.deepEqual(grid.getChanges(), { added: [], modified: [], removed: [] })
  assert.equal(grid.undo(), false)
  press('start')
  press('cancel')
  await wait()
  assert.equal(document.querySelector('.cg-confirm'), null, '바뀐 것이 없으면 묻지 않는다')
  assert.equal(grid.isEditing(), false)
})

test('취소: 되돌리기 한도를 넘게 고쳐도, 키를 고쳐도 처음으로', () => {
  const _columns = [{ key: 'id', title: '번호', editable: true }, ...COLUMNS.slice(1)]
  const { grid, press, set, names } = make({ columns: _columns, defaultSelected: ['a'], selection: 'multi' })
  grid.toggleStrike(['a'], true)
  press('start')
  set('a', 'id', 'x')
  set('x', 'id', 'y')
  for (let i = 0; i < 130; i++) set('b', 'qty', String(i + 100))
  // 하나 더하고 하나 지워 행 수가 같아도 다른 행끼리 짝짓지 않는다
  grid.addRow({ id: 'n1', name: '새것', qty: 9 })
  grid.removeRows(['c'])
  assert.deepEqual(grid.getStruck(), ['y'])
  assert.equal(grid.cancelEdit(), true)
  assert.equal(names(), '가,나,다')
  assert.deepEqual(grid.getRows(), ROWS())
  assert.deepEqual(grid.getStruck(), ['a'])
})

test('편집 중 되돌리기는 시작한 때까지만', () => {
  const { grid, press, set, names } = make()
  grid.addRow({ id: 'n0', name: '먼저', qty: 0 })
  press('start')
  set('a', 'name', '하나')
  assert.equal(grid.undo(), true)
  assert.equal(grid.undo(), false)
  assert.equal(names(), '가,나,다,먼저')
  grid.cancelEdit()
  assert.equal(names(), '가,나,다,먼저', '편집 전에 더한 행은 취소로 없어지지 않는다')
})

test('채우지 않은 새 줄은 저장하지 않고 보기에 남기지도 않는다', async () => {
  const _saved = []
  const { grid, press, set, names } = make({ onEditSave: (c) => { _saved.push(c) } })
  press('start')
  grid.addRow({ id: 'n1' })
  set('a', 'name', '하나')
  assert.equal(await grid.saveEdit(), true)
  assert.equal(_saved[0].added.length, 0)
  assert.equal(names(), '하나,나,다')
})

test('편집 중에 새로 불러오면 그 행이 취소의 기준이 된다', () => {
  const { grid, press, set, names } = make()
  press('start')
  set('a', 'name', '하나')
  grid.setRows([{ id: 'z', name: '새로', qty: 1 }], { reset: true })
  assert.equal(grid.isEditing(), true)
  set('z', 'name', '고침')
  grid.cancelEdit()
  assert.equal(names(), '새로')
})

test('호스트가 행을 쥐고 있어도(React) 저장과 취소가 된다', async () => {
  let _rows = ROWS()
  const { grid, press, set, names } = make({
    rows: _rows,
    onRowsChange: (next) => { _rows = next.map((r) => ({ ...r })); queueMicrotask(() => grid.setOptions({ rows: _rows })) },
    onEditSave: async (c) => { await wait(); assert.equal(c.modified.length, 1) },
  })
  press('start')
  set('a', 'name', '하나')
  await wait()
  assert.equal(await grid.saveEdit(), true)
  press('start')
  set('b', 'name', '둘')
  await wait()
  grid.cancelEdit()
  await wait()
  assert.equal(names(), '하나,나,다')
  assert.deepEqual(_rows.map((r) => r.name), ['하나', '나', '다'])
})

test('포커스: 단추를 누르면 바뀐 단추로', () => {
  const { host, press } = make()
  host.querySelector('.cg-edit-start').focus()
  press('start')
  assert.equal(document.activeElement.dataset.edit, 'save')
})

test('읽기 전용이거나 고칠 컬럼이 없으면 단추가 없고, 툴바를 숨겨도 단추는 보인다', () => {
  assert.equal(make({ readOnly: true }).labels(), '')
  assert.equal(make({ columns: [{ key: 'name', title: '이름' }] }).labels(), '')
  const { host, labels, grid } = make({ toolbar: true, defaultAppearance: { toolbarStyle: 'none' } })
  assert.equal(labels(), '편집')
  assert.equal(host.querySelector('.cg-view-bar').hidden, false)
  assert.ok(host.querySelector('.cg-tools-bar'))
  grid.setOptions({ locale: 'en' })
  assert.equal(labels(), 'Edit')
})

test('편집 모드를 끄면 바로 고치는 표로, 저장을 기다리다 없애도 오류가 없다', async () => {
  let _finish
  const { grid, press, set } = make({ onEditSave: () => new Promise((resolve) => { _finish = resolve }) })
  press('start')
  set('a', 'name', '하나')
  const _saving = grid.saveEdit()
  grid.destroy()
  _finish()
  assert.equal(await _saving, false)
  const _other = make()
  _other.press('start')
  _other.grid.setOptions({ editMode: false })
  assert.equal(_other.grid.isEditing(), false)
  assert.equal(_other.labels(), '')
})

test('<comb-grid edit-mode>: 속성과 이벤트', () => {
  defineCombGridElement()
  const _element = document.createElement('comb-grid')
  _element.setAttribute('row-key', 'id')
  _element.setAttribute('edit-mode', '')
  _element.columns = COLUMNS
  _element.rows = ROWS()
  const _seen = []
  _element.addEventListener('editmodechange', (e) => _seen.push(e.detail.reason))
  document.body.append(_element)
  _element.querySelector('.cg-edit-start').click()
  assert.deepEqual(_seen, ['start'])
})
