// 본체의 간단한 편집: 바뀐 목록, 바로 삭제, 저장한 행만 끝내기, 편집을 여는 동작 (jsdom). 실행: npm test
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const _names = Object.getOwnPropertyNames(_dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const _name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'Option', 'CustomEvent', 'Event', ..._names]) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

const { CombGrid } = await import('../dist/index.js')

const _grids = []
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren() })
const ROWS = () => [{ id: 'a', name: '가', qty: 1 }, { id: 'b', name: '나', qty: 2 }, { id: 'c', name: '다', qty: 3 }, { id: 'd', name: '라', qty: 4 }]
const COLUMNS = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
const NONE = { added: [], modified: [], removed: [] }
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function make(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, rows: ROWS(), columns: COLUMNS, ...options })
  _grids.push(_grid)
  return {
    host: _host, grid: _grid,
    names: () => _grid.getRows().map((r) => r.name).join(),
    set: (key, col, text) => _grid.setCellText({ rowKey: key, colKey: col }, text),
    td: (row, col) => _host.querySelector(`tbody tr[data-row="${row}"] td.cg-td[data-col="${col}"]`),
    toast: () => _host.querySelector('.cg-toast')?.textContent ?? '',
  }
}
/** onRowsRemove가 던진 오류는 콘솔에 남는다 */
async function quiet(run) {
  const _error = console.error, _seen = []
  console.error = (e) => _seen.push(e.message)
  try { await run() } finally { console.error = _error }
  return _seen
}

test('getChangeList: 바뀐 행만, 칸마다 전 값과 후 값', () => {
  const { grid, set } = make()
  assert.deepEqual(grid.getChangeList(), NONE)
  set('a', 'name', '하나')
  set('a', 'qty', '10')
  set('b', 'name', '둘')
  set('b', 'name', '나') // 처음 값으로 돌아오면 바뀐 것이 아니다
  grid.addRow({ id: 'n', name: '새것', qty: 9 })
  grid.removeRows(['c'])
  const _list = grid.getChangeList()
  assert.deepEqual(_list.modified, [{
    rowKey: 'a', oldRow: { id: 'a', name: '가', qty: 1 }, row: { id: 'a', name: '하나', qty: 10 },
    cells: [{ key: 'name', oldValue: '가', value: '하나' }, { key: 'qty', oldValue: 1, value: 10 }],
  }])
  assert.deepEqual(_list.added, [{ rowKey: 'n', row: { id: 'n', name: '새것', qty: 9 } }])
  assert.deepEqual(_list.removed, [{ rowKey: 'c', row: { id: 'c', name: '다', qty: 3 } }])
  grid.acceptChanges()
  assert.deepEqual(grid.getChangeList(), NONE)
})

test('칸마다 바로 저장: onCellChange의 전 값, 후 값과 저장한 행만 끝내기', () => {
  const _seen = []
  const { grid, set } = make({ onCellChange: (changes) => _seen.push(...changes.map((c) => [c.rowKey, c.oldValue, c.value])) })
  set('a', 'name', '하나')
  set('b', 'name', '둘')
  assert.deepEqual(_seen, [['a', '가', '하나'], ['b', '나', '둘']])
  grid.removeRows(['c', 'd'])
  grid.acceptChanges(['a', 'c'])
  const _list = grid.getChangeList()
  assert.deepEqual(_list.modified.map((m) => m.rowKey), ['b'])
  assert.deepEqual(_list.removed.map((m) => m.rowKey), ['d'])
})

test('onRowsRemove: 성공하면 지운 것으로 끝나고 되돌리기로 살아나지 않는다', async () => {
  const _seen = []
  const { grid, set, names } = make({ onRowsRemove: async (rows) => { await wait(); _seen.push(rows.map((r) => [r.rowKey, r.row.name, r.isNew])) } })
  grid.addRow({ id: 'n', name: '새것', qty: 9 })
  set('a', 'name', '하나')
  grid.removeRows(['b', 'n'])
  assert.equal(names(), '하나,다,라', '답을 기다리지 않고 바로 뺀다')
  await wait(5)
  assert.deepEqual(_seen, [[['b', '나', false], ['n', '새것', true]]])
  assert.deepEqual(grid.getChangeList().removed, [])
  assert.equal(grid.undo(), true)
  assert.equal(names(), '가,다,라')
  assert.equal(grid.undo(), false)
})

test('onRowsRemove: false면 제자리에 되살리고 알린다. 그 사이 고친 것은 둔다', async () => {
  const _reasons = []
  let _answer
  const { grid, set, names, toast } = make({ onRowsRemove: () => new Promise((resolve) => { _answer = resolve }), onRowsChange: (rows, reason) => _reasons.push(reason) })
  grid.removeRows(['a', 'c'])
  set('d', 'name', '넷')
  _answer(false)
  await wait()
  assert.equal(names(), '가,나,다,넷')
  assert.match(toast(), /2행을 되살렸습니다/)
  assert.equal(_reasons.at(-1), 'restore')
  assert.deepEqual(grid.getChangeList().removed, [])
  grid.undo()
  assert.equal(names(), '가,나,다,라', '되돌려도 행이 다시 사라지지 않는다')
  assert.equal(grid.undo(), false)
})

test('onRowsRemove: 바로 false, 던진 오류, 거절된 약속도 되살린다', async () => {
  for (const _remove of [() => false, () => { throw new Error('끊김') }, () => Promise.reject(new Error('끊김'))]) {
    const { grid, names } = make({ onRowsRemove: _remove })
    await quiet(async () => { grid.removeRows(['b']); await wait() })
    assert.equal(names(), '가,나,다,라')
  }
})

test('onRowsRemove: 기다리는 동안 새로 불러왔거나 없앤 표는 건드리지 않는다', async () => {
  let _answer
  const _options = { onRowsRemove: () => new Promise((resolve) => { _answer = resolve }) }
  const _loaded = make(_options)
  _loaded.grid.removeRows(['b'])
  _loaded.grid.setRows([{ id: 'z', name: '새로', qty: 1 }], { reset: true })
  _answer(false)
  await wait()
  assert.equal(_loaded.names(), '새로')
  const _gone = make(_options)
  _gone.grid.removeRows(['b'])
  _gone.grid.destroy()
  _answer(false)
  await wait()
})

test('onRowsRemove를 주지 않으면 지운 행은 저장할 목록에 모인다', () => {
  const { grid, names } = make()
  grid.removeRows(['b'])
  assert.deepEqual(grid.getChangeList().removed.map((r) => r.rowKey), ['b'])
  grid.undo()
  assert.equal(names(), '가,나,다,라')
})

test('편집은 두 번 누르기, Enter, F2, 바로 치기로 열고 고른 칸을 다시 눌러서는 열지 않는다', () => {
  const { host, grid, td } = make()
  const _editor = () => host.querySelector('.cg-editor')
  const _press = () => { for (const _type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) td(0, 1).dispatchEvent(new MouseEvent(_type, { bubbles: true, cancelable: true, button: 0, detail: 1 })) }
  _press()
  _press()
  assert.equal(_editor(), null)
  td(0, 1).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
  assert.ok(_editor())
  const _key = (target, key) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  _key(_editor(), 'Escape')
  for (const [key, value] of [['Enter', '가'], ['F2', '가'], ['x', 'x']]) {
    grid.focusCell({ rowKey: 'a', colKey: 'name' })
    _key(td(0, 1), key)
    if (key !== 'x') assert.equal(_editor()?.value, value, key)
    else assert.ok(_editor(), key)
    _key(_editor(), 'Escape')
  }
  assert.deepEqual(grid.getChangeList(), NONE)
})
