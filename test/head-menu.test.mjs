import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const _dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const _name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLTableCellElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, _name, { value: _dom.window[_name], configurable: true, writable: true })
}
_dom.window.HTMLCanvasElement.prototype.getContext = () => null
globalThis.CSS ??= { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }

const { CombGrid } = await import('../dist/index.js')
const { boolLike, formatValue, numberIn } = await import('../dist/core/edit.js')

const COLUMNS = [{ key: 'id', title: '번호', hideable: false }, { key: 'name', title: '이름' }, { key: 'memo', title: '메모' }]
const ROWS = [{ id: 1, name: '가', memo: 'x' }, { id: 2, name: '나', memo: 'y' }]
const _grids = []
function makeGrid(options = {}) {
  const _host = document.body.appendChild(document.createElement('div'))
  const _grid = new CombGrid(_host, { rowKey: 'id', settings: false, sortMode: 'client', columnSelect: true, columns: COLUMNS, rows: ROWS, ...options })
  _grids.push(_grid)
  const _items = () => [...document.querySelectorAll('.cg-head-menu-item:not([hidden])')]
  return {
    grid: _grid, host: _host,
    open: (index) => { _host.querySelectorAll('.cg-head-menu')[index].click(); return _items().map((b) => b.textContent) },
    names: () => _items().map((b) => b.textContent),
    press: (text) => _items().find((b) => b.textContent === text).click(),
    shown: () => _grid.getColumns().filter((c) => c.visible).map((c) => c.column.key),
  }
}
afterEach(() => {
  for (const _grid of _grids.splice(0)) _grid.destroy()
  document.body.replaceChildren()
})

test('⋮ 메뉴: 위쪽에 정렬과 숨기기, 줄 수는 접어 두고 누르면 펼친다', () => {
  const t = makeGrid()
  assert.deepEqual(t.open(1), ['오름차순 정렬', '내림차순 정렬', '컬럼 숨기기', '컬럼 전체 선택', '이 컬럼 복사', '제목 포함 복사', '줄 수: 기본 줄 수'].map((x, i) => (i < 3 || i > 5 ? x : t.names()[i])))
  t.press('줄 수: 기본 줄 수')
  assert.deepEqual(t.names().slice(-5), ['기본 줄 수', '1줄', '2줄', '3줄', '모두 보기'])
  t.press('2줄')
  assert.equal(document.querySelector('.cg-head-menu-list'), null)
  assert.ok(t.open(1).includes('줄 수: 2줄'))
})

test('⋮ 메뉴 정렬: 고른 방향에 ✓, 정렬 풀기', () => {
  const t = makeGrid()
  t.open(1)
  t.press('내림차순 정렬')
  assert.deepEqual(t.grid.getSort(), [{ key: 'name', direction: 'DESC' }])
  assert.equal(t.host.querySelector('tbody td[data-col="1"]').textContent, '나')
  t.open(1)
  assert.equal([...document.querySelectorAll('.cg-head-menu-item[aria-checked="true"]:not([hidden])')].map((b) => b.textContent).join(), '내림차순 정렬')
  t.press('정렬 풀기')
  assert.deepEqual(t.grid.getSort(), [])
  assert.ok(!makeGrid({ sortable: false }).open(0).includes('오름차순 정렬'))
})

test('⋮ 메뉴 숨기기: 알림의 [되돌리기]로 고정까지 처음대로. 숨길 수 없는 컬럼과 마지막 하나에는 없다', () => {
  const t = makeGrid({ defaultFreeze: 2 })
  assert.ok(!t.open(0).includes('컬럼 숨기기'))
  t.open(1)
  t.press('컬럼 숨기기')
  assert.deepEqual(t.shown(), ['id', 'memo'])
  assert.equal(t.grid.getFreeze(), 1)
  const _toast = t.host.querySelector('.cg-toast')
  assert.ok(_toast.textContent.startsWith("'이름' 컬럼을 숨겼습니다"))
  _toast.querySelector('.cg-toast-action').click()
  assert.deepEqual(t.shown(), ['id', 'name', 'memo'])
  assert.equal(t.grid.getFreeze(), 2)
  assert.equal(_toast.classList.contains('cg-toast-on'), false)
  const _one = makeGrid({ columns: [{ key: 'name', title: '이름' }] })
  assert.ok(!_one.open(0).includes('컬럼 숨기기'))
})

test('headMenu: 화면이 더한 항목이 맨 아래에. 이것만 있어도 ⋮가 나온다', () => {
  const _runs = []
  let _isCode = false
  const t = makeGrid({ columnSelect: false, headMenu: (column) => (column.key === 'name' ? [{ label: '코드로 보기', checked: _isCode, run: (c) => { _runs.push(c.key); _isCode = true } }] : []) })
  assert.equal(t.host.querySelectorAll('.cg-head-menu').length, 3)
  assert.equal(t.open(1).at(-1), '코드로 보기')
  t.press('코드로 보기')
  assert.deepEqual(_runs, ['name'])
  t.open(1)
  assert.equal([...document.querySelectorAll('.cg-head-menu-item')].at(-1).getAttribute('aria-checked'), 'true')
})

test('글자로 온 금액에도 쉼표. 0으로 시작하는 코드와 아주 긴 숫자는 그대로', () => {
  const _money = { key: 'a', title: '금액', editor: 'money' }
  assert.equal(formatValue(_money, '9000'), '9,000')
  assert.equal(formatValue(_money, ' -1234.5 '), '-1,234.5')
  assert.equal(formatValue(_money, '007'), '007')
  assert.equal(formatValue(_money, '12345678901234567'), '12345678901234567')
  assert.equal(formatValue(_money, '별도'), '별도')
  assert.equal(formatValue({ ..._money, comma: false }, '9000'), '9000')
  assert.equal(formatValue({ key: 'a', title: '코드' }, '9000'), '9000')
  assert.equal(numberIn(_money, '-5'), -5)
  const t = makeGrid({ columns: [{ key: 'id', title: '번호' }, _money], rows: [{ id: 1, a: '-9000' }] })
  assert.equal(t.host.querySelector('td[data-col="1"]').textContent, '-9,000')
  assert.ok(t.host.querySelector('td[data-col="1"]').classList.contains('cg-negative'))
})

test('Y/N, 1/0으로 온 값도 체크박스로, 고치면 온 모양대로 돌려준다', () => {
  assert.deepEqual([boolLike('Y', false), boolLike('n', true), boolLike(0, true), boolLike('True', false), boolLike(undefined, true), boolLike('모름', true)], ['N', 'y', 1, 'False', true, true])
  const _changed = []
  const _rows = [{ id: 1, ok: 'Y', num: 0 }, { id: 2, ok: 'N', num: 1 }, { id: 3, ok: null, num: null }, { id: 4, ok: '미정', num: 1 }]
  const t = makeGrid({ columns: [{ key: 'id', title: '번호' }, { key: 'ok', title: '확인', editor: 'checkbox', editable: true }, { key: 'num', title: '숫자', editor: 'checkbox', editable: true }], rows: _rows, onRowsChange: (rows) => _changed.push(rows) })
  const _box = (row, col) => t.host.querySelector(`tr[data-key="${row}"] td[data-col="${col}"] .cg-bool`)
  assert.deepEqual([_box(1, 1).checked, _box(2, 1).checked, _box(3, 1).checked, _box(1, 2).checked, _box(2, 2).checked], [true, false, false, false, true])
  assert.equal(_box(4, 1), null) // 참거짓이 아닌 글자는 글자 그대로
  _box(1, 1).click()
  _box(1, 2).click()
  _box(3, 1).click()
  assert.deepEqual(t.grid.getRows().map((r) => [r.ok, r.num]), [['N', 1], ['N', 1], ['Y', null], ['미정', 1]])
})

test('카드: 이름을 안 적은 컬럼은 제목을 이름으로. 설정으로 끄고, label이 빈 글자면 늘 없다', () => {
  const _columns = [{ key: 'id', title: '번호', card: 'title' }, { key: 'name', title: '이름', card: 'meta' }, { key: 'memo', title: '메모', card: 'meta', label: '비고' }, { key: 'x', title: '코드', card: 'meta', label: '' }]
  const t = makeGrid({ columns: _columns, rows: [{ id: 1, name: '가', memo: 'x', x: '9' }], cardView: 640 })
  Object.defineProperty(t.host.querySelector('.cg-wrap'), 'clientWidth', { value: 400, configurable: true })
  t.grid.render()
  const _labels = () => [...t.host.querySelectorAll('.cg-card .cg-card-label')].map((x) => x.textContent.trim())
  if (!t.host.querySelector('.cg-card')) t.grid.setView('card')
  assert.deepEqual(_labels(), ['이름', '비고'])
  t.grid.setAppearance({ cardLabel: false })
  assert.deepEqual(_labels(), ['비고'])
})

test('Ctrl+C: 칸 안에서 글자를 골랐으면 그 글자만, 여러 칸을 골랐으면 칸 전부', () => {
  const t = makeGrid({ rows: [{ id: 1, name: '점적 호스', memo: 'x' }, { id: 2, name: '나', memo: 'y' }] })
  const _td = t.host.querySelector('td[data-col="1"]')
  t.grid.focusCell({ rowKey: '1', colKey: 'name' })
  const _copy = () => {
    let _text = null
    const _event = new Event('copy', { bubbles: true, cancelable: true })
    _event.clipboardData = { setData: (_type, text) => { _text = text } }
    t.host.querySelector('td[data-col="1"]').dispatchEvent(_event)
    return _text
  }
  const _node = document.createTreeWalker(_td, 4).nextNode()
  document.getSelection().setBaseAndExtent(_node, 3, _node, 5)
  assert.equal(_copy(), '호스')
  document.getSelection().removeAllRanges()
  assert.equal(_copy(), '점적 호스')
})

test('⋮를 다시 누르면 메뉴가 닫히고, 한 번 더 누르면 열린다. 다른 ⋮를 누르면 그 메뉴로 바뀐다', () => {
  const t = makeGrid()
  const _button = t.host.querySelectorAll('.cg-head-menu')[1]
  assert.ok(t.open(1).length)
  assert.deepEqual(t.open(1), [])
  assert.equal(_button.getAttribute('aria-expanded'), 'false')
  assert.equal(document.activeElement, _button)
  assert.ok(t.open(1).length)
  assert.ok(t.open(2).length)
  assert.equal(document.querySelectorAll('.cg-head-menu-list').length, 1)
})

test('제목을 비운 컬럼을 숨기면 알림에 이름이 나온다', () => {
  const t = makeGrid({ columns: [{ key: 'id', title: '번호' }, { key: 'name', title: '', label: '이름' }, { key: '_etc', title: '' }] })
  const _hide = (at) => { t.open(at); t.press('컬럼 숨기기'); return t.host.querySelector('.cg-toast').textContent }
  assert.ok(_hide(2).startsWith("'동작' 컬럼을 숨겼습니다"))
  assert.ok(_hide(1).startsWith("'이름' 컬럼을 숨겼습니다"))
})
