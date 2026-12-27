// 피벗(comb-grid/pivot) 시험. 실행: npm test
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
const { pivot, pivotCell, pivotDate, pivotFilters, pivotInfo, swapPivot } = await import('../dist/pivot/index.js')
const { debug } = await import('../dist/debug/index.js')
const { summarize } = await import('../dist/core/summary.js')
setLocale('ko')

const sales = [
  { region: '서울', store: '강남', year: 2026, quarter: 'Q1', amount: 100, qty: 1 },
  { region: '서울', store: '강남', year: 2026, quarter: 'Q1', amount: 300, qty: 3 },
  { region: '서울', store: '종로', year: 2026, quarter: 'Q2', amount: 50, qty: null },
  { region: '부산', store: '해운대', year: 2025, quarter: 'Q1', amount: '1,000', qty: 5 },
  { region: null, store: '온라인', year: 2026, quarter: 'Q1', amount: 7, qty: 2 },
]
const table = (result) => result.rows.map((r) => [r.label, ...result.columns.slice(1).map((c) => r[c.key])])
const foot = (result) => result.columns.slice(1).map((c) => result.summaryRows[0].values[c.key])

test('행 두 단계 × 열 하나: 낱개·소계·합계 열·총합계, 빈 값은 뒤', () => {
  const p = pivot(sales, { rows: ['region', 'store'], columns: ['year'], values: ['amount'] })
  assert.deepEqual(p.columns.map((c) => c.title), ['region / store', '2025', '2026', '합계'])
  assert.deepEqual(table(p), [
    ['부산', 1000, null, 1000], ['해운대', 1000, null, 1000],
    ['서울', null, 450, 450], ['강남', null, 400, 400], ['종로', null, 50, 50],
    ['(빈 값)', null, 7, 7], ['온라인', null, 7, 7],
  ])
  assert.deepEqual(foot(p), [1000, 457, 1457])
  assert.deepEqual(p.rows[3].path, ['서울', '강남'])
  assert.equal(p.rows[3].parent, p.rows[2].key)
})

test('평균·개수의 소계는 원본 행으로 계산한다 (평균의 평균이 아님)', () => {
  const p = pivot(sales, { rows: ['region', 'store'], values: [{ key: 'amount', summary: 'avg' }, { key: 'qty', summary: 'count' }, { key: 'amount', summary: 'max' }] })
  assert.deepEqual(p.columns.slice(1).map((c) => c.title), ['amount', 'qty', 'amount'])
  assert.equal(new Set(p.columns.map((c) => c.key)).size, 4)
  const seoul = p.rows.find((r) => r.label === '서울')
  // (100 + 300 + 50) / 3. 가게 평균의 평균이면 125
  assert.deepEqual(p.columns.slice(1).map((c) => seoul[c.key]), [150, 2, 300])
})

test('열 두 단계: 값이 하나면 안쪽 값이 머리글, 여러 개면 값 이름이 머리글', () => {
  const one = pivot(sales, { rows: ['store'], columns: ['year', 'quarter'], values: ['amount'] })
  assert.deepEqual(one.columns.slice(1).map((c) => [c.group, c.title]), [[['2025'], 'Q1'], [['2026'], 'Q1'], [['2026'], 'Q2'], [undefined, '합계']])
  assert.equal(one.tree, undefined)
  const two = pivot(sales, { rows: ['store'], columns: ['year'], values: [{ key: 'amount', title: '금액' }, { key: 'qty', title: '수량' }], rowTotal: false, grandTotal: false })
  assert.deepEqual(two.columns.slice(1).map((c) => [c.group, c.title]), [[['2025'], '금액'], [['2025'], '수량'], [['2026'], '금액'], [['2026'], '수량']])
  assert.deepEqual(two.summaryRows, [])
})

test('묶을 값·글자·순서를 정할 수 있고, 특수 글자가 든 값끼리 섞이지 않는다', () => {
  const rows = [{ day: '2026-01-05', a: 'x/y', b: 'z', n: 0.1 }, { day: '2026-02-01', a: 'x', b: 'y/z', n: 0.2 }, { day: '2025-12-31', a: '*', b: '%', n: 1 }]
  const p = pivot(rows, { rows: ['a', 'b'], columns: [{ key: 'day', value: (r) => r.day.slice(0, 4), text: (v) => `${v}년`, compare: (x, y) => y.localeCompare(x) }], values: ['n'] })
  assert.deepEqual(p.columns.slice(1).map((c) => c.title), ['2026년', '2025년', '합계'])
  assert.equal(new Set(p.rows.map((r) => r.key)).size, 6)
  assert.deepEqual(foot(p), [0.3, 1, 1.3])
})

test('열이 너무 많으면 자르고 알린다. 합계에는 들어간다', () => {
  const warn = console.warn
  const said = []
  console.warn = (text) => said.push(text)
  const p = pivot(Array.from({ length: 10 }, (_, i) => ({ a: 'x', c: i, n: 1 })), { rows: ['a'], columns: ['c'], values: ['n'], maxColumns: 4 })
  console.warn = warn
  assert.deepEqual(table(p), [['x', 1, 1, 1, 1, 10]])
  assert.equal(pivotInfo(p.rows).hiddenColumns, 6)
  assert.equal(said.length, 1)
  assert.equal(pivotInfo([]), undefined)
})

const shops = [['가', 50], ['나', 30], ['다', 10], ['라', 6], ['마', 3], [null, 1]]
  .flatMap(([shop, n]) => [{ shop, kind: 'a', year: 2025, n }, { shop, kind: 'b', year: 2026, n: n * 2 }])

test('상위 몇 개만: 나머지는 기타, 총합계는 그대로, 안쪽 묶음도 합쳐진다', () => {
  const p = pivot(shops, { rows: [{ key: 'shop', top: 2 }, 'kind'], columns: ['year'], values: ['n'] })
  assert.deepEqual(table(p), [
    ['가', 50, 100, 150], ['a', 50, null, 50], ['b', null, 100, 100],
    ['나', 30, 60, 90], ['a', 30, null, 30], ['b', null, 60, 60],
    ['기타 (4)', 20, 40, 60], ['a', 20, null, 20], ['b', null, 40, 40],
  ])
  assert.deepEqual(foot(p), [100, 200, 300])
  assert.equal(pivotInfo(p.rows).others, 4)
  assert.equal(new Set(p.rows.map((r) => r.key)).size, 9)
  // 나머지가 하나뿐이면 묶지 않는다
  assert.deepEqual(pivot(shops, { rows: [{ key: 'shop', top: 5 }], values: ['n'] }).rows.map((r) => r.label), ['가', '나', '다', '라', '마', '(빈 값)'])
  // 평균도 원본으로: (10+20+6+12+3+6+1+2) / 8
  const avg = pivot(shops, { rows: [{ key: 'shop', top: 2 }], values: [{ key: 'n', summary: 'avg' }] })
  assert.equal(avg.rows[2][avg.columns[1].key], 7.5)
})

test('비율: 전체·열·줄 기준, 정렬용 값은 숫자, 합계·개수가 아니면 알린다', () => {
  const of = (percent) => pivot(shops, { rows: ['shop'], columns: ['year'], values: [{ key: 'n', percent }] })
  const round = (list) => list.map((v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))
  assert.deepEqual(round(table(of('total'))[0]), ['가', 16.7, 33.3, 50])
  assert.deepEqual(round(foot(of('total'))), [33.3, 66.7, 100])
  assert.deepEqual(round(table(of('column'))[0]), ['가', 50, 50, 50])
  assert.deepEqual(round(foot(of('column'))), [100, 100, 100])
  assert.deepEqual(round(table(of('row'))[0]), ['가', 33.3, 66.7, 100])
  assert.equal(of('total').columns[1].value(of('total').rows[0]), '16.7%')
  assert.throws(() => pivot(shops, { rows: ['shop'], values: [{ key: 'n', summary: 'avg', percent: 'row' }] }), /sum and count only/)
  const both = pivot(shops, { rows: ['shop'], values: ['n', { key: 'n', percent: 'total' }] })
  assert.equal(new Set(both.columns.map((c) => c.key)).size, 3)
  assert.deepEqual(table(pivot([{ a: 'x', n: 0 }], { rows: ['a'], values: [{ key: 'n', percent: 'total' }] })), [['x', null]])
})

test('칸 → 원본: 모든 칸에서 조건에 맞는 원본의 합이 칸 값과 같다', () => {
  const p = pivot(shops, { rows: [{ key: 'shop', title: '가게', top: 2 }, 'kind'], columns: [{ key: 'year', text: (v) => `${v}년` }], values: ['n'] })
  let checked = 0
  for (const row of p.rows) for (const c of p.columns) {
    const cell = pivotCell(p.rows, row, c.key)
    if (c.key === 'label' || row[c.key] === null) { assert.equal(cell, undefined); continue }
    assert.equal(shops.filter(cell.match).reduce((sum, r) => sum + r.n, 0), row[c.key], `${row.key} ${c.key}`)
    checked++
  }
  assert.equal(checked, 21)
  const others = p.rows.find((r) => r.label === '기타 (4)')
  assert.deepEqual(pivotCell(p.rows, others, p.columns[1].key).conditions, [
    { key: 'shop', title: '가게', text: '기타 (4)', value: undefined, except: ['가', '나'] },
    { key: 'year', title: 'year', text: '2025년', value: 2025 },
  ])
  assert.equal(pivotCell(p.rows, others, p.columns.at(-1).key).conditions.length, 1)
  assert.equal(pivotCell([], others, 'x'), undefined)
})

test('그리드에서: 기타는 정렬해도 맨 아래, %로 보임, 숫자를 누르면 조건, 저장 값은 숫자', () => {
  const box = document.body.appendChild(document.createElement('div'))
  const p = pivot(shops, { rows: [{ key: 'shop', top: 2 }], columns: ['year'], values: [{ key: 'n', percent: 'total' }], pressable: true })
  const pressed = []
  const grid = new CombGrid(box, { ...p, settings: false, sortMode: 'client', onCellClick: ({ row, column }) => pressed.push(pivotCell(p.rows, row, column.key)) })
  const labels = () => [...box.querySelectorAll('tbody tr[data-key]')].map((tr) => tr.cells[0].textContent.trim())
  const total = p.columns.at(-1).key
  grid.setSort([{ key: total, direction: 'ASC' }])
  assert.deepEqual(labels(), ['나', '가', '기타 (4)'])
  grid.setSort([{ key: total, direction: 'DESC' }])
  assert.deepEqual(labels(), ['가', '나', '기타 (4)'])
  const cells = box.querySelector('tbody tr[data-key]').cells
  assert.equal(cells[3].textContent.trim(), '50.0%')
  assert.ok(cells[3].classList.contains('cg-pivot-press') && cells[3].classList.contains('cg-pivot-total') && !cells[0].classList.contains('cg-pivot-press'))
  assert.match(box.querySelector('tfoot').textContent, /33\.3%.*66\.7%.*100\.0%/)
  cells[1].click(); cells[0].click()
  assert.deepEqual(pressed.map((c) => c?.conditions.map((x) => x.value)), [['가', 2025], undefined])
  const file = grid.getExportTable()
  assert.equal(file.body[0][3].value, 50)
  assert.equal(file.foot[0][3].value, 100)
  grid.destroy()
})

test('행과 열 맞바꾸기: 숫자는 같고 자리만 바뀐다 (상위+기타, 비율 포함)', () => {
  const options = { rows: [{ key: 'shop', top: 2 }], columns: ['year'], values: [{ key: 'n', percent: 'column' }] }
  const grid = (p) => [...table(p).map((r) => r.slice(1)), foot(p)]
  const before = grid(pivot(shops, options))
  const swapped = swapPivot(options)
  const p = pivot(shops, swapped)
  assert.deepEqual(p.columns.map((c) => c.title), ['year', '가', '나', '기타 (4)', '합계'])
  assert.deepEqual(grid(p), before[0].map((_, i) => before.map((r) => r[i])))
  assert.deepEqual(swapPivot(swapped), options)
  const none = { rows: ['shop'], values: ['n'] }
  assert.equal(swapPivot(none), none)
})

test('열의 상위 + 기타: 모든 행이 같은 열을 쓰고, 칸 → 원본도 맞는다', () => {
  const p = pivot(shops, { rows: ['kind'], columns: [{ key: 'year' }, { key: 'shop', top: 2 }], values: ['n'] })
  assert.deepEqual(p.columns.slice(1).map((c) => [c.group?.[0], c.title]), [['2025', '가'], ['2025', '나'], ['2025', '기타 (4)'], ['2026', '가'], ['2026', '나'], ['2026', '기타 (4)'], [undefined, '합계']])
  assert.deepEqual(foot(p), [50, 30, 20, 100, 60, 40, 300])
  for (const row of p.rows) for (const c of p.columns.slice(1)) {
    if (row[c.key] !== null) assert.equal(shops.filter(pivotCell(p.rows, row, c.key).match).reduce((sum, r) => sum + r.n, 0), row[c.key])
  }
  // 합계 열과 "기타" 열의 키가 겹치지 않는다
  const top = pivot(shops, { rows: ['kind'], columns: [{ key: 'shop', top: 2 }], values: ['n'] })
  assert.equal(new Set(top.columns.map((c) => c.key)).size, 5)
  assert.deepEqual(foot(top), [150, 90, 60, 300])
})

test('도구 줄 모두 펼치기·접기: 이름이 바뀌고, 접을 줄이 없으면 숨는다', () => {
  const box = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(box, { ...pivot(sales, { rows: ['region', 'store'], values: ['amount'], expanded: false }), settings: false, toolbar: ['expand'] })
  const tool = () => box.querySelector('.cg-tool-expand')
  const count = () => box.querySelectorAll('tbody tr[data-key]').length
  assert.deepEqual([tool().textContent, count()], ['모두 펼치기', 3])
  tool().click()
  assert.deepEqual([tool().textContent, count()], ['모두 접기', 7])
  // 하나만 접어도 다시 "모두 펼치기"
  box.querySelector('.cg-tree-toggle').click()
  assert.equal(tool().textContent, '모두 펼치기')
  tool().click(); tool().click()
  assert.deepEqual([tool().textContent, count()], ['모두 펼치기', 3])
  grid.setOptions(pivot(sales, { rows: ['store'], values: ['amount'] }))
  assert.equal(tool().hidden, true)
  grid.destroy()
})

test('빈 목록, 항목을 안 줌', () => {
  const p = pivot([], { rows: ['a'], columns: ['b'], values: ['n'] })
  assert.deepEqual([p.rows.length, p.summaryRows.length], [0, 0])
  assert.throws(() => pivot(sales, { rows: [], values: ['amount'] }), /at least one/)
})

test('그리드에 넣기: 접고 펼치기, 합계 줄, 형제끼리 정렬, 모양 바꾸기, 디버그 기록', () => {
  const box = document.body.appendChild(document.createElement('div'))
  const lines = []
  const log = console.log
  console.log = (...args) => lines.push(args.join(' '))
  try {
    const p = pivot(sales, { rows: ['region', 'store'], columns: ['year'], values: ['amount'] })
    const grid = new CombGrid(box, { ...p, settings: false, sortMode: 'client', plugins: [debug()] })
    const labels = () => [...box.querySelectorAll('tbody tr[data-key]')].map((tr) => tr.cells[0].textContent.trim())
    assert.equal(labels().length, 7)
    assert.match(box.querySelector('tfoot').textContent, /총합계.*1,000.*457.*1,457/)
    assert.equal(box.querySelectorAll('tr.cg-pivot-group').length, 3)
    grid.setSort([{ key: p.columns.at(-1).key, direction: 'ASC' }])
    assert.deepEqual(labels(), ['(빈 값)', '온라인', '서울', '종로', '강남', '부산', '해운대'])
    grid.collapseAll()
    assert.deepEqual(labels(), ['(빈 값)', '서울', '부산'])
    grid.setOptions(pivot(sales, { rows: ['store'], values: ['qty'] }))
    assert.equal(labels().length, 4)
    assert.match(box.querySelector('tfoot').textContent, /총합계.*11/)
    grid.destroy()
  } finally { console.log = log }
  assert.ok(lines.some((l) => /피벗.*원본 5행 → 7행 × 3열/.test(l)), lines.join('\n'))
})

test('행이 아주 많아도 합계를 계산한다', () => {
  const many = Array.from({ length: 200000 }, (_, i) => ({ a: i % 3, n: i % 2 ? 0.5 : 1 }))
  assert.equal(summarize({ key: 'n', title: 'n', summary: 'sum' }, many), 150000)
  assert.equal(summarize({ key: 'n', title: 'n', summary: 'max' }, many), 1)
  assert.equal(summarize({ key: 'n', title: 'n', summary: 'min' }, many), 0.5)
  assert.deepEqual(foot(pivot(many, { rows: ['a'], values: ['n'] })), [150000])
})

// ---- 날짜 묶기, 누른 숫자를 목록 필터로

const buys = [
  { day: '2025-01-10', dept: '기획', item: '비커', amount: 100 },
  { day: '20250215', dept: '기획', item: '비커 큰 것', amount: 200 },
  { day: new Date(2025, 4, 31), dept: '기획과', item: '저울', amount: 400 },
  { day: '2026-03-31', dept: '', item: '비커', amount: 800 },
  { day: '미정', dept: '기획', item: '여과지', amount: 1600 },
]
const buyColumns = [
  { key: 'day', title: '날짜', editor: 'date', filter: true }, { key: 'dept', title: '부서', filter: 'select' },
  { key: 'item', title: '품목', filter: true }, { key: 'amount', title: '금액', editor: 'number', filter: true },
]
const press = (options, label, columnPart, rows = buys) => {
  const result = pivot(rows, { values: ['amount'], ...options })
  const row = result.rows.find((r) => r.label === label)
  const column = result.columns.find((c) => c.key.startsWith(`${columnPart}/`))
  return pivotCell(result.rows, row, column.key)
}

test('pivotDate: 글과 Date에서 연도·분기·월, 날짜가 아니면 빈 값', () => {
  const of = (unit) => buys.map(pivotDate('day', unit).value)
  assert.deepEqual(of('year'), [2025, 2025, 2025, 2026, null])
  assert.deepEqual(of('quarter'), [1, 1, 2, 1, null])
  assert.deepEqual(of('month'), [1, 2, 5, 3, null])
  assert.equal(pivotDate('day', 'quarter').text(2), '2분기')
  setLocale('en'); assert.deepEqual(['year', 'quarter', 'month'].map((u) => pivotDate('day', u).text(2)), ['2', 'Q2', 'Feb']); setLocale('ko')
})

test('pivotFilters: 목록에서 고르는 컬럼과 날짜 범위', () => {
  const cell = press({ rows: ['dept'], columns: [pivotDate('day', 'year'), pivotDate('day', 'quarter')] }, '기획', '2025/1')
  assert.deepEqual(pivotFilters(cell, buys, buyColumns), { filters: { dept: { values: ['기획'] }, day: { text: '2025-01~03' } }, exact: true })
  const month = press({ rows: [pivotDate('day', 'month')] }, '5월', '*')
  assert.deepEqual(pivotFilters(month, buys, buyColumns), { filters: { day: { text: '2025-05' } }, exact: true })
  const blank = press({ rows: ['dept'] }, '(빈 값)', '*')
  assert.deepEqual(pivotFilters(blank, buys, buyColumns), { filters: { dept: { values: [''] } }, exact: true })
})

test('pivotFilters: 필터만으로 같지 않으면 exact가 false', () => {
  const quarter = press({ rows: [pivotDate('day', 'quarter')] }, '1분기', '*')
  assert.deepEqual(pivotFilters(quarter, buys, buyColumns), { filters: {}, exact: false }, '두 해에 걸친 1분기')
  const item = press({ rows: ['item'] }, '비커', '*')
  assert.deepEqual(pivotFilters(item, buys, buyColumns), { filters: { item: { text: '비커' } }, exact: false }, '포함 검색이라 비커 큰 것도 나온다')
  const none = press({ rows: ['dept'] }, '기획', '*')
  assert.deepEqual(pivotFilters(none, buys, [{ key: 'item', title: '품목', filter: true }]), { filters: {}, exact: false }, '목록에 없는 컬럼')
})

test('pivotFilters: 기타는 고르는 컬럼이면 나머지 빼기', () => {
  const cell = press({ rows: [{ key: 'dept', top: 1 }] }, '기타 (2)', '*')
  assert.deepEqual(pivotFilters(cell, buys, buyColumns), { filters: { dept: { except: ['기획'] } }, exact: true })
})

test('최소와 최대: 숫자가 있으면 "미정" 같은 글자를 빼고, 숫자가 없으면 글자(날짜)로 본다', () => {
  const rows = [['a', 5], ['a', '-'], ['a', '미정'], ['a', '1,000'], ['b', '미정'], ['c', '2026-12-25'], ['c', '2026-01-05']].map(([k, v]) => ({ k, v }))
  const of = (summary, columns) => {
    const p = pivot(rows.map((r, i) => ({ ...r, half: i % 2 })), { rows: ['k'], columns, values: [{ key: 'v', summary }] })
    const key = p.columns.at(-1).key
    return p.rows.map((r) => r[key])
  }
  assert.deepEqual(of('min', []), [5, '미정', '2026-01-05'])
  assert.deepEqual(of('max', []), [1000, '미정', '2026-12-25'])
  // 열을 나누면 묶음을 합쳐 합계 열을 만든다: 같은 답이어야 한다
  assert.deepEqual(of('min', ['half']), [5, '미정', '2026-01-05'])
  assert.deepEqual(of('max', ['half']), [1000, '미정', '2026-12-25'])
})
