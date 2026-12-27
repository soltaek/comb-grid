// 행 추가 버튼과 사용자가 더하는 컬럼 시험 (jsdom). 실행: npm test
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
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren(); localStorage.clear() })
const ROWS = () => [{ id: 'a', name: '가', qty: 1 }, { id: 'b', name: '나', qty: 2 }, { id: 'c', name: '다', qty: 3 }]
const COLUMNS = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true, required: true, filter: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function make(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _log = []
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, rows: ROWS(), columns: COLUMNS, columnAdd: true, toolbar: ['addRow', 'addColumn', 'columns'], onAddedColumnsChange: (columns, reason) => _log.push([reason, columns.map((c) => c.title).join()]), ...options })
  _grids.push(_grid)
  return {
    host: _host, grid: _grid, log: _log,
    tool: (name) => _host.querySelector(`.cg-tool-${name}`),
    heads: () => _grid.getColumns().filter((c) => c.visible).map((c) => c.column.title).join(),
    names: () => _grid.getRows().map((r) => r.name ?? '').join(),
    set: (key, col, text) => _grid.setCellText({ rowKey: key, colKey: col }, text),
    form: () => document.querySelector('.cg-column-form'),
    fill: (title, type) => {
      const _form = document.querySelector('.cg-column-form')
      _form.querySelector('input').value = title
      if (type) _form.querySelector('select').value = type
      _form.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    },
    menu: (title) => {
      const _th = [..._host.querySelectorAll('thead th')].find((th) => th.textContent.includes(title))
      _th.querySelector('.cg-head-menu').click()
      return [...document.querySelectorAll('.cg-head-menu-item')]
    },
    answer: (yes) => document.querySelector(yes ? '.cg-confirm .cg-sheet-apply' : '.cg-confirm .cg-sheet-cancel').click(),
  }
}

test('행 추가 버튼: 지금 칸의 행 아래, 없으면 맨 끝. 새 행의 첫 고칠 칸으로', () => {
  const { grid, tool, names } = make()
  tool('addRow').click()
  assert.equal(names(), '가,나,다,')
  const _last = grid.getRows().at(-1)
  assert.deepEqual(grid.getActiveCell(), { rowKey: _last.id, colKey: 'name' })
  grid.focusCell({ rowKey: 'a', colKey: 'qty' })
  tool('addRow').click()
  assert.equal(names(), '가,,나,다,')
  assert.equal(grid.undo(), true)
  assert.equal(names(), '가,나,다,')
})

test('행 추가 버튼: 필터에 가려진 새 행은 알린다', () => {
  const { host, grid, tool } = make({ filterMode: 'local' })
  grid.setFilters({ name: { text: '나' } })
  tool('addRow').click()
  assert.equal(grid.getRows().length, 4)
  assert.match(host.querySelector('.cg-toast').textContent, /보이지 않습니다/)
})

test('고칠 수 없으면 버튼이 없다', () => {
  assert.equal(make({ readOnly: true }).tool('addRow'), null)
  assert.equal(make({ readOnly: true }).tool('addColumn'), null)
  assert.equal(make({ columnAdd: false }).tool('addColumn'), null)
  assert.equal(make({ columns: [{ key: 'name', title: '이름' }] }).tool('addRow'), null)
  assert.equal(make({ columnAdd: false }).host.querySelector('.cg-head-menu'), null)
  const _mode = make({ editMode: true })
  assert.equal(_mode.tool('addRow'), null)
  assert.equal(_mode.tool('addColumn'), null)
  _mode.grid.startEdit()
  assert.ok(_mode.tool('addRow'))
  assert.ok(_mode.tool('addColumn'))
})

test('컬럼 추가: 이름과 종류를 묻고 지금 컬럼 뒤에 넣는다', async () => {
  const { grid, tool, form, fill, heads, log, set, host } = make()
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  tool('addColumn').click()
  fill('  ')
  assert.ok(form(), '빈 이름이면 닫히지 않는다')
  fill('수량')
  assert.equal(form().querySelector('.cg-column-form-error').hidden, false)
  fill('단가', 'number')
  await wait()
  assert.equal(form(), null)
  assert.equal(heads(), '번호,이름,단가,수량')
  assert.deepEqual(log, [['add', '단가']])
  assert.deepEqual(grid.getAddedColumns(), [{ key: 'col1', title: '단가', type: 'number', after: 'name' }])
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'b', colKey: 'col1' })
  set('a', 'col1', '1,200')
  assert.equal(grid.getRows()[0].col1, 1200)
  set('b', 'col1', '없음')
  assert.equal(grid.getErrors().length, 1, '종류에 맞지 않는 값은 틀린 칸')
  assert.equal(host.querySelectorAll('thead th').length >= 4, true)
})

test('⋮ 메뉴: 어느 컬럼에서나 추가, 이름 바꾸기와 삭제는 더한 컬럼만', async () => {
  const { grid, menu, fill, heads, answer, set, log } = make()
  const _labels = (items) => items.map((x) => x.textContent.trim())
  const _first = menu('번호')
  assert.ok(_labels(_first).includes('오른쪽에 컬럼 추가'))
  assert.ok(!_labels(_first).includes('컬럼 삭제'))
  _first.find((x) => x.textContent.includes('오른쪽에 컬럼 추가')).click()
  fill('메모')
  await wait()
  assert.equal(heads(), '번호,메모,이름,수량')
  menu('메모').find((x) => x.textContent.includes('이름 바꾸기')).click()
  assert.equal(document.querySelector('.cg-column-form select'), null)
  fill('비고')
  await wait()
  assert.equal(heads(), '번호,비고,이름,수량')
  set('a', 'col1', '급함')
  menu('비고').find((x) => x.textContent.includes('컬럼 삭제')).click()
  assert.match(document.querySelector('.cg-confirm-text').textContent, /1행/)
  answer(false)
  await wait()
  assert.equal(heads(), '번호,비고,이름,수량')
  menu('비고').find((x) => x.textContent.includes('컬럼 삭제')).click()
  answer(true)
  await wait()
  assert.equal(heads(), '번호,이름,수량')
  assert.deepEqual(log.map((x) => x[0]), ['add', 'rename', 'remove'])
  assert.equal(grid.renameColumn('name', '다른 이름'), false)
  assert.equal(grid.removeColumn('name'), false)
  assert.equal(grid.addColumn({ title: '새것' }), 'col2', '값이 남은 키는 다시 쓰지 않는다')
})

test('편집 모드: 저장에 컬럼 목록이 함께 가고, 취소하면 컬럼도 돌아간다', async () => {
  const _saved = []
  const { host, grid, heads, set, log, answer } = make({ editMode: true, onEditSave: (c) => { _saved.push(c) } })
  grid.startEdit()
  grid.addColumn({ title: '메모' })
  assert.equal(await grid.saveEdit(), true)
  assert.deepEqual(_saved[0].columns.map((c) => c.title), ['메모'], '행이 안 바뀌어도 저장을 부른다')
  grid.startEdit()
  set('a', 'name', '하나')
  assert.equal(await grid.saveEdit(), true)
  assert.equal('columns' in _saved[1], false, '컬럼이 안 바뀌었으면 넣지 않는다')
  grid.startEdit()
  grid.removeColumn('col1')
  grid.addColumn({ title: '둘째', type: 'date' })
  host.querySelector('.cg-edit-cancel').click()
  assert.match(document.querySelector('.cg-confirm-text').textContent, /컬럼/)
  answer(true)
  await wait()
  assert.equal(heads(), '번호,이름,수량,메모')
  assert.equal(log.at(-1)[0], 'cancel')
  assert.equal(grid.isEditing(), false)
})

test('저장해 둔 컬럼을 다시 넣고, 부모가 같은 값을 또 넘겨도 사용자가 더한 것을 둔다', () => {
  const { grid, heads, log } = make({ addedColumns: [{ key: 'memo', title: '메모', type: 'text', after: 'id' }, { key: 'memo', title: '겹침' }, null, { key: 'x', title: '없는 자리', type: '이상함', after: '없음' }] })
  assert.equal(heads(), '번호,메모,이름,수량,없는 자리')
  assert.equal(grid.getAddedColumns()[1].type, 'text')
  const _host = make({ addedColumns: [] })
  _host.grid.addColumn({ title: '하나' })
  const _columns = _host.grid.options.columns
  _host.grid.setOptions({ addedColumns: [], loading: false })
  assert.equal(_host.heads(), '번호,이름,수량,하나')
  _host.grid.setOptions({ addedColumns: _host.grid.getAddedColumns() })
  assert.equal(_host.grid.options.columns, _columns, '돌려준 목록이 같으면 다시 펼치지 않는다')
  _host.grid.setOptions({ addedColumns: [], rows: ROWS(), rowsVersion: 2 })
  assert.equal(_host.heads(), '번호,이름,수량', '새로 불러오면서 넘긴 것은 따른다')
  _host.grid.setAddedColumns([{ key: 'k', title: '케이', type: 'text' }])
  assert.equal(_host.heads(), '번호,이름,수량,케이')
  assert.equal(log.length, 0)
})

test('컬럼 순서를 저장한 표: 지금 화면의 자리에 보이고 "새 컬럼" 점이 없다', () => {
  let _stored = null
  const _store = { load: () => _stored, save: (s) => { _stored = s } }
  const { grid, heads } = make({ settings: _store, settingsId: 'x' })
  grid.moveColumn('qty', 'id')
  grid.addColumn({ title: '메모', after: 'qty' })
  assert.equal(heads(), '수량,메모,번호,이름')
  assert.deepEqual(grid.getNewColumns(), [])
  grid.addColumn({ title: '끝' })
  assert.equal(heads(), '수량,메모,번호,이름,끝')
  grid.setColumnVisible('col1', false)
  grid.renameColumn('col1', '메모2')
  assert.equal(heads(), '수량,번호,이름,끝')
})

test('고정 수, 필터, 정렬, 묶음 머리글', () => {
  const { grid, heads } = make({ sortMode: 'local', filterMode: 'local' })
  grid.setFreeze(2)
  grid.addColumn({ title: '사이', after: 'id' })
  assert.equal(grid.getFreeze(), 3)
  grid.addColumn({ title: '밖', after: 'name' })
  assert.equal(grid.getFreeze(), 3)
  grid.setCellText({ rowKey: 'a', colKey: 'col1' }, '값')
  grid.setFilters({ col1: { text: '값' }, name: { text: '가' } })
  grid.removeColumn('col1')
  assert.equal(grid.getFreeze(), 2)
  assert.deepEqual(grid.getFilters(), { name: { text: '가' } })
  assert.equal(heads(), '번호,이름,밖,수량')
  const _grouped = make({ columns: [COLUMNS[0], { ...COLUMNS[1], group: '품목' }, { ...COLUMNS[2], group: '품목' }] })
  _grouped.grid.addColumn({ title: '안', after: 'name' })
  _grouped.grid.addColumn({ title: '밖', after: 'qty' })
  assert.deepEqual(_grouped.grid.getColumns().map((c) => c.column.group), [undefined, '품목', '품목', '품목', undefined])
})

test('<comb-grid column-add>: 떼었다 다시 붙여도 더한 컬럼이 남는다', () => {
  defineCombGridElement()
  const _element = document.createElement('comb-grid')
  _element.setAttribute('row-key', 'id')
  _element.setAttribute('column-add', '')
  _element.columns = COLUMNS
  _element.rows = ROWS()
  const _seen = []
  _element.addEventListener('addedcolumnschange', (e) => _seen.push(e.detail.reason))
  document.body.append(_element)
  _element.grid.addColumn({ title: '메모' })
  _element.remove()
  document.body.append(_element)
  assert.deepEqual(_seen, ['add'])
  assert.deepEqual(_element.grid.getAddedColumns().map((c) => c.title), ['메모'])
})
