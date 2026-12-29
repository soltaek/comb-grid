import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
document.elementFromPoint ??= () => null
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

const { CombGrid } = await import('../dist/index.js')

const _grids = []
function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, {
    rowKey: 'id', settings: false, rowNumbers: true, filterMode: 'local',
    columns: [{ key: 'kind', title: 'Kind', filter: 'select' }, { key: 'day', title: 'Day', editor: 'date', editable: true, filter: true }],
    rows: [{ id: 1, kind: 'A', day: '2026-12-01' }, { id: 2, kind: 'B', day: '2026-12-02' }],
    ...options,
  })
  _grids.push(_grid)
  return { grid: _grid, host: _host }
}
afterEach(() => { for (const g of _grids.splice(0)) g.destroy(); document.body.replaceChildren(); localStorage.clear() })

const OPEN = {
  'filter list': ['.cg-filter-pop', ({ host }) => host.querySelector('.cg-filter-pick').click()],
  'filter calendar': ['.cg-cal', ({ host }) => host.querySelector('.cg-filter-date-btn').click()],
  'go to row': ['.cg-go', ({ host }) => host.querySelector('td.cg-td').dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', ctrlKey: true, bubbles: true, cancelable: true }))],
}
for (const [name, [popup, open]] of Object.entries(OPEN)) {
  test(`${name}: removing another grid leaves it open, removing its own grid closes it`, () => {
    const _first = makeGrid(), _second = makeGrid()
    open(_first)
    assert.equal(document.querySelectorAll(popup).length, 1)
    _second.grid.destroy()
    assert.equal(document.querySelectorAll(popup).length, 1)
    _first.grid.destroy()
    assert.equal(document.querySelectorAll(popup).length, 0)
  })
  test(`${name}: only one is open on a page`, () => {
    const _first = makeGrid(), _second = makeGrid()
    open(_first)
    open(_second)
    assert.equal(document.querySelectorAll(popup).length, 1)
    _first.grid.destroy()
    assert.equal(document.querySelectorAll(popup).length, 1)
  })
}

/** 시험하는 동안 나온 경고 */
async function warningsOf(work) {
  const _warn = console.warn, _list = []
  console.warn = (text) => _list.push(text)
  try {
    await work()
    await new Promise((done) => setTimeout(done, 1100))
  } finally {
    console.warn = _warn
  }
  return _list
}

test('the same settingsId on two grids is warned about once', async () => {
  const _list = await warningsOf(() => { for (let i = 0; i < 3; i++) makeGrid({ settings: 'local', settingsId: 'shared' }) })
  assert.equal(_list.length, 1)
  assert.match(_list[0], /settingsId "shared"/)
})

test('no warning when the names, stores or lifetimes do not overlap', async () => {
  const _list = await warningsOf(() => {
    makeGrid({ settings: 'local', settingsId: 'a' })
    makeGrid({ settings: 'local', settingsId: 'b' })
    // 저장하지 않는 표, 다른 저장소
    makeGrid({ settingsId: 'a' })
    makeGrid({ settings: { load: () => null, save() {} }, settingsId: 'a' })
    // 새 표를 만든 다음 옛 표를 없앤다 (화면 바꾸기)
    const _old = makeGrid({ settings: 'local', settingsId: 'page' })
    makeGrid({ settings: 'local', settingsId: 'page' })
    _old.grid.destroy()
    // 이름을 바꾼 표의 옛 이름은 비어 있다
    const _renamed = makeGrid({ settings: 'local', settingsId: 'before' })
    _renamed.grid.setOptions({ settingsId: 'after' })
    makeGrid({ settings: 'local', settingsId: 'before' })
  })
  assert.deepEqual(_list, [])
})
