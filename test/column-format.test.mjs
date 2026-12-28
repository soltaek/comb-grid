import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open'); this.dispatchEvent(new _dom.window.Event('close')) }
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
Object.defineProperty(_dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent }, configurable: true })

const { CombGrid, normalizeSettings, xlsxParts } = await import('../dist/index.js')

const COLUMNS = [
  { key: 'name', title: '이름' },
  { key: 'price', title: '값', editor: 'money', summary: 'sum' },
  { key: 'rate', title: '비율', editor: 'number' },
  { key: 'top', title: '최대', editor: 'number', summary: 'max' },
  { key: 'act', title: '버튼', type: 'button', buttons: [{ name: 'a', text: 'a' }] },
]
const ROWS = [{ id: 1, name: '가', price: 1000, rate: 1500, top: 3 }, { id: 2, name: '나', price: 2000, rate: 2500, top: 7 }]

function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _saved = []
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, columns: COLUMNS, rows: ROWS, ...options })
  const _set = (key, format) => _grid.setColumnSettings(COLUMNS.map((c) => ({ key: c.key, visible: true, ...(c.key === key ? format : {}) })))
  const _cell = (key) => _host.querySelector(`tbody td[data-col="${_grid.getColumns().filter((c) => c.visible).findIndex((c) => c.column.key === key)}"]`)
  const _total = () => [..._host.querySelectorAll('tfoot td')].map((td) => td.textContent)
  return { grid: _grid, host: _host, saved: _saved, set: _set, cell: _cell, total: _total }
}

afterEach(() => { for (const _dialog of document.querySelectorAll('dialog')) _dialog.remove() })

test('굵게·기울임·글자색·위치: 칸에 입히고 저장한 값에 남는다', () => {
  const { grid, set, cell } = makeGrid()
  set('name', { bold: true, italic: true, color: '#2F6FDB', align: 'center' })
  assert.ok(['cg-bold', 'cg-italic', 'cg-colored'].every((c) => cell('name').classList.contains(c)))
  assert.equal(cell('name').style.getPropertyValue('--cg-cell-color'), '#2f6fdb')
  assert.equal(cell('name').style.textAlign, 'center')
  assert.deepEqual(grid.getSettings().columns[0], { key: 'name', visible: true, bold: true, italic: true, color: '#2f6fdb', align: 'center' })
  // 다른 설정(너비)을 바꿔도 표시가 남는다
  grid.setColumnLines('name', 2)
  assert.equal(grid.getSettings().columns[0].bold, true)
  grid.setColumnSettings(null)
  assert.equal(cell('name').classList.contains('cg-bold'), false)
  assert.equal(COLUMNS[0].bold, undefined)
})

test('쉼표: 숫자·금액 컬럼의 칸, 합계 줄, 파일에서 같이 빠진다', () => {
  const { grid, set, cell, total } = makeGrid()
  assert.equal(cell('price').textContent, '1,000')
  set('price', { comma: false })
  assert.equal(cell('price').textContent, '1000')
  assert.ok(total().includes('3000'))
  assert.equal(grid.getExportLayout().columns.find((c) => c.key === 'price').comma, false)
  // 엑셀 서식: 쉼표를 쓰는 컬럼이 이것뿐이면 #,##0이 남지 않는다
  const _formats = () => xlsxParts(grid.getExportTable())['xl/styles.xml']
  assert.match(_formats(), /formatCode="0"/)
  set('price', { comma: true })
  assert.doesNotMatch(_formats(), /formatCode="0"/)
})

test('합계 줄: 켜고 끄고, 평균과 개수에는 이름이 붙는다. 글자 컬럼은 개수만', () => {
  const { set, total } = makeGrid()
  set('rate', { summary: 'avg' })
  assert.ok(total().includes('평균 2,000'))
  set('price', { summary: 'none' })
  assert.ok(!total().includes('3,000'))
  set('name', { summary: 'sum' })
  assert.ok(!total().some((t) => /NaN/.test(t)))
  set('name', { summary: 'count' })
  assert.ok(total().includes('개수 2'))
})

test('틀린 값은 버리고, columnFormat: false면 저장된 표시를 쓰지 않는다', () => {
  const _raw = { v: 1, columns: [{ key: 'name', bold: 'yes', color: 'red;}', align: 'top', summary: 'max', italic: false }] }
  assert.deepEqual(normalizeSettings(_raw).columns, [{ key: 'name', visible: true, italic: false }])
  const { grid, set, cell } = makeGrid({ columnFormat: false })
  set('name', { bold: true })
  assert.equal(cell('name').classList.contains('cg-bold'), false)
  grid.openSettings('columns')
  document.querySelector('dialog [data-key="set:name"]').click()
  assert.equal(document.querySelector('.cg-fmt-row .cg-fmt-tool'), null)
  assert.ok(document.querySelector('[data-key="merge:name"]'), '같은 값 합치기는 columnMerge로 따로 끈다')
  document.querySelector('dialog').remove()
  const _none = makeGrid({ columnFormat: false, columnMerge: false })
  _none.grid.openSettings('columns')
  document.querySelector('dialog [data-key="set:name"]').click()
  assert.equal(document.querySelector('.cg-fmt-row'), null)
})

test('설정 창: 누르면 바로 보이고, 취소하면 돌아오고, 저장하면 남는다', () => {
  const { grid, cell } = makeGrid()
  const _open = (key) => { grid.openSettings('columns'); document.querySelector(`dialog [data-key="set:${key}"]`).click() }
  _open('name')
  document.querySelector('[data-key="bold:name"]').click()
  assert.equal(document.querySelector('[data-key="bold:name"]').getAttribute('aria-pressed'), 'true')
  assert.ok(cell('name').classList.contains('cg-bold'))
  document.querySelector('dialog [data-key="cancel"]').click()
  assert.ok(!cell('name').classList.contains('cg-bold'))
  _open('name')
  document.querySelector('[data-key="color:name"]').click()
  document.querySelector('.cg-fmt-color[data-color="#d64545"]').click()
  assert.ok(document.querySelector('.cg-fmt-palette').hidden)
  document.querySelector('dialog [data-key="save"]').click()
  assert.equal(grid.getSettings().columns[0].color, '#d64545')
  // 개발자가 정한 값으로 되돌리면 저장할 것이 없다
  _open('name')
  document.querySelector('[data-key="color:name"]').click()
  document.querySelector('.cg-fmt-color[data-color=""]').click()
  document.querySelector('dialog [data-key="save"]').click()
  assert.equal(grid.getSettings()?.columns?.[0].color, undefined)
})

test('고를 수 있는 것: 버튼 컬럼에는 없고, 글자 컬럼은 쉼표가 없고, 최대는 "기본"으로 보인다', () => {
  const { grid } = makeGrid()
  grid.openSettings('columns')
  const _at = (key) => { document.querySelector(`dialog [data-key="set:${key}"]`).click(); return document.querySelector('.cg-fmt-row') }
  assert.equal(_at('act'), null)
  assert.equal(_at('name').querySelector('[data-key="comma:name"]'), null)
  assert.deepEqual([..._at('top').querySelector('select').options].map((o) => o.value), ['', 'none', 'sum', 'avg', 'count'])
})

test('서버 페이징: 개발자가 합계를 정한 컬럼만 합계 줄을 고른다', () => {
  const { grid } = makeGrid({ paging: { mode: 'server', page: 1, pageSize: 20, total: 100 } })
  grid.openSettings('columns')
  const _at = (key) => { document.querySelector(`dialog [data-key="set:${key}"]`).click(); return document.querySelector('.cg-fmt-summary') }
  assert.equal(_at('rate'), null)
  assert.ok(_at('price'))
})
