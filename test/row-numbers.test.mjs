// 행 번호(rowNumbers). 실행: npm test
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
g.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

const { CombGrid } = await import('../dist/index.js')

const COLUMNS = [
  { key: 'kind', title: '분류', group: '기본', groupable: true, mergeSame: true }, { key: 'name', title: '이름', group: '기본' },
  { key: 'n', title: '수량', editor: 'number', summary: 'sum' },
]
const ROWS = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, kind: ['가', '나', '다'][Math.floor(i / 4)], name: `이름${i + 1}`, n: i + 1 }))
const make = (options = {}) => {
  const box = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(box, { rowKey: 'id', settings: false, sortMode: 'client', rows: ROWS, columns: COLUMNS, rowNumbers: true, ...options })
  return {
    box, grid,
    numbers: () => [...box.querySelectorAll('tbody > tr.cg-row > .cg-num')].map((x) => Number(x.textContent)).join(' '),
    keys: () => [...box.querySelectorAll('tbody > tr.cg-row')].map((x) => x.dataset.key).join(' '),
    /** 줄마다 차지하는 칸 수 (rowspan까지 셈) */
    spans: () => ['thead', 'tbody', 'tfoot'].flatMap((part) => {
      const _left = []
      return [...box.querySelectorAll(`table > ${part} > tr`)].map((tr) => {
        let _count = 0
        _left.forEach((n, i) => { if (n > 0) { _count++; _left[i]-- } })
        for (const cell of tr.cells) {
          if (cell.classList.contains('cg-merged-hidden')) continue
          _count += cell.colSpan
          if (cell.rowSpan > 1) for (let i = 0; i < cell.colSpan; i++) _left.push(cell.rowSpan - 1)
        }
        return _count
      })
    }),
  }
}

test('행 번호: 보이는 순서대로 매기고, 정렬하면 다시 매긴다', () => {
  const { grid, box, numbers, keys, spans } = make({ filterRow: true })
  assert.equal(numbers(), '1 2 3 4 5 6 7 8 9 10 11 12')
  grid.setSort([{ key: 'n', direction: 'DESC' }])
  assert.equal(keys().split(' ')[0], '12')
  assert.equal(numbers().split(' ')[0], '1')
  assert.ok(spans().every((n) => n === 4), spans().join())
  assert.ok([...box.querySelectorAll('thead, tfoot')].every((part) => !/\d/.test([...part.querySelectorAll('.cg-num')].map((x) => x.textContent).join(''))))
})

test('행 번호: 페이지를 넘기면 이어지고, 칸 폭을 정하는 자릿수는 전체 건수로', () => {
  const { grid, box, numbers } = make({ paging: { mode: 'local', pageSizes: [5] } })
  const _width = box.querySelector('thead .cg-num').style.minWidth
  grid.setPage(3)
  assert.equal(numbers(), '11 12')
  assert.equal(box.querySelector('thead .cg-num').style.minWidth, _width)
  const _server = make({ rows: ROWS.slice(0, 5), paging: { mode: 'server', page: 21, total: 12345, pageSizes: [5] } })
  assert.equal(_server.numbers(), '101 102 103 104 105')
  assert.equal(_server.box.querySelector('thead .cg-num').style.minWidth, '5ch')
})

test('행 번호: 묶음 제목 줄에는 없고, 접은 행은 세지 않는다. 페이지를 넘겨도 이어진다', () => {
  const { grid, numbers, spans, box } = make({ groupBy: 'kind', paging: { mode: 'local', pageSizes: [5] } })
  assert.equal(numbers(), '1 2 3 4 5')
  assert.ok(spans().every((n) => n === 4), spans().join())
  assert.equal(box.querySelector('.cg-row-group > .cg-num').textContent, '')
  grid.toggleGroup('가')
  assert.equal(numbers(), '1 2 3 4')
  grid.setPage(2)
  assert.equal(numbers(), '5 6 7 8'.slice(0, numbers().length))
  assert.equal(numbers().split(' ')[0], '5')
})

test('행 번호: 트리를 페이지로 나눠도 자식 행까지 세어 이어진다', () => {
  const _rows = [{ id: 1, p: null }, { id: 2, p: 1 }, { id: 3, p: 1 }, { id: 4, p: null }, { id: 5, p: null }].map((r) => ({ ...r, name: `행${r.id}` }))
  const { grid, numbers } = make({ rows: _rows, columns: [{ key: 'name', title: '이름' }], tree: { parentKey: 'p', defaultExpanded: true }, paging: { mode: 'local', pageSizes: [2] } })
  assert.equal(numbers(), '1 2 3 4')
  grid.setPage(2)
  assert.equal(numbers(), '5')
})

test('행 번호: 빈 목록·불러오는 중에도 칸 수가 맞는다', () => {
  const { grid, spans } = make({ rows: [] })
  assert.ok(spans().every((n) => n === 4), spans().join())
  grid.setLoading(true)
  assert.ok(spans().every((n) => n === 4), spans().join())
})

test('행 번호: 번호 칸을 눌러도 행 누름이 아니고, 자료 칸의 누름·고치기는 그대로', () => {
  const _clicks = []
  const { box } = make({ onRowClick: (row) => _clicks.push(row.id) })
  const _tr = box.querySelectorAll('tbody > tr.cg-row')[2]
  _tr.querySelector('.cg-num').click()
  assert.deepEqual(_clicks, [])
  _tr.querySelector('[data-col="1"]').click()
  assert.deepEqual(_clicks, [3])
})

test('행 번호: 합친 칸은 자기 컬럼에서만 합쳐진다', () => {
  const { box } = make()
  assert.deepEqual([...box.querySelectorAll('.cg-merged')].map((td) => [td.dataset.col, td.rowSpan]), [['0', 4], ['0', 4], ['0', 4]])
})

test('위 맞춤 표: 행 높이를 고르면 글자와 행 번호가 가운데로, 컬럼에 정한 정렬은 그대로', () => {
  const { grid, box } = make({ valign: 'top', columns: [COLUMNS[0], { ...COLUMNS[1], valign: 'bottom' }, COLUMNS[2]] })
  const _aligns = () => [...box.querySelector('tbody > tr.cg-row').cells].map((x) => x.style.verticalAlign).join(' ')
  assert.equal(_aligns(), 'top top bottom top')
  assert.equal(box.querySelectorAll('.cg-merged-top').length, 0)
  grid.setAppearance({ rowHeight: 48 })
  assert.equal(_aligns(), 'middle middle bottom middle')
  assert.equal(box.querySelectorAll('.cg-merged.cg-merged-top').length, 3)
  for (const _value of [0, undefined]) {
    grid.setAppearance({ rowHeight: _value })
    assert.equal(_aligns(), 'top top bottom top')
  }
  // 개발자가 높이와 위 맞춤을 같이 정한 표
  const _fixed = make({ valign: 'top', defaultAppearance: { rowHeight: 48 } })
  assert.equal(_fixed.box.querySelector('tbody td[data-col="1"]').style.verticalAlign, 'top')
})
