// 슬라이서 시험: 계산(SlicerSet)과 화면(Slicer, jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
// Node에도 있는 이름이지만 jsdom 요소에는 jsdom의 것이어야 한다
for (const name of ['Event', 'AbortController', 'AbortSignal']) Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
dom.window.ResizeObserver ??= g.ResizeObserver

const { CombGrid, setLocale } = await import('../dist/index.js')
const { Slicer, SlicerSet } = await import('../dist/slicer/index.js')

const ROWS = [
  { id: 1, region: '서울', state: '완료' },
  { id: 2, region: '서울', state: '접수' },
  { id: 3, region: '부산', state: '완료' },
  { id: 4, region: '대구', state: '접수' },
  { id: 5, region: '대구', state: '완료' },
]
const makeSet = (rows = ROWS) => new SlicerSet(rows, { fields: [{ key: 'region', title: '지역' }, 'state'] })
const ids = (rows) => rows.map((r) => r.id).join()
const counts = (set, field) => set.itemsOf(field).map((i) => `${i.text}${i.count}${i.selected ? '*' : ''}`).join(' ')

// ---------------------------------------------------------------- 계산

test('같은 항목의 여러 값은 또는, 항목끼리는 그리고', () => {
  const set = makeSet()
  assert.equal(ids(set.rows), '1,2,3,4,5')
  set.select('region', ['서울', '부산'])
  assert.equal(ids(set.rows), '1,2,3')
  set.select('state', ['완료'])
  assert.equal(ids(set.rows), '1,3')
  set.clear('region')
  assert.equal(ids(set.rows), '1,3,5')
  set.clear()
  assert.equal(ids(set.rows), '1,2,3,4,5')
})

test('건수는 다른 항목의 선택만 적용한다', () => {
  const set = makeSet()
  assert.equal(counts(set, 'region'), '대구2 부산1 서울2')
  set.select('region', ['서울'])
  assert.equal(counts(set, 'region'), '대구2 부산1 서울2*')
  assert.equal(counts(set, 'state'), '완료1 접수1')
  set.select('state', ['접수'])
  assert.equal(counts(set, 'region'), '대구1 부산0 서울1*')
  assert.equal(counts(set, 'state'), '완료1 접수1*')
})

test('건수가 하나씩 직접 거른 것과 같다 (항목 셋, 섞은 자료)', () => {
  const rows = Array.from({ length: 400 }, (_, i) => ({ id: i, a: (i * 7) % 5, b: (i * 13) % 11 % 4, c: i % 3 }))
  const set = new SlicerSet(rows, { fields: ['a', 'b', 'c'] })
  const state = { a: ['1', '3'], b: ['0', '2'], c: ['1'] }
  set.setState(state)
  const passes = (row, skip) => Object.entries(state).every(([key, values]) => key === skip || values.includes(String(row[key])))
  assert.equal(ids(set.rows), ids(rows.filter((r) => passes(r))))
  for (const key of ['a', 'b', 'c']) {
    for (const item of set.itemsOf(key)) assert.equal(item.count, rows.filter((r) => passes(r, key) && String(r[key]) === item.key).length, `${key}=${item.key}`)
  }
})

test('빈 값은 한 항목으로 묶어 맨 뒤에', () => {
  const set = new SlicerSet([{ v: null }, { v: '나' }, {}, { v: '' }, { v: '가' }], { fields: [{ key: 'v', compare: (a, b) => b.localeCompare(a) }] })
  assert.equal(counts(set, 'v'), '나1 가1 (빈 값)3')
  set.select('v', [null])
  assert.equal(set.rows.length, 3)
  assert.deepEqual(set.getState(), { v: [''] })
})

test('날짜는 현지 날짜까지만 같은 값, 숫자와 글자는 글자로 비교', () => {
  const rows = [{ d: new Date(2026, 0, 5, 1), n: 1 }, { d: new Date(2026, 0, 5, 23), n: '1' }, { d: new Date(2025, 11, 31), n: 2 }, { d: new Date(NaN), n: 2 }]
  const set = new SlicerSet(rows, { fields: ['d', 'n'] })
  assert.equal(counts(set, 'd'), '2025-12-311 2026-01-052 (빈 값)1')
  assert.equal(counts(set, 'n'), '12 22')
  set.select('d', [new Date(2026, 0, 5)])
  assert.equal(set.rows.length, 2)
  set.select('n', [1])
  assert.equal(set.rows.length, 2)
})

test('순서: 숫자는 크기, 글자는 자연 정렬, compare가 있으면 그것', () => {
  const rows = [{ n: 10, s: '매장 10' }, { n: 9, s: '매장 9' }, { n: 100, s: '가' }]
  const set = new SlicerSet(rows, { fields: ['n', 's', { key: 'r', value: (r) => r.n, compare: (a, b) => b - a, text: (v) => `${v}개` }] })
  assert.deepEqual(set.itemsOf('n').map((i) => i.key), ['9', '10', '100'])
  assert.deepEqual(set.itemsOf('s').map((i) => i.key), ['가', '매장 9', '매장 10'])
  assert.deepEqual(set.itemsOf('r').map((i) => i.text), ['100개', '10개', '9개'])
})

test('setRows 뒤에도 선택은 남고, 자료에 없으면 건수 0으로 보인다', () => {
  const set = new SlicerSet([{ y: 2024 }, { y: 2025 }], { fields: [{ key: 'y', text: (v) => v.toFixed(0) + '년' }] })
  set.select('y', [2024])
  set.setRows([{ y: 2025 }, { y: null }])
  assert.equal(set.rows.length, 0, '조건이 조용히 풀리지 않는다')
  assert.equal(counts(set, 'y'), '2025년1 2024년0* (빈 값)1')
  set.setRows([{ y: 2026 }])
  assert.equal(counts(set, 'y'), '2026년1 2024년0*', '두 번 바꿔도 원래 값으로 글자를 만든다')
  set.setRows([{ y: 2024 }])
  assert.equal(set.rows.length, 1)
  // 저장했던 선택은 원래 값을 모른다: 글자를 못 만들면 키를 그대로
  const restored = new SlicerSet([{ y: 2025 }], { fields: [{ key: 'y', text: (v) => v.toFixed(0) + '년' }] })
  restored.setState({ y: ['1999'] })
  assert.equal(counts(restored, 'y'), '2025년1 19990*')
})

test('전체를 골라 둔 것은 안 고른 것과 다르다: 새 값은 빠진다', () => {
  const set = makeSet()
  set.select('region', ['서울', '부산', '대구'])
  assert.equal(set.rows.length, 5)
  set.setRows([...ROWS, { id: 6, region: '제주', state: '완료' }])
  assert.equal(ids(set.rows), '1,2,3,4,5')
})

test('고른 것이 그대로면 다시 부르지 않는다. 연결은 여러 개, 끊을 수 있다', () => {
  const set = makeSet()
  const a = [], b = []
  const stopA = set.connect((rows) => a.push(ids(rows)))
  set.connect((rows) => b.push(ids(rows)))
  assert.deepEqual([a, b], [['1,2,3,4,5'], ['1,2,3,4,5']], '처음에 바로 한 번')
  set.select('region', ['서울', '부산'])
  set.select('region', ['부산', '서울', '서울'])
  set.setState({ region: ['부산', '서울'] })
  set.clear('state')
  assert.equal(a.length, 2)
  stopA()
  set.clear()
  set.clear()
  assert.equal(a.length, 2)
  assert.equal(b.length, 3)
})

test('subscribe는 바뀐 내용을 알린다 (값은 들어 있지 않다)', () => {
  const set = makeSet()
  const seen = []
  const stop = set.subscribe((change) => seen.push(change))
  set.select('region', ['서울'])
  set.setRows(ROWS.slice(0, 1))
  set.clear('region')
  stop()
  set.select('region', ['서울'])
  assert.deepEqual(seen.map(({ elapsed, ...rest }) => (assert.ok(elapsed >= 0), rest)), [
    { reason: 'select', field: 'region', selected: 1, rows: 2, total: 5 },
    { reason: 'rows', field: undefined, selected: 1, rows: 1, total: 1 },
    { reason: 'clear', field: 'region', selected: 0, rows: 1, total: 1 },
  ])
  assert.ok(!JSON.stringify(seen).includes('서울'))
})

test('부르는 동안 끊긴 곳은 부르지 않는다', () => {
  const set = makeSet()
  let called = 0
  let stop
  set.subscribe(() => stop())
  stop = set.subscribe(() => called++)
  set.select('region', ['서울'])
  assert.equal(called, 0)
})

test('getState·setState: JSON으로 저장했다 되살린다. 모르는 항목·깨진 값은 건너뛴다', () => {
  const set = makeSet()
  set.select('region', ['서울'])
  const saved = JSON.parse(JSON.stringify(set.getState()))
  const other = makeSet()
  other.select('state', ['접수'])
  other.setState(saved)
  assert.deepEqual(other.getState(), { region: ['서울'] }, '통째로 바꾼다')
  other.setState({ nope: ['x'], state: 'broken' })
  assert.deepEqual(other.getState(), {})
  other.setState(null)
  assert.equal(other.rows.length, 5)
})

test('원본 행과 배열을 고치지 않고, 없는 항목·겹친 항목은 오류', () => {
  const rows = Object.freeze(ROWS.map((r) => Object.freeze({ ...r })))
  const set = makeSet(rows)
  set.select('region', ['서울'])
  assert.equal(set.rows[0], rows[0], '행은 같은 객체')
  assert.throws(() => set.select('nope', []), /unknown slicer field 'nope'/)
  assert.throws(() => set.itemsOf('nope'), /unknown slicer field/)
  assert.throws(() => new SlicerSet([], { fields: ['a', 'a'] }), /unique/)
})

test('표에 이으면 거른 행이 들어간다', () => {
  const set = makeSet()
  const box = host()
  const grid = new CombGrid(box, { rowKey: 'id', rows: [], settings: false, columns: [{ key: 'id', title: '번호' }, { key: 'region', title: '지역' }] })
  set.connect((rows) => grid.setOptions({ rows }))
  set.select('region', ['대구'])
  assert.equal([...box.querySelectorAll('tbody tr[data-key]')].map((tr) => tr.dataset.key).join(), '4,5')
  grid.destroy()
})

// ---------------------------------------------------------------- 화면

function host() {
  return document.body.appendChild(document.createElement('div'))
}
function makeSlicer(options = {}, rows = ROWS) {
  const set = options.set ?? makeSet(rows)
  const box = host()
  const slicer = new Slicer(box, { set, field: 'region', ...options })
  const find = (selector) => box.querySelector(selector)
  const items = () => [...box.querySelectorAll('.cg-slicer-item')]
  const item = (key) => items().find((el) => el.dataset.key === key)
  const click = (key, init = {}) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init })
    if (init.pointerType) Object.defineProperty(event, 'pointerType', { value: init.pointerType })
    item(key).dispatchEvent(event)
  }
  const key = (name, init = {}) => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
    document.activeElement.dispatchEvent(event)
    return event.defaultPrevented
  }
  const type = (text) => { find('.cg-slicer-search').value = text; find('.cg-slicer-search').dispatchEvent(new Event('input', { bubbles: true })) }
  /** 고른 값 (보이는 순서) */
  const chosen = () => set.itemsOf(options.field ?? 'region').filter((i) => i.selected).map((i) => i.key).join()
  return { set, box, slicer, find, items, item, click, key, type, chosen, tools: box.querySelectorAll('.cg-slicer-tool') }
}
const letters = (n) => Array.from({ length: n }, (_, i) => ({ id: i, region: `값 ${i + 1}`, state: i % 2 ? '홀' : '짝' }))

test('상자: 제목·건수·역할, 고른 값은 aria-selected', () => {
  const { box, find, items, click, tools } = makeSlicer({ columns: 2, maxHeight: 240 })
  assert.equal(find('.cg-slicer-title').textContent, '지역')
  assert.deepEqual(items().map((el) => el.textContent), ['✓대구 2', '✓부산 1', '✓서울 2'])
  assert.equal(find('[role=listbox]').getAttribute('aria-label'), '지역')
  assert.ok(items().every((el) => el.getAttribute('role') === 'option' && el.getAttribute('aria-selected') === 'false'))
  assert.equal(find('.cg-slicer-list').style.getPropertyValue('--cg-slicer-columns'), '2')
  assert.equal(find('.cg-slicer-list').style.getPropertyValue('--cg-slicer-max-height'), '240px')
  assert.deepEqual([...tools].map((b) => b.getAttribute('aria-label')), ['여러 개 선택', '필터 지우기'])
  click('서울')
  assert.deepEqual(items().map((el) => el.getAttribute('aria-selected')), ['false', 'false', 'true'])
  box.remove()
})

test('누름: 그 값만, 하나만 고른 것을 다시 누르면 전체', () => {
  const { click, chosen } = makeSlicer()
  click('서울')
  assert.equal(chosen(), '서울')
  click('부산')
  assert.equal(chosen(), '부산')
  click('부산')
  assert.equal(chosen(), '')
})

test('여러 개를 고른 상태에서 그냥 누르면 그 값만 남는다', () => {
  const { set, click, chosen } = makeSlicer()
  set.select('region', ['서울', '부산'])
  click('서울')
  assert.equal(chosen(), '서울')
})

test('"여러 개 선택"을 켜면 더하고 뺀다', () => {
  const { click, chosen, tools, find } = makeSlicer()
  assert.equal(tools[0].getAttribute('aria-pressed'), 'false')
  assert.equal(find('[role=listbox]').getAttribute('aria-multiselectable'), 'false')
  tools[0].click()
  assert.equal(tools[0].getAttribute('aria-pressed'), 'true')
  assert.equal(find('[role=listbox]').getAttribute('aria-multiselectable'), 'true')
  click('서울'); click('부산')
  assert.equal(chosen(), '부산,서울')
  click('서울'); click('부산')
  assert.equal(chosen(), '')
  assert.equal(makeSlicer({ multiple: true }).tools[0].getAttribute('aria-pressed'), 'true')
})

test('Ctrl·Cmd+누름은 더하고 뺀다. 손가락이면 그냥 누름', () => {
  const { click, chosen } = makeSlicer()
  click('서울'); click('부산', { ctrlKey: true }); click('대구', { metaKey: true, pointerType: 'mouse' })
  assert.equal(chosen(), '대구,부산,서울')
  click('서울', { ctrlKey: true })
  assert.equal(chosen(), '대구,부산')
  click('서울', { ctrlKey: true, pointerType: 'touch' })
  assert.equal(chosen(), '서울')
})

test('Shift+누름은 마지막에 누른 값부터 여기까지, 끝을 다시 고를 수 있다', () => {
  const { click, chosen } = makeSlicer({}, letters(6))
  click('값 2'); click('값 5', { shiftKey: true })
  assert.equal(chosen(), '값 2,값 3,값 4,값 5')
  click('값 1', { shiftKey: true })
  assert.equal(chosen(), '값 1,값 2')
  click('값 4', { shiftKey: true, pointerType: 'touch' })
  assert.equal(chosen(), '값 4')
  const fresh = makeSlicer({}, letters(6))
  fresh.click('값 3', { shiftKey: true })
  assert.equal(fresh.chosen(), '값 3', '누른 값이 없으면 그냥 누름')
})

test('지우기 버튼: 걸린 것이 없으면 흐리고, 누르면 전체로. 포커스는 남는다', () => {
  const { click, chosen, tools } = makeSlicer()
  assert.equal(tools[1].getAttribute('aria-disabled'), 'true')
  click('서울')
  assert.equal(tools[1].getAttribute('aria-disabled'), 'false')
  tools[1].focus()
  tools[1].click()
  assert.equal(chosen(), '')
  assert.equal(tools[1].getAttribute('aria-disabled'), 'true')
  assert.equal(document.activeElement, tools[1])
})

test('키보드: Tab은 한 곳, 화살표로 옮기고 Space·Enter로 고른다', () => {
  const { items, item, key, chosen } = makeSlicer({ columns: 3 }, letters(8))
  const stops = () => items().filter((el) => el.tabIndex === 0).map((el) => el.dataset.key).join()
  const at = () => document.activeElement.dataset.key
  assert.equal(stops(), '값 1')
  item('값 1').focus()
  key('ArrowRight'); assert.equal(at(), '값 2')
  key('ArrowDown'); assert.equal(at(), '값 5')
  key('ArrowDown'); assert.equal(at(), '값 8')
  key('ArrowDown'); assert.equal(at(), '값 8')
  key('ArrowUp'); assert.equal(at(), '값 5')
  key('ArrowLeft'); assert.equal(at(), '값 4')
  key('End'); assert.equal(at(), '값 8')
  key('Home'); assert.equal(at(), '값 1')
  key('ArrowUp'); key('ArrowLeft'); assert.equal(at(), '값 1')
  key('End'); key('ArrowLeft'); key('ArrowUp'); assert.equal(at(), '값 4')
  key('End'); key('ArrowUp'); key('ArrowRight'); assert.equal(at(), '값 6')
  key('ArrowDown'); assert.equal(at(), '값 8', '덜 찬 마지막 줄은 끝 값으로')
  assert.equal(stops(), '값 8')
  assert.ok(key(' '), '페이지가 스크롤되지 않게 막는다')
  assert.equal(chosen(), '값 8')
  assert.equal(at(), '값 8', '고른 뒤에도 포커스가 남는다')
  key('Enter', { repeat: true })
  assert.equal(chosen(), '값 8', '누르고 있는 동안은 한 번만')
  key('Enter')
  assert.equal(chosen(), '')
  assert.equal(key('Tab'), false)
  assert.equal(key('a', { ctrlKey: true }), false)
})

test('건수 0은 흐리게 맨 아래로, 순서가 바뀌어도 포커스를 잃지 않는다', () => {
  const { set, items, item } = makeSlicer()
  item('부산').focus()
  set.select('state', ['접수'])
  assert.deepEqual(items().map((el) => el.dataset.key), ['대구', '서울', '부산'])
  assert.ok(item('부산').classList.contains('cg-slicer-empty'))
  assert.equal(document.activeElement, item('부산'))
  set.clear()
  assert.deepEqual(items().map((el) => el.dataset.key), ['대구', '부산', '서울'])
})

test('hideEmpty는 건수 0을 숨기지만 고른 값은 보인다. showCount: false는 건수 없음', () => {
  const { set, items } = makeSlicer({ hideEmpty: true, showCount: false })
  set.select('state', ['접수'])
  assert.deepEqual(items().map((el) => el.dataset.key), ['대구', '서울'])
  set.select('region', ['부산'])
  assert.deepEqual(items().map((el) => el.dataset.key), ['대구', '서울', '부산'])
  assert.equal(items()[0].querySelector('.cg-slicer-count').textContent, '')
})

test('검색 칸: 12개를 넘으면 보이고, 다시 그려도 같은 요소다', () => {
  assert.equal(makeSlicer({}, letters(12)).find('.cg-slicer-search').hidden, true)
  assert.equal(makeSlicer({ search: true }).find('.cg-slicer-search').hidden, false)
  assert.equal(makeSlicer({ search: false }, letters(30)).find('.cg-slicer-search').hidden, true)

  const { set, find, items, type, click } = makeSlicer({}, letters(30))
  const input = find('.cg-slicer-search')
  assert.equal(input.hidden, false)
  let removed = 0
  const watch = new MutationObserver((list) => { for (const m of list) removed += [...m.removedNodes].filter((n) => n === input).length })
  watch.observe(find('.cg-slicer'), { childList: true, subtree: true })
  input.focus()
  type('값 2')
  assert.deepEqual(items().map((el) => el.dataset.key), ['값 2', '값 12', ...Array.from({ length: 10 }, (_, i) => `값 ${i + 20}`)])
  type('2 값 9')
  assert.deepEqual(items().map((el) => el.dataset.key), ['값 29'], '띄어 쓴 낱말은 모두 들어 있어야')
  click('값 29')
  set.setRows(letters(40))
  for (const record of watch.takeRecords()) removed += [...record.removedNodes].filter((n) => n === input).length
  assert.equal(removed, 0, '한 번도 떼지 않는다')
  assert.equal(find('.cg-slicer-search'), input)
  assert.equal(document.activeElement, input)
  assert.equal(input.value, '2 값 9')
  type('없는 값')
  assert.equal(find('.cg-slicer-note').textContent, '결과 없음')
  assert.equal(find('.cg-slicer-list').hidden, true)
  // 값이 줄어도 글자가 남아 있으면 숨기지 않는다
  set.setRows(letters(3))
  assert.equal(input.hidden, false)
  watch.disconnect()
})

test('500개까지만 그리고, 고른 값은 그 밖이어도 보인다', () => {
  const { set, find, items, type } = makeSlicer({}, letters(1700))
  assert.equal(items().length, 500)
  assert.equal(find('.cg-slicer-note').textContent, '외 1,200개, 검색해 주세요')
  set.select('region', ['값 1600'])
  assert.equal(items().length, 501)
  assert.equal(items().at(-1).dataset.key, '값 1600')
  assert.equal(find('.cg-slicer-note').textContent, '외 1,199개, 검색해 주세요')
  type('값 169')
  assert.equal(items().length, 12, '169 · 1169 · 1690~1699')
  assert.equal(find('.cg-slicer-note').hidden, true)
})

test('상자 여러 개가 같은 선택을 보인다. 언어를 바꾸면 문구가 바뀐다', () => {
  const set = makeSet([...ROWS, { id: 9, region: null, state: '완료' }])
  const a = makeSlicer({ set }), b = makeSlicer({ set, title: '어느 지역' })
  a.click('')
  assert.equal(b.item('').getAttribute('aria-selected'), 'true')
  assert.equal(b.find('.cg-slicer-title').textContent, '어느 지역')
  try {
    setLocale('en')
    assert.equal(b.tools[0].getAttribute('aria-label'), 'Select multiple')
    assert.equal(b.item('').querySelector('.cg-slicer-text').textContent, '(blank)')
  } finally {
    setLocale('ko')
  }
  assert.equal(b.item('').querySelector('.cg-slicer-text').textContent, '(빈 값)')
})

test('destroy: 요소·이벤트·구독을 모두 푼다', () => {
  const { set, box, slicer, item, tools } = makeSlicer()
  const kept = item('서울')
  const other = makeSlicer({ set })
  slicer.destroy()
  slicer.destroy()
  assert.equal(box.childElementCount, 0)
  kept.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  tools[0].click()
  assert.equal(tools[0].getAttribute('aria-pressed'), 'false')
  assert.deepEqual(set.getState(), {})
  set.select('region', ['서울'])
  setLocale('en')
  setLocale('ko')
  assert.equal(kept.getAttribute('aria-selected'), 'false', '더는 그리지 않는다')
  assert.equal(other.item('서울').getAttribute('aria-selected'), 'true', '다른 상자는 그대로')
})

test('스크립트 태그용 파일: 본체 언어를 따라간다', () => {
  const read = (name) => readFileSync(new URL(`../dist/${name}`, import.meta.url), 'utf8')
  dom.window.eval(read('comb-grid.iife.min.js'))
  dom.window.CombGridLib.setLocale('zh')
  dom.window.eval(read('comb-grid.slicer.iife.js'))
  const { Slicer: ScriptSlicer, SlicerSet: ScriptSet } = dom.window.CombGridSlicer
  const box = host()
  const slicer = new ScriptSlicer(box, { set: new ScriptSet(ROWS, { fields: ['region'] }), field: 'region' })
  const label = () => box.querySelector('.cg-slicer-tool').getAttribute('aria-label')
  assert.equal(label(), '多选')
  dom.window.CombGridLib.setLocale('en')
  assert.equal(label(), 'Select multiple')
  slicer.destroy()
})

test('debugSlicer: 고름·지움을 값 없이 기록하고, 끊으면 목록에서 빠진다', async () => {
  const { CombGridDebug, debugSlicer } = await import('../dist/debug/index.js')
  const _log = console.log
  const lines = []
  console.log = (...args) => lines.push(String(args[0]))
  try {
    const set = new SlicerSet([{ region: '서울' }, { region: '부산' }], { fields: ['region'] })
    const stop = debugSlicer(set, { name: 'box' })
    set.select('region', ['서울'])
    set.clear()
    assert.deepEqual(CombGridDebug.list(), ['box'])
    const text = CombGridDebug.copy('box')
    assert.match(text, /고름 region · 고른 값 1 · 행 1\/2/)
    assert.match(text, /지움 모두 · 고른 값 0 · 행 2\/2/)
    assert.match(text, /항목: region 2가지/)
    assert.doesNotMatch(text + lines.join(), /서울|부산/)
    stop()
    const _count = lines.length
    set.select('region', ['부산'])
    assert.equal(lines.length, _count)
    assert.deepEqual(CombGridDebug.list(), [])
  } finally {
    console.log = _log
  }
})
