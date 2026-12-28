// 사용자가 컬럼마다 켜고 끄는 같은 값 합치기
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLSelectElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open'); this.dispatchEvent(new _dom.window.Event('close')) }
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

const { CombGrid } = await import('../dist/index.js')

// 두 계약의 물품분류가 모두 '의자': 계약이 바뀌는 r3과 r4 사이에서 끊겨야 한다
const ROWS = [['A1', '갑', '의자', 100], ['A1', '갑', '의자', 100], ['A1', '갑', '의자', 100], ['B2', '갑', '의자', 100], ['B2', '갑', '의자', 100], ['B2', '갑', '책상', 200]]
  .map(([no, name, kind, price], i) => ({ id: `r${i + 1}`, no, name, kind, price, shape: 'x' }))
const COLUMNS = [
  { key: 'no', title: '계약번호', mergeSame: true },
  { key: 'name', title: '계약명', mergeSame: true, mergeBy: 'no' },
  { key: 'kind', title: '물품분류' },
  { key: 'price', title: '금액', editor: 'money' },
  { key: 'shape', title: '모양', render: ({ content }) => { content.textContent = 'x' } },
]
const _grids = []
function makeGrid(options = {}, saved = null) {
  const host = document.body.appendChild(document.createElement('div')), store = { saved }
  const grid = new CombGrid(host, { rowKey: 'id', columns: COLUMNS, rows: ROWS, settingsId: 'm', settings: { load: () => store.saved, save: (_id, next) => { store.saved = next } }, toolbar: ['settings'], ...options })
  _grids.push(grid)
  /** 합친 칸의 행 수. 예: 'r1:3 r4:2' */
  const spans = (key) => {
    const _at = grid.getColumns().filter((c) => c.visible).findIndex((c) => c.column.key === key)
    return [...host.querySelectorAll(`tbody td.cg-merged[data-col="${_at}"]`)].map((td) => `${td.parentElement.dataset.key}:${td.rowSpan}`).join(' ')
  }
  const hidden = () => host.querySelectorAll('td.cg-merged-hidden').length
  const pick = (picks) => grid.setColumnSettings((options.columns ?? COLUMNS).map((c) => ({ key: c.key, visible: true, ...(picks[c.key] === undefined ? {} : { merge: picks[c.key] }) })))
  /** 설정 창 컬럼 탭에서 컬럼을 펼친 뒤 합치기 체크 */
  const box = (key) => {
    if (!document.querySelector('dialog')) grid.openSettings('columns')
    const _dialog = document.querySelector('dialog'), _open = _dialog.querySelector(`[data-key="set:${key}"]`)
    if (_open.getAttribute('aria-expanded') !== 'true') _open.click()
    return document.querySelector(`dialog [data-key="merge:${key}"]`)
  }
  return { grid, host, store, spans, hidden, pick, box }
}
afterEach(() => { for (const _grid of _grids.splice(0)) _grid.destroy(); document.body.replaceChildren() })

test('사용자가 켠 컬럼은 다른 컬럼의 mergeBy를 따라 계약이 바뀌면 끊긴다. 끄면 바로 풀리고 저장이 남는다', () => {
  const { spans, pick, store, hidden } = makeGrid()
  const _before = hidden()
  assert.equal(spans('kind'), '')
  pick({ kind: true })
  assert.equal(spans('kind'), 'r1:3 r4:2')
  assert.deepEqual(store.saved.columns.find((c) => c.key === 'kind'), { key: 'kind', visible: true, merge: true })
  assert.equal(makeGrid({}, store.saved).spans('kind'), 'r1:3 r4:2') // 새로 고침
  pick({})
  assert.deepEqual([spans('kind'), hidden()], ['', _before])
  pick({ name: false })
  assert.deepEqual([spans('name'), spans('no')], ['', 'r1:3 r4:3'])
})

test('mergeBy: 자기 것이 먼저, 아무 데도 없으면 값만', () => {
  const _own = makeGrid({ columns: COLUMNS.map((c) => (c.key === 'kind' ? { ...c, mergeBy: 'price' } : c)) })
  assert.equal(_own.spans('kind'), '') // mergeBy만으로는 합치지 않는다
  _own.pick({ kind: true, no: false, name: false })
  assert.equal(_own.spans('kind'), 'r1:5')
  _own.pick({ kind: true })
  assert.equal(_own.spans('kind'), 'r1:3 r4:2') // 앞에 합친 계약번호가 있으면 그 안에서
  const _none = makeGrid({ columns: COLUMNS.map(({ mergeBy, mergeSame, ...c }) => c) })
  _none.pick({ kind: true })
  assert.equal(_none.spans('kind'), 'r1:5')
  _none.pick({ kind: true, no: true })
  assert.deepEqual([_none.spans('kind'), _none.spans('no')], ['r1:3 r4:2', 'r1:3 r4:3'])
})

test('표 전체를 끄면 모두 풀리고 컬럼별 선택은 남는다', () => {
  const { grid, spans, pick, hidden } = makeGrid()
  pick({ kind: true })
  grid.setMerge(false)
  assert.equal(hidden(), 0)
  grid.setMerge(true)
  assert.equal(spans('kind'), 'r1:3 r4:2')
})

test('금액·render 컬럼은 저장된 값이 있어도 합치지 않는다. 개발자가 켠 금액은 끌 수 있다', () => {
  const { spans, pick } = makeGrid()
  pick({ price: true, shape: true })
  assert.deepEqual([spans('price'), spans('shape')], ['', ''])
  const _money = makeGrid({ columns: COLUMNS.map((c) => (c.key === 'price' ? { ...c, mergeSame: true } : c)) })
  assert.equal(_money.spans('price'), 'r1:3 r4:2')
  _money.pick({ price: false })
  assert.equal(_money.spans('price'), '')
})

test('설정 창: 고를 수 있는 컬럼에만 나오고, 켜면 표에 바로 보인다', () => {
  const { grid, spans, box } = makeGrid()
  assert.deepEqual(['no', 'name'].map((k) => box(k).checked), [true, true])
  assert.deepEqual(['price', 'shape'].map((k) => box(k)), [null, null])
  const _box = box('kind')
  assert.equal(_box.checked, false)
  _box.click()
  assert.equal(spans('kind'), 'r1:3 r4:2')
  assert.equal(document.querySelector('.cg-fmt-note'), null)
  document.querySelector('dialog').remove()
  grid.setMerge(false)
  box('kind')
  assert.ok(document.querySelector('.cg-fmt-note'), '표 전체가 꺼져 있으면 알린다')
})

test('columnMerge: false면 설정 창 어디에도 없고 저장된 것도 무시한다. 다른 표시는 그대로', () => {
  const _saved = { v: 1, merge: false, columns: [{ key: 'kind', visible: true, merge: true, bold: true }, { key: 'no', visible: true, merge: false }] }
  const { grid, host, spans, box } = makeGrid({ columnMerge: false }, _saved)
  assert.deepEqual([grid.isMerged(), spans('no'), spans('kind')], [true, 'r1:3 r4:3', ''])
  assert.ok(host.querySelector('td.cg-bold'))
  assert.equal(box('kind'), null)
  assert.ok(document.querySelector('dialog [data-key="bold:kind"]'))
  document.querySelector('dialog').remove()
  grid.openSettings('page')
  assert.doesNotMatch(document.querySelector('dialog').textContent, /합쳐 보기|합치기/)
  grid.setMerge(false)
  assert.equal(grid.isMerged(), true)
})

test('columnFormat: false여도 합치기는 고를 수 있다', () => {
  const { box, spans } = makeGrid({ columnFormat: false }, { v: 1, columns: [{ key: 'kind', visible: true, merge: true, bold: true }] })
  assert.equal(spans('kind'), 'r1:3 r4:2')
  assert.equal(document.querySelector('td.cg-bold'), null)
  assert.equal(box('kind').checked, true)
  assert.equal(document.querySelector('dialog [data-key="bold:kind"]'), null)
})

test('mergeable: false면 그 컬럼만 정한 대로이고, 표 전체를 꺼도 합쳐 있다', () => {
  const _columns = COLUMNS.map((c) => (c.key === 'no' || c.key === 'kind' ? { ...c, mergeable: false } : c))
  const { grid, spans, box, pick } = makeGrid({ columns: _columns })
  assert.deepEqual([box('no'), box('kind')], [null, null])
  assert.equal(box('name').checked, true)
  document.querySelector('dialog').remove()
  pick({ no: false, kind: true })
  grid.setMerge(false)
  assert.deepEqual([spans('no'), spans('name'), spans('kind')], ['r1:3 r4:3', '', ''])
  assert.deepEqual(grid.getExportLayout().columns.filter((c) => c.mergeSame).map((c) => c.key), ['no'])
})

test('엑셀은 화면과 같고, 트리와 고치는 컬럼에는 새로 켤 수 없다', () => {
  const { grid, pick } = makeGrid()
  pick({ kind: true, name: false })
  assert.deepEqual(grid.getExportTable().merges.map((m) => `${m.col}:${m.row}+${m.rowSpan}`), ['0:0+3', '0:3+3', '2:0+3', '2:3+2'])
  const _tree = makeGrid({ tree: { parentKey: 'parent' } })
  _tree.pick({ kind: true })
  assert.equal(_tree.spans('kind'), '')
  const _edit = makeGrid({ columns: COLUMNS.map((c) => (c.key === 'kind' ? { ...c, editable: true } : c)) })
  assert.equal(_edit.box('kind'), null)
})

test('앞에 있는 합친 컬럼이 끊기면 뒤 컬럼도 끊긴다. 엑셀도 같다', () => {
  const _columns = [{ key: 'seq', title: '번호' }, { key: 'shop', title: '거래처', mergeSame: true }, { key: 'item', title: '품목', mergeSame: true }, { key: 'unit', title: '단위', mergeSame: true }]
  const _rows = [['가나', '스테이플러'], ['가나', '스테이플러'], ['달빛', '스테이플러'], ['달빛', '스테이플러'], ['달빛', '풀'], ['', '풀'], ['', '풀'], ['새봄', '풀']].map(([shop, item], i) => ({ id: `r${i + 1}`, seq: i, shop, item, unit: '개' }))
  const { grid, spans, pick } = makeGrid({ columns: _columns, rows: _rows })
  const _merges = () => grid.getExportTable().merges.map((m) => `${m.col}:${m.row}+${m.rowSpan}`)
  // 번호는 합치지 않는 컬럼이라 보지 않는다. 거래처가 빈칸이면 뒤도 합치지 않는다
  assert.deepEqual([spans('shop'), spans('item'), spans('unit')], ['r1:2 r3:3', 'r1:2 r3:2', 'r1:2 r3:2'])
  assert.deepEqual(_merges(), ['1:0+2', '1:2+3', '2:0+2', '2:2+2', '3:0+2', '3:2+2'])
  assert.deepEqual(grid.getExportLayout().columns.map((c) => c.mergeBy), [undefined, undefined, ['shop'], ['shop', 'item']]) // 서버에서 만들 때
  pick({ shop: false }) // 앞 컬럼을 풀면 보지 않는다
  assert.deepEqual([spans('item'), spans('unit')], ['r1:4 r5:4', 'r1:4 r5:4'])
  grid.setColumnSettings([{ key: 'seq', visible: true }, { key: 'shop', visible: false }, { key: 'item', visible: true }, { key: 'unit', visible: true }]) // 숨겨도
  assert.equal(spans('item'), 'r1:4 r5:4')
  grid.setColumnSettings(['item', 'shop', 'seq', 'unit'].map((key) => ({ key, visible: true }))) // 옮기면 앞에 온 것이 기준
  assert.deepEqual([spans('item'), spans('shop')], ['r1:4 r5:4', 'r1:2 r3:2'])
  assert.deepEqual(_merges(), ['0:0+4', '0:4+4', '1:0+2', '1:2+2', '3:0+2', '3:2+2'])
})
