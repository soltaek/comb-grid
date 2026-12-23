// 트리 합계 칸(treeSum): 화면에 보이는 합계를 정렬·복사·저장·범위 합계도 같이 쓰는지. 실행: npm test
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

const { CombGrid } = await import('../dist/index.js')

const ROWS = [
  { id: 1, up: null, name: '묶음', n: 7 }, { id: 2, up: 1, name: 'a', n: 100.1 }, { id: 3, up: 1, name: 'b', n: 50.2 }, { id: 4, up: 3, name: 'b1', n: 1 },
  { id: 5, up: null, name: '혼자', n: 120 }, { id: 6, up: null, name: '빈 줄', n: null },
]
const make = (treeSum, options = {}) => {
  const box = document.body.appendChild(document.createElement('div'))
  const grid = new CombGrid(box, {
    rowKey: 'id', settings: false, sortMode: 'client', rows: ROWS,
    columns: [{ key: 'name', title: '이름' }, { key: 'n', title: '수', editor: 'number', treeSum, summary: 'sum' }],
    tree: { parentKey: 'up', column: 'name', expanded: true }, ...options,
  })
  const shown = () => [...box.querySelectorAll('tbody tr[data-key]')].map((tr) => `${tr.dataset.key}=${tr.cells[1].textContent}`).join(' ')
  const saved = () => grid.getExportTable().body.map((cells) => cells[1].value)
  return { box, grid, shown, saved }
}

test('트리 합계: 저장하는 값이 화면과 같다 (자손 전부, 소수 오차 없이)', () => {
  const children = make('children')
  assert.equal(children.shown(), '1=151.3 2=100.1 3=1 4=1 5=120 6=')
  assert.deepEqual(children.saved(), [151.3, 100.1, 1, 1, 120, null])
  const all = make('all')
  assert.equal(all.shown(), '1=158.3 2=100.1 3=51.2 4=1 5=120 6=')
  assert.deepEqual(all.saved(), [158.3, 100.1, 51.2, 1, 120, null])
  // 합계 행은 원래 값만 더한다 (소계를 두 번 세지 않음)
  assert.equal(all.grid.getExportTable().foot[0][1].value, 278.3)
  children.grid.destroy(); all.grid.destroy()
})

test('트리 합계: 보이는 합계로 정렬하고, 평평한 보기에서는 원래 값으로', () => {
  const { grid, shown, saved } = make('children', { defaultSort: [{ key: 'n', direction: 'DESC' }] })
  assert.equal(shown(), '1=151.3 2=100.1 3=1 4=1 5=120 6=')
  assert.deepEqual(saved(), [151.3, 100.1, 1, 1, 120, null])
  grid.setTreeView('flat')
  assert.equal(shown(), '5=120 2=100.1 3=50.2 1=7 4=1 6=')
  assert.deepEqual(saved(), [120, 100.1, 50.2, 7, 1, null])
  grid.destroy()
})

test('트리 합계: exportValue를 준 컬럼은 그 값이 이긴다', () => {
  const { grid, saved } = make('children', { columns: [{ key: 'name', title: '이름' }, { key: 'n', title: '수', editor: 'number', treeSum: 'children', exportValue: (row) => row.id }] })
  assert.deepEqual(saved(), [1, 2, 3, 4, 5, 6])
  grid.destroy()
})
