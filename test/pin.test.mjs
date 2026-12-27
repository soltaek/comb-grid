import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
_dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
_dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open'); this.dispatchEvent(new _dom.window.Event('close')) }
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

// jsdom은 배치를 계산하지 않는다: 스크롤 칸은 800, 머리글 칸은 200으로 둔다
let viewWidth = 800
Object.defineProperty(_dom.window.HTMLElement.prototype, 'clientWidth', { get() { return this.classList.contains('cg-scroll') ? viewWidth : 0 }, configurable: true })
Object.defineProperty(_dom.window.HTMLElement.prototype, 'offsetWidth', { get() { return this.tagName === 'TH' ? 200 : 0 }, configurable: true })
_dom.window.Element.prototype.getBoundingClientRect = function () {
  const _width = this.tagName === 'TH' ? 200 : 0
  return { x: 0, y: 0, left: 0, top: 0, right: _width, bottom: 30, width: _width, height: 30 }
}

const { CombGrid, normalizeSettings } = await import('../dist/index.js')
const { debug, CombGridDebug } = await import('../dist/debug/index.js')

const COLUMNS = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({ key, title: key.toUpperCase(), ...(key === 'e' ? { pinRight: true, summary: 'count' } : {}), ...(key === 'c' || key === 'd' || key === 'e' ? { group: 'G' } : {}) }))
const ROWS = [{ a: 1, e: 5 }, { a: 2, e: 6 }]
const _grids = []

function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, { rowKey: 'a', settings: false, columns: COLUMNS, rows: ROWS, freezeMenu: true, summary: true, ...options })
  _grids.push(_grid)
  const _head = (key) => [..._host.querySelectorAll('thead th[data-col]')].find((th) => th.querySelector(`:scope > .cg-pin[data-key="${key}"]`))
  return {
    grid: _grid,
    host: _host,
    pin: (key) => _host.querySelector(`.cg-pin[data-key="${key}"]`),
    head: _head,
    on: () => [..._host.querySelectorAll('.cg-pin[aria-pressed="true"]')].map((b) => b.dataset.key),
    menu: (key) => { _head(key).querySelector('.cg-head-menu').click(); return items() },
    scrollTo: (x) => { const _box = _host.querySelector('.cg-scroll'); _box.scrollLeft = x; _box.dispatchEvent(new Event('scroll')) },
  }
}
const items = () => [...document.querySelectorAll('.cg-head-menu-item')]
const texts = () => items().map((i) => i.textContent)

afterEach(() => {
  viewWidth = 800
  for (const _grid of _grids.splice(0)) _grid.destroy()
  document.body.replaceChildren()
})

test('머리글 핀: 누르면 여기까지 고정, 고정한 끝 컬럼의 핀을 누르면 푼다', () => {
  const { grid, pin, on } = makeGrid()
  assert.deepEqual(on(), ['e'])
  pin('b').click()
  assert.equal(grid.getFreeze(), 2)
  assert.deepEqual(on(), ['b', 'e'])
  pin('b').click()
  assert.equal(grid.getFreeze(), 0)
  assert.deepEqual(on(), ['e'])
})

test('핀으로 푼 뒤 바로 이어서 누른 것은 정렬도 고정도 하지 않는다', () => {
  const { grid, pin, host } = makeGrid({ sortMode: 'client' })
  pin('b').click()
  pin('b').click()
  const _click = (target) => target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }))
  _click(pin('b'))
  _click(host.querySelector('.cg-sort'))
  assert.equal(grid.getFreeze(), 0)
  assert.deepEqual(grid.getSort(), [])
})

test('⋮ 메뉴: 핀이 있으면 오른쪽 고정만, 핀을 끄면 왼쪽 고정도', () => {
  const _a = makeGrid()
  _a.menu('b')
  assert.deepEqual(texts(), ['컬럼 숨기기', '오른쪽 고정'])
  const _b = makeGrid({ headPin: false })
  _b.host.querySelectorAll('thead .cg-head-menu')[0].click()
  assert.deepEqual(texts(), ['컬럼 숨기기', '왼쪽부터 여기까지 고정', '오른쪽 고정'])
  assert.deepEqual([..._b.host.querySelectorAll('.cg-pin:not([hidden])')].map((b) => b.dataset.key), ['e'])
})

test('오른쪽 고정: 메뉴로 더하고 모두 풀고, 이벤트와 설정에 남는다', () => {
  const _events = []
  const { grid, menu } = makeGrid()
  grid.on('pinRightChange', (e) => _events.push(e.keys))
  menu('c')[1].click()
  assert.deepEqual(grid.getPinnedRight(), ['c', 'e'])
  assert.equal(grid.getSettings().columns.find((c) => c.key === 'c').pinRight, true)
  assert.equal(grid.getSettings().columns.find((c) => c.key === 'e').pinRight, undefined, '개발자 기본값과 같으면 저장하지 않는다')
  menu('c')
  assert.deepEqual(texts(), ['컬럼 숨기기', '오른쪽 고정 풀기', '오른쪽 고정 모두 풀기'])
  items()[2].click()
  assert.deepEqual(grid.getPinnedRight(), [])
  assert.equal(grid.getSettings().columns.find((c) => c.key === 'e').pinRight, false)
  assert.deepEqual(_events, [['c', 'e'], []])
  assert.equal(normalizeSettings(JSON.parse(JSON.stringify(grid.getSettings()))).columns.find((c) => c.key === 'e').pinRight, false)
})

test('오른쪽 고정한 컬럼의 핀: 한 번 누르면 메뉴, 이어서 한 번 더 누르면 바로 푼다', () => {
  const { grid, pin } = makeGrid()
  pin('e').click()
  assert.deepEqual(texts(), ['오른쪽 고정 풀기'])
  assert.deepEqual(grid.getPinnedRight(), ['e'])
  pin('e').click()
  assert.deepEqual(grid.getPinnedRight(), [])
  assert.equal(items().length, 0)
})

test('화면 밖으로 나가려는 쪽 끝에 붙고, 붙은 동안만 선과 묶음 이름이 있다', () => {
  const { host, head, scrollTo } = makeGrid()
  const _cells = () => [...host.querySelectorAll('.cg-pinned')]
  const _look = () => [..._cells()[0].classList].filter((c) => c.startsWith('cg-stuck'))
  // 제자리는 800~1000: 스크롤 전에는 오른쪽 밖
  assert.deepEqual(_look(), ['cg-stuck', 'cg-stuck-right'])
  assert.equal(head('e').querySelector('.cg-pin-group').textContent, 'G')
  assert.equal(_cells().length, 1 + ROWS.length + 1, '머리글, 본문, 합계 줄')
  scrollTo(300)
  assert.deepEqual(_look(), [])
  assert.equal(head('e').querySelector('.cg-pin-group'), null)
  scrollTo(900)
  assert.deepEqual(_look(), ['cg-stuck', 'cg-stuck-left'])
})

test('왼쪽 고정 안에 든 컬럼은 왼쪽이 이기고, 좁은 표와 끈 표에서는 붙지 않는다', () => {
  const { grid, host, on } = makeGrid({ columns: COLUMNS.map((c) => ({ ...c, pinRight: c.key === 'a' })) })
  grid.setFreeze(1)
  assert.equal(host.querySelectorAll('.cg-pinned').length, 0)
  assert.deepEqual(on(), ['a'])
  grid.setFreeze(0)
  assert.ok(host.querySelectorAll('.cg-pinned').length > 0)
  grid.setAppearance({ rightFreeze: false })
  assert.equal(host.querySelectorAll('.cg-pinned').length, 0)
  assert.deepEqual(grid.getPinnedRight(), ['a'], '꺼도 기억한다')
  grid.setAppearance({ rightFreeze: true })
  assert.ok(host.querySelectorAll('.cg-pinned').length > 0)
  viewWidth = 400
  grid.setRows([...ROWS])
  assert.equal(host.querySelectorAll('.cg-pinned').length, 0)
  assert.deepEqual(on(), [])
})

test('freezable을 끄면 핀도 오른쪽 고정도 없다', () => {
  const { host } = makeGrid({ freezable: false })
  assert.equal(host.querySelectorAll('.cg-pin, .cg-pinned, .cg-head-menu').length, 0)
})

test('설정 창에서 저장해도 오른쪽 고정이 남고, 디버그에 기록된다', () => {
  const { grid } = makeGrid({ plugins: [debug({ name: 'pin' })] })
  const _log = console.log
  console.log = () => {}
  try {
    grid.setPinRight('b', true)
    grid.openSettings('columns')
    document.querySelector('dialog [data-key="save"]').click()
    assert.deepEqual(grid.getPinnedRight(), ['b', 'e'])
    assert.match(CombGridDebug.copy('pin'), /오른쪽 고정 b, e/)
  } finally {
    console.log = _log
  }
})
