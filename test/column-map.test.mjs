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

let wrapWidth = 1000
Object.defineProperty(_dom.window.HTMLElement.prototype, 'clientWidth', { get() { return this.classList.contains('cg-wrap') || this.classList.contains('cg-scroll') ? wrapWidth : 0 }, configurable: true })

const { CombGrid } = await import('../dist/index.js')

const COLUMNS = [
  { key: 'no', title: '번호', group: '계약', hideable: false }, { key: 'date', title: '계약일', group: '계약' },
  { key: 'item', title: '품명', group: '품목' }, { key: 'spec', title: '규격', group: '품목' }, { key: 'count', title: '수량', group: '품목', editor: 'number' },
  { key: 'total', title: '합계' }, { key: 'memo', title: '메모', visible: false },
]
const ROWS = [{ no: 'A1', date: '2026-01-02', item: '장갑', spec: 'M', count: 1200, total: 5, memo: '' }]
const _grids = []

function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, { rowKey: 'no', settings: false, columns: COLUMNS, rows: ROWS, toolbar: ['columns', 'settings'], ...options })
  _grids.push(_grid)
  const _cell = (key) => _host.querySelector(`.cg-map-cell[data-key="${key}"]`)
  return {
    grid: _grid, host: _host, cell: _cell,
    open: () => _host.querySelector('.cg-tool-columns').click(),
    map: () => _host.querySelector('.cg-map'),
    names: () => [..._host.querySelectorAll('.cg-map-cell')].map((c) => c.dataset.key),
    order: () => _grid.getColumns().filter((c) => c.visible).map((c) => c.column.key),
    hide: (key) => _cell(key).querySelector('.cg-map-x').click(),
    key: (key, name, init = {}) => { _cell(key).focus(); _cell(key).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })) },
  }
}
/** 숨긴 뒤 잠깐 누름을 받지 않는 시간 */
const rest = () => new Promise((done) => setTimeout(done, 220))

afterEach(() => {
  for (const _grid of _grids.splice(0)) _grid.destroy()
  document.body.replaceChildren()
  wrapWidth = 1000
})

test('[컬럼] 버튼: 보이는 컬럼, 묶음, 첫 행의 값, 숨긴 컬럼. 다시 누르면 닫힌다', () => {
  const t = makeGrid()
  t.open()
  assert.equal(document.querySelector('dialog'), null)
  assert.deepEqual(t.names(), ['no', 'date', 'item', 'spec', 'count', 'total'])
  assert.equal(t.cell('item').querySelector('em').textContent, '품목')
  assert.equal(t.cell('count').querySelector('i').textContent, '1,200')
  assert.equal(t.cell('no').querySelector('.cg-map-x'), null) // 숨길 수 없는 컬럼
  assert.deepEqual([...t.host.querySelectorAll('.cg-map-add')].map((b) => b.textContent), ['+ 메모'])
  assert.equal(t.host.querySelector('.cg-tool-columns').getAttribute('aria-expanded'), 'true')
  t.open()
  assert.equal(t.map(), null)
  assert.equal(t.host.querySelector('.cg-tool-columns').getAttribute('aria-expanded'), 'false')
})

test('숨기고 꺼내기: 바로 반영, 고정한 컬럼이면 고정 수도 준다. 되돌리기는 연 때로', async () => {
  const t = makeGrid({ defaultFreeze: 2 })
  t.open()
  const _undo = () => t.host.querySelector('.cg-map-icon')
  assert.equal(_undo().disabled, true)
  t.hide('date')
  assert.deepEqual(t.order(), ['no', 'item', 'spec', 'count', 'total'])
  assert.equal(t.grid.getFreeze(), 1)
  t.hide('item') // 바로 이은 누름은 받지 않는다
  assert.ok(t.order().includes('item'))
  await rest()
  t.host.querySelector('.cg-map-add[data-add="memo"]').click()
  assert.ok(t.order().includes('memo'))
  assert.equal(t.grid.getFreeze(), 1)
  assert.equal(_undo().disabled, false)
  t.grid.setSort([{ key: 'total', direction: 'asc' }])
  _undo().click()
  assert.deepEqual(t.order(), ['no', 'date', 'item', 'spec', 'count', 'total'])
  assert.equal(t.grid.getFreeze(), 2)
  assert.equal(t.grid.getSort().length, 1) // 컬럼과 고정만 되돌린다
})

test('키보드: 화살표로 이동, Alt+화살표는 묶음 안에서 순서, Delete는 숨기기, Esc는 닫기', () => {
  const t = makeGrid()
  t.open()
  t.key('item', 'ArrowRight')
  assert.equal(document.activeElement.dataset.key, 'spec')
  t.key('spec', 'ArrowRight', { altKey: true })
  assert.deepEqual(t.order(), ['no', 'date', 'item', 'count', 'spec', 'total'])
  assert.equal(document.activeElement.dataset.key, 'spec') // 옮긴 컬럼에 그대로
  t.key('spec', 'ArrowRight', { altKey: true }) // 묶음 밖으로는 안 나간다
  assert.deepEqual(t.order(), ['no', 'date', 'item', 'count', 'spec', 'total'])
  t.key('total', 'ArrowLeft', { altKey: true }) // 묶음 사이로
  assert.deepEqual(t.order(), ['no', 'date', 'total', 'item', 'count', 'spec'])
  t.key('count', 'Delete')
  assert.ok(!t.order().includes('count'))
  t.key('item', 'Escape')
  assert.equal(t.map(), null)
  assert.ok(document.activeElement.classList.contains('cg-tool-columns'))
})

test('누르면 그 컬럼을 잠깐 진하게, 자세히 설정은 설정 창으로', () => {
  const t = makeGrid()
  t.open()
  t.cell('spec').click()
  assert.deepEqual([...new Set([...t.host.querySelectorAll('.cg-map-flash')].map((c) => c.dataset.col))], ['3'])
  t.host.querySelectorAll('.cg-map-icon')[1].click()
  assert.equal(t.map(), null)
  assert.ok(document.querySelector('dialog'))
})

test('바깥을 누르면 닫히고, 좁은 화면에서는 줄 목록', () => {
  wrapWidth = 400
  const t = makeGrid()
  t.open()
  assert.equal(t.host.querySelectorAll('.cg-map-line').length, 6)
  assert.equal(t.host.querySelectorAll('.cg-map-cell').length, 0)
  t.host.querySelector('.cg-map-line[data-key="spec"] .cg-map-hide').click()
  assert.ok(!t.order().includes('spec'))
  document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  assert.equal(t.map(), null)
})

test('columnMap: false면 예전처럼 설정 창, 카드 보기에서도 설정 창', () => {
  const t = makeGrid({ columnMap: false })
  t.open()
  assert.equal(t.map(), null)
  assert.ok(document.querySelector('dialog'))
  document.body.replaceChildren()
  const _card = makeGrid({ cardView: 640 })
  wrapWidth = 400
  _card.grid.render()
  _card.open()
  assert.equal(_card.map(), null)
  assert.ok(document.querySelector('dialog'))
})

test('제목을 비운 컬럼은 키가 아니라 이름으로 보인다', () => {
  const t = makeGrid({
    selection: 'multi',
    columns: [
      { key: '_check', title: '', type: 'check' }, ...COLUMNS,
      { key: '_del', title: '', type: 'button', actions: [{ key: 'del', label: '삭제' }] },
      { key: '_view', title: '', label: '보기', type: 'button', actions: [{ key: 'view', label: '열기' }] },
      { key: '_off', title: '', type: 'button', hideable: true, visible: false, actions: [{ key: 'off', label: '끄기' }] },
    ],
  })
  t.open()
  const _name = (key) => t.cell(key).textContent
  assert.match(_name('_check'), /선택/)
  assert.match(_name('_del'), /동작/)
  assert.match(_name('_view'), /보기/)
  assert.deepEqual([...t.host.querySelectorAll('.cg-map-add')].map((b) => b.textContent), ['+ 메모', '+ 동작'])
  assert.doesNotMatch(t.map().textContent, /_check|_del|_view|_off/)
})
