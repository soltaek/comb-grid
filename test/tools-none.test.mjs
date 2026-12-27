import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'customElements', 'CustomEvent']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
// jsdom에는 dialog를 여닫는 함수가 없다
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
Object.defineProperty(_dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent }, configurable: true })

const { CombGrid, httpSettingsStore, normalizeSettings } = await import('../dist/index.js')
const { layerAppearance, normalizeTableAppearance, patchTableAppearance, tableFromValues } = await import('../dist/core/layers.js')
const { saveAppearance, normalizeSharedAppearance, subscribeAppearance } = await import('../dist/core/appearance.js')

let _seq = 0
/** 저장 내용을 볼 수 있는 표 하나 (묶음을 따로 써서 시험끼리 섞이지 않게) */
function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _id = options.settingsId ?? `t${++_seq}`
  const _saved = { value: options.saved ?? null }
  const _grid = new CombGrid(_host, {
    rowKey: 'id',
    columns: [{ key: 'id', title: '번호', width: 60 }, { key: 'name', title: '이름' }, { key: 'memo', title: '메모', width: 120 }],
    rows: [{ id: 1, name: '가', memo: '긴 글' }, { id: 2, name: '나', memo: '짧은 글' }],
    settingsId: _id,
    settings: { load: () => _saved.value, save: (_key, value) => { _saved.value = value && structuredClone(value) } },
    appearanceGroup: options.group ?? `g${_seq}`,
    ...options.grid,
  })
  return { grid: _grid, host: _host, saved: _saved }
}
const press = (key) => {
  const _button = document.querySelector(`dialog [data-key="${key}"]`)
  assert.ok(_button, `단추 없음: ${key}`)
  _button.click()
}
const pressed = (key) => document.querySelector(`dialog [data-key="${key}"]`)?.getAttribute('aria-pressed')
/** 목록에서 고르기 */
const choose = (key, value) => {
  const _select = document.querySelector(`dialog select[data-key="${key}"]`)
  assert.ok(_select, `목록 없음: ${key}`)
  _select.value = String(value)
  _select.dispatchEvent(new Event('change'))
}
// 실패한 시험이 연 창이 다음 시험에 섞이지 않게
afterEach(() => { for (const _dialog of document.querySelectorAll('dialog')) _dialog.remove() })

const HIDDEN = { toolbar: ['filter', 'settings'], search: true, defaultAppearance: { toolbarStyle: 'none', rowNumbers: true } }
const COLUMNS = [{ key: 'id', title: '번호', width: 60 }, { key: 'name', title: '이름', filter: true }]
const open = (host) => { host.querySelector('.cg-corner-tool').click(); return [...document.querySelectorAll('.cg-head-menu-list .cg-head-menu-item')] }
const names = (items) => items.map((b) => b.textContent)

test('툴바 숨김: ☰ 메뉴에 툴바 버튼이 아이콘과 같이 나온다', () => {
  const { host } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS } })
  assert.ok(host.querySelector('.cg-wrap').classList.contains('cg-tools-none'))
  assert.equal(host.querySelector('.cg-wrap').classList.contains('cg-tools-bar'), false)
  const _items = open(host)
  assert.deepEqual(names(_items), ['결과 내 검색', '필터', '설정'])
  assert.ok(_items.every((b) => b.querySelector('svg')))
  _items[1].click()
  assert.ok(host.querySelector('.cg-filter-row'))
})

test('툴바 숨김: 검색은 레이어로 열리고, 닫으면 검색칸이 툴바로 돌아가며 찾은 것은 남는다', () => {
  const { grid, host } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS } })
  open(host)[0].click()
  const _layer = host.querySelector('.cg-search-layer')
  assert.ok(_layer.querySelector('.cg-search-input'))
  grid.setSearch('가')
  assert.ok(host.querySelector('.cg-search-layer'))
  assert.ok(host.querySelector('.cg-wrap').classList.contains('cg-tools-filtered'))
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  assert.equal(host.querySelector('.cg-search-layer'), null)
  assert.ok(host.querySelector('.cg-view-bar > .cg-search'))
  assert.equal(grid.getSearch(), '가')
})

test('툴바 숨김: 빈 검색칸에서 Esc면 닫히고 ☰로 돌아간다', () => {
  const { host } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS } })
  open(host)[0].click()
  host.querySelector('.cg-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(host.querySelector('.cg-search-layer'), null)
  assert.equal(document.activeElement.className, 'cg-corner-tool')
})

test('툴바 숨김: 필터가 걸리면 지우기도 이름이 있는 항목으로 나온다', () => {
  const { grid, host } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS } })
  grid.setFilters({ name: { kind: 'text', text: '가' } })
  const _items = open(host)
  assert.ok(names(_items).every(Boolean), names(_items).join())
  _items.find((b) => b.textContent === '필터 모두 지우기').click()
  assert.deepEqual(grid.getFilters(), {})
})

test('툴바 숨김: 행 번호까지 끄면 필터와 검색을 풀고, ⋮ 메뉴 끝에 설정이 있다', () => {
  const { grid, host } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS } })
  grid.toggleFilterRow(true)
  grid.setFilters({ name: { kind: 'text', text: '가' } })
  grid.setSearch('가')
  grid.setAppearance({ rowNumbers: false })
  assert.equal(host.querySelector('.cg-corner-tool'), null)
  assert.deepEqual(grid.getFilters(), {})
  assert.equal(grid.getSearch(), '')
  assert.equal(host.querySelector('.cg-filter-row'), null)
  host.querySelector('.cg-head-menu').click()
  const _last = [...document.querySelectorAll('.cg-head-menu-list .cg-head-menu-item')].at(-1)
  assert.equal(_last.textContent, '설정')
  _last.click()
  assert.ok(document.querySelector('dialog[open]'))
  press('cancel')
})

test('툴바 숨김: 처음부터 숨긴 표에 화면이 건 필터는 다른 설정을 바꿔도 남는다', () => {
  const { grid } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS, defaultAppearance: { toolbarStyle: 'none', rowNumbers: false } } })
  grid.setFilters({ name: { kind: 'text', text: '가' } })
  grid.setAppearance({ striped: true })
  assert.equal(Object.keys(grid.getFilters()).length, 1)
})

test('툴바 숨김: 개발자 자리가 있으면 그 줄은 남고, 버튼과 검색칸만 숨는다', () => {
  const { host } = makeGrid({ grid: { ...HIDDEN, columns: COLUMNS, toolbarStart: '주문' } })
  const _wrap = host.querySelector('.cg-wrap')
  assert.ok(_wrap.classList.contains('cg-tools-none') && _wrap.classList.contains('cg-tools-bar'))
  assert.equal(host.querySelector('.cg-toolbar-title').textContent, '주문')
})

test('툴바 숨김: 설정에서 고르고 되돌린다. 툴바가 없는 표에는 ☰가 없다', () => {
  const { grid, host } = makeGrid({ grid: { toolbar: true, defaultAppearance: { rowNumbers: true } } })
  assert.equal(host.querySelector('.cg-corner-tool'), null)
  grid.openSettings('look')
  press('more:look')
  press('toolbarStyle:none')
  assert.ok(host.querySelector('.cg-corner-tool'))
  assert.match(document.querySelector('dialog').textContent, /☰/)
  press('cancel')
  assert.equal(host.querySelector('.cg-corner-tool'), null)
  const _none = makeGrid({ grid: { defaultAppearance: { rowNumbers: true, toolbarStyle: 'none' } } })
  assert.equal(_none.host.querySelector('.cg-corner-tool'), null)
})
