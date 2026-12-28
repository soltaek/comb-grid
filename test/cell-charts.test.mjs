// 칸 막대(bar)·작은 선(spark) 시험. 실행: npm test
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
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

const { CombGrid, expandColumns, exportCellOf, filterTextOf } = await import('../dist/index.js')
const { barScaleOf, barSpanOf, sparkShapeOf, sparkText, sparkTitle } = await import('../dist/core/cellCharts.js')
const { debug } = await import('../dist/debug/index.js')

const mount = (options) => {
  const box = document.body.appendChild(document.createElement('div'))
  return { box, grid: new CombGrid(box, { rowKey: 'id', settings: false, sortMode: 'client', ...options }) }
}
const cells = (box, key, grid) => {
  const index = grid.getColumns().filter((c) => c.visible).findIndex((c) => c.column.key === key)
  return [...box.querySelectorAll('tbody tr[data-key]')].map((tr) => tr.cells[index])
}
const sizes = (list) => list.map((td) => (td.classList.contains('cg-bar') ? Number.parseFloat(td.style.getPropertyValue('--cg-bar-size')) : null))

test('막대 눈금과 자리: 0에서 시작, 음수는 왼쪽으로, 눈금 밖은 끝에서 멈춤', () => {
  assert.deepEqual(barScaleOf([10, null, 40]), { min: 0, max: 40 })
  assert.deepEqual(barScaleOf([-10, 30]), { min: -10, max: 30 })
  assert.equal(barScaleOf([0, null]), null)
  assert.deepEqual(barScaleOf([5], { max: 100 }), { min: 0, max: 100 })
  const scale = { min: -10, max: 30 }
  assert.deepEqual(barSpanOf(30, scale), { left: 25, width: 75, negative: false })
  assert.deepEqual(barSpanOf(-10, scale), { left: 0, width: 25, negative: true })
  assert.equal(barSpanOf(0, scale), null)
  assert.equal(barSpanOf(null, scale), null)
  assert.equal(barSpanOf(500, { min: 0, max: 100 }).width, 100)
})

test('작은 선: 양 끝까지 그리고 빈 값에서 끊기며, 마지막 값에 점', () => {
  const line = sparkShapeOf([0, 5, 10])
  assert.equal(line.path, 'M4 20h0L50 12L96 4')
  assert.deepEqual(line.dot, { x: 96, y: 4 })
  const gap = sparkShapeOf([1, null, 3, null])
  assert.equal(gap.path.match(/M/g).length, 2)
  assert.equal(gap.dot, null)
  // 눈금은 0부터: 조금 다른 값은 조금만 다르게. zero: false면 자기 값의 범위에 맞춤
  assert.equal(sparkShapeOf([90, 100]).path, 'M4 5.6h0L96 4')
  assert.equal(sparkShapeOf([90, 100], { zero: false }).path, 'M4 20h0L96 4')
  // 모두 같은 값은 (범위에 맞추면) 가운데, 값이 없으면 안 그림
  assert.equal(sparkShapeOf([7, 7], { zero: false }).path, 'M4 12h0L96 12')
  assert.equal(sparkShapeOf([null, null]), null)
  assert.equal(sparkShapeOf([]), null)
})

test('작은 기둥: 0부터 재고 음수는 아래로, 마지막 기둥을 표시', () => {
  const { bars } = sparkShapeOf([50, 100, 0, null, 100], { shape: 'bar' })
  assert.deepEqual(bars.map((b) => b.height), [11, 22, 0, 22])
  assert.deepEqual(bars.map((b) => b.last), [false, false, false, true])
  const mixed = sparkShapeOf([10, -10], { shape: 'bar' }).bars
  assert.equal(mixed[0].y + mixed[0].height, mixed[1].y)
  assert.equal(mixed[1].negative, true)
})

test('칸 막대 그리기: 기본은 없고, 켠 컬럼만 크기만큼. 다른 행이 바뀌면 길이도 다시', () => {
  const rows = [{ id: 1, n: 50, m: 1 }, { id: 2, n: 100, m: 2 }, { id: 3, n: null, m: 3 }, { id: 4, n: 0, m: 4 }]
  const { box, grid } = mount({ rows, columns: [{ key: 'n', title: 'N', editor: 'number', bar: true }, { key: 'm', title: 'M', editor: 'number' }] })
  assert.deepEqual(sizes(cells(box, 'n', grid)), [50, 100, null, null])
  assert.deepEqual(sizes(cells(box, 'm', grid)), [null, null, null, null])
  assert.equal(cells(box, 'n', grid)[0].textContent, '50')
  // 첫 행은 같은 객체인데 가장 큰 값이 200으로 바뀜
  grid.setOptions({ rows: [rows[0], { ...rows[1], n: 200 }, rows[2], rows[3]] })
  assert.deepEqual(sizes(cells(box, 'n', grid)), [25, 100, null, null])
  // 거르거나 쪽을 나눠도 눈금은 가진 행 전부로
  grid.setOptions({ paging: { mode: 'local', pageSize: 1 } })
  assert.deepEqual(sizes(cells(box, 'n', grid)), [25])
  grid.destroy()
})

test('칸 막대: 눈금·색을 정함, 음수는 음수 색', () => {
  const { box, grid } = mount({ rows: [{ id: 1, n: 50 }, { id: 2, n: -50 }], columns: [{ key: 'n', title: 'N', bar: { min: -100, max: 100, color: 'rgb(1, 2, 3)' } }] })
  const [a, b] = cells(box, 'n', grid)
  assert.deepEqual(sizes([a, b]), [25, 25])
  assert.equal(a.style.getPropertyValue('--cg-bar'), 'rgb(1, 2, 3)')
  assert.equal(b.style.getPropertyValue('--cg-bar'), '')
  assert.ok(b.classList.contains('cg-bar-negative'))
  // 남는 폭에 대한 자리: 왼쪽 50%에서 시작하는 25% 막대 = 50 / 75
  assert.equal(a.style.getPropertyValue('--cg-bar-at'), '66.67%')
  grid.destroy()
})

test('칸 막대 + 트리 합계: 보이는 합계로 길이를 정한다', () => {
  const rows = [{ id: 'a', up: null, n: null }, { id: 'b', up: 'a', n: 30 }, { id: 'c', up: 'a', n: 10 }]
  const { box, grid } = mount({ rows, tree: { parentKey: 'up', view: 'tree', expanded: true }, columns: [{ key: 'id', title: 'ID' }, { key: 'n', title: 'N', editor: 'number', treeSum: 'children', bar: true }] })
  assert.deepEqual(sizes(cells(box, 'n', grid)), [100, 75, 25])
  grid.destroy()
})

test('작은 선 컬럼: 그림·설명 글, 정렬·고치기 없음, 복사·엑셀·거르기는 숫자 글자', () => {
  const [column] = expandColumns([{ key: 't', title: 'T', type: 'spark', spark: { labels: ['1월', '2월', '3월'] } }])
  assert.deepEqual([column.type, column.sortable, column.width], ['data', false, 124])
  const row = { id: 1, t: [1200, null, 900] }
  assert.deepEqual(exportCellOf(column, row), { value: '1,200 / - / 900', text: '1,200 / - / 900' })
  assert.equal(filterTextOf(column, row), '1,200 / - / 900')
  assert.equal(sparkTitle(row.t, column.spark), '1월  1,200\n2월  -\n3월  900')
  assert.equal(sparkText('1,2'), '')
  const { box, grid } = mount({ rows: [row, { id: 2, t: [] }, { id: 3, t: null }], columns: [{ key: 't', title: 'T', type: 'spark', editable: true, spark: { labels: ['1월', '2월', '3월'] } }] })
  const list = cells(box, 't', grid)
  assert.deepEqual(list.map((td) => td.querySelectorAll('svg.cg-spark').length), [1, 0, 0])
  assert.equal(list[0].querySelector('svg').getAttribute('aria-label'), '1,200 / - / 900')
  assert.ok(!list[0].classList.contains('cg-editable'))
  assert.equal(box.querySelectorAll('th.cg-sortable').length, 0)
  grid.destroy()
})

test('디버그: 못 그린 까닭을 남기고, 숫자는 values를 켰을 때만', () => {
  const log = console.warn, info = console.log
  console.warn = console.log = () => {}
  try {
    const plugin = (options) => debug({ enabled: true, ...options })
    const read = (values) => {
      const { grid } = mount({ rows: [{ id: 1, n: 77, z: 0, t: '1,2' }], plugins: [plugin({ name: `charts-${values}`, values })], columns: [{ key: 'n', title: 'N', bar: true }, { key: 'z', title: 'Z', bar: true }, { key: 't', title: 'T', type: 'spark' }] })
      const text = globalThis.CombGridDebug?.copy(`charts-${values}`) ?? dom.window.CombGridDebug.copy(`charts-${values}`)
      grid.destroy()
      return text
    }
    const hidden = read(false)
    assert.match(hidden, /n 막대 그림/)
    assert.match(hidden, /z 막대 못 그림 \(숫자가 없거나 모두 0\)/)
    assert.match(hidden, /t 작은 선 못 그림 \(값이 배열이 아닌 행 1\)/)
    assert.doesNotMatch(hidden, /~ 77/) // 기록의 시각에 77이 들어갈 수 있다
    assert.match(read(true), /n 막대 0 ~ 77/)
  } finally { console.warn = log; console.log = info }
})
