// 따로 불러오는 편집 모드 시험 (jsdom): [편집 모드] 켜기 → 고치기 → [저장]·[취소] → 끄기. 실행: npm test
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' })
const _names = Object.getOwnPropertyNames(_dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const _name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'Option', 'CustomEvent', 'Event', ..._names]) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
document.hasFocus = () => true
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }

const { CombGrid } = await import('../dist/index.js')
const { edit, editOf } = await import('../dist/edit/index.js')

const _grids = []
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren() })
const ROWS = () => [{ id: 'a', name: '가', qty: 1 }, { id: 'b', name: '나', qty: 2 }, { id: 'c', name: '다', qty: 3 }]
const COLUMNS = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true, required: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
const NONE = { added: [], modified: [], removed: [] }
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

/** options = 그리드 옵션, editOptions = edit()에 주는 것 (null이면 플러그인을 넣지 않는다) */
function make(options = {}, editOptions = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _log = []
  const _plugins = editOptions ? [edit({ onSave: () => {}, onModeChange: (on) => _log.push(on), ...editOptions })] : []
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, rows: ROWS(), columns: COLUMNS, plugins: _plugins, ...options })
  _grids.push(_grid)
  const _in = (box) => [..._host.querySelectorAll(`${box}:not([hidden]) button[data-edit]:not([hidden])`)]
  const _buttons = () => [..._in('.cg-edit-bar'), ..._in('.cg-edit-panel')]
  const _button = (name) => _buttons().find((b) => b.dataset.edit === name)
  return {
    host: _host, grid: _grid, log: _log, mode: editOf(_grid), button: _button,
    labels: () => _buttons().map((b) => b.textContent).join(),
    press: (name) => _button(name).click(),
    isOff: (name) => _button(name).getAttribute('aria-disabled') === 'true',
    td: (row, col) => _host.querySelector(`tbody tr[data-row="${row}"] td.cg-td[data-col="${col}"]`),
    names: () => _grid.getRows().map((r) => r.name).join(),
    set: (key, col, text) => _grid.setCellText({ rowKey: key, colKey: col }, text),
    answer: (label) => [...document.querySelectorAll('.cg-confirm button')].find((b) => b.textContent === label).click(),
    asked: () => document.querySelector('.cg-confirm-text')?.textContent ?? null,
    editor: () => _host.querySelector('.cg-editor'),
    line: () => _host.querySelector('.cg-edit-line'),
    lineInput: () => _host.querySelector('.cg-edit-line-input'),
    lineName: () => _host.querySelector('.cg-edit-line-name').textContent,
  }
}
/** 마우스로 한 번 누르기 */
const click = (target, init = {}) => {
  const _init = { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5, ...init }
  target.dispatchEvent(new MouseEvent('pointerdown', _init))
  target.dispatchEvent(new MouseEvent('mousedown', _init))
  document.dispatchEvent(new MouseEvent('pointerup', _init))
  target.dispatchEvent(new MouseEvent('mouseup', _init))
  target.dispatchEvent(new MouseEvent('click', { detail: 1, ..._init }))
}
const twice = (target) => target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
const key = (target, name, init = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
const typed = (target, value) => { target.value = value; target.dispatchEvent(new Event('input', { bubbles: true })) }

test('플러그인을 넣지 않은 표: 단추가 없고 본체의 칸 편집 그대로', () => {
  const { host, td, mode, editor } = make({}, null)
  assert.equal(mode, null)
  assert.equal(host.querySelector('.cg-edit-bar'), null)
  assert.equal(host.querySelector('.cg-edit-line'), null)
  click(td(0, 1))
  click(td(0, 1))
  assert.equal(editor(), null, '고른 칸을 다시 눌러도 편집이 열리지 않는다')
  twice(td(0, 1))
  assert.ok(editor())
})

test('꺼져 있으면 어떤 길로도 고칠 수 없다', () => {
  const { host, td, labels, set, names, editor, line } = make()
  assert.equal(labels(), '편집 모드')
  assert.equal(line().hidden, true)
  twice(td(0, 1))
  set('a', 'name', '바뀜')
  key(td(0, 1), 'Delete')
  key(td(0, 1), 'x')
  assert.equal(editor(), null)
  assert.equal(names(), '가,나,다')
  assert.equal(host.querySelector('th.cg-required'), null)
})

test('켜면 한 번 눌러 고치고, 글자가 모두 선택된다. 행 번호가 보인다', () => {
  let _clicks = 0
  const { host, td, press, editor, labels, button, log, line } = make({ onRowClick: () => { _clicks++ } })
  press('mode')
  assert.deepEqual(log, [true])
  assert.equal(labels(), '편집 모드,저장,취소')
  assert.equal(button('mode').getAttribute('aria-pressed'), 'true')
  assert.ok(host.querySelector('td.cg-num'))
  assert.equal(line().hidden, false)
  click(td(0, 1))
  assert.equal(editor().value, '가')
  assert.deepEqual([editor().selectionStart, editor().selectionEnd], [0, 1])
  assert.equal(_clicks, 0, '고치려고 누른 것은 행 누름으로 알리지 않는다')
  key(editor(), 'Escape')
  click(td(0, 0))
  assert.equal(editor(), null, '고칠 수 없는 칸은 고르기만')
})

test('저장: 바뀐 것을 전 값, 후 값과 함께 한 번에 넘기고 켜진 채로 둔다', async () => {
  const _saved = []
  const { grid, mode, press, set, td, editor, labels, isOff, log } = make({}, { onSave: (c) => { _saved.push(c) } })
  press('mode')
  assert.equal(isOff('save'), true)
  click(td(0, 1))
  editor().value = '가나'
  set('b', 'qty', '20')
  grid.addRow({ id: 'n1', name: '새것', qty: 9 })
  grid.removeRows(['c'])
  assert.equal(isOff('save'), false)
  assert.equal(await mode.save(), true)
  assert.equal(_saved.length, 1)
  assert.deepEqual(_saved[0].modified.map((m) => [m.rowKey, m.cells]), [
    ['a', [{ key: 'name', oldValue: '가', value: '가나' }]],
    ['b', [{ key: 'qty', oldValue: 2, value: 20 }]],
  ], '열린 편집창의 값도')
  assert.deepEqual(_saved[0].added.map((r) => r.rowKey), ['n1'])
  assert.deepEqual(_saved[0].removed.map((r) => r.row.name), ['다'])
  assert.equal('columns' in _saved[0], false)
  assert.equal(labels(), '편집 모드,저장,취소')
  assert.equal(isOff('save'), true)
  assert.equal(isOff('cancel'), true)
  assert.deepEqual(grid.getChangeList(), NONE)
  assert.equal(grid.undo(), false, '저장한 것은 되돌리기로 풀리지 않는다')
  assert.equal(await mode.save(), true)
  assert.equal(_saved.length, 1, '바뀐 것이 없으면 부르지 않는다')
  press('mode')
  await wait()
  assert.equal(mode.isOn(), false)
  assert.deepEqual(log, [true, false])
})

test('지운 행도 저장까지 모은다: onRowsRemove를 부르지 않는다', async () => {
  let _calls = 0
  const _saved = []
  const { grid, mode } = make({ onRowsRemove: () => { _calls++ } }, { onSave: (c) => { _saved.push(c) } })
  mode.start()
  grid.removeRows(['a'])
  assert.equal(_calls, 0)
  await mode.save()
  assert.deepEqual(_saved[0].removed.map((r) => r.rowKey), ['a'])
})

test('자리: 켜고 끄는 버튼은 툴바의 아이콘 버튼, 나머지와 긴 입력창은 툴바 위의 한 줄', () => {
  const { host, mode, button, line } = make({ toolbar: ['settings'] })
  const _panel = host.querySelector('.cg-edit-panel')
  assert.equal(_panel.hidden, true)
  assert.equal(button('mode').closest('.cg-view-bar') !== null, true)
  assert.ok(button('mode').classList.contains('cg-tool'))
  mode.start()
  assert.equal(_panel.hidden, false)
  for (const _el of [button('save'), button('cancel'), line()]) assert.equal(_el.closest('.cg-edit-panel'), _panel)
  assert.ok(_panel.compareDocumentPosition(host.querySelector('.cg-view-bar')) & Node.DOCUMENT_POSITION_FOLLOWING, '툴바보다 위')
  assert.equal(host.querySelector('.cg-view-bar').nextElementSibling.className.includes('cg-edit'), false, '툴바와 표 사이에는 없다')
})

test('고른 행만 고칠 수 있는 칸을 보인다. 고칠 수 없는 셀이면 긴 입력창에 자물쇠', () => {
  const _columns = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: (row) => row.id !== 'b' }, { key: 'state', title: '상태', editable: true, editor: 'select', options: ['가', '나'] }]
  const { host, grid, mode, line } = make({ columns: _columns })
  const _rows = () => [...host.querySelectorAll('tr.cg-edit-row')].map((tr) => tr.dataset.key).join()
  const _isLocked = () => line().classList.contains('cg-edit-line-locked')
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  assert.equal(_rows(), '', '꺼져 있으면 없다')
  mode.start()
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  assert.equal(_rows(), 'a')
  assert.equal(_isLocked(), false)
  grid.focusCell({ rowKey: 'a', colKey: 'id' })
  assert.equal(_isLocked(), true)
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  assert.equal(_rows(), 'b')
  assert.equal(_isLocked(), true, '행에 따라 막은 셀')
  assert.equal(host.querySelectorAll('tr.cg-edit-row .cg-editable').length, 1)
  grid.focusCell({ rowKey: 'b', colKey: 'state' })
  assert.equal(_isLocked(), false, '목록은 셀에서 고를 수 있다')
  grid.render()
  assert.equal(_rows(), 'b', '다시 그려도')
  mode.stop()
  assert.equal(_rows(), '')
})

test('필수 별은 이름 앞에, 켜져 있을 때만', () => {
  const { host, mode } = make()
  const _head = () => host.querySelector('th.cg-required')
  assert.equal(_head(), null)
  mode.start()
  assert.ok(_head().textContent.startsWith('이름'), '글자에는 섞이지 않는다')
  assert.equal(_head().firstElementChild.className, 'cg-required-mark')
  assert.equal(_head().firstChild, _head().firstElementChild)
})

test('행의 삭제 버튼은 켜져 있을 때만 지운다. 개발자가 만든 동작은 막지 않는다', async () => {
  const _columns = [...COLUMNS, { key: 'remove', title: '삭제', type: 'button', buttons: [{ name: 'remove', text: '삭제' }] }]
  const { host, mode, names } = make({ columns: _columns })
  const _press = (el) => el.querySelector('tr[data-key="b"] [data-cg-button="remove"]').click()
  _press(host)
  await wait()
  assert.equal(names(), '가,나,다')
  assert.ok(host.querySelector('.cg-remove-off'))
  mode.start()
  assert.equal(host.querySelector('.cg-remove-off'), null)
  _press(host)
  await wait()
  assert.equal(names(), '가,다')
  let _calls = 0
  const _own = make({ columns: _columns, actions: { remove: () => { _calls++ } } })
  _press(_own.host)
  await wait()
  assert.equal(_calls, 1)
})

test('저장하는 동안 고칠 수 없고 두 번 눌러도 한 번만', async () => {
  let _finish, _calls = 0
  const { td, press, set, labels, names, mode, editor } = make({}, { onSave: () => { _calls++; return new Promise((resolve) => { _finish = resolve }) } })
  press('mode')
  set('a', 'name', '하나')
  press('save')
  assert.equal(labels(), '편집 모드,저장 중…,취소')
  press('save')
  press('cancel')
  press('mode')
  assert.equal(await mode.save(), false)
  assert.equal(mode.cancel(), false)
  assert.equal(mode.stop(), false)
  click(td(1, 1))
  assert.equal(editor(), null)
  assert.equal(_calls, 1)
  _finish()
  await wait()
  assert.equal(labels(), '편집 모드,저장,취소')
  assert.equal(names(), '하나,나,다')
})

test('저장하지 못하면 고친 것을 둔 채 이어 간다: false, 오류 목록, 던진 오류', async () => {
  const _answers = [() => false, () => [{ rowKey: 'a', colKey: 'name', message: '이미 있는 이름' }], () => { throw new Error('끊김') }, () => Promise.reject(new Error('끊김'))]
  const { host, grid, mode, press, set, names, isOff } = make({}, { onSave: () => _answers.shift()() })
  press('mode')
  set('a', 'name', '하나')
  assert.equal(await mode.save(), false)
  assert.equal(await mode.save(), false)
  assert.deepEqual(grid.getErrors(), [{ rowKey: 'a', colKey: 'name', message: '이미 있는 이름' }])
  await assert.rejects(mode.save(), /끊김/)
  const _error = console.error, _seen = []
  console.error = (e) => _seen.push(e.message)
  press('save')
  await wait()
  console.error = _error
  assert.deepEqual(_seen, ['끊김'])
  assert.match(host.querySelector('.cg-toast').textContent, /저장하지 못했습니다/)
  assert.equal(mode.isOn(), true)
  assert.equal(isOff('save'), false)
  assert.equal(names(), '하나,나,다')
  assert.equal(grid.getChanges().modified.length, 1)
})

test('바뀐 행의 틀린 칸만 저장을 막는다', async () => {
  let _calls = 0
  const { grid, mode, set } = make({ rows: [...ROWS(), { id: 'old', name: '', qty: 7 }] }, { onSave: () => { _calls++ } })
  mode.start()
  set('a', 'name', '')
  assert.equal(await mode.save(), false)
  assert.equal(_calls, 0)
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'a', colKey: 'name' })
  set('a', 'name', '고침')
  assert.equal(await mode.save(), true, '손대지 않은 옛 행의 빈 이름은 막지 않는다')
  assert.equal(_calls, 1)
})

test('취소: 묻고 켰을 때로 돌아가며, 켜진 채로 둔다', async () => {
  const _reasons = []
  const { grid, mode, press, set, names, answer, asked, isOff } = make({ onRowsChange: (rows, reason) => _reasons.push(reason) })
  press('mode')
  set('a', 'name', '하나')
  grid.addRow({ id: 'n1', name: '새것', qty: 9 })
  grid.removeRows(['b'])
  press('cancel')
  assert.match(asked(), /바뀐 행 3개/)
  answer('계속 편집')
  await wait()
  assert.equal(names(), '하나,다,새것')
  press('cancel')
  answer('버리기')
  await wait()
  assert.equal(names(), '가,나,다')
  assert.equal(mode.isOn(), true)
  assert.equal(_reasons.at(-1), 'cancel')
  assert.equal(isOff('cancel'), true)
  assert.deepEqual(grid.getChanges(), NONE)
  assert.equal(grid.undo(), false)
})

test('끄기: 바뀐 것이 있으면 저장, 버리기, 계속 편집을 묻는다', async () => {
  let _calls = 0, _answer = true
  const { mode, press, set, names, answer, asked } = make({}, { onSave: () => { _calls++; return _answer } })
  press('mode')
  set('a', 'name', '하나')
  assert.equal(mode.stop(), false, '코드로 끌 때는 묻지 않고 거절')
  press('mode')
  assert.match(asked(), /1개/)
  answer('계속 편집')
  await wait()
  assert.equal(mode.isOn(), true)
  _answer = false
  press('mode')
  answer('저장')
  await wait()
  assert.equal(mode.isOn(), true, '저장하지 못했으면 끄지 않는다')
  _answer = true
  press('mode')
  answer('저장')
  await wait()
  assert.equal(mode.isOn(), false)
  assert.equal(_calls, 2)
  assert.equal(names(), '하나,나,다')
  press('mode')
  set('b', 'name', '둘')
  press('mode')
  answer('버리기')
  await wait()
  assert.equal(mode.isOn(), false)
  assert.equal(names(), '하나,나,다')
  press('mode')
  press('mode')
  await wait()
  assert.equal(asked(), null, '바뀐 것이 없으면 묻지 않는다')
  assert.equal(mode.isOn(), false)
})

test('켜기 전에 코드로 더해 둔 행: 저장에 들어가고, 버려도 남으며 끌 수 있다', async () => {
  const _saved = []
  const { grid, mode, press, names, answer } = make({}, { onSave: (c) => { _saved.push(c) } })
  grid.addRow({ id: 'n0', name: '먼저', qty: 0 })
  press('mode')
  press('mode')
  answer('버리기')
  await wait()
  assert.equal(mode.isOn(), false)
  assert.equal(names(), '가,나,다,먼저')
  press('mode')
  assert.equal(await mode.save(), true)
  assert.deepEqual(_saved[0].added.map((r) => r.rowKey), ['n0'])
})

test('꺼진 동안 호스트가 새로 넘긴 행은 바뀐 것으로 잡히지 않는다', () => {
  const { grid, mode } = make()
  grid.setOptions({ rows: [{ id: 'a', name: '서버에서 바뀜', qty: 1 }, { id: 'z', name: '새 글', qty: 5 }] })
  mode.start()
  assert.equal(mode.hasChanges(), false)
  assert.deepEqual(grid.getChangeList(), NONE)
})

test('취소: 되돌리기 한도를 넘게 고쳐도, 키를 고쳐도 처음으로', () => {
  const _columns = [{ key: 'id', title: '번호', editable: true }, ...COLUMNS.slice(1)]
  const { grid, mode, set, names } = make({ columns: _columns, defaultSelected: ['a'], selection: 'multi' })
  grid.toggleStrike(['a'], true)
  mode.start()
  set('a', 'id', 'x')
  set('x', 'id', 'y')
  for (let i = 0; i < 130; i++) set('b', 'qty', String(i + 100))
  // 하나 더하고 하나 지워 행 수가 같아도 다른 행끼리 짝짓지 않는다
  grid.addRow({ id: 'n1', name: '새것', qty: 9 })
  grid.removeRows(['c'])
  assert.deepEqual(grid.getStruck(), ['y'])
  assert.equal(mode.cancel(), true)
  assert.equal(names(), '가,나,다')
  assert.deepEqual(grid.getRows(), ROWS())
  assert.deepEqual(grid.getStruck(), ['a'])
})

test('되돌리기는 켠 때까지만', () => {
  const { grid, mode, set, names } = make()
  grid.addRow({ id: 'n0', name: '먼저', qty: 0 })
  mode.start()
  set('a', 'name', '하나')
  assert.equal(grid.undo(), true)
  assert.equal(grid.undo(), false)
  assert.equal(names(), '가,나,다,먼저')
})

test('채우지 않은 새 줄은 저장하지 않고 남기지도 않는다', async () => {
  const _saved = []
  const { grid, mode, set, names, isOff } = make({}, { onSave: (c) => { _saved.push(c) } })
  mode.start()
  grid.addRow({ id: 'n1' })
  assert.equal(isOff('save'), true)
  assert.equal(isOff('cancel'), false)
  set('a', 'name', '하나')
  assert.equal(await mode.save(), true)
  assert.equal(_saved[0].added.length, 0)
  assert.equal(names(), '하나,나,다')
  grid.addRow({ id: 'n2' })
  assert.equal(mode.stop(), true)
  assert.equal(names(), '하나,나,다')
})

test('켜진 동안 새로 불러오면 그 행이 취소의 기준이 된다', () => {
  const { grid, mode, set, names } = make()
  mode.start()
  set('a', 'name', '하나')
  grid.setRows([{ id: 'z', name: '새로', qty: 1 }], { reset: true })
  assert.equal(mode.isOn(), true)
  set('z', 'name', '고침')
  mode.cancel()
  assert.equal(names(), '새로')
})

test('호스트가 행을 쥐고 있어도(React) 저장과 취소가 된다', async () => {
  let _rows = ROWS()
  const { grid, mode, set, names, isOff } = make({
    rows: _rows,
    onRowsChange: (next) => { _rows = next.map((r) => ({ ...r })); queueMicrotask(() => grid.setOptions({ rows: _rows })) },
  }, { onSave: async (c) => { await wait(); assert.equal(c.modified.length, 1) } })
  mode.start()
  set('a', 'name', '하나')
  await wait()
  assert.equal(await mode.save(), true)
  set('b', 'name', '둘')
  await wait()
  mode.cancel()
  await wait()
  assert.equal(names(), '하나,나,다')
  assert.equal(isOff('cancel'), true)
  assert.deepEqual(_rows.map((r) => r.name), ['하나', '나', '다'])
})

test('읽기 전용이거나 고칠 것이 없으면 단추가 없고, 툴바를 숨겨도 단추는 보인다', () => {
  assert.equal(make({ readOnly: true }).labels(), '')
  assert.equal(make({ readOnly: true }).mode.start(), false)
  assert.equal(make({ columns: [{ key: 'name', title: '이름' }] }).labels(), '')
  assert.equal(make({ columns: [{ key: 'name', title: '이름' }] }, { rowEdit: true }).labels(), '편집 모드')
  const { host, labels, grid } = make({ toolbar: true, defaultAppearance: { toolbarStyle: 'none' } })
  assert.equal(labels(), '편집 모드')
  assert.equal(host.querySelector('.cg-view-bar').hidden, false)
  grid.setOptions({ locale: 'en' })
  assert.equal(labels(), 'Edit mode')
  assert.equal(make({}, { texts: { mode: '고치기' } }).labels(), '고치기')
})

test('저장을 기다리다 없애도 오류가 없다', async () => {
  let _finish
  const { grid, mode, set } = make({}, { onSave: () => new Promise((resolve) => { _finish = resolve }) })
  mode.start()
  set('a', 'name', '하나')
  const _saving = mode.save()
  grid.destroy()
  _finish()
  assert.equal(await _saving, false)
  assert.equal(editOf(grid), null)
})

test('같은 이름의 새 플러그인을 넘기면 새 콜백을 쓴다', async () => {
  const _seen = []
  const { grid, mode, set } = make({}, { onSave: () => { _seen.push('옛것') } })
  mode.start()
  grid.setOptions({ plugins: [edit({ rowEdit: true, onSave: () => { _seen.push('새것') } })] })
  assert.equal(mode.isOn(), true)
  set('a', 'name', '하나')
  await mode.save()
  assert.deepEqual(_seen, ['새것'])
})

// ---------------------------------------------------------------- 행 추가와 행 번호 메뉴

test('[행 추가]: 지금 칸의 행 아래, 없으면 맨 끝. 새 행의 첫 고칠 칸으로', () => {
  const { grid, mode, press, names, labels } = make({}, { rowEdit: true })
  assert.equal(labels(), '편집 모드')
  mode.start()
  assert.equal(labels(), '편집 모드,행 추가,저장,취소')
  press('addRow')
  assert.equal(names(), '가,나,다,')
  assert.deepEqual(grid.getActiveCell(), { rowKey: grid.getRows().at(-1).id, colKey: 'name' })
  grid.focusCell({ rowKey: 'a', colKey: 'qty' })
  press('addRow')
  assert.equal(names(), '가,,나,다,')
  assert.equal(grid.undo(), true)
  assert.equal(names(), '가,나,다,')
})

test('[행 추가]: 필터에 가려진 새 행은 알린다', () => {
  const { host, grid, mode, press } = make({ filterMode: 'local', columns: COLUMNS.map((c) => ({ ...c, filter: true })) }, { rowEdit: true })
  grid.setFilters({ name: { text: '나' } })
  mode.start()
  press('addRow')
  assert.equal(grid.getRows().length, 4)
  assert.match(host.querySelector('.cg-toast').textContent, /보이지 않습니다/)
})

test('행 번호 메뉴의 추가, 복제, 삭제는 켠 동안만', () => {
  const { host, grid, mode, names } = make({ rowNumbers: true }, { rowEdit: true })
  const _menu = () => {
    host.querySelector('tr[data-key="b"] > td.cg-num').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 30, clientY: 5 }))
    return [...document.querySelectorAll('.cg-head-menu-item')]
  }
  assert.ok(!_menu().some((b) => /행 (추가|복제|삭제)/.test(b.textContent)))
  mode.start()
  _menu().find((b) => b.textContent === '행 복제').click()
  assert.equal(names(), '가,나,나,다')
  assert.equal(new Set(grid.getRows().map((r) => r.id)).size, 4)
  grid.undo()
  _menu().find((b) => b.textContent === '아래에 행 추가').click()
  assert.equal(names(), '가,나,,다')
  grid.undo()
  _menu().find((b) => b.textContent === '위에 행 추가').click()
  assert.equal(names(), '가,,나,다')
  assert.equal(grid.getActiveCell().rowKey, grid.getRows()[1].id, '새 행의 첫 고칠 칸으로')
  grid.undo()
  _menu().find((b) => b.textContent === '행 삭제 (1행)').click()
  assert.equal(names(), '가,다')
})

// ---------------------------------------------------------------- 긴 입력창

test('긴 입력창: 고른 셀의 이름과 값을 보이고, 셀에서 치는 것도 바로 비친다', () => {
  const { grid, mode, td, lineInput, lineName, editor } = make()
  mode.start()
  assert.equal(lineName(), '')
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  assert.equal(lineName(), '2행 · 이름')
  assert.equal(lineInput().value, '나')
  assert.equal(lineInput().readOnly, false)
  grid.focusCell({ rowKey: 'b', colKey: 'id' })
  assert.equal(lineInput().value, 'b')
  assert.equal(lineInput().readOnly, true, '못 고치는 셀은 보기만')
  click(td(0, 1))
  typed(editor(), '가나다')
  assert.equal(lineInput().value, '가나다')
  key(editor(), 'Escape')
  assert.equal(lineInput().value, '가')
})

test('긴 입력창: 치는 동안 셀에 보이고 Enter로 확정해 아래로, Esc는 그대로', () => {
  const { host, grid, mode, names, lineInput, lineName } = make()
  mode.start()
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  lineInput().focus()
  typed(lineInput(), '길게 쓴 글')
  assert.equal(host.querySelector('tr[data-key="a"] .cg-edit-preview').textContent, '길게 쓴 글')
  assert.equal(names(), '가,나,다')
  key(lineInput(), 'Enter', { isComposing: true })
  assert.equal(names(), '가,나,다', '한글을 짓는 중의 Enter는 확정이 아니다')
  key(lineInput(), 'Enter')
  assert.equal(names(), '길게 쓴 글,나,다')
  assert.equal(host.querySelector('.cg-edit-preview'), null)
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'b', colKey: 'name' })
  assert.equal(lineName(), '2행 · 이름')
  lineInput().focus()
  typed(lineInput(), '버릴 글')
  key(lineInput(), 'Escape')
  assert.equal(names(), '길게 쓴 글,나,다')
  assert.equal(lineInput().value, '나')
  lineInput().focus()
  typed(lineInput(), '둘')
  key(lineInput(), 'Tab')
  assert.equal(names(), '길게 쓴 글,둘,다')
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'b', colKey: 'qty' })
})

test('긴 입력창: Alt+Enter로 줄을 바꾸면 늘어나고, 다른 곳을 누르면 확정', () => {
  const { host, grid, mode, lineInput } = make()
  mode.start()
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  lineInput().focus()
  lineInput().setSelectionRange(1, 1)
  key(lineInput(), 'Enter', { altKey: true })
  assert.equal(lineInput().value, '가\n')
  assert.ok(lineInput().rows > 1)
  assert.equal(host.querySelector('.cg-edit-line-toggle').getAttribute('aria-expanded'), 'true')
  typed(lineInput(), '가\n둘째 줄')
  lineInput().blur()
  assert.equal(grid.getRows()[0].name, '가\n둘째 줄')
  grid.focusCell({ rowKey: 'a', colKey: 'qty' })
  lineInput().focus()
  key(lineInput(), 'Enter', { altKey: true })
  assert.equal(lineInput().value, '1', '숫자 칸은 줄을 바꾸지 않는다')
})

test('한글을 조합하는 중의 Alt+Enter: 글자를 마무리한 뒤 한 번만 바꾼다', async () => {
  const { grid, mode, td, editor, lineInput } = make()
  const _compose = (target, type) => target.dispatchEvent(new Event(type, { bubbles: true }))
  const _composing = { altKey: true, isComposing: true, code: 'Enter' }
  mode.start()
  // 입력기가 조합을 끝내고 같은 키를 다시 보내는 경우, 보내지 않는 경우
  for (const _isAgain of [true, false]) {
    grid.focusCell({ rowKey: 'a', colKey: 'name' })
    lineInput().focus()
    lineInput().setSelectionRange(1, 1)
    _compose(lineInput(), 'compositionstart')
    key(lineInput(), 'Process', _composing)
    assert.equal(lineInput().value, '가', '조합 중에는 값을 건드리지 않는다')
    _compose(lineInput(), 'compositionend')
    if (_isAgain) key(lineInput(), 'Enter', { altKey: true })
    await wait(80)
    assert.equal(lineInput().value, '가\n')
    key(lineInput(), 'Escape')
  }
  // 셀 편집창에서, 조합이 저절로 끝나지 않을 때
  click(td(0, 1))
  editor().setSelectionRange(1, 1)
  _compose(editor(), 'compositionstart')
  key(editor(), 'Process', _composing)
  await wait(180)
  assert.equal(editor().value, '가\n')
  key(editor(), 'Escape')
})

test('줄바꿈이 있는 값은 셀에서도 줄을 나눈다. 한 줄로 자르는 셀은 그대로', () => {
  const _rows = [{ id: 'a', name: '가\n나', qty: 1 }, { id: 'b', name: '다', qty: 2 }]
  const _breaks = (cellText) => {
    const { td } = make({ rows: _rows, defaultAppearance: { cellText } })
    return [0, 1].map((r) => !!td(r, 1).querySelector('.cg-breaks') || td(r, 1).classList.contains('cg-breaks'))
  }
  assert.deepEqual(_breaks('wrap'), [true, false])
  assert.deepEqual(_breaks('clip'), [false, false])
})

test('긴 입력창의 아이콘: 줄바꿈은 글자 셀이면 늘, 나머지는 치는 동안에만', () => {
  const { host, grid, mode, names, lineInput } = make()
  const _tool = (name) => host.querySelector(`.cg-edit-line-tool[data-line="${name}"]`)
  const _tools = () => ({ hidden: host.querySelector('.cg-edit-line-tools').hidden || _tool('lineApply').hidden })
  mode.start()
  grid.focusCell({ rowKey: 'a', colKey: 'id' })
  assert.equal(host.querySelector('.cg-edit-line-tools').hidden, true, '고칠 수 없는 셀')
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  assert.equal(_tools().hidden, true)
  assert.equal(_tool('lineBreak').hidden, false)
  _tool('lineBreak').click()
  assert.equal(lineInput().value, '가\n', '고르기만 한 셀에서 누르면 입력을 시작한다')
  assert.equal(document.activeElement, lineInput())
  key(lineInput(), 'Escape')
  lineInput().focus()
  assert.equal(_tools().hidden, false)
  assert.match(_tool('lineBreak').title, /Alt\+Enter/)
  lineInput().setSelectionRange(1, 1)
  _tool('lineBreak').click()
  assert.equal(lineInput().value, '가\n')
  _tool('lineUndo').click()
  assert.equal(names(), '가,나,다')
  assert.equal(_tools().hidden, true)
  lineInput().focus()
  typed(lineInput(), '확정')
  _tool('lineApply').click()
  assert.equal(names(), '확정,나,다')
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'a', colKey: 'name' }, '아이콘은 셀을 옮기지 않는다')
  grid.focusCell({ rowKey: 'a', colKey: 'qty' })
  lineInput().focus()
  assert.equal(_tool('lineBreak').hidden, true)
  assert.equal(_tool('lineApply').hidden, false)
})

test('긴 입력창의 아이콘: 셀 편집창에서 치는 동안에도 쓴다', () => {
  const { host, mode, names, td, editor } = make()
  const _tool = (name) => host.querySelector(`.cg-edit-line-tool[data-line="${name}"]`)
  mode.start()
  click(td(0, 1))
  typed(editor(), '버릴 글')
  _tool('lineUndo').click()
  assert.equal(names(), '가,나,다')
  assert.equal(_tool('lineApply').hidden, true)
  click(td(0, 1))
  typed(editor(), '넣을 글')
  _tool('lineApply').click()
  assert.equal(names(), '넣을 글,나,다')
})

test('[행 추가]에 올리면 들어갈 자리를 알린다', () => {
  const { host, grid, mode } = make({}, { rowEdit: true })
  const _button = () => host.querySelector('[data-edit="addRow"]')
  const _tip = () => host.querySelector('.cg-add-tip')?.textContent ?? null
  const _over = () => _button().dispatchEvent(new Event('pointerenter'))
  const _out = () => _button().dispatchEvent(new Event('pointerleave'))
  mode.start()
  _over()
  assert.equal(_tip(), '맨 끝에 추가')
  _out()
  assert.equal(_tip(), null)
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  _over()
  assert.equal(_tip(), '2행 아래에 추가')
  _button().click()
  assert.equal(grid.getRows().findIndex((r) => !['a', 'b', 'c'].includes(r.id)), 2)
  assert.equal(_tip(), '3행 아래에 추가', '새 행이 다음 기준')
  mode.cancel()
  mode.stop()
  assert.equal(_tip(), null, '끄면 사라진다')
})

test('[행 추가]의 기준은 마지막에 누른 셀이나 고른 행', () => {
  const { host, grid, mode, td } = make({}, { rowEdit: true })
  const _place = () => {
    const _button = host.querySelector('[data-edit="addRow"]')
    _button.dispatchEvent(new Event('pointerenter'))
    const _text = host.querySelector('.cg-add-tip').textContent
    _button.dispatchEvent(new Event('pointerleave'))
    return _text
  }
  mode.start()
  grid.focusCell({ rowKey: 'c', colKey: 'name' })
  grid.setPickedRows(['a'])
  assert.equal(_place(), '1행 아래에 추가')
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  assert.deepEqual(grid.getPickedRows(), ['a'], '고른 행은 그대로')
  assert.equal(_place(), '2행 아래에 추가')
  grid.setPickedRows(['a', 'c'])
  assert.equal(_place(), '3행 아래에 추가')
  grid.setPickedRows(['a'])
  assert.equal(_place(), '1행 아래에 추가', '하나를 빼면 남은 행')
  td(1, 1).dispatchEvent(new Event('pointerdown', { bubbles: true }))
  assert.equal(_place(), '2행 아래에 추가', '지금 셀을 다시 눌러도 셀을 따른다')
})

test('[행 추가]: 정렬한 표에서는 행 번호를 대지 않는다', () => {
  const { host, grid, mode } = make({ sortMode: 'client', defaultSort: [{ key: 'name', direction: 'desc' }] }, { rowEdit: true })
  mode.start()
  grid.setSort?.([{ key: 'name', direction: 'desc' }])
  assert.ok(grid.getSort().length, '정렬된 표')
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  host.querySelector('[data-edit="addRow"]').dispatchEvent(new Event('pointerenter'))
  assert.equal(host.querySelector('.cg-add-tip').textContent, '정렬이나 묶음에 맞는 자리에 추가')
})

test('긴 입력창에서 고치던 채로 저장과 끄기: 값이 들어간다', async () => {
  const _saved = []
  const { grid, mode, lineInput, line } = make({}, { onSave: (c) => { _saved.push(c) } })
  mode.start()
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  lineInput().focus()
  typed(lineInput(), '하나')
  assert.equal(await mode.save(), true)
  assert.equal(_saved[0].modified[0].cells[0].value, '하나')
  assert.equal(mode.stop(), true)
  assert.equal(line().hidden, true)
})

test('여러 줄 값은 여러 줄 편집창으로 열고, 열었다 닫아도 바뀌지 않는다', () => {
  const { grid, mode, td, editor } = make({ rows: [{ id: 'a', name: '첫 줄\r\n둘째 줄', qty: 1 }] })
  mode.start()
  click(td(0, 1))
  assert.equal(editor().tagName, 'TEXTAREA')
  key(editor(), 'Enter')
  assert.equal(grid.getRows()[0].name, '첫 줄\r\n둘째 줄')
  assert.equal(mode.hasChanges(), false)
})

// ---------------------------------------------------------------- 묶은 파일과 React

test('스크립트 태그용 파일: 본체와 따로 불러와도 언어까지 맞는다', () => {
  _dom.window.eval(readFileSync('dist/comb-grid.iife.min.js', 'utf8'))
  _dom.window.eval(readFileSync('dist/comb-grid.edit.iife.js', 'utf8'))
  const { CombGrid: _Grid, CombGridEdit: _edit } = _dom.window
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new _Grid(_host, { rowKey: 'id', settings: false, rows: ROWS(), columns: COLUMNS, locale: 'en', plugins: [_edit.edit({ onSave() {} })] })
  _grids.push(_grid)
  assert.equal(_host.querySelector('.cg-edit-mode').textContent, 'Edit mode')
  assert.equal(_edit.editOf(_grid).start(), true)
})

test('React: 그릴 때마다 plugins를 새로 만들어도 켜진 채로 새 onSave를 쓴다', async () => {
  const { createElement, act, useState } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { CombGrid: ReactGrid } = await import('../dist/react/index.js')
  const _saved = []
  function App() {
    const [_rows, setRows] = useState(ROWS)
    const [_on, setOn] = useState(false)
    return createElement(ReactGrid, { rowKey: 'id', settings: false, columns: COLUMNS, rows: _rows, onRowsChange: setRows, plugins: [edit({ onModeChange: setOn, onSave: (c) => { _saved.push([_on, c.modified.length]) } })] })
  }
  const _host = document.body.appendChild(document.createElement('div'))
  const _root = createRoot(_host)
  await act(async () => _root.render(createElement(App)))
  await act(async () => _host.querySelector('.cg-edit-mode').click())
  await act(async () => click(_host.querySelector('tbody tr[data-row="0"] td.cg-td[data-col="1"]')))
  _host.querySelector('.cg-editor').value = '하나'
  await act(async () => key(_host.querySelector('.cg-editor'), 'Enter'))
  await act(async () => _host.querySelector('.cg-edit-save').click())
  assert.deepEqual(_saved, [[true, 1]])
  await act(async () => _root.unmount())
})
