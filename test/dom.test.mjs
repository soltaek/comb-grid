// DOM 시험 (jsdom): 회사 버그 리포트 CG-B01·B02, Vue 부품. 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
dom.window.ResizeObserver ??= g.ResizeObserver

const { CombGrid } = await import('../dist/index.js')
const columns = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true }]
const host = () => document.body.appendChild(document.createElement('div'))
const count = (c) => `추가 ${c.added.length} · 수정 ${c.modified.length} · 삭제 ${c.removed.length}`

test('CG-B01: 빈 rows로 만든 뒤 setRows로 불러오면 바뀐 것 없음, 다시 조회는 reset으로', () => {
  const grid = new CombGrid(host(), { rowKey: 'id', rows: [], trackChanges: true, settings: false, columns })
  grid.setRows([{ id: 1, name: '가' }, { id: 2, name: '나' }, { id: 3, name: '다' }])
  assert.equal(count(grid.getChanges()), '추가 0 · 수정 0 · 삭제 0')
  grid.setRows([{ id: 4, name: '라' }, { id: 5, name: '마' }], { reset: true })
  assert.equal(count(grid.getChanges()), '추가 0 · 수정 0 · 삭제 0')
  // reset 없이 다른 행을 넣으면 기준은 그대로 (새로 불러온 것인지 그리드는 모른다)
  grid.setRows([{ id: 6, name: '바' }])
  assert.equal(count(grid.getChanges()), '추가 1 · 수정 0 · 삭제 2')
  grid.destroy()
})

test('CG-B01 추가: 편집 결과를 가공한 새 배열로 돌려줘도 바뀐 것이 남는다', () => {
  let grid
  grid = new CombGrid(host(), {
    rowKey: 'id', rows: [{ id: 1, name: '가' }, { id: 2, name: '나' }], trackChanges: true, settings: false, columns,
    onRowsChange: (rows) => grid.setRows(rows.map((r) => ({ ...r, touched: true }))),
  })
  grid.view.handlers.edit({ rowKey: '1', colKey: 'name' }, '다')
  const changes = grid.getChanges()
  assert.equal(changes.modified.length, 2, '가공으로 칸이 늘어난 행도 수정으로 잡힌다')
  assert.equal(changes.modified[0].name, '다')
  assert.equal(changes.added.length + changes.removed.length, 0)
  grid.destroy()
})

test('CG-B01 추가: rowsVersion이 바뀌면 새로 불러온 것 (React·Vue처럼 rows로 넘기는 곳)', () => {
  const grid = new CombGrid(host(), { rowKey: 'id', rows: [{ id: 1, name: '가' }], rowsVersion: 1, trackChanges: true, settings: false, columns })
  grid.setOptions({ rows: [{ id: 2, name: '나' }] })
  assert.equal(count(grid.getChanges()), '추가 1 · 수정 0 · 삭제 1')
  grid.setOptions({ rows: [{ id: 3, name: '다' }], rowsVersion: 2 })
  assert.equal(count(grid.getChanges()), '추가 0 · 수정 0 · 삭제 0')
  grid.setOptions({ rows: [{ id: 3, name: '라' }], rowsVersion: 2 })
  assert.equal(count(grid.getChanges()), '추가 0 · 수정 1 · 삭제 0')
  grid.destroy()
})

test('CG-B01: 편집으로 낸 rows를 그대로 돌려주면(React·Vue 부모) 바뀐 것이 남는다', () => {
  let grid
  grid = new CombGrid(host(), {
    rowKey: 'id', rows: [{ id: 1, name: '가' }, { id: 2, name: '나' }], trackChanges: true, settings: false, columns,
    onRowsChange: (rows) => grid.setRows(rows),
  })
  grid.addRow({ id: 3, name: '다' })
  grid.removeRows(['1'])
  assert.equal(count(grid.getChanges()), '추가 1 · 수정 0 · 삭제 1')
  grid.acceptChanges()
  assert.equal(count(grid.getChanges()), '추가 0 · 수정 0 · 삭제 0')
  grid.destroy()
})

test('CG-B02: <comb-grid> 속성을 바꿔도 .options로 준 toolbar·readOnly 유지', async () => {
  const { defineCombGridElement } = await import('../dist/element.js')
  defineCombGridElement()
  const el = document.createElement('comb-grid')
  el.setAttribute('row-key', 'id')
  document.body.appendChild(el)
  el.options = { toolbar: ['excel'], readOnly: true, settings: false }
  el.columns = columns
  el.rows = [{ id: 1, name: '가' }]
  el.setAttribute('max-height', '300')
  assert.deepEqual(el.core.options.toolbar, ['excel'])
  assert.equal(el.core.options.readOnly, true)
  assert.equal(el.core.options.maxHeight, 300)
  el.remove()
})

test('<comb-grid>: options 안에 넣은 columns·rows는 붙기 전에 줘도 남고, 속성을 바꿔도 처음 행으로 돌아가지 않는다', async () => {
  const { defineCombGridElement } = await import('../dist/element.js')
  defineCombGridElement()
  const options = () => ({ rowKey: 'id', settings: false, columns, rows: [{ id: 1, name: '가' }, { id: 2, name: '나' }] })
  const before = document.createElement('comb-grid')
  before.options = options()
  document.body.appendChild(before)
  const after = document.createElement('comb-grid')
  document.body.appendChild(after)
  after.options = options()
  for (const el of [before, after]) {
    assert.equal(el.rows.length, 2)
    el.rows = [{ id: 3, name: '다' }]
    el.setAttribute('max-height', '300')
    assert.deepEqual(el.rows.map((r) => r.id), [3])
    el.remove()
  }
})

test('같은 행 배열을 옵션으로 다시 넘기면(React 부모가 다시 그릴 때) 보던 페이지와 되돌리기 기록이 남는다', () => {
  const make = () => Array.from({ length: 50 }, (_, i) => ({ id: i + 1, title: `행 ${i + 1}` }))
  let rows = make()
  const box = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(box, { rowKey: 'id', rows, settings: false, columns: [{ key: 'title', title: '제목', editable: true }], paging: { mode: 'local', pageSizes: [20] }, onRowsChange: (next) => { rows = next } })
  grid.setPage(2)
  grid.setOptions({ rows })
  assert.equal(grid.getPage(), 2)
  grid.setCellText({ rowKey: '21', colKey: 'title' }, '고침')
  assert.equal(grid.undoStack.length, 1)
  grid.setOptions({ rows })
  grid.setOptions({ rows })
  assert.equal(grid.undoStack.length, 1)
  assert.equal(grid.getPage(), 2)
  rows = make()
  grid.setOptions({ rows })
  assert.equal(grid.getPage(), 1, '새 배열은 새 검색 결과')
  assert.equal(grid.undoStack.length, 0)
  grid.setPage(2)
  grid.setRows(rows)
  assert.equal(grid.getPage(), 1, 'setRows는 같은 배열이어도 새로 넘긴 것')
  grid.destroy()
  box.remove()
})

test('CG-F02: 서버 설정 저장은 창을 닫으면(pagehide) 기다리지 않고 keepalive로 바로 보낸다', async () => {
  const { httpSettingsStore } = await import('../dist/index.js')
  const calls = []
  const store = httpSettingsStore({ url: (id) => `/api/${id}`, cache: false, debounce: 10_000, fetch: async (url, init) => { calls.push({ url, ...init }); return { ok: true, text: async () => '' } } })
  const saved = store.save('a', { v: 1, columns: [] })
  assert.equal(calls.length, 0, '디바운스 동안은 안 보냄')
  window.dispatchEvent(new window.Event('pagehide'))
  await saved
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'PUT')
  assert.equal(calls[0].keepalive, true)
  // 이미 보냈으니 다시 닫아도 또 안 보냄
  window.dispatchEvent(new window.Event('pagehide'))
  assert.equal(calls.length, 1)
})

test('Vue: 속성·이벤트·v-model:rows·슬롯 셀·바뀐 값만 넘기기·destroy', async () => {
  const { createApp, h, ref, nextTick } = await import('vue')
  const { CombGrid: VueGrid } = await import('../dist/vue/index.js')
  const rows = ref([{ id: 1, name: '가' }, { id: 2, name: '나' }])
  const readOnly = ref(false)
  const tick = ref(0)
  let core = null
  let setCalls = 0
  const clicks = []
  const app = createApp({
    render: () => h(VueGrid, {
      columns, rows: rows.value, 'onUpdate:rows': (v) => { rows.value = v },
      'row-key': 'id', settings: false, readOnly: readOnly.value, 'data-tick': tick.value,
      onRowClick: (row) => clicks.push(row.id),
      gridRef: (grid) => { core = grid; if (grid) { const orig = grid.setOptions.bind(grid); grid.setOptions = (p) => { setCalls++; return orig(p) } } },
    }, { 'cell-name': ({ row }) => h('b', { class: 'vue-cell' }, `[${row.name}]`) }),
  })
  const el = host()
  app.mount(el)
  await nextTick()
  assert.ok(core, 'gridRef로 핵심을 받음')
  assert.equal(core.options.rowKey, 'id')
  assert.equal(core.options.rows, rows.value.__v_raw ?? rows.value, '프록시를 벗겨 넘김')
  await new Promise((r) => setTimeout(r, 10))
  await nextTick()
  assert.deepEqual([...el.querySelectorAll('.vue-cell')].map((b) => b.textContent), ['[가]', '[나]'], '슬롯 셀')

  // 이벤트 함수만 새로 만들어지는 다시 그리기는 핵심에 안 넘김 (data-tick은 넘김)
  setCalls = 0
  readOnly.value = true
  await nextTick()
  assert.equal(setCalls, 1)
  assert.equal(core.options.readOnly, true)

  // 핵심 이벤트 → Vue 리스너
  core.options.onRowClick?.({ id: 2 }, '2', {})
  assert.deepEqual(clicks, [2])

  // v-model:rows: 핵심이 낸 행을 부모가 받아 돌려줘도 같은 배열 → 바뀐 것 유지
  const next = [...core.options.rows, { id: 3, name: '다' }]
  core.options.onRowsChange(next, 'add')
  await nextTick()
  assert.equal(rows.value.length, 3)

  app.unmount()
  assert.equal(core, null, 'unmount 때 gridRef(null)')
})

test('툴바 왼쪽 자리: React는 JSX, Vue는 슬롯. 부모가 값을 바꾸면 따라 바뀌고 빼면 자리가 없어진다', async () => {
  const wait = () => new Promise((r) => setTimeout(r, 30))
  const start = (el) => el.querySelector('.cg-toolbar-start')
  {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { CombGrid: ReactGrid } = await import('../dist/react/index.js')
    const el = host()
    const root = createRoot(el)
    const rows = [{ id: 1, name: '가' }]
    let pressed = 0
    const draw = async (node) => {
      root.render(React.createElement(ReactGrid, { columns, rows, rowKey: 'id', settings: false, toolbar: true, toolbarStart: node }))
      await wait()
    }
    await draw(React.createElement('button', { className: 'own', onClick: () => pressed++ }, '등록 1'))
    const button = start(el).querySelector('.own')
    button.click()
    assert.equal(pressed, 1)
    await draw(React.createElement('button', { className: 'own', onClick: () => pressed++ }, '등록 2'))
    assert.equal(start(el).querySelector('.own'), button, '같은 요소를 고쳐 씀')
    assert.equal(button.textContent, '등록 2')
    await draw('제목')
    assert.equal(start(el).textContent, '제목')
    await draw(false)
    assert.equal(start(el).hidden, true)
    root.unmount()
    await wait()
  }
  {
    const { createApp, h, ref } = await import('vue')
    const { CombGrid: VueGrid } = await import('../dist/vue/index.js')
    const label = ref('등록 1')
    const app = createApp({ render: () => h(VueGrid, { columns, rows: [], rowKey: 'id', settings: false, toolbar: true }, { 'toolbar-start': () => h('b', label.value) }) })
    const el = host()
    app.mount(el)
    await wait()
    assert.equal(start(el).textContent, '등록 1')
    label.value = '등록 2'
    await wait()
    assert.equal(start(el).textContent, '등록 2')
    app.unmount()
  }
})

test('columnSelect: 만든 뒤에 켜고 꺼도 머리글 메뉴 단추가 바로 생기고 없어진다', () => {
  const el = host()
  const grid = new CombGrid(el, { rowKey: 'id', rows: [{ id: 1, name: '가' }], settings: false, columns })
  const menus = () => el.querySelectorAll('.cg-head-menu').length
  assert.equal(menus(), 0)
  grid.setOptions({ columnSelect: true })
  assert.equal(menus(), 2)
  grid.setOptions({ columnSelect: false })
  assert.equal(menus(), 0)
  grid.destroy()
})

test('freezeMenu: 머리글 핀이 없는 표는 머리글 메뉴에서 여기까지 고정하고 푼다. 고정을 끈 표에는 나오지 않는다', () => {
  const el = host()
  const three = ['a', 'b', 'c'].map((key) => ({ key, title: key }))
  const grid = new CombGrid(el, { rowKey: 'a', rows: [{ a: 1 }], settings: false, freezeMenu: true, headPin: false, defaultAppearance: { rightFreeze: false }, columns: three })
  const open = (index) => {
    const button = el.querySelectorAll('.cg-head-menu')[index]
    if (button.getAttribute('aria-expanded') !== 'true') button.click() // 연 채로 다시 누르면 닫힌다
    return [...document.querySelectorAll('.cg-head-menu-item')].filter((i) => i.textContent !== '컬럼 숨기기')
  }
  assert.deepEqual(open(1).map((i) => [i.textContent, i.getAttribute('aria-checked')]), [['왼쪽부터 여기까지 고정', 'false']])
  open(1)[0].click()
  assert.equal(grid.getFreeze(), 2)
  assert.deepEqual(open(1).map((i) => [i.textContent, i.getAttribute('aria-checked')]), [['왼쪽부터 여기까지 고정', 'true'], ['고정 풀기', null]])
  open(0)[0].click()
  assert.equal(grid.getFreeze(), 1)
  open(2)[1].click()
  assert.equal(grid.getFreeze(), 0)
  grid.setOptions({ freezable: false })
  assert.equal(el.querySelectorAll('.cg-head-menu').length, 0)
  grid.destroy()
})

test('묶음 머리글: 줄의 마지막 칸이라도 표의 마지막 컬럼이 아니면 오른쪽 선을 남긴다', () => {
  const el = document.body.appendChild(document.createElement('div'))
  const col = (key, group) => ({ key, title: key, ...(group ? { group } : {}) })
  const grid = new CombGrid(el, { rowKey: 'id', rows: [{ id: 1 }], settings: false, columns: [col('a'), col('b', 'G'), col('c', 'G'), col('d')] })
  const inner = () => [...el.querySelector('thead').rows].map((r) => [...r.cells].at(-1).classList.contains('cg-inner-end'))
  assert.deepEqual(inner(), [false, true])
  grid.setColumns([col('a'), col('b', 'G'), col('c', 'G')])
  assert.deepEqual(inner(), [false, false])
  grid.destroy()
})
