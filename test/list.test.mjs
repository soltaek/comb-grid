// 목록 시험 (jsdom): comb-grid/list. 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || ['window', 'sessionStorage', 'localStorage'].includes(name)) Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame = (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.CSS ??= { escape: (s) => String(s).replace(/[^\w-]/g, (c) => `\\${c}`) }
g.MouseEvent = dom.window.MouseEvent
dom.window.scrollTo = () => {}
dom.window.Element.prototype.scrollIntoView = () => {}

const { CombGrid } = await import('../dist/index.js')
const { clearListPlace, list, listNeighbors, listOptions, moveListPlace, readListPlace, titleColumn } = await import('../dist/list/index.js')
const { debug, CombGridDebug } = await import('../dist/debug/index.js')

const host = () => document.body.appendChild(document.createElement('div'))
const later = () => new Promise((resolve) => setTimeout(resolve, 20))
const make = (count) => Array.from({ length: count }, (_, i) => ({ id: i + 1, title: `글 ${i + 1}`, body: '본문', photo: i % 2 ? null : `p${i}.png` }))
const columns = [
  { key: 'id', title: '번호' },
  { key: 'photo', title: '사진', type: 'image' },
  titleColumn({ key: 'title', title: '제목', href: (r) => `/items/${r.id}`, count: (r) => r.id, isNew: (r) => r.id === 1, tag: (r) => (r.id === 2 ? '공지' : '') }),
  { key: 'body', title: '요약', card: 'text' },
]
const make1 = (list, extra = {}) => new CombGrid(host(), listOptions({ rowKey: 'id', rows: make(3), settings: false, columns, onRowClick() {}, list, ...extra }))
const choices = (grid) => [...grid.view.wrap.querySelectorAll('.cg-view-choice')]

test('보기: 컬럼에 맞는 단추가 나오고, 누르면 바뀌며 설정에 남는다', () => {
  const grid = make1({})
  assert.deepEqual(choices(grid).map((b) => b.dataset.view), ['table', 'webzine', 'card', 'gallery'])
  assert.equal(grid.getWideView(), 'table')
  assert.equal(grid.getView(), 'card')
  const button = choices(grid).find((b) => b.dataset.view === 'gallery')
  button.click()
  assert.equal(grid.getWideView(), 'gallery')
  assert.equal(grid.getSettings().wideView, 'gallery')
  assert.ok(grid.view.wrap.classList.contains('cg-view-gallery'))
  assert.equal(button.isConnected, true, '누른 단추는 그대로 (포커스 유지)')
  assert.equal(button.getAttribute('aria-pressed'), 'true')
  // 그림이 없는 행도 자리를 둔다
  assert.equal(grid.view.wrap.querySelectorAll('.cg-card-image').length, 3)
  assert.equal(grid.view.wrap.querySelectorAll('.cg-image-blank').length, 1)
  grid.destroy()
})

test('보기: 그림·요약이 없으면 표와 카드만, views: false면 단추도 저장한 보기도 없다', () => {
  const plain = make1({}, { columns: [{ key: 'title', title: '제목' }] })
  assert.deepEqual(plain.getViews(), ['table', 'card'])
  plain.setWideView('gallery')
  assert.equal(plain.getWideView(), 'table', '고를 수 없는 보기는 무시')
  plain.destroy()
  const fixed = make1({ view: 'webzine', views: false }, { settings: { store: { load: () => ({ v: 1, wideView: 'gallery' }), save() {} }, id: 'x' } })
  assert.equal(fixed.getWideView(), 'webzine')
  assert.equal(choices(fixed).length, 0)
  fixed.destroy()
  const some = make1({ view: 'gallery', views: ['card'] })
  assert.deepEqual(some.getViews(), ['gallery', 'card'], '처음 보기는 늘 들어간다')
  some.destroy()
})

test('list를 붙이지 않은 그리드는 전과 같다: 저장된 새 보기 이름은 카드·표로', () => {
  const grid = new CombGrid(host(), { rowKey: 'id', rows: make(1), columns: [{ key: 'title', title: '제목' }], settings: false, cardView: true })
  grid.setView('gallery')
  assert.equal(grid.getView(), 'card')
  assert.deepEqual(grid.getViews(), [])
  assert.equal(grid.view.wrap.querySelectorAll('.cg-view-choice').length, 0)
  grid.destroy()
})

test('요약(card: text)은 표·머리글에 없고 웹진 보기에 나온다', () => {
  const grid = make1({})
  assert.deepEqual([...grid.view.wrap.querySelectorAll('thead th')].map((th) => th.textContent.trim()).filter((t) => t.includes('요약')), [])
  grid.setWideView('webzine')
  assert.equal(grid.view.wrap.querySelector('.cg-card-text').textContent, '본문')
  grid.destroy()
})

test('제목 컬럼: 링크·말머리·개수·새 행 표시, 위험한 주소는 링크로 만들지 않는다', () => {
  const grid = make1({})
  const cells = [...grid.view.wrap.querySelectorAll('.cg-list-title')]
  assert.equal(cells[0].querySelector('a').getAttribute('href'), '/items/1')
  assert.equal(cells[0].querySelector('.cg-list-new').getAttribute('aria-label'), '새 글')
  assert.equal(cells[1].querySelector('.cg-list-tag').textContent, '공지')
  assert.equal(cells[1].querySelector('.cg-list-count').textContent, '[2]')
  grid.destroy()
  const bad = make1({}, { columns: [titleColumn({ key: 'title', title: '제목', href: () => 'java\nscript:alert(1)' })] })
  assert.equal(bad.view.wrap.querySelector('.cg-list-title a'), null)
  bad.destroy()
})

test('제목 링크: 보통 누름은 행 누름 한 번, Ctrl+누름은 브라우저에 맡긴다', () => {
  const clicked = []
  const grid = make1({}, { onRowClick: (row) => clicked.push(row.id) })
  const click = (init) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init })
    grid.view.wrap.querySelector('.cg-list-link').dispatchEvent(event)
    return event.defaultPrevented
  }
  assert.equal(click({}), true)
  assert.deepEqual(clicked, [1])
  const stop = (event) => event.preventDefault() // jsdom이 실제로 옮기지 않게
  document.addEventListener('click', stop)
  click({ ctrlKey: true })
  document.removeEventListener('click', stop)
  assert.deepEqual(clicked, [1])
  grid.setWideView('card')
  assert.equal(click({}), true)
  assert.deepEqual(clicked, [1, 1])
  grid.destroy()
})

test('listOptions: 적은 옵션이 이기고, 고정 행 클래스와 그림 누름을 정한다', () => {
  const options = listOptions({ rowKey: 'id', columns, isPinned: (r) => r.id === 1, rowClassName: () => 'mine', select: 'rows', paging: { mode: 'server' } })
  assert.equal(options.readOnly, true)
  assert.equal(options.select, 'rows')
  assert.equal(options.sortMode, 'server')
  assert.equal(options.rowClassName({ id: 1 }), 'cg-list-pinned mine')
  assert.equal(options.rowClassName({ id: 2 }), 'mine')
  assert.equal(options.columns[1].image.zoom, false)
  assert.equal(columns[1].image, undefined, '받은 컬럼은 고치지 않는다')
  assert.equal(options.rowHref({ id: 7 }), '/items/7')
})

test('자리 기억: 행을 열었다가 돌아오면 페이지·정렬·필터를 되돌리고 연 행을 표시한다 (한 번만)', async () => {
  clearListPlace('t')
  const open = (extra) => make1({ remember: 't' }, { rows: make(100), paging: { pageSizes: [10] }, ...extra })
  const first = open()
  first.setSort([{ key: 'id', direction: 'DESC' }])
  first.setPage(3)
  first.view.wrap.querySelector('tr[data-key="75"] td').click()
  first.destroy()
  assert.deepEqual(listNeighbors('t', 75), { prev: '76', next: '74', index: 6, count: 10 })
  assert.equal(listNeighbors('t', 1), null)

  // 행이 늦게 와도 되돌린다
  const back = open({ rows: [] })
  assert.deepEqual(back.getSort(), [{ key: 'id', direction: 'DESC' }])
  back.setRows(make(100))
  assert.equal(back.getPage(), 3)
  assert.equal(back.view.wrap.querySelector('.cg-list-last').dataset.key, '75')
  await later()
  assert.equal(readListPlace('t'), null, '한 번 되돌리면 끝')
  back.destroy()

  const again = open()
  assert.equal(again.getPage(), 1)
  again.destroy()

  // 상세에서 다음 행으로 옮긴 뒤 돌아오기
  moveListPlace('t', 74)
  const moved = open()
  assert.equal(moved.view.wrap.querySelector('.cg-list-last').dataset.key, '74')
  moved.destroy()
})

test('자리 기억: 오래된 것은 쓰지 않고, 바로 없앤 그리드는 기억을 지우지 않는다', async () => {
  const grid = make1({ remember: 'u' })
  grid.view.wrap.querySelector('tr[data-key="2"] td').click()
  grid.destroy()
  assert.equal(readListPlace('u', -1), null)
  // React 개발 모드처럼 만들자마자 없앴다가 다시 만드는 경우
  make1({ remember: 'u' }).destroy()
  await later()
  assert.equal(readListPlace('u').rowKey, '2')
  clearListPlace('u')
  assert.equal(readListPlace('u'), null)
})

test('자리 기억: server 페이지는 알림 없이 되돌려 첫 조회에 쓴다', () => {
  const pages = []
  const server = () => make1({ remember: 's' }, { paging: { mode: 'server', total: 60, pageSizes: [20] }, onPageChange: (page) => pages.push(page) })
  const first = server()
  first.setPage(2)
  first.view.wrap.querySelector('tr[data-key="3"] td').click()
  first.destroy()
  pages.length = 0
  const back = server()
  assert.equal(back.getPage(), 2)
  assert.deepEqual(pages, [])
  back.destroy()
  clearListPlace('s')
})

test('디버그: 보기·자리 기억이 기록되고 행 키는 가린다', async () => {
  const log = console.log
  console.log = () => {}
  try {
    const grid = make1({ remember: 'd' }, { plugins: [debug({ name: 'list-debug', maskKeys: true })] })
    grid.setWideView('webzine')
    grid.view.wrap.querySelector('.cg-card[data-key="2"]').click()
    const text = CombGridDebug.copy('list-debug')
    assert.match(text, /목록 처음 보기 table/)
    assert.match(text, /viewChange 넓은 화면 → webzine/)
    assert.match(text, /자리 기억 1페이지 · 행 3개 · 행 \*\*\*/)
    grid.destroy()
  } finally {
    console.log = log
    clearListPlace('d')
  }
})

test('제목 표시 문구는 그리드의 언어를 따르고, 목록 파일에 언어 등록소가 따로 들어가지 않는다', async () => {
  const label = (grid) => grid.view.wrap.querySelector('.cg-list-new').getAttribute('aria-label')
  const own = make1({}, { locale: 'en' })
  assert.equal(label(own), 'New')
  own.destroy()
  const page = make1({})
  CombGrid.setLocale('en')
  assert.equal(label(page), 'New')
  CombGrid.setLocale('ko')
  assert.equal(label(page), '새 글')
  page.destroy()
  const { readFileSync } = await import('node:fs')
  assert.ok(!readFileSync('dist/comb-grid.list.iife.js', 'utf8').includes('freezeRowsHint'))
})

test('정렬 고르기: 머리글이 없는 보기에만 나오고, 고르면 정렬되고 알린다', () => {
  const sorts = []
  const grid = make1({ view: 'webzine' }, { onSortChange: (sort) => sorts.push(sort), isPinned: (r) => r.id === 2 })
  const pick = grid.view.wrap.querySelector('.cg-sort-pick')
  const order = () => [...grid.view.wrap.querySelectorAll('.cg-card')].map((c) => c.dataset.key).join()
  const choose = (value) => { pick.value = value; pick.dispatchEvent(new dom.window.Event('change', { bubbles: true })) }
  assert.equal(pick.hidden, false)
  // 그림과 요약은 정렬할 것이 아니다
  assert.deepEqual([...pick.options].map((o) => o.value), ['', 'ASC:id', 'DESC:id', 'ASC:title', 'DESC:title'])
  const option = pick.options[2]
  choose('DESC:id')
  assert.equal(order(), '2,3,1', '고정된 행은 맨 위 그대로')
  assert.deepEqual(sorts, [[{ key: 'id', direction: 'DESC' }]])
  assert.equal(pick.options[2], option, '항목을 다시 만들지 않는다')
  choose('')
  assert.deepEqual(grid.getSort(), [])
  assert.equal(order(), '1,2,3', '정렬을 풀면 넘겨준 순서 그대로')
  grid.setSort([{ key: 'title', direction: 'DESC' }])
  assert.equal(pick.value, 'DESC:title')
  grid.setWideView('table')
  assert.equal(pick.hidden, true)
  grid.destroy()
})

test('정렬 고르기: 처음 정렬이 항목에 있으면 [기본 순서]가 없고, 없으면 [기본 순서]가 처음 정렬로 돌린다', () => {
  const a = make1({ view: 'card' }, { defaultSort: [{ key: 'id', direction: 'DESC' }] })
  const pickA = a.view.wrap.querySelector('.cg-sort-pick')
  assert.equal(pickA.value, 'DESC:id')
  assert.ok(![...pickA.options].some((o) => o.value === ''))
  a.destroy()
  const hiddenSort = [{ key: 'made', direction: 'DESC' }]
  const b = make1({ view: 'card' }, { defaultSort: hiddenSort })
  const pickB = b.view.wrap.querySelector('.cg-sort-pick')
  assert.equal(pickB.value, '')
  for (const value of ['ASC:title', '']) { pickB.value = value; pickB.dispatchEvent(new dom.window.Event('change', { bubbles: true })) }
  assert.deepEqual(b.getSort(), hiddenSort)
  b.destroy()
})

test('정렬 고르기: 정렬을 쥔 호스트가 바꾸지 않으면 지금 정렬로 되돌아간다', () => {
  const grid = make1({ view: 'card' }, { sort: [{ key: 'id', direction: 'DESC' }] })
  const pick = grid.view.wrap.querySelector('.cg-sort-pick')
  pick.value = 'ASC:title'
  pick.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  assert.equal(pick.value, 'DESC:id')
  grid.destroy()
})

test('정렬 고르기: sortPick: false, 정렬할 컬럼이 없는 server 목록, 목록이 아닌 카드 보기에는 없다', () => {
  const hidden = (grid) => { const is = grid.view.wrap.querySelector('.cg-sort-pick').hidden; grid.destroy(); return is }
  assert.equal(hidden(make1({ view: 'card', sortPick: false })), true)
  assert.equal(hidden(make1({ view: 'card' }, { paging: { mode: 'server', total: 3, pageSizes: [20] } })), true)
  assert.equal(hidden(new CombGrid(host(), { rowKey: 'id', rows: make(2), settings: false, columns, sortMode: 'client', cardView: 600, defaultAppearance: { viewSwitch: true } })), true)
})

test('<comb-grid>: 붙은 뒤나 붙기 전에 options로 목록을 넘겨도 된다', async () => {
  const { defineCombGridElement } = await import('../dist/element.js')
  defineCombGridElement()
  const give = (el) => { el.options = listOptions({ rowKey: 'id', rows: make(3), settings: false, columns, list: { view: 'webzine' } }) }
  const before = document.createElement('comb-grid')
  give(before)
  document.body.append(before)
  const after = document.createElement('comb-grid')
  document.body.append(after)
  give(after)
  for (const el of [before, after]) {
    assert.equal(el.querySelectorAll('.cg-card').length, 3)
    assert.equal(choices(el.grid).length, 4)
    // 바꾼 행이 속성 하나를 바꿀 때 처음 행으로 돌아가지 않는다
    el.rows = make(2)
    el.setAttribute('max-height', '300')
    assert.equal(el.querySelectorAll('.cg-card').length, 2)
    el.remove()
  }
})

test('plugins를 나중에 넘기면 새 이름만 한 번 붙는다', () => {
  const grid = new CombGrid(host(), { rowKey: 'id', rows: make(2), columns, settings: false })
  let installs = 0
  const plugin = () => ({ name: 'later', install() { installs++; return () => { installs-- } } })
  grid.setOptions({ plugins: [plugin()] })
  grid.setOptions({ plugins: [plugin()] })
  assert.equal(installs, 1)
  assert.ok(grid.hasPlugin('later'))
  grid.destroy()
  assert.equal(installs, 0)
})

test('플러그인을 떼면 보기 단추와 표시가 없어진다', () => {
  const box = host()
  const grid = new CombGrid(box, { rowKey: 'id', rows: make(1), columns, settings: false, plugins: [list()] })
  assert.ok(box.classList.contains('cg-list'))
  grid.destroy()
  assert.ok(!box.classList.contains('cg-list'))
})
