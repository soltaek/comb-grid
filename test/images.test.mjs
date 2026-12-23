// 이미지 컬럼 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', ...domNames]) {
  if (!(name in g) || name === 'window') Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.Option = dom.window.Option
g.CSS = dom.window.CSS ?? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
g.requestAnimationFrame ??= (fn) => setTimeout(() => fn(Date.now()), 0)
g.cancelAnimationFrame ??= (id) => clearTimeout(id)
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
dom.window.HTMLDialogElement.prototype.close ??= function () { this.open = false }

const { CombGrid, imagesOf, imageText, safeImageUrl, exportCellOf, expandColumns } = await import('../dist/index.js')
const { debug, CombGridDebug } = await import('../dist/debug/index.js')

const host = () => document.body.appendChild(document.createElement('div'))
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const png = (name, size = 10) => new File([new Uint8Array(size)], name, { type: 'image/png' })
const cellOf = (grid, row, key) => grid.view.table.tBodies[0].rows[row].cells[grid.getColumns().findIndex((c) => c.column.key === key)]
const click = (node) => node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
const drop = (grid, rowKey, key, files) => grid.view.handlers.imageFiles(rowKey, grid.getColumns().find((c) => c.column.key === key).column, files)

/** 끝내는 때를 시험이 정하는 올리기 함수 */
function manualUpload() {
  const calls = []
  const upload = (file, context) => new Promise((resolve, reject) => calls.push({ file, context, resolve, reject }))
  return { calls, upload }
}
function makeGrid(image, options = {}, rows = [{ id: 1, name: '가', photo: null }, { id: 2, name: '나', photo: { id: 7, url: '/a/b%20c.png', name: '앞.png' } }]) {
  const events = []
  const grid = new CombGrid(host(), {
    rowKey: 'id', settings: false, trackChanges: true, rows,
    columns: [{ key: 'name', title: '이름', editable: true }, { key: 'photo', title: '사진', type: 'image', editable: true, image }],
    onUpload: (e) => events.push(e.state),
    ...options,
  })
  return { grid, events }
}

test('이미지 값: 글자·객체·배열을 읽고, 이름은 name → 주소 끝부분', () => {
  assert.deepEqual(imagesOf(['/a.png', '', null, { url: '/b.png', name: 'B' }, { name: 'x' }]).map((x) => x.url), ['/a.png', '/b.png'])
  assert.equal(imageText([{ url: '/x/y%20z.png?s=1' }, { url: '/b', name: 'B' }]), 'y z.png, B')
  assert.equal(imageText('data:image/png;base64,AAAA'), 'image')
  assert.equal(imageText(null), '')
})

test('이미지 주소: http·blob·data:image·상대 주소만', () => {
  for (const ok of ['/a.png', 'a.png', '//cdn.example.com/a', 'https://example.com/a', 'blob:http://x/1', 'data:image/png;base64,AA']) assert.equal(safeImageUrl(ok), ok)
  for (const bad of ['javascript:alert(1)', ' java\nscript:alert(1)', 'data:text/html,<b>', 'file:///c:/a.png', 'vbscript:x']) assert.equal(safeImageUrl(bad), '')
})

test('image 옵션은 타입과 컬럼 것을 합친다', () => {
  const upload = () => {}
  const [column] = expandColumns([{ key: 'p', title: '', type: 'photo', image: { upload } }], { photo: { type: 'image', image: { width: 80 } } })
  assert.deepEqual(column.image, { width: 80, upload })
  assert.equal(column.editor, 'image')
  assert.equal(column.type, 'data')
})

test('그리기: 늦게 불러오기·자리 크기, 못 불러오면 대신할 그림, 나쁜 주소는 넣지 않는다', () => {
  const errors = []
  const { grid } = makeGrid({ width: 60, height: 45 }, {}, [{ id: 1, name: '가', photo: ['/1.png', '/2.png', '/3.png'] }, { id: 2, name: '나', photo: 'javascript:alert(1)' }])
  grid.on('imageError', (e) => errors.push(e.rowKey))
  const cell = cellOf(grid, 0, 'photo')
  const image = cell.querySelector('img')
  assert.equal(image.getAttribute('loading'), 'lazy')
  assert.equal(cell.querySelector('.cg-image').style.getPropertyValue('--cg-image-height'), '45px')
  assert.equal(cell.querySelector('.cg-image-more').textContent, '+2')
  assert.equal(cellOf(grid, 1, 'photo').querySelector('img'), null)
  assert.ok(cellOf(grid, 1, 'photo').querySelector('.cg-image-broken'))
  image.dispatchEvent(new dom.window.Event('error'))
  assert.ok(cell.querySelector('.cg-image-broken'))
  assert.deepEqual(errors, ['1'])
  grid.destroy()
})

test('올리기: 고르자마자 부르고, 끝나면 값·바뀐 행·되돌리기', async () => {
  const { calls, upload } = manualUpload()
  const { grid, events } = makeGrid({ upload })
  drop(grid, '1', 'photo', [png('새.png'), png('둘째.png')])
  assert.equal(calls.length, 1, '한 개 칸은 첫 파일만')
  assert.equal(calls[0].context.rowKey, '1')
  assert.equal(grid.isUploading(), true)
  assert.ok(cellOf(grid, 0, 'photo').querySelector('.cg-image-busy'))
  assert.deepEqual(grid.validate().map((e) => e.colKey), ['photo'], '올리는 중에는 저장 검사에 걸린다')
  // 올리는 동안 같은 행의 다른 칸을 고쳐도 둘 다 남는다
  grid.setCellText({ rowKey: '1', colKey: 'name' }, '고침')
  calls[0].resolve({ url: '/new.png', name: '새.png', fileId: 3 })
  await tick()
  assert.deepEqual(grid.getRows()[0], { id: 1, name: '고침', photo: { url: '/new.png', name: '새.png', fileId: 3 } })
  assert.equal(grid.isUploading(), false)
  assert.deepEqual(grid.validate(), [])
  assert.deepEqual(events, ['rejected', 'start', 'done'])
  grid.undo()
  assert.equal(grid.getRows()[0].photo, null)
  grid.destroy()
})

test('올리기: 종류·크기·개수가 안 맞으면 부르지 않는다', () => {
  const { calls, upload } = manualUpload()
  const { grid, events } = makeGrid({ upload, maxSize: 100 })
  drop(grid, '1', 'photo', [new File(['x'], 'a.txt', { type: 'text/plain' })])
  drop(grid, '1', 'photo', [png('큰.png', 101)])
  assert.equal(calls.length, 0)
  assert.deepEqual(events, ['rejected', 'rejected'])
  assert.match(grid.view.toast.textContent, /큰\.png: 0\.1KB보다 큽니다/)
  grid.destroy()
})

test('올리기 실패: 칸에 남고 다시 올릴 수 있다. 여러 개 칸은 된 것만 넣는다', async () => {
  const { calls, upload } = manualUpload()
  const { grid, events } = makeGrid({ upload, max: 3 }, {}, [{ id: 1, name: '가', photo: ['/old.png'] }])
  drop(grid, '1', 'photo', [png('1.png'), png('2.png'), png('3.png')])
  calls[0].resolve('/1.png')
  await tick()
  calls[1].reject(new Error('용량이 찼습니다'))
  await tick()
  assert.deepEqual(grid.getRows()[0].photo, ['/old.png', '/1.png'])
  assert.deepEqual(events, ['rejected', 'start', 'start', 'done', 'failed'])
  assert.equal(grid.validate()[0].message, '용량이 찼습니다')
  // 칸을 누르면 묻는 창 → 다시 올리기
  click(cellOf(grid, 0, 'photo').querySelector('button'))
  ;[...document.querySelectorAll('dialog button')].find((b) => b.textContent === '다시 올리기').click()
  await tick()
  assert.equal(calls[2].file.name, '2.png')
  calls[2].resolve('/2.png')
  await tick()
  assert.deepEqual(grid.getRows()[0].photo, ['/old.png', '/1.png', '/2.png'])
  grid.destroy()
})

test('올리는 중에 행이 지워지거나 새로 불러오거나 그리드가 없어지면 값을 넣지 않는다', async () => {
  const { calls, upload } = manualUpload()
  const { grid, events } = makeGrid({ upload })
  drop(grid, '1', 'photo', [png('a.png')])
  grid.removeRows(['1'])
  calls[0].resolve('/a.png')
  await tick()
  assert.deepEqual(events, ['start', 'dropped'])
  drop(grid, '2', 'photo', [png('b.png')])
  grid.setRows([{ id: 2, name: '새로', photo: null }], { reset: true })
  assert.equal(calls[1].context.signal.aborted, true)
  calls[1].resolve('/b.png')
  await tick()
  assert.equal(grid.getRows()[0].photo, null)
  drop(grid, '2', 'photo', [png('c.png')])
  grid.destroy()
  assert.equal(calls[2].context.signal.aborted, true)
})

test('크게 보기: 빼기는 값의 다른 필드를 건드리지 않고, 한 개 칸은 null', () => {
  const { grid } = makeGrid({}, {}, [{ id: 1, name: '가', photo: [{ url: '/1.png', id: 1 }, { url: '/2.png', id: 2 }] }, { id: 2, name: '나', photo: '/x.png' }])
  grid.setOptions({ columns: [{ key: 'name', title: '이름' }, { key: 'photo', title: '사진', type: 'image', editable: true, image: { max: 5 } }] })
  click(cellOf(grid, 0, 'photo').querySelector('button'))
  const dialog = document.querySelector('.cg-image-dialog')
  assert.match(dialog.querySelector('.cg-image-caption').textContent, /1 \/ 2/)
  const button = (text) => [...dialog.querySelectorAll('button')].find((b) => b.textContent === text)
  assert.equal(button('이미지 추가'), undefined, '올리기 함수가 없으면 추가 단추도 없다')
  button('빼기').click()
  assert.deepEqual(grid.getRows()[0].photo, [{ url: '/2.png', id: 2 }])
  button('빼기').click()
  assert.deepEqual(grid.getRows()[0].photo, [])
  assert.equal(document.querySelector('.cg-image-dialog'), null, '다 빼면 닫힌다')
  grid.setCellText({ rowKey: '2', colKey: 'photo' }, '')
  assert.deepEqual(grid.getRows()[1].photo, [])
  grid.destroy()
})

test('누름: 읽기 전용은 크게 보기, zoom을 끄면 행 누름, preventDefault면 열지 않는다', () => {
  const rows = []
  const column = (image) => [{ key: 'name', title: '이름' }, { key: 'photo', title: '사진', type: 'image', image }]
  const { grid } = makeGrid({}, { onRowClick: (row) => rows.push(row.id), columns: column({ zoom: false }) })
  click(cellOf(grid, 1, 'photo').querySelector('.cg-image'))
  assert.deepEqual(rows, [2])
  assert.equal(document.querySelector('.cg-image-dialog'), null)
  grid.setOptions({ columns: column({}) })
  const off = grid.on('cellClick', ({ event }) => event.preventDefault())
  click(cellOf(grid, 1, 'photo').querySelector('button'))
  assert.equal(document.querySelector('.cg-image-dialog'), null)
  off()
  click(cellOf(grid, 1, 'photo').querySelector('button'))
  assert.ok(document.querySelector('.cg-image-dialog'))
  assert.deepEqual(rows, [2], '크게 보기는 행 누름이 아니다')
  assert.equal([...document.querySelectorAll('.cg-image-dialog button')].some((b) => b.textContent === '빼기'), false)
  grid.destroy()
  assert.equal(document.querySelector('.cg-image-dialog'), null)
})

test('글로는 못 바꾼다: 붙여넣기·채우기는 건너뛰고, 복사·엑셀은 이름', () => {
  const { grid } = makeGrid({})
  grid.focusCell({ rowKey: '1', colKey: 'name' })
  grid.pasteText('다\t사진.png\n라\t사진.png')
  assert.deepEqual(grid.getRows().map((r) => r.name), ['다', '라'])
  assert.equal(grid.getRows()[0].photo, null)
  assert.equal(grid.getRows()[1].photo.id, 7)
  const column = grid.getColumns()[1].column
  assert.deepEqual(exportCellOf(column, grid.getRows()[1]), { value: '앞.png', text: '앞.png' })
  assert.equal(grid.view.handlers.cellCopyText(grid.getRows()[1], column), '앞.png')
  grid.destroy()
})

test('카드: 그림은 왼쪽 자리, 빈 칸은 고칠 수 있을 때만 추가 단추', () => {
  const { upload } = manualUpload()
  const { grid } = makeGrid({ upload }, { cardView: 99999 })
  Object.defineProperty(grid.view.wrap, 'clientWidth', { value: 390 })
  grid.refresh()
  const cards = [...grid.view.cards.querySelectorAll('.cg-card')]
  assert.equal(cards.length, 2)
  assert.ok(cards[0].querySelector('.cg-card-image .cg-image-add'))
  assert.ok(cards[1].querySelector('.cg-card-image img'))
  grid.setOptions({ readOnly: true })
  assert.equal(grid.view.cards.querySelector('.cg-card').querySelector('.cg-card-image'), null)
  grid.destroy()
})

test('디버그: 올리기를 찍되 파일 이름은 가린다. 카드 자세히 창 동작은 바꾸지 않는다', async () => {
  const lines = []
  const log = console.log
  console.log = (...args) => lines.push(args.join(' '))
  try {
    const { grid } = makeGrid({ upload: async () => '/a.png' }, { plugins: [debug({ name: 'img' })] })
    drop(grid, '1', 'photo', [png('주민등록증.png')])
    await tick()
    assert.equal(grid.events.has('rowClick'), false)
    assert.match(CombGridDebug.copy('img'), /올리는중: 없음/)
    grid.destroy()
  } finally { console.log = log }
  const text = lines.join('\n')
  assert.match(text, /시작 · 1\/photo · image\/png 1KB/)
  assert.match(text, /넣음 · 1\/photo/)
  assert.doesNotMatch(text, /주민등록증/)
})
