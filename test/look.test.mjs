import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
Object.defineProperty(_dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent }, configurable: true })
// jsdom은 크기를 재지 않는다: 스크롤 상자에만 높이를 준다
Object.defineProperty(_dom.window.HTMLElement.prototype, 'clientHeight', { get() { return this.classList.contains('cg-scroll') ? 400 : 0 }, configurable: true })

const { CombGrid } = await import('../dist/index.js')

function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, {
    rowKey: 'id', settings: false,
    columns: [{ key: 'code', title: '번호', mergeSame: true, width: 80 }, { key: 'name', title: '이름', headerAlign: 'center' }, { key: 'price', title: '값', editor: 'number' }],
    rows: ['가', '가', '가', '나', '다', '다'].map((code, i) => ({ id: i + 1, code, name: `이름 ${i}`, price: i })),
    ...options,
  })
  return { grid: _grid, host: _host, wrap: _host.querySelector('.cg-wrap') }
}

test('칸 선과 정렬 모양은 보기 설정에 따라 바깥 상자 클래스로', () => {
  const { grid, wrap } = makeGrid()
  assert.doesNotMatch(wrap.className, /cg-line-|cg-sort-/)
  for (const _lines of ['inner', 'ticks', 'rows', 'none']) {
    grid.setAppearance({ gridLines: _lines })
    assert.deepEqual([...wrap.classList].filter((c) => c.startsWith('cg-line-')), [`cg-line-${_lines}`])
  }
  for (const _shape of ['tri', 'both']) {
    grid.setAppearance({ sortIcon: _shape })
    assert.deepEqual([...wrap.classList].filter((c) => c.startsWith('cg-sort-')), [`cg-sort-${_shape}`])
  }
  grid.setAppearance({ gridLines: 'all', sortIcon: 'arrow' })
  assert.doesNotMatch(wrap.className, /cg-line-|cg-sort-/)
})

test('가운데 맞춘 머리글만 cg-head-center, 폭을 정한 컬럼의 칸만 cg-sized', () => {
  const { host } = makeGrid({ columns: [{ key: 'code', title: '번호', width: 80, headerAlign: 'left' }, { key: 'name', title: '이름', headerAlign: 'center' }, { key: 'price', title: '값', headerAlign: 'right' }] })
  assert.deepEqual([...host.querySelectorAll('thead th')].map((th) => th.classList.contains('cg-head-center')), [false, true, false])
  assert.deepEqual([...host.querySelectorAll('tbody tr:first-child td')].map((td) => td.classList.contains('cg-sized')), [true, false, false])
})

test('줄 수를 정하지 않은 글자 컬럼은 3줄까지, 숫자와 직접 그리는 칸은 그대로', () => {
  const { grid, host } = makeGrid({ columns: [{ key: 'name', title: '이름' }, { key: 'price', title: '값', editor: 'number' }, { key: 'code', title: '그림', render: () => '직접' }, { key: 'id', title: '전체', noClip: true }] })
  const _box = (i) => host.querySelector(`tbody td[data-col="${i}"] > .cg-lines`)
  assert.equal(_box(0).style.getPropertyValue('-webkit-line-clamp'), '3')
  assert.deepEqual([_box(1), _box(2), _box(3)], [null, null, null])
  grid.setColumnLines('name', 0)
  assert.equal(_box(0), null)
})

test('행 고정은 합친 칸을 고정선에서 나눈다: 코드와 키보드 모두 한 행씩', () => {
  const { grid, host } = makeGrid({ height: 400, defaultAppearance: { rowFreeze: true } })
  const _shown = () => host.querySelectorAll('tr.cg-frozen-row').length
  const _press = (key) => host.querySelector('.cg-row-handle').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  const _spans = () => [...host.querySelectorAll('tbody td.cg-merged')].map((td) => td.rowSpan)
  const _whole = _spans()
  assert.equal(_whole[0], 3)
  grid.setFreezeRows(1)
  assert.equal(_shown(), 1)
  assert.deepEqual(_spans(), [2, ..._whole.slice(1)], '첫 행만 떼고 나머지는 그대로 합친다')
  _press('ArrowDown')
  assert.equal(_shown(), 2)
  assert.deepEqual(_spans(), [2, ..._whole.slice(1)])
  assert.equal(host.querySelector('tr.cg-frozen-row td.cg-merged').classList.contains('cg-frozen-row-end'), true)
  _press('ArrowDown')
  assert.equal(_shown(), 3)
  assert.deepEqual(_spans(), _whole)
  _press('ArrowUp')
  _press('ArrowUp')
  _press('ArrowUp')
  assert.equal(_shown(), 0)
  assert.deepEqual(_spans(), _whole, '풀면 다시 합친다')
  assert.equal(host.querySelector('.cg-frozen-row-end'), null)
})

test('행 번호: 여섯 자리부터 글자를 줄이고 칸 폭은 다섯 자리', () => {
  const { host } = makeGrid({ rowNumbers: true, paging: { mode: 'server', page: 1001, pageSize: 100, total: 120000 } })
  assert.equal(host.querySelector('thead .cg-num').style.minWidth, '5ch')
  const _number = host.querySelector('tbody .cg-num')
  assert.equal(_number.textContent, '100001')
  assert.equal(_number.classList.contains('cg-num-long'), true)
})

test('고정 손잡이는 화살표이고 눈꽃 글자는 문구에도 남지 않는다', () => {
  const { host } = makeGrid()
  assert.equal(host.querySelector('.cg-freeze-handle svg path').getAttribute('d'), 'M3 12h18')
  for (const _file of ['ko', 'en', 'zh']) assert.doesNotMatch(readFileSync(new URL(`../src/i18n/${_file}.ts`, import.meta.url), 'utf8'), /❄/)
})
