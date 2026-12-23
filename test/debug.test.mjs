// 디버그 모드 comb-grid/debug 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
Object.defineProperty(g, 'localStorage', { value: dom.window.localStorage, configurable: true, writable: true })
g.Option = dom.window.Option
g.CSS = dom.window.CSS ?? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

const { CombGrid } = await import('../dist/index.js')
const { debug, CombGridDebug } = await import('../dist/debug/index.js')
const host = (id) => {
  const el = document.body.appendChild(document.createElement('div'))
  if (id) el.id = id
  return el
}
const columns = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true }]

// 콘솔 출력 모으기
function capture(fn) {
  const lines = []
  const saved = {}
  for (const level of ['log', 'warn', 'error', 'table', 'group', 'groupCollapsed', 'groupEnd']) {
    saved[level] = console[level]
    console[level] = (...args) => lines.push(`${level}: ${args.map((a) => (typeof a === 'string' ? a.replace(/%c/g, '') : JSON.stringify(a))).join(' ')}`)
  }
  try { fn() } finally { Object.assign(console, saved) }
  return lines.join('\n')
}

test('디버그: 붙으면 한 줄, 편집은 값 없이 종류만, 내부 판단(비교 기준)도 찍는다', () => {
  let grid
  let emitted
  const out = capture(() => {
    grid = new CombGrid(host('list'), { rowKey: 'id', rows: [{ id: 1, name: '홍길동' }], trackChanges: true, settings: false, columns, plugins: [debug()], onRowsChange: (rows) => { emitted = rows } })
    grid.view.handlers.edit({ rowKey: '1', colKey: 'name' }, '김철수')
    grid.setRows(emitted)
    grid.setRows(emitted.map((r) => ({ ...r })))
    grid.setRows([{ id: 9, name: '새' }], { reset: true })
  })
  assert.match(out, /\[CombGrid list\] 붙음/)
  assert.match(out, /편집 확정 1\/name · 이전 string\(3자\) → 입력 string\(3자\)/)
  assert.doesNotMatch(out, /홍길동|김철수/, '값은 기본으로 안 찍는다')
  assert.match(out, /setRows 그리드가 낸 배열 그대로/)
  assert.match(out, /비교 기준 그대로 — rows가 그리드가 낸 배열이 아님/)
  assert.match(out, /비교 기준 새로 잡음 — 새로 불러옴/)
  assert.deepEqual(CombGridDebug.list().includes('list'), true)
  grid.destroy()
  assert.equal(CombGridDebug.list().includes('list'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(grid, 'setOptions'), false, '떼면 감싼 함수도 원래대로')
})

test('디버그: values:true면 값도, maskKeys면 키를 가린다', () => {
  let grid
  const out = capture(() => {
    grid = new CombGrid(host(), { rowKey: 'id', rows: [{ id: 7, name: '가' }], settings: false, columns, plugins: [debug({ values: true, maskKeys: true })] })
    grid.view.handlers.edit({ rowKey: '7', colKey: 'name' }, '나')
  })
  assert.match(out, /편집 확정 \*\*\*\/name · 이전 string "가" → 입력 string "나"/)
  grid.destroy()
})

test('디버그: 빈 키·겹친 키 경고 (같은 경고는 한 번만)', () => {
  let grid
  const out = capture(() => {
    grid = new CombGrid(host(), { rowKey: 'id', rows: [{ id: null }, { id: null }, { id: 3 }, { id: 3 }], settings: false, columns, plugins: [debug()] })
    grid.setRows([{ id: null }, { id: null }, { id: 3 }, { id: 3 }])
  })
  assert.equal((out.match(/빈 키 2행/g) ?? []).length, 1)
  assert.match(out, /겹친 키 1개: 3/)
  grid.destroy()
})

test('디버그: 그리드 안 오류는 직전 기록과 함께, 끄면 조용, localStorage 0이 이긴다', () => {
  let grid
  const out = capture(() => {
    grid = new CombGrid(host('err'), {
      rowKey: 'id', rows: [{ id: 1, name: '' }], settings: false, columns,
      createRow: () => { throw new TypeError('createRow 실패') },
      plugins: [debug()],
    })
    grid.focusCell({ rowKey: '1', colKey: 'name' })
    assert.throws(() => grid.pasteText('가\n나'), /createRow 실패/)
  })
  assert.match(out, /붙여넣기 받은 글 2줄/)
  assert.match(out, /오류 pasteText 안에서 TypeError: createRow 실패/)
  assert.match(out, /오류 직전 기록/)

  const quiet = capture(() => {
    CombGridDebug.off()
    grid.setRows([{ id: 2, name: '' }])
    CombGridDebug.on()
    localStorage.setItem('cg-debug', '0')
    grid.setRows([{ id: 3, name: '' }])
    localStorage.removeItem('cg-debug')
  })
  assert.equal(quiet.includes('[CombGrid err]'), false)
  grid.destroy()
})

test('디버그: copy()는 상태와 기록을 글로 (값 없음)', () => {
  let grid
  capture(() => {
    grid = new CombGrid(host('copy'), { rowKey: 'id', rows: [{ id: 1, name: '비밀' }], settings: false, columns, plugins: [debug()] })
  })
  const text = CombGridDebug.copy('copy')
  assert.match(text, /## CombGrid copy/)
  assert.match(text, /- 행: 1/)
  assert.match(text, /- 바뀐것: 추가 0 · 수정 0 · 삭제 0/)
  assert.doesNotMatch(text, /비밀/)
  grid.destroy()
})

test('디버그: 불러오는 중 시작·끝과 보기 설정 바뀜을 적는다', () => {
  let grid
  const text = capture(() => {
    grid = new CombGrid(host('busy'), { rowKey: 'id', rows: [], settings: false, columns, plugins: [debug()] })
    grid.setLoading(true)
    grid.setAppearance({ rowHeight: 40 })
    grid.setOptions({ rows: [{ id: 1, name: '가' }], loading: false })
  })
  assert.equal(text.match(/시작 · 있던 행 0/g)?.length, 1)
  assert.match(text, /끝 · \d+ms · 받은 행 1/)
  assert.match(text, /rowHeight 기본 → 40/)
  grid.destroy()
})

test('디버그 플러그인을 안 붙이면 본체는 그대로 (감싼 함수 없음)', () => {
  const grid = new CombGrid(host(), { rowKey: 'id', rows: [], settings: false, columns })
  assert.equal(Object.prototype.hasOwnProperty.call(grid, 'setOptions'), false)
  assert.equal(grid.hasPlugin('debug'), false)
  grid.destroy()
})
