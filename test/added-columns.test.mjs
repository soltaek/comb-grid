// 편집 모드에서 사용자가 더하는 컬럼 시험 (jsdom). 실행: npm test
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const _names = Object.getOwnPropertyNames(_dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const _name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'Option', 'CustomEvent', 'Event', ..._names]) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
document.hasFocus = () => true
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }

const { CombGrid } = await import('../dist/index.js')
const { edit, editOf } = await import('../dist/edit/index.js')

const _grids = []
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren(); localStorage.clear() })
const ROWS = () => [{ id: 'a', name: '가', qty: 1 }, { id: 'b', name: '나', qty: 2 }, { id: 'c', name: '다', qty: 3 }]
const COLUMNS = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true, required: true, filter: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

/** 편집 모드를 켠 표 (isOn: false면 끈 채로) */
function make(options = {}, editOptions = {}, isOn = true) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _log = []
  const _edit = (more = {}) => edit({ onSave: () => {}, columnAdd: true, onAddedColumnsChange: (columns, reason) => _log.push([reason, columns.map((c) => c.title).join()]), ...editOptions, ...more })
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, rows: ROWS(), columns: COLUMNS, plugins: [_edit()], ...options })
  _grids.push(_grid)
  const _mode = editOf(_grid)
  if (isOn) _mode.start()
  const _head = (title) => [..._host.querySelectorAll('thead th')].find((th) => th.textContent.includes(title))
  return {
    host: _host, grid: _grid, log: _log, mode: _mode, plugin: _edit, head: _head,
    button: (name) => _host.querySelector(`:is(.cg-edit-bar, .cg-edit-panel):not([hidden]) button[data-edit="${name}"]:not([hidden])`),
    heads: () => _grid.getColumns().filter((c) => c.visible).map((c) => c.column.title).join(),
    set: (key, col, text) => _grid.setCellText({ rowKey: key, colKey: col }, text),
    form: () => document.querySelector('.cg-column-form'),
    fill: (title, type) => {
      const _form = document.querySelector('.cg-column-form')
      _form.querySelector('input').value = title
      if (type) _form.querySelector('select').value = type
      _form.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    },
    menu: (title) => {
      _head(title).querySelector('.cg-head-menu').click()
      return [...document.querySelectorAll('.cg-head-menu-item')]
    },
    answer: (label) => [...document.querySelectorAll('.cg-confirm button')].find((b) => b.textContent === label).click(),
    titleEditor: () => _host.querySelector('.cg-title-editor'),
  }
}
const press = (target, detail) => target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
const key = (target, name) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))

test('컬럼 추가는 켠 동안, 개발자가 켠 표에서만', () => {
  const _off = make({}, {}, false)
  assert.equal(_off.button('addColumn'), null)
  assert.equal(_off.host.querySelector('.cg-head-menu'), null)
  _off.mode.start()
  assert.ok(_off.button('addColumn'))
  assert.ok(_off.host.querySelector('.cg-head-menu'))
  assert.equal(make({}, { columnAdd: false }).button('addColumn'), null)
  assert.equal(make({ readOnly: true }).button('addColumn'), null)
})

test('컬럼 추가: 이름과 종류를 묻고 지금 컬럼 뒤에 넣는다', async () => {
  const { grid, mode, button, form, fill, heads, log, set } = make()
  grid.focusCell({ rowKey: 'b', colKey: 'name' })
  button('addColumn').click()
  fill('  ')
  assert.ok(form(), '빈 이름이면 닫히지 않는다')
  fill('수량')
  assert.equal(form().querySelector('.cg-column-form-error').hidden, false)
  fill('단가', 'number')
  await wait()
  assert.equal(form(), null)
  assert.equal(heads(), '번호,이름,단가,수량')
  assert.deepEqual(log, [['add', '단가']])
  assert.deepEqual(mode.getAddedColumns(), [{ key: 'col1', title: '단가', type: 'number', after: 'name' }])
  assert.deepEqual(grid.getActiveCell(), { rowKey: 'b', colKey: 'col1' })
  set('a', 'col1', '1,200')
  assert.equal(grid.getRows()[0].col1, 1200)
  set('b', 'col1', '없음')
  assert.equal(grid.getErrors().length, 1, '종류에 맞지 않는 값은 틀린 칸')
})

test('⋮ 메뉴: 어느 컬럼에서나 추가, 이름 바꾸기와 삭제는 더한 컬럼만', async () => {
  const { mode, menu, fill, heads, answer, set, log } = make()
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
  answer('취소')
  await wait()
  assert.equal(heads(), '번호,비고,이름,수량')
  menu('비고').find((x) => x.textContent.includes('컬럼 삭제')).click()
  answer('컬럼 삭제')
  await wait()
  assert.equal(heads(), '번호,이름,수량')
  assert.deepEqual(log.map((x) => x[0]), ['add', 'rename', 'remove'])
  assert.equal(mode.renameColumn('name', '다른 이름'), false)
  assert.equal(mode.removeColumn('name'), false)
  assert.equal(mode.addColumn({ title: '새것' }), 'col2', '값이 남은 키는 다시 쓰지 않는다')
})

test('컬럼 추가 창의 위치: 지금 컬럼의 오른쪽이 처음 값이고 왼쪽, 맨 앞, 맨 끝을 고른다', async () => {
  const { host, grid, button, mode, form, fill, heads, menu } = make()
  mode.start()
  const _place = () => form().querySelectorAll('select')[1]
  const _add = async (title, place) => {
    grid.focusCell({ rowKey: 'a', colKey: 'name' })
    button('addColumn').click()
    if (place) _place().value = place
    fill(title)
    await wait()
  }
  grid.focusCell({ rowKey: 'a', colKey: 'name' })
  button('addColumn').dispatchEvent(new Event('pointerenter'))
  assert.equal(host.querySelector('.cg-add-tip').textContent, "'이름' 오른쪽에 추가")
  button('addColumn').click()
  assert.equal(host.querySelector('.cg-add-tip'), null, '창이 뜨면 이름표는 사라진다')
  assert.deepEqual([..._place().options].map((o) => o.textContent), ["'이름' 오른쪽", "'이름' 왼쪽", '맨 앞', '맨 끝'])
  assert.equal(_place().value, 'right')
  fill('오른')
  await wait()
  await _add('왼', 'left')
  await _add('처음', 'first')
  await _add('마지막', 'last')
  assert.equal(heads(), '처음,번호,왼,이름,오른,수량,마지막')
  menu('수량').find((x) => x.textContent.includes('왼쪽에 컬럼 추가')).click()
  assert.equal(_place().value, 'left')
  assert.equal(_place().selectedOptions[0].textContent, "'수량' 왼쪽")
})

test('⋮ 메뉴의 왼쪽에 컬럼 추가: 맨 앞에도, 사용자가 옮긴 순서에서도 바로 왼쪽', async () => {
  const { grid, mode, menu, fill, heads } = make()
  const _left = (title) => menu(title).find((x) => x.textContent.includes('왼쪽에 컬럼 추가')).click()
  _left('번호')
  fill('맨앞')
  await wait()
  assert.equal(heads(), '맨앞,번호,이름,수량')
  assert.equal(mode.getAddedColumns()[0].after, null)
  _left('수량')
  fill('중간')
  await wait()
  assert.equal(heads(), '맨앞,번호,이름,중간,수량')
  const _saved = mode.getAddedColumns()
  mode.setAddedColumns([])
  assert.equal(heads(), '번호,이름,수량')
  mode.setAddedColumns(JSON.parse(JSON.stringify(_saved)))
  assert.equal(heads(), '맨앞,번호,이름,중간,수량', '저장했다가 다시 넣어도 같은 자리')
  mode.setAddedColumns([])
  grid.setColumnSettings(['qty', 'name', 'id'].map((key) => ({ key, visible: true })))
  _left('이름')
  fill('사이')
  await wait()
  assert.equal(heads(), '수량,사이,이름,번호')
  _left('수량')
  fill('처음')
  await wait()
  assert.equal(heads(), '처음,수량,사이,이름,번호')
})

test('맨 앞: 줄을 고르는 체크박스 컬럼이 앞에 있으면 그 뒤에 넣는다', async () => {
  const t = make({ columns: [{ key: 'pick', title: '고르기', type: 'check' }, ...COLUMNS] })
  t.menu('번호').find((b) => b.textContent === '왼쪽에 컬럼 추가').click()
  t.fill('가장 앞')
  await wait()
  assert.equal(t.heads(), '고르기,가장 앞,번호,이름,수량')
  t.button('addColumn').click()
  const _place = [...t.form().querySelectorAll('select')].pop()
  _place.value = 'first'
  t.fill('더 앞')
  await wait()
  assert.equal(t.heads(), '고르기,더 앞,가장 앞,번호,이름,수량')
})

test('머리글 두 번 누르기: 더한 컬럼은 그 자리에서 이름을 바꾸고 정렬하지 않는다', async () => {
  const { grid, mode, head, heads, titleEditor, host } = make({ sortMode: 'local', columns: COLUMNS.map((c) => ({ ...c, sortable: true })) })
  mode.addColumn({ title: '메모' })
  const _twice = (title) => { press(head(title), 1); press(head(title), 2) }
  _twice('메모')
  assert.equal(titleEditor().value, '메모')
  titleEditor().value = ' '
  key(titleEditor(), 'Enter')
  assert.ok(titleEditor(), '빈 이름은 받지 않는다')
  titleEditor().value = '수량'
  key(titleEditor(), 'Enter')
  assert.match(host.querySelector('.cg-toast').textContent, /같은 이름/)
  titleEditor().value = '비고'
  key(titleEditor(), 'Enter')
  assert.equal(titleEditor(), null)
  assert.equal(heads(), '번호,이름,수량,비고')
  _twice('비고')
  titleEditor().value = '버림'
  key(titleEditor(), 'Escape')
  assert.equal(heads(), '번호,이름,수량,비고')
  _twice('비고')
  titleEditor().value = '끝'
  titleEditor().blur()
  assert.equal(heads(), '번호,이름,수량,끝', '다른 곳을 누르면 확정')
  await wait(300)
  assert.deepEqual(grid.getSort(), [])
  _twice('이름')
  assert.equal(titleEditor(), null, '개발자가 정한 컬럼은 바꾸지 않는다')
})

test('머리글 한 번 누르기: 더한 컬럼도 잠깐 뒤 정렬된다', async () => {
  const { grid, mode, head } = make({ sortMode: 'local', columns: COLUMNS.map((c) => ({ ...c, sortable: true })) })
  const _key = mode.addColumn({ title: '메모' })
  if (!grid.options.columns.find((c) => c.key === _key).sortable) return
  press(head('메모'), 1)
  assert.deepEqual(grid.getSort(), [])
  await wait(300)
  assert.deepEqual(grid.getSort().map((s) => s.key), [_key])
})

test('저장에 컬럼 목록이 함께 가고, 취소하면 컬럼도 돌아간다', async () => {
  const _saved = []
  const { mode, button, heads, set, log, answer } = make({}, { onSave: (c) => { _saved.push(c) } })
  mode.addColumn({ title: '메모' })
  assert.equal(await mode.save(), true)
  assert.deepEqual(_saved[0].columns.map((c) => c.title), ['메모'], '행이 안 바뀌어도 저장을 부른다')
  set('a', 'name', '하나')
  assert.equal(await mode.save(), true)
  assert.equal('columns' in _saved[1], false, '컬럼이 안 바뀌었으면 넣지 않는다')
  mode.removeColumn('col1')
  mode.addColumn({ title: '둘째', type: 'date' })
  button('cancel').click()
  assert.match(document.querySelector('.cg-confirm-text').textContent, /컬럼/)
  answer('버리기')
  await wait()
  assert.equal(heads(), '번호,이름,수량,메모')
  assert.equal(log.at(-1)[0], 'cancel')
  assert.equal(mode.hasChanges(), false)
})

test('저장해 둔 컬럼은 꺼져 있어도 보이고, 부모가 같은 값을 또 넘겨도 사용자가 더한 것을 둔다', () => {
  const _saved = make({}, { addedColumns: [{ key: 'memo', title: '메모', type: 'text', after: 'id' }, { key: 'memo', title: '겹침' }, null, { key: 'x', title: '없는 자리', type: '이상함', after: '없음' }] }, false)
  assert.equal(_saved.heads(), '번호,메모,이름,수량,없는 자리')
  assert.equal(_saved.mode.getAddedColumns()[1].type, 'text')
  assert.equal(_saved.log.length, 0)
  const { grid, mode, heads, plugin } = make({}, { addedColumns: [] })
  mode.addColumn({ title: '하나' })
  const _columns = grid.options.columns
  grid.setOptions({ plugins: [plugin()], loading: false })
  assert.equal(heads(), '번호,이름,수량,하나')
  grid.setOptions({ plugins: [plugin({ addedColumns: mode.getAddedColumns() })] })
  assert.equal(grid.options.columns, _columns, '돌려준 목록이 같으면 다시 펼치지 않는다')
  assert.equal(mode.hasChanges(), true, '돌려받기만 한 것은 저장한 것이 아니다')
  grid.setOptions({ plugins: [plugin()], rows: ROWS(), rowsVersion: 2 })
  assert.equal(heads(), '번호,이름,수량', '새로 불러오면서 넘긴 것은 따른다')
  mode.setAddedColumns([{ key: 'k', title: '케이', type: 'text' }])
  assert.equal(heads(), '번호,이름,수량,케이')
  assert.equal(mode.hasChanges(), false)
})

test('컬럼 순서를 저장한 표: 지금 화면의 자리에 보이고 "새 컬럼" 점이 없다', () => {
  let _stored = null
  const _store = { load: () => _stored, save: (s) => { _stored = s } }
  const { grid, mode, heads } = make({ settings: _store, settingsId: 'x' })
  grid.moveColumn('qty', 'id')
  mode.addColumn({ title: '메모', after: 'qty' })
  assert.equal(heads(), '수량,메모,번호,이름')
  assert.deepEqual(grid.getNewColumns(), [])
  mode.addColumn({ title: '끝' })
  assert.equal(heads(), '수량,메모,번호,이름,끝')
  grid.setColumnVisible('col1', false)
  mode.renameColumn('col1', '메모2')
  assert.equal(heads(), '수량,번호,이름,끝')
})

test('고정 수, 필터, 정렬, 묶음 머리글', () => {
  const { grid, mode, heads } = make({ sortMode: 'local', filterMode: 'local' })
  grid.setFreeze(2)
  mode.addColumn({ title: '사이', after: 'id' })
  assert.equal(grid.getFreeze(), 3)
  mode.addColumn({ title: '밖', after: 'name' })
  assert.equal(grid.getFreeze(), 3)
  grid.setCellText({ rowKey: 'a', colKey: 'col1' }, '값')
  grid.setFilters({ col1: { text: '값' }, name: { text: '가' } })
  mode.removeColumn('col1')
  assert.equal(grid.getFreeze(), 2)
  assert.deepEqual(grid.getFilters(), { name: { text: '가' } })
  assert.equal(heads(), '번호,이름,밖,수량')
  const _grouped = make({ columns: [COLUMNS[0], { ...COLUMNS[1], group: '품목' }, { ...COLUMNS[2], group: '품목' }] })
  _grouped.mode.addColumn({ title: '안', after: 'name' })
  _grouped.mode.addColumn({ title: '밖', after: 'qty' })
  assert.deepEqual(_grouped.grid.getColumns().map((c) => c.column.group), [undefined, '품목', '품목', '품목', undefined])
})
