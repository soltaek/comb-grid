import { test } from 'node:test'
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

test('설정 창: 맨 앞 "기본 (값)", 고르면 바로 보이고 취소하면 되돌아간다', () => {
  const { grid, saved, host } = makeGrid()
  host.style.fontSize = '15px'
  grid.openSettings('text')
  // 아무도 크기를 안 정하면 사이트 글자 크기를 따르므로 그 크기를 보인다
  assert.equal(document.querySelector('dialog [data-key="fontSize:default"]').textContent, '기본 (사이트 크기 15)')
  assert.equal(pressed('fontSize:default'), 'true')
  press('fontSize:normal')
  assert.equal(pressed('fontSize:normal'), 'true')
  assert.equal(pressed('fontSize:default'), 'false')
  assert.equal(grid.getAppearance().fontSize, 'normal')
  press('cancel')
  assert.equal(saved.value, null)
  assert.equal(document.querySelector('dialog'), null)
})

test('설정 창: 큰 글자·행 최소 높이·손잡이 크기는 CSS 변수로 나가고 저장된다', () => {
  const { grid, saved, host } = makeGrid()
  const _wrap = host.querySelector('.cg-wrap')
  grid.openSettings('text')
  press('fontSize:huge')
  press('rowHeight:40')
  assert.equal(_wrap.style.getPropertyValue('--cg-font-size'), '20px')
  assert.equal(_wrap.style.getPropertyValue('--cg-row-height'), '40px')
  press('save')
  grid.openSettings('action')
  press('handleSize:large')
  assert.equal(_wrap.style.getPropertyValue('--cg-handle-size'), '24px')
  press('save')
  assert.deepEqual([saved.value.appearance.fontSize, saved.value.appearance.rowHeight, saved.value.appearance.handleSize], ['huge', 40, 'large'])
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
  const _input = document.querySelector('dialog [data-key="width:memo"]')
  assert.equal(_input.placeholder, '기본 120')
  assert.equal(document.querySelector('dialog [data-key="width:name"]').placeholder, '기본 자동')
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
  press('fontSize:large')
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

test('표에만 있는 항목: 합계·합치기도 기본과 같은 값을 고르면 남고 기본으로 되돌릴 수 있다', () => {
  const { grid, saved } = makeGrid({ grid: { columns: [{ key: 'id', title: '번호', summary: 'sum' }] } })
  grid.openSettings('page')
  assert.equal(pressed('summary:default'), 'true')
  press('summary:true')
  assert.equal(saved.value.summary, true)
  press('summary:default')
  assert.equal(saved.value, null)
  press('save')
})
