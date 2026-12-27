// 피벗의 단계 보기(comb-grid/pivot/levels) 시험. 실행: npm test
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
g.CSS ??= { escape: (text) => String(text).replace(/[^\w-]/g, (c) => '\\' + c) }

const { CombGrid, setLocale } = await import('../dist/index.js')
const { PivotLevels } = await import('../dist/pivot/levels.js')
setLocale('ko')

const SALES = [
  { large: '문구', medium: '필기', small: '볼펜', store: '강남', amount: 10 },
  { large: '문구', medium: '필기', small: '연필', store: '강남', amount: 20 },
  { large: '문구', medium: '종이', small: '노트', store: '종로', amount: 30 },
  { large: '생활', medium: '주방', small: '컵', store: '강남', amount: 40 },
  { large: null, medium: '기타', small: '끈', store: '종로', amount: 5 },
]
const SHAPE = { rows: [{ key: 'large', title: '대' }, { key: 'medium', title: '중' }, { key: 'small', title: '소' }], values: ['amount'], pressable: true }

function setup(options = {}, rows = SALES) {
  const bar = document.body.appendChild(document.createElement('div'))
  const box = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(box, { rowKey: 'key', rows: [], columns: [], settings: false, sortMode: 'client' })
  const levels = new PivotLevels(bar, { grid, rows, pivot: SHAPE, ...options })
  const rowsOf = () => [...box.querySelectorAll('tbody tr[data-key]')]
  return {
    bar, box, grid, levels,
    labels: () => rowsOf().map((tr) => tr.querySelector('td').textContent.trim()),
    steps: () => (bar.querySelector('.cg-levels-steps').hidden ? [] : [...bar.querySelectorAll('.cg-levels-step')].map((b) => (b.getAttribute('aria-pressed') === 'true' ? `[${b.textContent}]` : b.textContent))),
    crumbs: () => (bar.querySelector('.cg-levels-path').hidden ? [] : [...bar.querySelectorAll('.cg-levels-crumb')].map((b) => b.textContent)),
    step: (name) => [...bar.querySelectorAll('.cg-levels-step')].find((b) => b.textContent === name).click(),
    crumb: (name) => [...bar.querySelectorAll('.cg-levels-crumb')].find((b) => b.textContent === name).click(),
    press: (label, cell = 0) => rowsOf().find((tr) => tr.querySelector('td').textContent.trim() === label).querySelectorAll('td')[cell].click(),
    total: () => grid.options.summaryRows[0].values[grid.options.columns[1].key],
  }
}

test('단계 단추: 그 단계까지 펼치고 접으며 지금 단계를 표시한다', () => {
  const t = setup()
  assert.deepEqual(t.steps(), ['대', '중', '[소]'])
  t.step('대')
  assert.deepEqual(t.labels(), ['문구', '생활', '(빈 값)'])
  assert.deepEqual(t.steps(), ['[대]', '중', '소'])
  t.step('중')
  assert.deepEqual(t.labels(), ['문구', '종이', '필기', '생활', '주방', '(빈 값)', '기타'])
  assert.deepEqual(t.steps(), ['대', '[중]', '소'])
  t.step('소')
  assert.equal(t.labels().length, 12)
})

test('한 줄만 따로 펼치면 어느 단계도 아니고, 다시 접으면 돌아온다', () => {
  const t = setup()
  t.step('대')
  const key = t.grid.getRows()[0].key
  t.grid.expandRow(key, true)
  assert.deepEqual(t.steps(), ['대', '중', '소'])
  assert.equal(t.levels.level, null)
  t.grid.expandRow(key, false)
  assert.deepEqual(t.steps(), ['[대]', '중', '소'])
  t.grid.expandAll()
  assert.deepEqual(t.steps(), ['대', '중', '[소]'])
})

test('분류 이름을 누르면 그 아래 단계만 보이고, 위치를 누르면 돌아간다', () => {
  const t = setup()
  t.step('대')
  assert.deepEqual(t.crumbs(), [])
  t.press('문구')
  assert.deepEqual(t.labels(), ['종이', '필기'])
  assert.deepEqual(t.crumbs(), ['전체', '문구'])
  assert.deepEqual(t.steps(), ['[중]', '소'])
  assert.equal(t.total(), 60)
  t.press('필기')
  assert.deepEqual(t.labels(), ['볼펜', '연필'])
  assert.deepEqual(t.crumbs(), ['전체', '문구', '필기'])
  assert.deepEqual(t.steps(), [])
  t.press('볼펜') // 맨 아래 단계는 들어갈 곳이 없다
  assert.deepEqual(t.crumbs(), ['전체', '문구', '필기'])
  t.crumb('문구')
  assert.deepEqual(t.labels(), ['종이', '필기'])
  assert.equal(document.activeElement.textContent, '문구')
  t.crumb('전체')
  assert.deepEqual(t.labels(), ['문구', '생활', '(빈 값)'])
  assert.equal(t.total(), 105)
})

test('펼친 채 두 단계 아래를 누르면 사이의 단계도 위치에 남는다. 빈 값도 들어간다', () => {
  const t = setup()
  t.press('필기')
  assert.deepEqual(t.crumbs(), ['전체', '문구', '필기'])
  assert.deepEqual(t.labels(), ['볼펜', '연필'])
  t.crumb('전체')
  t.press('(빈 값)')
  assert.deepEqual(t.crumbs(), ['전체', '(빈 값)'])
  assert.equal(t.total(), 5)
})

test('펼치기 단추는 들어가지 않는다', () => {
  const t = setup()
  t.step('대')
  t.box.querySelector('.cg-tree-toggle').click()
  assert.deepEqual(t.crumbs(), [])
  assert.deepEqual(t.labels(), ['문구', '종이', '필기', '생활', '(빈 값)'])
})

test('숫자를 누르면 들어간 단계까지 합친 조건과 원본 행을 준다', () => {
  const cells = []
  const t = setup({ onNumber: (cell) => cells.push(cell) })
  t.step('대')
  t.press('문구')
  t.press('필기', 1)
  assert.deepEqual(cells[0].conditions.map((c) => [c.title, c.text]), [['대', '문구'], ['중', '필기']])
  assert.deepEqual(SALES.filter(cells[0].match).map((r) => r.small), ['볼펜', '연필'])
  assert.deepEqual(t.levels.conditions.map((c) => c.text), ['문구'])
})

test('"기타"로 묶은 줄에도 들어간다', () => {
  const shape = { ...SHAPE, rows: [{ ...SHAPE.rows[0], top: 1 }, SHAPE.rows[1], SHAPE.rows[2]] }
  const t = setup({ pivot: shape })
  t.step('대')
  assert.deepEqual(t.labels(), ['문구', '기타 (2)'])
  t.press('기타 (2)')
  assert.deepEqual(t.labels(), ['기타', '주방'])
  assert.equal(t.total(), 45)
})

test('원본이 바뀌면 자리와 단계를 지키고, 행 항목이 바뀌면 전체로 간다', () => {
  const t = setup()
  t.step('대')
  t.press('문구')
  t.levels.update({ rows: [...SALES, { large: '문구', medium: '테이프', small: '넓은 것', amount: 7 }] })
  assert.deepEqual(t.labels(), ['종이', '테이프', '필기'])
  assert.deepEqual(t.steps(), ['[중]', '소'])
  t.levels.update({ rows: SALES.filter((r) => r.large === '생활') }) // 그 분류가 없어져도 오류가 아니다
  assert.deepEqual([t.labels(), t.crumbs()], [[], ['전체', '문구']])
  t.levels.update({ rows: SALES, pivot: { ...SHAPE, rows: ['store', 'large'] } })
  assert.deepEqual(t.crumbs(), [])
  assert.deepEqual(t.steps(), ['[store]', 'large'])
  t.step('large')
  t.levels.update({ pivot: SHAPE }) // 모두 펼친 채면 단계가 늘어도 모두 펼친다
  assert.deepEqual(t.steps(), ['대', '중', '[소]'])
})

test('단계가 하나면 단추가 없고, 언어를 바꾸면 위치 글자도 바뀐다', () => {
  assert.deepEqual(setup({ pivot: { ...SHAPE, rows: ['store'] } }).steps(), [])
  const t = setup()
  t.press('문구')
  setLocale('en')
  assert.deepEqual(t.crumbs(), ['All', '문구'])
  setLocale('ko')
})

test('destroy: 단추 줄을 지우고 그리드는 남긴다. 그 뒤 눌러도 들어가지 않는다', () => {
  const t = setup()
  t.levels.destroy()
  assert.equal(t.bar.children.length, 0)
  t.press('문구')
  assert.equal(t.labels().length, 12)
})

test('apply를 주면 옵션을 그쪽에 넘긴다', () => {
  const given = []
  const t = setup({ apply: (options) => given.push(options) })
  assert.equal(t.labels().length, 0)
  assert.equal(given.length, 1)
  assert.equal(given[0].rows.length, 12)
})

test('apply가 옵션을 늦게 넣는 화면(React 등)에서도 새 행이 들어간 뒤에 그 단계로 펼친다', () => {
  let given = null
  const t = setup({ apply: (options) => { given = options } })
  const flush = () => { if (given) { const options = given; given = null; t.grid.setOptions(options) } }
  flush()
  t.step('소')
  t.levels.update({ rows: SALES.map((r) => ({ ...r, large: r.large && `${r.large}류` })) })
  flush()
  assert.deepEqual(t.steps(), ['대', '중', '[소]'])
  assert.equal(t.labels().length, 12)
  t.press('문구류')
  flush()
  assert.deepEqual([t.labels(), t.steps()], [['종이', '필기'], ['[중]', '소']])
  // 넣기 전에 단추를 눌러도 새 행에 적용된다
  t.crumb('전체')
  t.step('중')
  flush()
  assert.deepEqual(t.steps(), ['대', '[중]', '소'])
  assert.deepEqual(t.labels(), ['문구류', '종이', '필기', '생활류', '주방', '(빈 값)', '기타'])
})
