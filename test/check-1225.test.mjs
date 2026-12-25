// 전체 점검에서 고친 것 시험 (jsdom). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const g = globalThis
const domNames = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML|SVG)|Event$|^(Element|Node|DocumentFragment|Text|Comment|MutationObserver|DOMParser|File|Blob)$/.test(n))
for (const name of ['window', 'document', 'customElements', 'getComputedStyle', 'localStorage', 'sessionStorage', 'requestAnimationFrame', 'cancelAnimationFrame', ...domNames]) {
  Object.defineProperty(g, name, { value: dom.window[name], configurable: true, writable: true })
}
g.CSS = dom.window.CSS ?? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia
g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
g.URL.createObjectURL = () => 'blob:test'
g.URL.revokeObjectURL = () => {}
dom.window.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
dom.window.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }

const { CombGrid } = await import('../dist/index.js')
const { parseTsv } = await import('../dist/core/edit.js')
const { excelDate, xlsxParts } = await import('../dist/core/xlsx.js')
const { normalizeSettings } = await import('../dist/core/columns.js')
const { allState, rangeSelect, toggleAll } = await import('../dist/core/selection.js')
const { CombGridElement, defineCombGridElement } = await import('../dist/element.js')

const wait = (ms = 0) => new Promise((done) => setTimeout(done, ms))
const make = (options) => new CombGrid(document.body.appendChild(document.createElement('div')), { rowKey: 'id', settings: false, ...options })
const cell = (rowKey, colKey) => ({ rowKey, colKey })
const tdOf = (grid, rowKey, col) => grid.view.table.querySelector(`tr[data-key="${rowKey}"] td[data-col="${col}"]`)
const isRed = (td) => td.classList.contains('cg-error') || td.getAttribute('aria-invalid') === 'true'
const errorsOf = (grid) => grid.getErrors().map((e) => `${e.rowKey}/${e.colKey}`)
const columns = [{ key: 'id', title: '번호' }, { key: 'name', title: '이름', editable: true, required: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
const rowsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `이름${i + 1}`, qty: i + 1 }))

// ---- 계산

test('닫는 따옴표가 없는 칸은 보통 글자로 붙인다', () => {
  assert.deepEqual(parseTsv('"가\t나\n다\t라'), [['"가', '나'], ['다', '라']])
  assert.deepEqual(parseTsv('"가" 나\t다'), [['"가" 나', '다']])
  assert.deepEqual(parseTsv('"첫 줄\n둘째 ""줄"""\t나\r\n""\t"다\t라"'), [['첫 줄\n둘째 "줄"', '나'], ['', '다\t라']])
})

test('엑셀 날짜: 1900년 1~2월은 엑셀과 같은 번호, 못 담는 날짜는 글자로 둔다', () => {
  assert.deepEqual(['1900-01-01', '1900-02-28', '1900-03-01', '2026-12-25', '2026-12-25 12:00'].map(excelDate), [1, 59, 61, 46381, 46381.5])
  assert.deepEqual(['1899-12-31', '0001-01-01', '2026-02-31', '2026-13-01', '2026-12-25 25:00'].map(excelDate), [null, null, null, null, null])
})

test('저장한 "뺀 값" 필터를 다시 읽는다', () => {
  assert.deepEqual(normalizeSettings({ v: 1, filters: { a: { except: ['x', 3] }, b: { values: ['y'] } } }).filters, { a: { except: ['x'] }, b: { values: ['y'] } })
})

test('선택 계산은 고른 순서를 지킨다', () => {
  assert.deepEqual(toggleAll(['c', 'z'], ['a', 'b', 'c']), ['c', 'z', 'a', 'b'])
  assert.deepEqual(toggleAll(['c', 'z', 'a'], ['a', 'c']), ['z'])
  assert.deepEqual(rangeSelect(['b'], ['a', 'b', 'c', 'd'], 'a', 'c', true), ['b', 'a', 'c'])
  assert.deepEqual(rangeSelect(['b', 'd'], ['a', 'b', 'c', 'd'], 'a', 'c', false), ['d'])
  assert.equal(allState(['a'], ['a', 'b']), 'some')
})

// ---- 오류 표시

test('되돌리기·다시 하기 뒤 화면과 오류가 값과 맞는다', () => {
  const grid = make({ columns, rows: rowsOf(3) })
  grid.setCellText(cell('1', 'qty'), 'abc')
  assert.ok(isRed(tdOf(grid, 1, 2)))
  grid.undo()
  assert.equal(isRed(tdOf(grid, 1, 2)), false, '되돌리면 화면 표시도 바로 없어진다')
  grid.redo()
  assert.deepEqual(errorsOf(grid), ['1/qty'], '틀린 값이 돌아오면 오류도 돌아온다')
  assert.ok(isRed(tdOf(grid, 1, 2)))
  grid.destroy()
})

test('되돌려도 손대지 않은 칸의 서버 오류는 남는다', () => {
  const grid = make({ columns, rows: rowsOf(3) })
  grid.setErrors([{ rowKey: '1', colKey: 'name', message: '서버' }, { rowKey: '2', colKey: 'name', message: '서버' }])
  grid.setCellText(cell('1', 'qty'), '9')
  grid.undo()
  assert.deepEqual(errorsOf(grid), ['1/name', '2/name'])
  grid.destroy()
})

test('되돌리기로 돌아온 행은 다시 검사한다', () => {
  const grid = make({ columns, rows: rowsOf(3) })
  grid.setCellText(cell('2', 'name'), '')
  grid.removeRows(['2'])
  assert.deepEqual(errorsOf(grid), [])
  grid.undo()
  assert.deepEqual(errorsOf(grid), ['2/name'])
  grid.destroy()
})

test('채우기로 새 행을 다시 비우면 필수 오류도 없어진다', () => {
  const need = [{ key: 'id', title: '번호' }, { key: 'a', title: 'A', editable: true, required: true }, { key: 'b', title: 'B', editable: true, required: true }]
  const grid = make({ columns: need, rows: [{ id: 1, a: '', b: '' }] })
  const key = grid.addRow({ id: 2, a: 'x', b: '' })
  grid.validate()
  assert.deepEqual(errorsOf(grid), ['2/b'])
  grid.focusCell(cell(key, 'a'))
  grid.view.handlers.fill('down')
  assert.deepEqual(errorsOf(grid), [])
  grid.destroy()
})

// ---- 키 칸 고치기

const codeColumns = [{ key: 'sel', title: '', type: 'check' }, { key: 'name', title: '이름', editable: true, required: true }, { key: 'code', title: '코드', editable: true, maxLength: 3 }]
const codeGrid = (options = {}) => make({ rowKey: 'code', columns: codeColumns, rows: [{ code: 'A', name: '가' }, { code: 'B', name: '나' }], createRow: () => ({ code: '', name: '' }), ...options })

test('키 칸을 고쳐도 활성 칸·선택·오류가 그 행에 남는다', () => {
  const events = []
  const grid = codeGrid({ defaultSelected: ['A', 'B'], onSelectionChange: (keys) => events.push(keys) })
  grid.focusCell(cell('A', 'code'))
  grid.setCellText(cell('A', 'name'), '')
  grid.setCellText(cell('A', 'code'), 'A123')
  assert.deepEqual(grid.getActiveCell(), cell('A123', 'code'))
  assert.deepEqual(events, [['A123', 'B']])
  assert.deepEqual(errorsOf(grid), ['A123/name', 'A123/code'])
  assert.ok(grid.view.getActiveTd()?.isConnected)
  grid.undo()
  assert.deepEqual(grid.getActiveCell(), cell('A', 'code'), '되돌려도 그 행')
  assert.deepEqual(events.at(-1), ['A', 'B'])
  assert.deepEqual(errorsOf(grid), ['A/name'])
  grid.destroy()
})

test('새 행에 코드를 넣어도 활성 칸이 남고, 편집 끝 알림이 온다', async () => {
  const ends = []
  const grid = codeGrid({ onCellEditEnd: (e) => ends.push([e.rowKey, e.cancelled]) })
  const key = grid.addRow()
  grid.focusCell(cell(key, 'code'))
  const press = (target, k) => target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  press(tdOf(grid, key, 2), 'Enter')
  const input = grid.view.table.querySelector('td.cg-editing input')
  input.value = 'C'
  press(input, 'Enter')
  await wait()
  assert.deepEqual(ends, [['C', false]])
  assert.deepEqual(grid.getActiveCell(), cell('C', 'code'))
  grid.destroy()
})

test('이미 있는 키로 고치면 활성 칸이 다른 행으로 넘어가지 않는다', () => {
  const grid = codeGrid({ columns: codeColumns.map((c) => (c.key === 'code' ? { ...c, validate: (v) => (v === 'A' ? '이미 있는 코드' : undefined) } : c)) })
  grid.focusCell(cell('B', 'code'))
  grid.setCellText(cell('B', 'code'), 'A')
  assert.equal(tdOf(grid, 'A', 2) === grid.view.getActiveTd(), false)
  assert.ok(errorsOf(grid).includes('A/code'), '오류는 보인다')
  grid.destroy()
})

test('키 칸까지 붙여넣어도 앞 칸의 오류가 남고 개수가 맞는다', () => {
  const grid = codeGrid({ columns: codeColumns.map((c) => (c.key === 'name' ? { ...c, validate: (v) => (v === '없는 이름' ? '못 쓰는 이름' : undefined) } : c)) })
  grid.focusCell(cell('A', 'name'))
  const result = grid.pasteText('\tA1\n나2\tB1\n없는 이름\tC1')
  assert.deepEqual([result.rows, result.added, result.errors], [3, 1, 2])
  assert.deepEqual(grid.getRows().map((r) => r.code), ['A1', 'B1', 'C1'])
  assert.deepEqual(errorsOf(grid), ['A1/name', 'C1/name'])
  grid.destroy()
})

test('키를 한 줄씩 밀어 붙여도 오류·선택·활성 칸이 제 행에 남는다', () => {
  const _columns = [{ key: 'id', title: '코드', editable: true }, { key: 'name', title: '이름', editable: true }, { key: 'qty', title: '수량', editable: true, editor: 'number' }]
  const _rows = () => ['A', 'B', 'C'].map((id, i) => ({ id, name: `이름${i}`, qty: i }))
  const grid = make({ columns: _columns, rows: _rows() })
  grid.setErrors([{ rowKey: 'C', colKey: 'qty', message: '서버 오류' }])
  grid.setSelected(['B'])
  grid.focusCell(cell('A', 'id'))
  grid.pasteText('B\nC\nD')
  assert.deepEqual(grid.getRows().map((r) => r.id), ['B', 'C', 'D'])
  assert.deepEqual(errorsOf(grid), ['D/qty'])
  assert.deepEqual(grid.getSelected(), ['C'])
  assert.deepEqual(grid.getActiveCell(), cell('D', 'id'))
  grid.undo()
  assert.deepEqual(errorsOf(grid), ['C/qty'])
  assert.deepEqual(grid.getSelected(), ['B'])

  const other = make({ columns: _columns, rows: _rows() })
  other.focusCell(cell('A', 'id'))
  other.pasteText('B\t가\t1\nC\t나\t2\nD\t다\t글자')
  assert.deepEqual(errorsOf(other), ['D/qty'])
})

test('Date 값은 날짜 글자로 보이고, 날짜 편집기 검사에 걸리지 않는다', () => {
  const grid = make({ columns: [{ key: 'day', title: '날짜', editable: true, editor: 'date' }, { key: 'at', title: '시각' }], rows: [{ id: 1, day: new Date(2026, 11, 5), at: new Date(2026, 11, 5, 9, 3) }, { id: 2, day: new Date(NaN), at: null }] })
  assert.equal(tdOf(grid, 1, 0).textContent, '2026-12-05')
  assert.equal(tdOf(grid, 1, 1).textContent, '2026-12-05 09:03:00')
  assert.equal(tdOf(grid, 2, 0).textContent, '')
  assert.ok(!grid.validate().some((e) => e.rowKey === '1'))
})

test('새 행을 많이 붙여넣어도 키가 겹치지 않는다', () => {
  const grid = make({ columns: columns.map((c) => ({ ...c, editable: true })), rows: [{ id: 'new-2', name: '가', qty: 1 }] })
  grid.focusCell(cell('new-2', 'name'))
  grid.pasteText(Array.from({ length: 3000 }, (_, i) => `이름${i}\t${i}`).join('\n'))
  const _keys = grid.getRows().map((r) => String(r.id))
  assert.equal(_keys.length, 3000)
  assert.equal(new Set(_keys).size, 3000)
})

test('되돌리면 다른 칸 때문에 났던 검사 오류도 없어진다', () => {
  const _check = (value, row) => (value < row.from ? '끝이 시작보다 앞' : undefined)
  const grid = make({ columns: [{ key: 'from', title: '시작', editable: true }, { key: 'to', title: '끝', editable: true, validate: _check }], rows: [{ id: 1, from: '2026-01-01', to: '2026-02-01' }] })
  grid.setCellText(cell('1', 'from'), '2026-03-01')
  grid.validate()
  assert.deepEqual(errorsOf(grid), ['1/to'])
  grid.undo()
  assert.deepEqual(errorsOf(grid), [])
})

test('이미지를 올리는 동안 행 키가 바뀌어도 그 행에 들어간다', async () => {
  let finish
  const photo = { key: 'photo', title: '사진', editor: 'image', editable: true, image: { upload: () => new Promise((done) => { finish = done }) } }
  const grid = codeGrid({ columns: [...codeColumns, photo] })
  const key = grid.addRow()
  grid.view.handlers.imageFiles(key, grid.options.columns.at(-1), [new dom.window.File(['x'], 'a.png', { type: 'image/png' })])
  grid.setCellText(cell(key, 'code'), 'C')
  assert.equal(grid.isUploading(), true)
  finish('/a.png')
  await wait(5)
  assert.equal(grid.isUploading(), false)
  assert.equal(grid.getRows()[2].photo, '/a.png')
  grid.destroy()
})

// ---- 보이지 않는 칸으로 옮기기

test('다른 페이지의 오류로 옮긴다 (정렬·행 묶음·트리)', () => {
  const rows = rowsOf(50).map((r) => ({ ...r, team: r.id % 2 ? '가' : '나', up: r.id > 40 ? r.id - 40 : null }))
  const paging = { mode: 'local', pageSize: 10, pageSizes: [10] }
  const all = [...columns, { key: 'team', title: '팀', groupable: true }]
  const go = (options, key) => {
    const pages = []
    const grid = make({ columns: all, rows, paging, onPageChange: (page) => pages.push(page), ...options })
    grid.setErrors([{ rowKey: key, colKey: 'name', message: '서버' }])
    const shown = !!tdOf(grid, key, grid.getColumns().filter((r) => r.visible).findIndex((r) => r.column.key === 'name'))
    const result = [grid.getPage(), pages, shown]
    grid.destroy()
    return result
  }
  assert.deepEqual(go({}, '35'), [4, [4], true])
  assert.deepEqual(go({}, '3'), [1, [], true], '이미 보이면 그대로')
  assert.deepEqual(go({ sortMode: 'client', defaultSort: [{ key: 'qty', direction: 'DESC' }] }, '35'), [2, [2], true])
  assert.deepEqual(go({ groupBy: 'team' }, '2'), [3, [3], true], '홀수 25행 다음 첫 행')
  assert.deepEqual(go({ groupBy: 'team', groupCollapsed: true }, '50'), [3, [3], true], '접은 묶음은 한 줄로 센다')
  assert.deepEqual(go({ tree: { parentKey: 'up', expanded: false } }, '45'), [1, [], true], '접힌 부모를 편다')
  assert.deepEqual(go({ tree: { parentKey: 'up' } }, '35'), [4, [4], true])
})

test('필터에 걸려 빠진 행이면 페이지를 옮기지 않는다', () => {
  const grid = make({ columns: columns.map((c) => ({ ...c, filter: true })), rows: rowsOf(50), paging: { mode: 'local', pageSize: 10, pageSizes: [10] }, filters: { name: { text: '이름1' } } })
  grid.focusCell(cell('35', 'name'))
  assert.equal(grid.getPage(), 1)
  grid.destroy()
})

// ---- 다시 그리기·창

test('rowClassName·isSelectable만 바꿔도 행을 다시 그린다', () => {
  const grid = make({ columns: [{ key: 'sel', title: '', type: 'check' }, ...columns], rows: rowsOf(3), rowClassName: (r) => (r.id === 1 ? 'open' : '') })
  const keys = (selector) => [...grid.view.table.querySelectorAll(selector)].map((x) => x.closest('tr').dataset.key)
  grid.setOptions({ rowClassName: (r) => (r.id === 2 ? 'open' : '') })
  assert.deepEqual(keys('tr.open'), ['2'])
  grid.setOptions({ isSelectable: (r) => r.id !== 3 })
  assert.deepEqual(keys('tbody input:disabled'), ['3'])
  grid.destroy()
})

test('창을 연 채 없애면 창도 닫힌다', async () => {
  const clicks = []
  const button = { key: 'act', title: '', type: 'button', buttons: [{ name: 'go', text: '실행', confirm: '할까요?' }] }
  const open = {
    settings: (grid) => grid.openSettings(),
    paste: (grid) => grid.pasteFromUser('가\t1\n나\t2'),
    menu: (grid) => grid.view.table.querySelector('.cg-head-menu').click(),
    confirm: (grid) => grid.view.table.querySelector('button[data-cg-button]').click(),
  }
  for (const [name, run] of Object.entries(open)) {
    const grid = make({ columns: [...columns, button], rows: rowsOf(3), columnSelect: true, pastePreview: 1, onButtonClick: () => clicks.push(name) })
    run(grid)
    assert.equal(document.querySelectorAll('dialog, .cg-head-menu-list').length, 1, `${name} 열림`)
    grid.destroy()
    await wait()
    assert.equal(document.querySelectorAll('dialog, .cg-head-menu-list').length, 0, `${name} 닫힘`)
  }
  assert.deepEqual(clicks, [], '묻는 창은 아니오로 닫힌다')
})

test('설정을 처음으로 되돌리면 바뀐 쪽 크기·정렬을 알린다', () => {
  const calls = []
  const grid = make({ columns: columns.map((c) => ({ ...c, sortable: true })), rows: rowsOf(20), paging: { mode: 'server', total: 300, pageSize: 20, pageSizes: [20, 100] }, onPageChange: (page, size) => calls.push([page, size]), onSortChange: (sort) => calls.push(sort.length) })
  grid.setPageSize(100)
  grid.setSort([{ key: 'name', direction: 'ASC' }])
  grid.resetSettings()
  assert.deepEqual(calls, [[1, 100], [1, 20], 0])
  grid.resetSettings()
  assert.equal(calls.length, 3, '바뀐 것이 없으면 알리지 않는다')
  grid.destroy()
})

// ---- 엑셀·복사

test('엑셀 틀 고정 수에서 선택 칸을 빼고, 고정을 끄면 0', () => {
  const grid = make({ columns: [{ key: 'sel', title: '', type: 'check' }, ...columns], rows: rowsOf(3), defaultFreeze: 2 })
  assert.equal(grid.getExportTable().freeze, 1)
  grid.setAppearance({ freezable: false })
  assert.equal(grid.getExportTable().freeze, 0)
  grid.destroy()
})

test('엑셀 합계 칸의 소수 자릿수는 화면과 같다', () => {
  const grid = make({ columns: columns.map((c) => (c.key === 'qty' ? { ...c, summary: 'avg' } : c)), rows: rowsOf(3).map((r) => ({ ...r, qty: r.id === 3 ? 2 : 1 })) })
  const formats = [...xlsxParts(grid.getExportTable())['xl/styles.xml'].matchAll(/formatCode="([^"]+)"/g)].map((m) => m[1])
  assert.ok(formats.includes('#,##0.00'), formats.join(' '))
  assert.ok(!formats.some((f) => /0{3,}$/.test(f)), formats.join(' '))
  grid.destroy()
})

test('읽기 전용 표는 엑셀에서도 화면처럼 합친다', () => {
  const merged = [{ key: 'id', title: '번호' }, { key: 'team', title: '팀', editable: true, mergeSame: true }]
  const rows = [{ id: 1, team: '가' }, { id: 2, team: '가' }]
  for (const readOnly of [true, false]) {
    const grid = make({ columns: merged, rows, readOnly })
    assert.equal(grid.getExportTable().merges.length, readOnly ? 1 : 0)
    assert.equal(grid.view.table.querySelectorAll('td[rowspan="2"]').length, readOnly ? 1 : 0)
    grid.destroy()
  }
})

test('행 복사는 줄바꿈·탭이 든 칸을 따옴표로 감싼다', () => {
  const grid = make({ columns, rows: [{ id: 1, name: '첫\n둘', qty: 1 }] })
  assert.deepEqual(parseTsv(grid.view.handlers.rowCopyText(grid.getRows()[0])), [['1', '첫\n둘', '1']])
  grid.destroy()
})

// ---- 웹 컴포넌트·React·Vue

test('<comb-grid> 속성을 지우면 기본값으로 돌아간다', () => {
  defineCombGridElement()
  const el = document.createElement('comb-grid')
  assert.ok(el instanceof CombGridElement)
  el.setAttribute('row-key', 'id'); el.setAttribute('max-height', '200'); el.setAttribute('card-view', '')
  el.options = { emptyText: '없음' }
  el.columns = columns; el.rows = rowsOf(3)
  document.body.append(el)
  assert.deepEqual([el.grid.options.maxHeight, el.grid.options.cardView], [200, true])
  el.removeAttribute('max-height'); el.removeAttribute('card-view')
  assert.deepEqual([el.grid.options.maxHeight, el.grid.options.cardView, el.grid.options.rowKey, el.grid.options.emptyText], [undefined, undefined, 'id', '없음'])
  el.remove()
})

test('React: 빠진 prop은 기본값으로 돌아간다', async () => {
  const { createElement } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { flushSync } = await import('react-dom')
  const { CombGrid: Grid } = await import('../dist/react/index.js')
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const rows = rowsOf(2)
  let grid
  const draw = (more) => flushSync(() => root.render(createElement(Grid, { columns, rows, rowKey: 'id', settings: false, gridRef: (x) => { grid = x ?? grid }, ...more })))
  draw({ readOnly: true, emptyText: 'x' })
  await wait(5)
  draw({})
  await wait(5)
  assert.deepEqual([grid.options.readOnly, grid.options.emptyText, grid.options.rowKey], [undefined, undefined, 'id'])
  root.unmount()
})

test('Vue: 글자 옵션의 빈 글자는 그대로, 값 없는 속성은 true', async () => {
  const { createApp, h, nextTick } = await import('vue')
  const { CombGrid: Grid } = await import('../dist/vue/index.js')
  let grid
  const app = createApp({ render: () => h(Grid, { columns, rows: [], rowKey: 'id', settings: false, 'empty-text': '', 'read-only': '', gridRef: (x) => { grid = x ?? grid } }) })
  app.mount(document.body.appendChild(document.createElement('div')))
  await nextTick()
  assert.deepEqual([grid.options.emptyText, grid.options.readOnly], ['', true])
  app.unmount()
})

// ---- 머리글 정렬, 저장하지 않는 표

const headOf = (grid, col) => grid.view.table.querySelector(`thead th[data-col="${col}"]`).style.textAlign

test('머리글은 가운데가 기본이고 cell이면 칸 정렬을 따른다', () => {
  const list = [{ key: 'name', title: '이름' }, { key: 'qty', title: '수량', editor: 'number' }, { key: 'memo', title: '메모', headerAlign: 'left' }]
  const plain = make({ columns: list, rows: rowsOf(2) })
  assert.deepEqual([0, 1, 2].map((c) => headOf(plain, c)), ['center', 'center', 'left'])
  const cells = make({ columns: list, rows: rowsOf(2), headerAlign: 'cell' })
  assert.deepEqual([0, 1, 2].map((c) => headOf(cells, c)), ['', 'right', 'left'])
  plain.destroy(); cells.destroy()
})

test('settings: false면 보기 설정도 브라우저에 남기지 않는다', () => {
  localStorage.clear()
  const memory = make({ columns, rows: rowsOf(2) })
  assert.ok(memory.savePreset('내 모양'))
  assert.equal(memory.getPresets().presets.length, 1, '이 페이지에서는 쓸 수 있다')
  assert.equal(localStorage.length, 0)
  const dialog = memory.openSettings()
  assert.match(document.querySelector('dialog[open]').textContent, /페이지를 닫으면 기본값으로/)
  dialog.close(); memory.destroy()
})

test('appearanceStore를 주면 settings: false여도 보기 설정은 저장한다', () => {
  localStorage.clear()
  const saved = []
  const grid = make({ columns, rows: rowsOf(2), appearanceGroup: 'kept', appearanceStore: { load: () => null, save: (id, value) => { saved.push([id, value]) } } })
  grid.savePreset('내 모양')
  assert.equal(saved.length, 1)
  assert.equal(localStorage.length, 1)
  grid.destroy(); localStorage.clear()
})
