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

test('값 순서: 이 표 → 사용자 기본값 → 개발자 값, 항목마다 따로', () => {
  const _developer = { fontSize: 'small', density: 'compact', striped: false }
  const _shared = { v: 1, fontSize: 'large', density: 'comfortable' }
  assert.deepEqual(layerAppearance(_developer, _shared, { v: 1, fontSize: 'xlarge', dev: [] }), { v: 1, fontSize: 'xlarge', density: 'comfortable', striped: false })
  // dev에 든 항목은 사용자 기본값을 건너뛴다
  assert.equal(layerAppearance(_developer, _shared, { v: 1, dev: ['density'] }).density, 'compact')
})

test('색은 테마와 한 벌: 위에서 테마를 고르면 아래 단계의 항목별 색은 따라오지 않는다', () => {
  const _shared = { v: 1, theme: 'warm', colors: { head: '#ffffff' } }
  assert.equal(layerAppearance(undefined, _shared, { v: 1, theme: 'navy', dev: [] }).colors, undefined)
  assert.deepEqual(layerAppearance(undefined, _shared, { v: 1, colors: { even: '#fafbfc' }, dev: [] }).colors, { head: '#ffffff', even: '#fafbfc' })
})

test('예전 "이 표만 다르게" 값은 보이던 모양 그대로: 없는 항목은 사용자 기본값을 따르지 않는다', () => {
  const _old = normalizeTableAppearance({ v: 1, fontSize: 'small' })
  const _now = layerAppearance({ density: 'compact' }, { v: 1, theme: 'navy', density: 'comfortable' }, _old)
  assert.deepEqual(_now, { v: 1, fontSize: 'small', density: 'compact' })
  // 새 모양(dev 있음)은 그대로 다시 읽힌다
  assert.deepEqual(normalizeTableAppearance(JSON.parse(JSON.stringify(_old))), _old)
})

test('"기본"으로 되돌리면 사용자 기본값을 따르고, 남은 것이 없으면 저장도 비운다', () => {
  const _table = tableFromValues({ v: 1, fontSize: 'small' })
  assert.ok(_table.dev.includes('density'))
  const _next = patchTableAppearance(_table, { density: undefined, fontSize: undefined })
  assert.equal(_next.dev.includes('density'), false)
  assert.equal(patchTableAppearance({ v: 1, fontSize: 'small', dev: [] }, { fontSize: undefined }), undefined)
})

test('표마다 따로: 한 표를 바꿔도 다른 표는 그대로, 기본값 세팅은 고르지 않은 표에만', () => {
  const _a = makeGrid({ group: 'each' })
  const _b = makeGrid({ group: 'each' })
  _a.grid.setAppearance({ fontSize: 'large' })
  assert.equal(_b.grid.getAppearance().fontSize, undefined)
  const _id = _a.grid.savePreset('큰 글자')
  assert.equal(_b.grid.getAppearance().fontSize, undefined)
  _a.grid.setDefaultPreset(_id)
  assert.equal(_b.grid.getAppearance().fontSize, 'large')
  _b.grid.setAppearance({ fontSize: 'normal' }) // 그리드 기본과 같은 값도 고른 값
  assert.equal(_b.grid.getAppearance().fontSize, 'normal')
  assert.equal(_b.saved.value.appearance.fontSize, 'normal')
  _b.grid.setAppearance({ fontSize: undefined })
  assert.equal(_b.grid.getAppearance().fontSize, 'large')
  _a.grid.removePreset(_id)
  assert.equal(_b.grid.getAppearance().fontSize, undefined)
  assert.equal(_a.grid.getAppearance().fontSize, 'large')
})

test('세팅 적용은 복사: 나중에 세팅을 바꾸거나 기본값이 바뀌어도 그 표는 그대로', () => {
  const _a = makeGrid({ group: 'copy' })
  const _b = makeGrid({ group: 'copy' })
  _a.grid.setAppearance({ density: 'compact' })
  const _one = _a.grid.savePreset('')
  assert.equal(_a.grid.getPresets().presets[0].name, '1번 세팅')
  _b.grid.applyPreset(_one)
  assert.equal(_b.grid.getAppearance().density, 'compact')
  _a.grid.setAppearance({ density: 'comfortable', theme: 'navy' })
  _a.grid.savePreset('1번 세팅', _one)
  _a.grid.setDefaultPreset(_one)
  assert.equal(_b.grid.getAppearance().density, 'compact')
  assert.equal(_b.grid.getAppearance().theme, undefined)
  assert.equal(_a.grid.savePreset('1번 세팅') !== null && _a.grid.getPresets().presets[1].name, '1번 세팅 (2)')
})

test('목록이 없던 때의 공통 설정은 "내 기본값" 세팅으로 보이고 화면은 그대로', () => {
  saveAppearance('legacy', { v: 1, theme: 'gray', fontSize: 'large' })
  const _a = makeGrid({ group: 'legacy' })
  assert.equal(_a.grid.getAppearance().theme, 'gray')
  const { presets, star } = _a.grid.getPresets()
  assert.equal(presets.length, 1)
  assert.equal(presets[0].name, '내 기본값')
  assert.equal(star, presets[0].id)
  _a.grid.setAppearance({ fontSize: 'small' })
  _a.grid.savePreset('작게')
  assert.equal(_a.grid.getPresets().presets.length, 2)
  assert.equal(_a.grid.getPresets().star, presets[0].id)
})

test('세팅 목록 다듬기: 같은 id·이상한 값은 버리고 없는 기본값은 지운다', () => {
  const _value = normalizeSharedAppearance({ presets: [{ id: 'a', name: 'A', values: { fontSize: 'giant', density: 'compact' } }, { id: 'a', name: 'B', values: {} }, { name: 'C' }, null], star: 'zz' })
  assert.deepEqual(_value, { v: 1, presets: [{ id: 'a', name: 'A', values: { v: 1, density: 'compact' } }] })
})

test('서버 저장소가 보기 설정을 버리지 않는다', async () => {
  const _stored = { appearance: { v: 1, theme: 'gray', presets: [{ id: 'p1', name: '내 것', values: { v: 1, theme: 'gray' } }], star: 'p1' }, 'g.x': { v: 1, freeze: 2, junk: 1 } }
  const _store = httpSettingsStore({
    url: (id) => `/s/${id}`,
    fetch: async (url) => ({ ok: true, status: 200, text: async () => JSON.stringify(_stored[url.slice(3)]) }),
  })
  assert.deepEqual(await _store.load('appearance'), _stored.appearance)
  assert.deepEqual(await _store.load('g.x'), { v: 1, freeze: 2 })
})

test('늦게 온 서버 값이 방금 바꾼 값을 덮지 않는다', async () => {
  let _answer
  const _server = { load: () => new Promise((resolve) => { _answer = resolve }), save: () => {} }
  const _seen = []
  const _sub = subscribeAppearance('late', (v) => _seen.push(v.theme), _server)
  saveAppearance('late', { v: 1, theme: 'navy' })
  _answer({ v: 1, theme: 'gray' })
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(_seen, ['navy'])
  _sub.unsubscribe()
})

test('예전 자리의 쪽 번호 모양은 보기 설정으로 옮겨 읽는다', () => {
  const { grid } = makeGrid({ saved: { v: 1, pagingStyle: 'slide' }, grid: { paging: { pageSizes: [10, 20] } } })
  assert.equal(grid.getPagingStyle(), 'slide')
  assert.equal(grid.getAppearance().pagingStyle, 'slide')
})

test('컬럼 너비: 개발자가 정한 너비와 같은 숫자도 남고, 안 정한 컬럼은 개발자를 따라간다', () => {
  const _columns = [{ key: 'id', visible: true }, { key: 'name', visible: true, width: 90, lines: 2 }, { key: 'memo', visible: true, width: 120 }]
  const { grid, saved } = makeGrid({ saved: { v: 1, columns: _columns } })
  grid.moveColumn('memo', 'name')
  assert.deepEqual(saved.value.columns, [_columns[0], _columns[2], _columns[1]])
  assert.equal(normalizeSettings({ v: 1, columns: [{ key: 'a', visible: true, lines: 9 }] }).columns[0].lines, undefined)
})

test('줄 수: 자르기면 한 줄 칸, 컬럼마다 정하면 그 줄 수, noClip은 늘 다 보임', () => {
  const { grid, host, saved } = makeGrid({ grid: { defaultAppearance: { cellText: 'clip' }, columns: [{ key: 'id', title: '번호', noClip: true }, { key: 'name', title: '이름' }, { key: 'memo', title: '메모' }] } })
  const _cell = (i) => host.querySelector(`tbody td[data-col="${i}"]`)
  assert.equal(_cell(0).classList.contains('cg-clip'), false)
  assert.equal(_cell(1).classList.contains('cg-clip'), true)
  assert.equal(host.querySelectorAll('.cg-head-lines').length, 2)
  host.querySelector('th[data-col="2"] .cg-head-lines').click()
  assert.equal(saved.value.columns.find((c) => c.key === 'memo').lines, 2)
  assert.equal(_cell(2).querySelector('.cg-lines').textContent, '긴 글')
  assert.equal(_cell(2).textContent, '긴 글')
  grid.setColumnLines('memo', 0)
  assert.equal(_cell(2).classList.contains('cg-clip'), false)
  assert.equal(_cell(2).querySelector('.cg-lines'), null)
  grid.setColumnLines('memo', undefined)
  assert.equal(_cell(2).classList.contains('cg-clip'), true)
})

test('한 줄로 보기: 도구 줄 단추로 켜고 끄고 이 표에 저장', () => {
  const { grid, host, saved } = makeGrid({ grid: { toolbar: ['oneLine'] } })
  const _tool = () => host.querySelector('.cg-tool-oneLine')
  assert.equal(_tool().getAttribute('aria-pressed'), 'false')
  _tool().click()
  assert.equal(grid.isOneLine(), true)
  assert.equal(_tool().getAttribute('aria-pressed'), 'true')
  assert.equal(saved.value.appearance.oneLine, true)
  _tool().click()
  assert.equal(grid.isOneLine(), false)
})

const _filterColumns = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', filter: true }]
const toolsOf = (host) => [...host.querySelectorAll('.cg-toolbar [data-tool]:not([hidden])')].map((b) => b.dataset.tool)

test('툴바 단추 고르기: 더한 단추는 보기 설정 앞에, 엑셀은 개발자가 적었을 때만', () => {
  const { grid, host, saved } = makeGrid({ grid: { toolbar: true, columns: _filterColumns } })
  assert.deepEqual(toolsOf(host), ['settings'])
  assert.equal(grid.isFilterRowShown(), true) // 단추가 없는 표는 필터 줄이 늘 보인다
  grid.openSettings('look')
  press('more:look')
  assert.deepEqual([...document.querySelectorAll('dialog [data-key^="tools:"]')].map((b) => b.dataset.key), ['tools:filter', 'tools:oneLine', 'tools:columns'])
  press('tools:oneLine')
  press('tools:filter')
  assert.equal(pressed('tools:filter'), 'true')
  assert.deepEqual(toolsOf(host), ['filter', 'oneLine', 'settings'])
  assert.equal(grid.isFilterRowShown(), true)
  press('save')
  assert.deepEqual(saved.value.appearance.tools, { filter: true, oneLine: true, columns: false })
  // 처음과 같아지면 고른 것을 지운다
  grid.openSettings('look')
  press('more:look')
  press('tools:oneLine')
  press('tools:filter')
  assert.equal(grid.getAppearance().tools, undefined)
  press('save')
})

test('툴바 단추의 순서: 키로 옮기고, 처음 순서로 돌아오면 지운다. [설정]도 옮기지만 끄지는 못한다', () => {
  const { grid, host, saved } = makeGrid({ grid: { toolbar: ['filter', 'columns', 'settings', 'excel'], columns: _filterColumns } })
  const _first = toolsOf(host)
  assert.deepEqual(_first, ['filter', 'columns', 'settings', 'excel'])
  const _arrow = (name, key) => document.querySelector(`dialog [data-key="${name}"]`).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  grid.openSettings('look')
  press('more:look')
  _arrow('tools:excel', 'ArrowLeft')
  assert.ok(toolsOf(host).indexOf('excel') < toolsOf(host).indexOf('settings'))
  press('tool-settings')
  assert.ok(toolsOf(host).includes('settings'))
  _arrow('tools:excel', 'ArrowRight')
  assert.equal(grid.getAppearance().toolOrder, undefined)
  _arrow('tools:excel', 'ArrowLeft')
  press('save')
  assert.ok(saved.value.appearance.toolOrder.includes('excel'))
  // 순서에 없는 단추는 원래 앞에 있던 단추 뒤에, 모르는 이름과 겹친 것은 버린다
  grid.setAppearance({ toolOrder: ['excel', 'settings', 'excel', '없는것'] })
  assert.deepEqual(grid.getAppearance().toolOrder, ['excel', 'settings'])
  assert.deepEqual(toolsOf(host), ['filter', 'columns', 'excel', 'settings'])
})

test('결과 내 검색도 순서를 옮긴다: 앞에 온 단추만 검색 칸 앞에 놓고, 검색 칸은 문서에서 떼지 않는다', () => {
  const { grid, host } = makeGrid({ grid: { toolbar: ['filter', 'columns', 'settings'], columns: _filterColumns, search: true } })
  const _bar = () => [...host.querySelectorAll('.cg-view-bar :is(.cg-search, [data-tool])')].map((x) => x.dataset.tool ?? 'search')
  assert.deepEqual(_bar(), ['search', 'filter', 'columns', 'settings'])
  const _input = host.querySelector('.cg-search-input')
  _input.focus()
  grid.setAppearance({ toolOrder: ['filter', 'columns', 'search', 'settings'] })
  assert.deepEqual(_bar(), ['filter', 'columns', 'search', 'settings'])
  assert.equal(document.activeElement, _input)
  // 앞으로 간 단추도 그대로 듣는다
  host.querySelector('[data-tool="filter"]').click()
  assert.equal(host.querySelector('[data-tool="filter"]').getAttribute('aria-pressed'), String(grid.isFilterRowShown()))
  // 숨긴 단추는 세지 않는다
  grid.setAppearance({ toolOrder: ['filter', 'columns', 'search', 'settings'], tools: { columns: false } })
  assert.deepEqual(_bar(), ['filter', 'search', 'settings'])
  grid.setAppearance({ toolOrder: undefined, tools: undefined })
  assert.deepEqual(_bar(), ['search', 'filter', 'columns', 'settings'])
})

test('툴바 버튼 목록: 필터할 컬럼이 없는 표에는 필터가 나오지 않고, 순서를 옮겼다 되돌리면 지워진다', () => {
  const { grid } = makeGrid({ grid: { toolbar: ['filter', 'columns', 'settings'] } })
  const _chips = () => [...document.querySelectorAll('dialog [data-sort]')].map((x) => x.dataset.sort)
  const _arrow = (name, key) => document.querySelector(`dialog [data-key="${name}"]`).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  grid.openSettings('look')
  press('more:look')
  assert.deepEqual(_chips(), ['columns', 'oneLine', 'settings'])
  _arrow('tools:columns', 'ArrowRight')
  assert.deepEqual(_chips(), ['oneLine', 'columns', 'settings'])
  _arrow('tools:columns', 'ArrowLeft')
  assert.equal(grid.getAppearance().toolOrder, undefined)
  press('save')
})

test('CSV: 엑셀을 적은 표에서는 꺼진 채로 고를 수 있다. 서버가 파일을 만드는 표와 엑셀이 없는 표에는 없다', () => {
  const _chip = () => document.querySelector('dialog [data-key="tools:csv"]')
  const _open = (options) => {
    const _made = makeGrid({ grid: { columns: _filterColumns, ...options } })
    _made.grid.openSettings('look')
    press('more:look')
    return _made
  }
  const { host } = _open({ toolbar: ['excel', 'settings'] })
  assert.equal(_chip().getAttribute('aria-pressed'), 'false')
  assert.deepEqual(toolsOf(host), ['excel', 'settings'])
  press('tools:csv')
  assert.deepEqual(toolsOf(host), ['excel', 'csv', 'settings'])
  press('save')
  _open({ toolbar: ['excel', 'settings'], excel: { onExport() {} } })
  assert.equal(_chip(), null)
  press('save')
  _open({ toolbar: ['settings'] })
  assert.equal(_chip(), null)
  press('save')
})

test('필터 단추를 빼면 필터 줄이 숨고 걸린 필터도 풀린다. 취소하면 필터까지 되돌아온다', () => {
  const _changes = []
  const { grid, host } = makeGrid({ grid: { toolbar: ['filter', 'excel', 'settings'], columns: _filterColumns, onFilterChange: (f) => _changes.push(Object.keys(f).length) } })
  grid.setFilters({ name: { kind: 'text', text: '가' } })
  const _count = () => host.querySelectorAll('tbody tr[data-key], tbody tr[data-row]').length
  const _filtered = _count()
  assert.equal(Object.keys(grid.getFilters()).length, 1)
  grid.openSettings('look')
  press('more:look')
  press('tools:filter')
  assert.deepEqual(toolsOf(host), ['excel', 'settings'])
  assert.equal(grid.isFilterRowShown(), false)
  assert.deepEqual(grid.getFilters(), {})
  assert.equal(_count(), _filtered + 1)
  press('cancel')
  assert.deepEqual(toolsOf(host), ['filter', 'excel', 'settings'])
  assert.equal(Object.keys(grid.getFilters()).length, 1)
  assert.equal(_count(), _filtered)
  assert.deepEqual(_changes, [1, 0, 1])
})

test('툴바 모양: 처음 값은 표에 붙은 툴바, 글자 단추는 개발자가 정한 표에서만 고를 수 있다', () => {
  const { grid, host } = makeGrid({ grid: { toolbar: true } })
  const _wrap = host.querySelector('.cg-wrap')
  assert.ok(_wrap.classList.contains('cg-tools-bar'))
  grid.openSettings('look')
  press('more:look')
  assert.equal(document.querySelector('dialog [data-key="toolbarStyle:buttons"]'), null)
  press('toolbarStyle:icons')
  assert.ok(_wrap.classList.contains('cg-tools-icons') && !_wrap.classList.contains('cg-tools-bar'))
  press('cancel')
  assert.ok(_wrap.classList.contains('cg-tools-bar'))
  const _old = makeGrid({ grid: { toolbar: true, defaultAppearance: { toolbarStyle: 'buttons' } } })
  assert.equal(/cg-tools-(bar|icons)/.test(_old.host.querySelector('.cg-wrap').className), false)
  _old.grid.openSettings('look')
  press('more:look')
  press('toolbarStyle:bar')
  assert.ok(document.querySelector('dialog [data-key="toolbarStyle:buttons"]'))
  press('cancel')
  // 툴바가 없는 표에는 줄도 설정도 없다
  const _none = makeGrid()
  assert.equal(_none.host.querySelector('.cg-view-bar').hidden, true)
  assert.equal(/cg-tools-(bar|icons)/.test(_none.host.querySelector('.cg-wrap').className), false)
  _none.grid.openSettings('look')
  press('more:look')
  assert.equal(document.querySelector('dialog [data-key^="toolbarStyle:"]'), null)
  press('cancel')
})

test('툴바 글자: 처음 값은 아이콘만, 설정에서 글자를 함께 보이고 기본값이면 저장하지 않는다', () => {
  const { grid, host } = makeGrid({ grid: { toolbar: true } })
  const _hasText = () => host.querySelector('.cg-wrap').classList.contains('cg-tools-text')
  assert.equal(_hasText(), false)
  grid.openSettings('look')
  press('more:look')
  press('toolbarLabel:always')
  assert.equal(_hasText(), true)
  press('toolbarStyle:none')
  assert.equal(document.querySelector('dialog [data-key^="toolbarLabel:"]'), null, '숨긴 툴바에는 항목이 없다')
  assert.equal(_hasText(), false)
  press('cancel')
  assert.equal(_hasText(), false)
  grid.setAppearance({ toolbarLabel: 'always' })
  assert.equal(_hasText(), true)
  grid.setAppearance({ toolbarLabel: 'big' })
  assert.equal(_hasText(), false, '모르는 값은 버린다')
  const _dev = makeGrid({ grid: { toolbar: true, defaultAppearance: { toolbarLabel: 'always' } } })
  assert.ok(_dev.host.querySelector('.cg-wrap').classList.contains('cg-tools-text'))
})

test('툴바 왼쪽 자리: 글자는 제목으로, 요소는 그대로 옮겨 다시 그려도 같은 요소', () => {
  const _button = document.createElement('button')
  const { grid, host } = makeGrid({ grid: { toolbar: true, toolbarStart: _button } })
  assert.equal(host.querySelector('.cg-toolbar-start').firstChild, _button)
  _button.focus()
  grid.render()
  assert.equal(document.activeElement, _button)
  grid.setOptions({ toolbarStart: '<b>주문</b>' })
  assert.equal(host.querySelector('.cg-toolbar-title').textContent, '<b>주문</b>')
  grid.setOptions({ toolbarStart: undefined })
  assert.equal(host.querySelector('.cg-toolbar-start').hidden, true)
})

test('모르는 툴바 값은 버린다', () => {
  assert.deepEqual(normalizeSharedAppearance({ v: 1, toolbarStyle: 'x', tools: { filter: 'y', nope: true } }), normalizeSharedAppearance({ v: 1 }))
})

test('설정 창: 지금 값이 눌려 보이고, 고르면 바로 보이고 취소하면 되돌아간다', () => {
  const { grid, saved, host } = makeGrid()
  host.style.fontSize = '15px'
  grid.openSettings('text')
  // 아무도 크기를 안 정하면 사이트 글자 크기를 따르므로 그 크기가 눌려 있다
  assert.equal(document.querySelector('dialog [data-key="fontSize:15"]').title, '기본값')
  assert.equal(pressed('fontSize:15'), 'true')
  press('fontSize:13')
  assert.equal(pressed('fontSize:13'), 'true')
  assert.equal(pressed('fontSize:15'), 'false')
  assert.equal(grid.getAppearance().fontSize, 13)
  // 기본과 같은 값을 누르거나 되돌리기를 누르면 고른 것을 지운다
  press('fontSize:15')
  assert.equal(grid.getAppearance().fontSize, undefined)
  press('fontSize:13')
  press('undo:fontSize')
  assert.equal(grid.getAppearance().fontSize, undefined)
  press('fontSize:13')
  press('cancel')
  assert.equal(saved.value, null)
  assert.equal(document.querySelector('dialog'), null)
})

test('설정 창: 큰 글자·행 최소 높이·손잡이 크기는 CSS 변수로 나가고 저장된다', () => {
  const { grid, saved, host } = makeGrid()
  const _wrap = host.querySelector('.cg-wrap')
  grid.openSettings('text')
  press('fontSize:20')
  choose('rowHeight', 40)
  assert.equal(_wrap.style.getPropertyValue('--cg-font-size'), '20px')
  assert.equal(_wrap.style.getPropertyValue('--cg-row-height'), '40px')
  press('save')
  grid.openSettings('action')
  choose('handleSize', 'large')
  assert.equal(_wrap.style.getPropertyValue('--cg-handle-size'), '30px')
  press('save')
  assert.deepEqual([saved.value.appearance.fontSize, saved.value.appearance.rowHeight, saved.value.appearance.handleSize], [20, 40, 'large'])
  // 개발자가 크기를 정한 표에서도 사이트 크기로 돌아갈 수 있다
  const _b = makeGrid({ grid: { defaultAppearance: { fontSize: 'large' } } })
  _b.grid.setAppearance({ fontSize: 'site' })
  assert.equal(_b.host.querySelector('.cg-wrap').style.getPropertyValue('--cg-font-size'), '')
})

test('불러오는 중: 행이 없으면 회색 줄, 있으면 행은 두고 표시만, "없음" 문구는 끝난 뒤', () => {
  const { grid, host } = makeGrid({ grid: { rows: [], loading: true } })
  assert.equal(host.querySelectorAll('tr.cg-skeleton').length, 5)
  assert.equal(host.querySelector('.cg-empty'), null)
  assert.equal(host.querySelector('.cg-scroll').getAttribute('aria-busy'), 'true')
  grid.setOptions({ rows: [{ id: 1, name: '가', memo: '' }], loading: false })
  assert.equal(host.querySelectorAll('tr.cg-skeleton').length, 0)
  assert.equal(host.querySelector('.cg-loading').hidden, true)
  assert.equal(host.querySelector('.cg-scroll').hasAttribute('aria-busy'), false)
  grid.setLoading(true)
  assert.equal(grid.isLoading(), true)
  assert.equal(host.querySelectorAll('tr.cg-row').length, 1)
  assert.equal(host.querySelector('.cg-loading').textContent, '불러오는 중')
  grid.setOptions({ rows: [], loading: false })
  assert.ok(host.querySelector('.cg-empty'))
})

test('불러오는 중에 행을 비워도 페이지 줄 자리는 남고, 끝나면 다시 맞춰진다', () => {
  const { grid, host } = makeGrid({ grid: { paging: { pageSize: 1 } } })
  const _pager = host.querySelector('.cg-pager')
  grid.setOptions({ rows: [], loading: true })
  assert.equal(_pager.hidden, false)
  assert.ok(_pager.classList.contains('cg-pager-wait'))
  grid.setLoading(false)
  assert.equal(_pager.classList.contains('cg-pager-wait'), false)
})

test('설정 창 내 세팅: 적용은 취소해도 남고, [되돌리기]는 적용 전으로', () => {
  const { grid, saved } = makeGrid({ group: 'dialog' })
  grid.setAppearance({ density: 'compact' })
  const _id = grid.savePreset('촘촘')
  grid.setAppearance({ density: 'comfortable' })
  grid.openSettings('preset')
  press(`preset:apply:${_id}`)
  press('cancel')
  assert.equal(grid.getAppearance().density, 'compact')
  assert.equal(saved.value.appearance.density, 'compact')
  grid.setAppearance({ density: 'comfortable' })
  grid.openSettings('preset')
  press(`preset:apply:${_id}`)
  press('preset:undo')
  press('save')
  assert.equal(grid.getAppearance().density, 'comfortable')
})

test('설정 창 내 세팅: 지우기는 한 번 묻는다', () => {
  const { grid } = makeGrid({ group: 'ask' })
  const _id = grid.savePreset('하나')
  grid.openSettings('preset')
  press(`preset:remove:${_id}`)
  assert.equal(grid.getPresets().presets.length, 1)
  press(`preset:ok:${_id}`)
  assert.equal(grid.getPresets().presets.length, 0)
  press('save')
})

test('설정 창 컬럼: 너비를 숫자로 넣고 비우면 기본, 최소 너비 아래는 최소로', () => {
  const { grid, saved } = makeGrid()
  grid.openSettings()
  press('set:name')
  assert.equal(document.querySelector('dialog [data-key="width:name"]').placeholder, '기본 자동')
  press('set:memo')
  assert.equal(document.querySelector('dialog [data-key="width:name"]'), null)
  const _input = document.querySelector('dialog [data-key="width:memo"]')
  assert.equal(_input.placeholder, '기본 120')
  const _type = (value) => { _input.value = value; _input.dispatchEvent(new Event('change')) }
  _type('5')
  assert.equal(_input.value, '40')
  _type('120')
  press('save')
  assert.equal(saved.value.columns.find((c) => c.key === 'memo').width, 120)
  grid.openSettings()
  press('width-reset-all')
  press('save')
  assert.equal(saved.value.columns.find((c) => c.key === 'memo').width, undefined)
})

// 묶음 두 단계: 거래 › 주문(번호·날짜)·거래 › 상대(거래처), 상품(품명·단가 숨김), 상태
const GROUPED = [
  { key: 'no', title: '번호', group: ['거래', '주문'], hideable: false }, { key: 'day', title: '날짜', group: ['거래', '주문'], filter: 'date' }, { key: 'who', title: '거래처', group: ['거래', '상대'] },
  { key: 'name', title: '품명', group: '상품' }, { key: 'price', title: '단가', group: '상품', align: 'right', visible: false }, { key: 'state', title: '상태' },
]
const openGrouped = (options = {}) => {
  const _made = makeGrid({ ...options, grid: { columns: GROUPED, ...options.grid } })
  _made.grid.openSettings()
  return _made
}
/** 목록에 보이는 차례. | = 고정선 */
const rowsOf = () => [...document.querySelectorAll('dialog .cg-chooser-item, dialog .cg-chooser-line')].map((x) => x.dataset.item ?? '|').join(' ')
const key = (name, code) => document.querySelector(`dialog [data-key="${name}"]`).dispatchEvent(new KeyboardEvent('keydown', { key: code, bubbles: true, cancelable: true }))
const pointer = (target, type, clientY) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientY }))

test('설정 창 컬럼: 묶음은 합친 칸으로, 잡은 칸만큼 옮긴다', () => {
  const { saved } = openGrouped()
  assert.equal(rowsOf(), 'no day who name state')
  assert.deepEqual([...document.querySelectorAll('dialog .cg-chooser-group-name')].map((x) => x.textContent), ['거래', '주문', '상대', '상품'])
  // 컬럼은 묶음 안에서만
  key('num:day', 'ArrowUp')
  key('num:day', 'ArrowUp')
  assert.equal(rowsOf(), 'day no who name state')
  assert.equal(document.activeElement.dataset.key, 'num:day')
  // 안쪽 묶음은 바깥 묶음 안에서, 바깥 묶음은 통째로
  key('name:거래/상대', 'ArrowUp')
  key('name:거래/상대', 'ArrowUp')
  assert.equal(rowsOf(), 'who day no name state')
  key('name:거래', 'ArrowDown')
  assert.equal(rowsOf(), 'name who day no state')
  // 끌기: 묶음 이름을 잡고 맨 아래로
  const _name = document.querySelector('dialog [data-key="name:상품"]')
  pointer(_name, 'pointerdown', 10)
  pointer(window, 'pointermove', 200)
  pointer(window, 'pointerup', 200)
  assert.equal(rowsOf(), 'who day no state name')
  press('save')
  // 숨긴 단가는 자기 묶음 뒤에 남는다
  assert.deepEqual(saved.value.columns.map((c) => c.key), ['who', 'day', 'no', 'state', 'name', 'price'])
})

test('설정 창 컬럼: 빼면 숨긴 컬럼으로, 누르면 자기 묶음 끝에. 항상 보임은 남는다', () => {
  const { saved } = openGrouped()
  assert.equal(document.querySelector('dialog [data-key="remove:no"]'), null)
  press('group-remove:거래')
  assert.equal(rowsOf(), 'no name state')
  press('add:price')
  assert.equal(rowsOf(), 'no name price state')
  press('add:day')
  assert.equal(rowsOf(), 'no day name price state')
  press('save')
  assert.deepEqual(saved.value.columns.map((c) => [c.key, c.visible]), [['no', true], ['day', true], ['who', false], ['name', true], ['price', true], ['state', true]])
})

test('설정 창 컬럼: 머리글 묶음 줄을 체크로 켜고 끈다', () => {
  const _names = () => [...document.querySelectorAll('dialog .cg-chooser-options label')].map((x) => x.textContent.trim())
  const _checks = () => [...document.querySelectorAll('dialog [data-key^="header-rows:"]')].map((x) => x.checked)
  const { host, saved } = openGrouped()
  const _heads = () => [...host.querySelectorAll('thead th')].map((x) => x.textContent.trim())
  assert.deepEqual(_names(), ['대분류', '중분류'])
  assert.deepEqual(_checks(), [true, true])
  press('header-rows:2')
  assert.deepEqual(_checks(), [false, false])
  press('header-rows:3')
  assert.deepEqual(_checks(), [true, true])
  press('header-rows:3')
  assert.deepEqual(_checks(), [false, true])
  assert.equal(_heads().some((x) => x.startsWith('거래') && !x.startsWith('거래처')), false)
  assert.equal(_heads().some((x) => x.startsWith('주문')), true)
  press('save')
  assert.equal(saved.value.headerRows, 2)
  const _single = makeGrid({ grid: { columns: [{ key: 'id', title: '번호', group: '기본' }, { key: 'name', title: '이름' }] } })
  _single.grid.openSettings()
  assert.deepEqual(_names(), ['대분류'])
  press('cancel')
})

test('설정 창 컬럼: 마지막 하나는 뺄 수 없다', () => {
  const { grid } = makeGrid({ grid: { columns: [{ key: 'id', title: '번호' }, { key: 'name', title: '이름' }] } })
  grid.openSettings()
  press('remove:id')
  assert.equal(rowsOf(), 'name')
  assert.equal(document.querySelector('dialog [data-key="remove:name"]').disabled, true)
  press('cancel')
})

test('설정 창 컬럼: 고정은 체크를 켜면 선이 나오고, 컬럼이 선을 넘으면 고정 수가 바뀐다', () => {
  const { grid, saved } = openGrouped()
  const _check = () => document.querySelector('dialog [data-key="freeze"]')
  assert.equal(_check().checked, false)
  _check().click()
  assert.equal(rowsOf(), 'no | day who name state')
  key('num:day', 'ArrowUp') // 선을 넘음: 고정 2
  assert.equal(rowsOf(), 'no day | who name state')
  press('remove:day') // 고정된 컬럼을 빼면 1
  assert.equal(rowsOf(), 'no | who name state')
  press('add:day') // 주문 묶음 끝 = 선 바로 뒤
  assert.equal(rowsOf(), 'no | day who name state')
  _check().click()
  assert.equal(rowsOf(), 'no day who name state')
  _check().click()
  press('save')
  assert.equal(saved.value.freeze, 1)
  // 이미 고정된 표는 켜진 채로 열린다. 취소하면 그대로
  grid.openSettings()
  assert.equal(_check().checked, true)
  _check().click()
  press('cancel')
  assert.equal(saved.value.freeze, 1)
  assert.equal(grid.getFreeze(), 1)
})

test('설정 창 컬럼: 고정선이 옮긴 묶음 안에 있으면 고정 수는 그대로', () => {
  openGrouped({ saved: { v: 1, freeze: 1 } })
  key('name:거래', 'ArrowDown')
  assert.equal(rowsOf(), 'name | no day who state')
  press('cancel')
})

test('설정 창 컬럼: 줄 수는 글자 컬럼에만, 이미 정한 컬럼에는 늘', () => {
  const _has = (name) => { press(`set:${name}`); return !!document.querySelector(`dialog [data-key="lines:${name}"]`) }
  openGrouped()
  assert.deepEqual(['name', 'day'].map(_has), [true, false])
  press('cancel')
  openGrouped({ saved: { v: 1, columns: GROUPED.map((c) => ({ key: c.key, visible: true, ...(c.key === 'day' ? { lines: 1 } : {}) })) } })
  assert.deepEqual(['price', 'day'].map(_has), [false, true])
  press('cancel')
})

test('설정 창 컬럼: 줄 수는 지금 보이는 대로 나오고, 그것을 고르면 저장하지 않는다', () => {
  const _open = (saved) => { openGrouped({ saved }); press('set:name'); return document.querySelector('dialog [data-key="lines:name"]') }
  const _shown = (select) => select.selectedOptions[0].textContent
  const _pick = (select, text) => { select.value = [...select.options].find((o) => o.textContent === text).value; select.dispatchEvent(new Event('change')) }
  let _select = _open(null)
  assert.deepEqual([[..._select.options].map((o) => o.textContent), _shown(_select)], [['1줄', '2줄', '3줄', '모두'], '3줄']) // 정하지 않은 글자 컬럼은 최대 3줄
  _pick(_select, '모두')
  assert.equal(_shown(_select), '모두')
  press('cancel')
  _select = _open({ v: 1, appearance: { cellText: 'clip' } })
  assert.equal(_shown(_select), '1줄')
  press('cancel')
  _select = _open({ v: 1, columns: GROUPED.map((c) => ({ key: c.key, visible: true, ...(c.key === 'name' ? { lines: 0 } : {}) })) })
  assert.equal(_shown(_select), '모두')
  press('cancel')
})

test('설정 창 컬럼: 묶음 규칙이 없는 표(groupMove: free)는 묶음 밖으로도 옮긴다', () => {
  openGrouped({ grid: { groupMove: 'free' } })
  key('num:state', 'ArrowUp')
  key('num:state', 'ArrowUp')
  assert.equal(rowsOf(), 'no day state who name')
  assert.deepEqual([...document.querySelectorAll('dialog .cg-chooser-group-name')].map((x) => x.textContent), ['거래', '주문', '거래', '상대', '상품'])
  press('cancel')
})

test('설정 창 컬럼: 15개가 넘으면 찾기. 보이는 컬럼과 숨긴 컬럼에서 같이 찾는다', () => {
  const { grid } = makeGrid({ grid: { columns: Array.from({ length: 16 }, (_, i) => ({ key: `c${i}`, title: `항목 ${i}`, visible: i < 12 })) } })
  grid.openSettings()
  const _search = document.querySelector('dialog .cg-chooser-search')
  _search.value = '항목 1'
  _search.dispatchEvent(new Event('input'))
  assert.equal(rowsOf(), 'c1 c10 c11')
  assert.deepEqual([...document.querySelectorAll('dialog .cg-chooser-add')].map((x) => x.dataset.key), ['add:c12', 'add:c13', 'add:c14', 'add:c15'])
  key('num:c10', 'ArrowUp') // 찾는 중에는 옮기지 않는다
  assert.equal(rowsOf(), 'c1 c10 c11')
  press('cancel')
})

/** 떨구기: jsdom에는 배치가 없으므로 포인터 밑 요소와 위·아래 절반을 정해 준다 */
const dropOn = (from, to, half = 'after') => {
  const _to = document.querySelector(to)
  const _old = document.elementFromPoint
  document.elementFromPoint = () => _to
  // 모든 상자가 0,0이라 clientY가 0보다 크면 아래 절반, 아니면 위 절반
  const _y = half === 'after' ? 60 : -60
  pointer(document.querySelector(from), 'pointerdown', 10)
  pointer(window, 'pointermove', _y)
  pointer(window, 'pointerup', _y)
  document.elementFromPoint = _old
}
const N = (name) => `dialog [data-key="${name}"]`
const I = (name) => `dialog [data-item="${name}"]`
/** 묶음 이름 칸 (빈 묶음도) */
const C = (...path) => `dialog .cg-chooser-group[data-path='${JSON.stringify(path)}'] > .cg-chooser-group-cell`
const groupsOf = (grid) => Object.fromEntries(grid.getColumns().filter((r) => r.group).map((r) => [r.column.key, r.group.join('/')]))

test('다른 분류로 이동: 체크를 켜야 되고, 떨군 묶음이 새 소속이 된다', () => {
  const { grid, host, saved } = openGrouped()
  assert.equal(document.querySelector(N('regroup')).checked, false)
  dropOn(N('num:day'), C('상품')) // 꺼져 있으면 자기 묶음 안에서만
  assert.deepEqual(groupsOf(grid), {})
  press('regroup')
  dropOn(N('num:day'), C('상품')) // 이름 칸 = 그 묶음 끝
  assert.equal(rowsOf(), 'no who name day state')
  dropOn(N('num:state'), I('who'), 'before') // 줄 위 = 그 줄 앞
  assert.equal(rowsOf(), 'no state who name day')
  dropOn(N('num:name'), 'dialog .cg-chooser-list > .cg-chooser-vacant:not(.cg-chooser-group)') // 묶음 밖 자리
  assert.equal(rowsOf(), 'no state who day name')
  assert.equal(document.querySelector('dialog .cg-chooser-tag'), null)
  press('save')
  assert.deepEqual(groupsOf(grid), { day: '상품', state: '거래/상대', name: '' })
  assert.deepEqual(saved.value.columns.find((c) => c.key === 'name').group, [])
  assert.equal(saved.value.columns.find((c) => c.key === 'who').group, undefined)
  // 표 머리글과 엑셀도 새 소속으로
  assert.deepEqual([...host.querySelectorAll('thead th.cg-group')].map((x) => `${x.textContent}${x.colSpan}`).sort(), ['거래3', '상대2', '상품1', '주문1'])
  const _table = grid.getExportTable()
  assert.deepEqual(_table.columns.find((c) => c.key === 'state').groups, ['거래', '상대'])
  // 표에서 옮길 때는 새 묶음 안에서만 움직이고, 소속은 남는다
  grid.moveColumn('state', null)
  assert.deepEqual(saved.value.columns.filter((c) => c.visible).map((c) => c.key), ['no', 'who', 'state', 'day', 'name'])
  assert.equal(groupsOf(grid).state, '거래/상대')
  // 다시 열면 꺼져 있고, 초기화하면 개발자가 정한 묶음으로
  grid.openSettings()
  assert.equal(document.querySelector(N('regroup')).checked, false)
  press('reset')
  press('save')
  assert.deepEqual(groupsOf(grid), {})
})

test('다른 분류로 이동: 안쪽 묶음은 숨긴 컬럼까지 통째로, 빈 묶음은 떨굴 자리로 남는다', () => {
  const { grid } = openGrouped()
  press('remove:day')
  press('regroup')
  dropOn(N('name:거래/주문'), C('상품'))
  assert.equal(rowsOf(), 'who name no state')
  assert.ok(document.querySelector(C('거래', '주문'))) // 빈 자리
  press('add:day')
  assert.equal(rowsOf(), 'who name no day state')
  dropOn(N('num:who'), C('상품', '주문'))
  assert.equal(rowsOf(), 'name no day who state')
  // 거래가 통째로 비었어도 되돌릴 수 있다
  dropOn(N('name:상품/주문'), C('거래'))
  assert.equal(rowsOf(), 'name state no day who')
  press('save')
  assert.deepEqual(groupsOf(grid), { who: '거래/주문' })
})

test('다른 분류로 이동: 바깥 묶음은 다른 묶음에 들어가지 않는다', () => {
  const { grid } = openGrouped()
  press('regroup')
  dropOn(N('name:상품'), C('거래'))
  press('save')
  assert.deepEqual(groupsOf(grid), {})
})

test('다른 분류로 이동: 고정선을 넘으면 고정 수가 바뀐다, 취소하면 그대로', () => {
  const { grid, saved } = openGrouped({ saved: { v: 1, freeze: 1 } })
  press('regroup')
  dropOn(N('num:state'), I('no'), 'before')
  assert.equal(rowsOf(), 'state no | day who name')
  dropOn(N('num:state'), C('상품'))
  assert.equal(rowsOf(), 'no | day who name state')
  press('cancel')
  assert.deepEqual(saved.value, { v: 1, freeze: 1 })
  assert.deepEqual(groupsOf(grid), {})
})

test('다른 분류로 이동: 개발자가 끄거나(columnRegroup) 묶음 이름을 바꾸면 정의대로', () => {
  const _saved = { v: 1, columns: GROUPED.map((c) => ({ key: c.key, visible: true, ...(c.key === 'state' ? { group: ['거래', '주문'] } : {}) })) }
  const _on = openGrouped({ saved: structuredClone(_saved) })
  assert.deepEqual(groupsOf(_on.grid), { state: '거래/주문' })
  press('cancel')
  const _off = openGrouped({ saved: structuredClone(_saved), grid: { columnRegroup: false } })
  assert.equal(document.querySelector(N('regroup')), null)
  assert.deepEqual(groupsOf(_off.grid), {})
  press('cancel')
  const _renamed = makeGrid({ saved: structuredClone(_saved), grid: { columns: GROUPED.map((c) => (c.group?.[1] === '주문' ? { ...c, group: ['거래', '접수'] } : c)) } })
  assert.deepEqual(groupsOf(_renamed.grid), {})
})

test('설정 창: 저장 안내는 아래 단추 줄에, 바로 저장되는 내 세팅에는 없다', () => {
  const { grid } = makeGrid()
  const _hint = () => document.querySelector('dialog .cg-chooser-foot .cg-set-save-hint')?.textContent
  grid.openSettings()
  assert.equal(_hint(), '[저장]을 눌러야 저장됩니다.')
  assert.equal(document.querySelectorAll('dialog .cg-set-save-hint').length, 1)
  press('nav:preset')
  assert.equal(_hint(), undefined)
  press('nav:look')
  assert.equal(_hint(), '[저장]을 눌러야 저장됩니다.')
  press('cancel')
})

test('설정 창: [초기화]는 화면 제목 옆에 있고 그 화면만 되돌린다', () => {
  const { grid, saved } = makeGrid({ saved: { v: 1, appearance: { v: 1, fontSize: 'large', striped: false, dev: [] } } })
  const _reset = () => document.querySelector('dialog .cg-set-content-head > [data-key="reset"]')
  grid.openSettings('look')
  assert.equal(document.querySelector('dialog .cg-set-content-title').textContent, '스타일')
  assert.equal(_reset().textContent, '초기화')
  assert.equal(_reset().getAttribute('aria-label'), '초기화: 스타일')
  assert.equal(document.querySelector('dialog .cg-chooser-foot [data-key="reset"]'), null)
  press('nav:columns')
  assert.equal(_reset().textContent, '초기화')
  press('nav:preset')
  assert.equal(_reset(), null)
  press('nav:look')
  press('reset')
  press('save')
  assert.equal(saved.value.appearance.fontSize, 'large')
  assert.equal(saved.value.appearance.striped, undefined)
})

/** 칸이 화면에서 한 번이라도 떼어지면 한글 조합이 끊긴다 */
const watchRemoved = (el) => {
  const _records = new window.MutationObserver(() => {})
  _records.observe(document.body, { childList: true, subtree: true })
  return () => _records.takeRecords().some((r) => [...r.removedNodes].some((n) => n === el || n.contains(el)))
}

test('설정 찾기: 글자를 치는 동안 찾기 칸을 떼지 않는다 (한글 조합·커서 유지)', () => {
  const { grid } = makeGrid()
  grid.openSettings('look')
  const _search = document.querySelector('dialog .cg-set-search')
  _search.focus()
  const _wasRemoved = watchRemoved(_search)
  for (const text of ['ㄴ', '나', '날', '날짜']) {
    _search.value = text
    _search.dispatchEvent(new window.Event('input', { bubbles: true }))
    assert.equal(document.activeElement, _search)
  }
  assert.equal(_wasRemoved(), false)
  assert.ok(document.querySelector('dialog .cg-set-results'))
  press('cancel')
})

test('필터 칸: 치는 동안 행이 0이 되어 머리글을 다시 그려도 그 칸은 떼지 않는다', () => {
  const { grid } = makeGrid({ grid: { filterRow: true } })
  const _input = [...document.querySelectorAll('.cg-filter-input')].at(-1)
  const _key = _input.dataset.filterKey
  const _table = _input.closest('table')
  _input.focus()
  const _wasRemoved = watchRemoved(_input)
  for (const text of ['없는값', '']) {
    _input.value = text
    grid.setFilters(text ? { [_key]: { text } } : {})
    assert.equal(document.activeElement, _input)
    assert.equal(_table.querySelectorAll('thead').length, 1)
    assert.equal(_table.querySelectorAll('.cg-filter-row').length, 1)
    assert.equal(_table.firstElementChild.tagName, 'THEAD')
    assert.equal([..._table.tHead.rows].at(-1).className, 'cg-filter-row')
  }
  assert.equal(_wasRemoved(), false)
})

const numbersOf = (host) => [...host.querySelectorAll('tbody > tr.cg-row > .cg-num')].map((x) => Number(x.textContent))

test('행 번호: 컬럼 화면에서 모양을 고르고 끈다. 개발자가 켠 표에서도 끌 수 있다', () => {
  const _now = () => document.querySelector('dialog .cg-chooser-tools select[data-key="rowNumbers"]').value
  const _a = makeGrid()
  assert.equal(_a.host.querySelector('.cg-num'), null)
  _a.grid.openSettings('columns')
  assert.equal(_now(), 'off')
  choose('rowNumbers', 'box')
  assert.equal(_now(), 'box')
  assert.deepEqual([_a.grid.getAppearance().rowNumbers, _a.grid.getAppearance().rowMark], [true, 'box'])
  choose('rowNumbers', 'plain')
  assert.equal(_now(), 'plain')
  assert.ok(numbersOf(_a.host).length > 1)
  assert.deepEqual(numbersOf(_a.host), numbersOf(_a.host).map((_, i) => i + 1))
  press('nav:look')
  assert.equal(document.querySelector('dialog [data-key^="rowNumbers"]'), null)
  press('save')
  assert.equal(_a.saved.value.appearance.rowNumbers, true)
  _a.grid.openSettings('columns')
  assert.equal(_now(), 'plain')
  press('reset')
  assert.equal(_now(), 'off')
  assert.equal(_a.host.querySelector('.cg-num'), null)
  press('cancel')
  assert.ok(_a.host.querySelector('.cg-num'))
  const _b = makeGrid({ grid: { rowNumbers: true } })
  _b.grid.openSettings('columns')
  assert.equal(_now(), 'plain')
  choose('rowNumbers', 'off')
  press('save')
  assert.equal(_b.host.querySelector('.cg-num'), null)
  assert.equal(_b.saved.value.appearance.rowNumbers, false)
})

test('행 번호: 설정 찾기에서도 나오고 켤 수 있다', () => {
  const _a = makeGrid()
  _a.grid.openSettings()
  const _input = document.querySelector('dialog [data-key="search"]')
  _input.value = '번호'
  _input.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.ok(document.querySelector('dialog [data-key="go:columns"]'))
  choose('rowNumbers', 'plain')
  assert.ok(_a.host.querySelector('.cg-num'))
  press('go:columns')
  assert.equal(document.querySelector('dialog .cg-chooser-tools select[data-key="rowNumbers"]').value, 'plain')
  press('cancel')
  assert.equal(_a.host.querySelector('.cg-num'), null)
})

test('설정 창 모두 처음으로: 컬럼·모양은 지우고 필터·취소선은 남긴다, 취소하면 되돌아간다', () => {
  const _before = { v: 1, columns: [{ key: 'memo', visible: true, width: 200 }, { key: 'id', visible: true }, { key: 'name', visible: false }], freeze: 1, appearance: { v: 1, fontSize: 'large', dev: [] }, marks: { strike: ['1'] } }
  const { grid, saved } = makeGrid({ saved: structuredClone(_before) })
  grid.openSettings('more')
  press('reset-all')
  press('cancel')
  assert.deepEqual(saved.value, _before)
  grid.openSettings('more')
  press('reset-all')
  press('save')
  assert.deepEqual(saved.value, { v: 1, marks: { strike: ['1'] } })
})

test('설정 창 내 세팅: 되돌린 뒤 취소하면 창을 열기 전으로 (적용 전에 바꾸던 것도 버림)', () => {
  const { grid, saved } = makeGrid({ group: 'undo-cancel' })
  grid.setAppearance({ density: 'compact' })
  const _id = grid.savePreset('촘촘')
  grid.setAppearance({ density: 'comfortable' })
  grid.openSettings('text')
  press('fontSize:17')
  press('nav:preset')
  press(`preset:apply:${_id}`)
  press('preset:undo')
  press('cancel')
  assert.deepEqual(saved.value.appearance, { v: 1, density: 'comfortable', dev: [] })
})

test('설정 창 내 세팅: 한글을 조합하는 중의 Enter로는 저장하지 않는다', () => {
  const { grid } = makeGrid({ group: 'ime' })
  grid.openSettings('preset')
  const _enter = (isComposing) => document.querySelector('dialog [data-key="preset:new"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing, bubbles: true, cancelable: true }))
  _enter(true)
  assert.equal(grid.getPresets().presets.length, 0)
  _enter(false)
  assert.equal(grid.getPresets().presets.length, 1)
  press('save')
})

test('한 줄로 보기: 쪽 번호가 먼저 바뀌고 행이 나중에 와도 쪽 넘김으로 본다', () => {
  const _page = (n) => [{ id: n * 10, name: `${n}쪽`, memo: '' }]
  const { grid } = makeGrid({ grid: { rows: _page(1), paging: { mode: 'server', total: 3, page: 1, pageSizes: [1] }, defaultAppearance: { oneLine: true } } })
  const _paging = (page, total = 3) => ({ mode: 'server', total, page, pageSizes: [1] })
  const _first = grid.fitEpoch.value
  grid.setOptions({ paging: _paging(2) })
  grid.setOptions({ rows: _page(2) })
  assert.equal(grid.fitEpoch.value, _first)
  // 불러오는 동안 비웠다가 채우는 화면
  grid.setOptions({ rows: [], paging: _paging(3) })
  grid.setOptions({ rows: _page(3) })
  assert.equal(grid.fitEpoch.value, _first)
  // 다시 조회하면 처음부터 맞춘다
  grid.setOptions({ rows: _page(1), paging: _paging(1, 2) })
  assert.equal(grid.fitEpoch.value, _first + 1)
})

test('서버 저장소: 읽는 동안 저장했으면 늦게 온 옛 값으로 사본을 덮지 않는다', async () => {
  localStorage.setItem('comb-grid:http:race', JSON.stringify({ v: 1, pageSize: 10 }))
  let _answer
  const _store = httpSettingsStore({
    url: (id) => `/cfg/${id}`, debounce: 1,
    fetch: (_url, init) => (init.method === 'PUT' ? Promise.resolve({ ok: true, text: async () => '' }) : new Promise((resolve) => { _answer = () => resolve({ ok: true, text: async () => '{"v":1,"pageSize":10}' }) })),
  })
  _store.load('race')
  await _store.save('race', { v: 1, pageSize: 50 })
  _answer()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(JSON.parse(localStorage.getItem('comb-grid:http:race')).pageSize, 50)
})

test('머리글 ⋮ 메뉴: 줄 수를 쓰지 않는 컬럼(체크 칸)에는 줄 수 항목이 없다', () => {
  const { host } = makeGrid({ grid: { columnSelect: true, columns: [{ key: 'id', title: '번호' }, { key: 'ok', title: '확인', editor: 'checkbox', editable: true }] } })
  const _count = (index) => {
    host.querySelectorAll('.cg-head-menu')[index].click()
    return document.querySelectorAll('.cg-head-menu-item[role="menuitemradio"]').length
  }
  assert.equal(_count(0), 5)
  document.body.click()
  assert.equal(_count(1), 0)
})

test('표에만 있는 항목: 합계는 스위치로, 기본과 같아지면 고른 것을 지운다', () => {
  const { grid, saved } = makeGrid({ grid: { columns: [{ key: 'id', title: '번호', summary: 'sum' }] } })
  const _isOn = () => document.querySelector('dialog [data-key="summary:switch"]').getAttribute('aria-checked')
  grid.openSettings('page')
  assert.equal(_isOn(), 'true')
  press('summary:switch')
  assert.equal(_isOn(), 'false')
  assert.equal(saved.value.summary, false)
  press('summary:switch')
  assert.equal(saved.value, null)
  press('summary:switch')
  press('undo:summary')
  assert.equal(saved.value, null)
  press('save')
})
