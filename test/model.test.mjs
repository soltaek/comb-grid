// 모델 규칙 시험 (DOM 없음). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveColumns, toColumnSettings, normalizeSettings } from '../dist/core/columns.js'
import { nextSort, sortRows, isSortable, sortValueOf } from '../dist/core/sort.js'

const cols = [
  { key: 'title', title: '제목', hideable: false },
  { key: 'writer', title: '쓴 사람' },
  { key: 'date', title: '등록일' },
  { key: 'memo', title: '메모', visible: false },
]
const view = (r) => r.map((c) => `${c.column.key}${c.visible ? '' : '(숨김)'}`).join(',')

test('설정이 없으면 정의 순서와 기본 표시', () => {
  assert.equal(view(resolveColumns(cols, null)), 'title,writer,date,memo(숨김)')
})

test('설정 순서를 따르고, 설정에 없는 새 컬럼은 숨김으로 정의상 앞 칸 뒤에 들어간다', () => {
  const s = { v: 1, columns: [{ key: 'date', visible: true }, { key: 'title', visible: true }] }
  // writer는 정의에서 title 다음 → title 뒤, memo는 date 다음 → date 뒤
  assert.equal(view(resolveColumns(cols, s)), 'date,memo(숨김),title,writer(숨김)')
  assert.deepEqual(resolveColumns(cols, s).filter((r) => r.isNew).map((r) => r.column.key), ['memo', 'writer'])
})

test('새 칸: newVisible이면 바로 보이고, 정의 맨 앞 칸이 새로 생기면 맨 앞에', () => {
  const list = [{ key: 'no', title: '번호', newVisible: true }, ...cols.map((c) => (c.key === 'writer' ? { ...c, newVisible: true } : c))]
  const s = { v: 1, columns: [{ key: 'title', visible: true }, { key: 'date', visible: true }, { key: 'memo', visible: false }] }
  assert.equal(view(resolveColumns(list, s)), 'no,title,writer,date,memo(숨김)')
  // 설정이 없으면 새 칸 개념이 없다
  assert.equal(resolveColumns(list, null).some((r) => r.isNew), false)
})

test('정의에서 빠진 키는 버린다', () => {
  const s = { v: 1, columns: [{ key: 'gone', visible: true }, { key: 'writer', visible: true }] }
  // gone은 버리고, 새로 생긴 title(정의 맨 앞, 늘 보임)은 맨 앞에
  assert.equal(view(resolveColumns(cols, s)), 'title,writer,date(숨김),memo(숨김)')
})

test('hideable:false 컬럼은 숨김 설정이어도 보인다', () => {
  const s = { v: 1, columns: [{ key: 'title', visible: false }, { key: 'writer', visible: true }] }
  assert.equal(view(resolveColumns(cols, s)), 'title,writer,date(숨김),memo(숨김)')
})

test('보이는 컬럼이 없으면 기본으로 되돌린다', () => {
  const noLock = cols.map((c) => ({ ...c, hideable: true }))
  const s = { v: 1, columns: noLock.map((c) => ({ key: c.key, visible: false })) }
  assert.equal(view(resolveColumns(noLock, s)), 'title,writer,date,memo(숨김)')
})

test('설정 너비는 저장되고 숫자만 남는다', () => {
  const s = normalizeSettings({ v: 1, columns: [{ key: 'title', visible: true, width: 300 }, { key: 'x', width: 'bad' }, { nokey: 1 }] })
  assert.deepEqual(s, { v: 1, columns: [{ key: 'title', visible: true, width: 300 }, { key: 'x', visible: true }] })
  assert.equal(normalizeSettings({ v: 2 }), null)
  assert.equal(normalizeSettings('garbage'), null)
  const back = toColumnSettings(resolveColumns(cols, s))
  assert.deepEqual(back[0], { key: 'title', visible: true, width: 300 })
})

test('머리글 정렬: 다른 컬럼은 firstDirection, 같은 컬럼은 뒤집기', () => {
  const c = { key: 'date', title: '등록일', sortKey: 'ENTRY', firstDirection: 'DESC' }
  assert.deepEqual(nextSort([], c), [{ key: 'ENTRY', direction: 'DESC' }])
  assert.deepEqual(nextSort([{ key: 'ENTRY', direction: 'DESC' }], c), [{ key: 'ENTRY', direction: 'ASC' }])
  assert.deepEqual(nextSort([{ key: 'TITLE', direction: 'ASC' }], { key: 'title', title: 't' }), [{ key: 'title', direction: 'ASC' }])
})

test('페이지 정렬: 한글·숫자 자연 정렬, 빈 값은 늘 뒤, 원본은 그대로', () => {
  const c = [{ key: 'name', title: '이름', sortable: true }]
  const rows = [{ name: '항목10' }, { name: '' }, { name: '항목2' }, { name: '가나' }]
  const asc = sortRows(rows, [{ key: 'name', direction: 'ASC' }], c).map((r) => r.name)
  const desc = sortRows(rows, [{ key: 'name', direction: 'DESC' }], c).map((r) => r.name)
  assert.deepEqual(asc, ['가나', '항목2', '항목10', ''])
  assert.deepEqual(desc, ['항목10', '항목2', '가나', ''])
  assert.equal(rows[0].name, '항목10')
})

test('기본 너비는 저장하지 않고, 사용자가 바꾼 너비만 저장한다', () => {
  const c = [{ key: 'a', title: 'A', width: 100 }, { key: 'b', title: 'B', width: 80 }]
  const out = toColumnSettings(resolveColumns(c, { v: 1, columns: [{ key: 'a', visible: true, width: 150 }, { key: 'b', visible: true }] }))
  assert.deepEqual(out, [{ key: 'a', visible: true, width: 150 }, { key: 'b', visible: true }])
})

// ---- 선택 컬럼 (체크·라디오)
import { toggleKey, rangeSelect, allState, toggleAll, selectionModeOf } from '../dist/core/selection.js'

test('선택 컬럼은 설정과 상관없이 맨 앞에 항상 보이고, 저장 설정에는 들어가지 않는다', () => {
  const c = [{ key: 'title', title: '제목' }, { key: 'sel', title: '선택', type: 'check' }, { key: 'date', title: '등록일' }]
  const s = { v: 1, columns: [{ key: 'date', visible: true }, { key: 'sel', visible: false }, { key: 'title', visible: true }] }
  const r = resolveColumns(c, s)
  assert.equal(view(r), 'sel,date,title')
  assert.deepEqual(toColumnSettings(r).map((x) => x.key), ['date', 'title'])
  assert.equal(view(resolveColumns(c, null)), 'sel,title,date')
})

test('선택 방식: 체크 = 여러 개, 라디오 = 하나, 없으면 none', () => {
  assert.equal(selectionModeOf([{ key: 'a', title: '', type: 'check' }]), 'multi')
  assert.equal(selectionModeOf([{ key: 'a', title: '', type: 'radio' }]), 'single')
  assert.equal(selectionModeOf([{ key: 'a', title: '' }]), 'none')
})

test('한 행 누름: 체크는 켜고 끄기, 라디오는 그 행만이고 다시 눌러도 그대로', () => {
  assert.deepEqual(toggleKey(['1'], '2', 'multi'), ['1', '2'])
  assert.deepEqual(toggleKey(['1', '2'], '1', 'multi'), ['2'])
  assert.deepEqual(toggleKey(['1'], '2', 'single'), ['2'])
  assert.deepEqual(toggleKey(['2'], '2', 'single'), ['2'])
})

test('Shift 범위: 앞서 누른 행부터 이번 행까지 같은 상태로', () => {
  const order = ['a', 'b', 'c', 'd', 'e']
  assert.deepEqual(rangeSelect(['a'], order, 'a', 'd', true), ['a', 'b', 'c', 'd'])
  assert.deepEqual(rangeSelect(['a', 'b', 'c', 'd', 'x'], order, 'd', 'b', false), ['a', 'x'])
})

test('전체 선택: 상태와 누름 (다른 페이지 선택은 남김)', () => {
  assert.equal(allState([], ['1', '2']), 'none')
  assert.equal(allState(['1'], ['1', '2']), 'some')
  assert.equal(allState(['1', '2', 'x'], ['1', '2']), 'all')
  assert.deepEqual(toggleAll(['x', '1'], ['1', '2']), ['x', '1', '2'])
  assert.deepEqual(toggleAll(['x', '1', '2'], ['1', '2']), ['x'])
})

test('설정의 고정 컬럼 수(freeze)는 0 이상 정수만 남는다', () => {
  assert.equal(normalizeSettings({ v: 1, freeze: 2 }).freeze, 2)
  assert.equal(normalizeSettings({ v: 1, freeze: -1 }).freeze, undefined)
  assert.equal(normalizeSettings({ v: 1, freeze: 1.5 }).freeze, undefined)
  assert.equal(normalizeSettings({ v: 1, freeze: '2' }).freeze, undefined)
})

// ---- 서버 저장소 (가짜 fetch)
import { httpSettingsStore } from '../dist/core/settings.js'

test('서버 저장소: 사본이 없으면 서버에서 읽고, 저장은 모아서 PUT 한 번', async () => {
  const calls = []
  let stored = JSON.stringify({ v: 1, freeze: 1 })
  const fakeFetch = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url}${init.body ? ' ' + init.body : ''}`)
    if (init.method === 'PUT') { stored = init.body; return new Response(null, { status: 204 }) }
    return new Response(stored, { status: 200 })
  }
  const store = httpSettingsStore({ url: (id) => `/cfg/${id}`, fetch: fakeFetch, cache: false, debounce: 20 })
  assert.deepEqual(await store.load('a'), { v: 1, freeze: 1 })
  const p1 = store.save('a', { v: 1, freeze: 2 })
  const p2 = store.save('a', { v: 1, freeze: 3 })
  await Promise.all([p1, p2]) // 앞선 저장도 끝난 것으로 풀린다
  assert.deepEqual(calls, ['GET /cfg/a', 'PUT /cfg/a {"v":1,"freeze":3}'])
})

test('다중 정렬(Shift): 붙이기 → 방향 뒤집기 → 한 바퀴 돌면 빠짐', () => {
  const a = { key: 'a', title: 'A' }
  const b = { key: 'b', title: 'B', firstDirection: 'DESC' }
  let s = nextSort([], a)
  s = nextSort(s, b, true)
  assert.deepEqual(s, [{ key: 'a', direction: 'ASC' }, { key: 'b', direction: 'DESC' }])
  s = nextSort(s, b, true)
  assert.deepEqual(s, [{ key: 'a', direction: 'ASC' }, { key: 'b', direction: 'ASC' }])
  s = nextSort(s, b, true)
  assert.deepEqual(s, [{ key: 'a', direction: 'ASC' }])
  assert.deepEqual(nextSort(s, b), [{ key: 'b', direction: 'DESC' }]) // Shift 없이 누르면 그 컬럼 하나만
})

test('여러 컬럼 정렬과 고정 행: 고정 행은 원래 순서로 맨 위', () => {
  const c = [{ key: 'dept', title: '부서' }, { key: 'n', title: '번호' }]
  const rows = [
    { id: 1, dept: '영업', n: 3 }, { id: 2, dept: '구매', n: 2 }, { id: 3, dept: '영업', n: 1, pin: true },
    { id: 4, dept: '구매', n: 9 }, { id: 5, dept: '영업', n: 2 },
  ]
  const ids = (r) => r.map((x) => x.id).join(',')
  assert.equal(ids(sortRows(rows, [{ key: 'dept', direction: 'ASC' }, { key: 'n', direction: 'DESC' }], c)), '4,2,1,5,3')
  assert.equal(ids(sortRows(rows, [{ key: 'n', direction: 'ASC' }], c, (r) => !!r.pin)), '3,2,5,1,4')
})

test('정렬 가능 기본값: page·client = 모든 칸, server = 안 함, 그리드 sortable·칸 sortable 순으로 이김', () => {
  const plain = { key: 'a', title: 'A' }
  assert.equal(isSortable(plain, 'page'), true)
  assert.equal(isSortable(plain, 'client'), true)
  assert.equal(isSortable(plain, 'server'), false)
  assert.equal(isSortable(plain, 'server', true), true)
  assert.equal(isSortable({ ...plain, sortable: false }, 'page'), false)
  assert.equal(isSortable({ ...plain, sortable: true }, 'server'), true)
  assert.equal(isSortable({ ...plain, sortable: false }, 'server', true), false)
  assert.equal(isSortable({ ...plain, sortable: true }, 'none'), false)
  assert.equal(isSortable({ key: 'c', title: '', type: 'check' }, 'page'), false)
  assert.equal(isSortable({ key: 'b', title: '', type: 'button', sortable: true }, 'page'), false)
})

test('꾸민 칸도 원래 값이 숫자·날짜면 크기 순서로 정렬', () => {
  const won = { key: 'amount', title: '금액', value: (r) => r.amount.toLocaleString('ko-KR') + '원' }
  const rows = [{ id: 1, amount: 9000 }, { id: 2, amount: 120000 }, { id: 3, amount: 15000 }]
  const ids = (list) => list.map((r) => r.id).join(',')
  assert.equal(ids(sortRows(rows, [{ key: 'amount', direction: 'ASC' }], [won])), '1,3,2')
  assert.equal(ids(sortRows(rows, [{ key: 'amount', direction: 'DESC' }], [won])), '2,3,1')
  // 원래 값이 글자면 칸 값(value)으로
  const label = { key: 'code', title: '상태', value: (r) => ({ A: '나중', B: '가장 먼저' })[r.code] }
  assert.equal(sortValueOf(label, { code: 'A' }), '나중')
  // value 없이 숫자 그대로도 크기 순서
  assert.equal(ids(sortRows(rows, [{ key: 'amount', direction: 'ASC' }], [{ key: 'amount', title: '금액' }])), '1,3,2')
})

import { summarize, formatSummary, numberOf } from '../dist/core/summary.js'

test('합계: 원래 값으로 계산 (꾸민 칸·쉼표 글자도), 빈 값은 건너뜀', () => {
  const rows = [{ a: 1000, q: '1,200', d: '2026-03-01', t: 'x' }, { a: 2500, q: '', d: '2026-01-15', t: '' }, { a: null, q: '300', d: '', t: 'y' }]
  const money = { key: 'a', title: '금액', editor: 'money', value: (r) => (r.a == null ? '' : r.a.toLocaleString() + '원') }
  assert.equal(summarize({ ...money, summary: 'sum' }, rows), 3500)
  assert.equal(summarize({ key: 'q', title: '수량', summary: 'sum' }, rows), 1500)
  assert.equal(summarize({ key: 'q', title: '수량', summary: 'avg' }, rows), 750)
  assert.equal(summarize({ key: 't', title: '비고', summary: 'count' }, rows), 2)
  assert.equal(summarize({ key: 'd', title: '날짜', summary: 'min' }, rows), '2026-01-15')
  assert.equal(summarize({ key: 'd', title: '날짜', summary: 'max' }, rows), '2026-03-01')
  assert.equal(summarize({ key: 't', title: '비고', summary: 'sum' }, rows), null)
  assert.equal(summarize({ key: 'a', title: '금액', summary: (rs) => rs.length + '건' }, rows), '3건')
  // 소수 더하기 오차
  assert.equal(summarize({ key: 'v', title: 'v', summary: 'sum' }, [{ v: 0.1 }, { v: 0.2 }]), 0.3)
  // 아주 작은 소수("3e-7" 모양)도 0이 되지 않는다
  assert.equal(summarize({ key: 'v', title: 'v', summary: 'sum' }, [{ v: 3e-7 }, { v: 2e-7 }]), 5e-7)
  assert.equal(summarize({ key: 'v', title: 'v', summary: 'sum' }, [{ v: 1e-12 }, { v: 2e-12 }]), 3e-12)
  assert.equal(numberOf({ key: 'x', title: 'x' }, { x: '12,000원' }), null)
})

test('합계 글자: 천 단위 쉼표, 평균은 소수 둘째 자리·금액은 정수, summaryFormat이 이김', () => {
  assert.equal(formatSummary({ key: 'a', title: 'a' }, 1234567, 'sum'), '1,234,567')
  assert.equal(formatSummary({ key: 'a', title: 'a' }, 10 / 3, 'avg'), '3.33')
  assert.equal(formatSummary({ key: 'a', title: 'a', editor: 'money' }, 10 / 3, 'avg'), '3')
  assert.equal(formatSummary({ key: 'a', title: 'a', summaryFormat: (v) => `${v}원` }, 10, 'sum'), '10원')
  assert.equal(formatSummary({ key: 'a', title: 'a' }, null, 'sum'), '')
})

import { visiblePages } from '../dist/view/Pager.js'

test('쪽 번호: block은 10쪽 묶음, slide는 지금 쪽 가운데·끝에서는 채움', () => {
  assert.deepEqual(visiblePages(13, 758, 'block', 10), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
  assert.deepEqual(visiblePages(10, 758, 'block', 10), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.deepEqual(visiblePages(756, 758, 'block', 10), [751, 752, 753, 754, 755, 756, 757, 758])
  assert.deepEqual(visiblePages(6, 758, 'slide', 5), [4, 5, 6, 7, 8])
  assert.deepEqual(visiblePages(1, 758, 'slide', 5), [1, 2, 3, 4, 5])
  assert.deepEqual(visiblePages(758, 758, 'slide', 5), [754, 755, 756, 757, 758])
  assert.deepEqual(visiblePages(1, 3, 'slide', 10), [1, 2, 3])
  assert.deepEqual(visiblePages(1, 0, 'block', 10), [])
})

test('쪽 번호 ellipsis: 첫·끝 쪽은 늘, …까지 합친 자리 수는 늘 7, 한 쪽만 빠지면 그 번호', () => {
  assert.deepEqual(visiblePages(1, 7, 'ellipsis', 10), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(visiblePages(1, 55, 'ellipsis', 10), [1, 2, 3, 4, 5, 55])
  assert.deepEqual(visiblePages(6, 55, 'ellipsis', 10), [1, 5, 6, 7, 55])
  assert.deepEqual(visiblePages(55, 55, 'ellipsis', 10), [1, 51, 52, 53, 54, 55])
  assert.deepEqual(visiblePages(1, 0, 'ellipsis', 10), [])
  for (const pages of [8, 9, 10, 55]) {
    for (let page = 1; page <= pages; page++) {
      const _numbers = visiblePages(page, pages, 'ellipsis', 10)
      const _gaps = _numbers.filter((n, i) => i > 0 && n > _numbers[i - 1] + 1)
      assert.equal(_numbers.length + _gaps.length, 7, `${page}/${pages}`)
      assert.ok(_numbers.includes(page))
      for (const n of _gaps) assert.ok(n - _numbers[_numbers.indexOf(n) - 1] > 2, `한 쪽만 빠짐: ${page}/${pages}`)
    }
  }
})

test('설정의 한 쪽 행 수·쪽 넘김 모양은 맞는 값만 남는다', () => {
  assert.deepEqual(normalizeSettings({ v: 1, pageSize: 50, pagingStyle: 'slide' }), { v: 1, pageSize: 50, pagingStyle: 'slide' })
  assert.deepEqual(normalizeSettings({ v: 1, pageSize: -1, pagingStyle: 'x' }), { v: 1 })
})

import { buildExportTable, toCsv, crc32, excelDate, columnName, xlsxParts, exportCellOf, exportLayoutOf } from '../dist/index.js'

const EXPORT_COLUMNS = [
  { key: 'sel', title: '', type: 'check' },
  { key: 'no', title: '번호' },
  { key: 'name', title: '이름', group: '계약', mergeSame: true, mergeBy: 'no' },
  { key: 'amount', title: '금액', editor: 'money', summary: 'sum' },
  { key: 'memo', title: '비고' },
  { key: 'secret', title: '숨김', exportable: false },
]
const EXPORT_ROWS = [
  { no: '1', name: 'A', amount: 1000, memo: '=1+1' },
  { no: '1', name: 'A', amount: '2,000', memo: '-3' },
  { no: '2', name: 'A', amount: null, memo: 'x,"y"' },
]
const exportTable = () => buildExportTable({ layout: { fileName: 'f', sheetName: 's', freeze: 2, sort: [] }, columns: EXPORT_COLUMNS, allColumns: EXPORT_COLUMNS, widths: {}, rows: EXPORT_ROWS,
  summaryRows: [{ label: '합계', values: { amount: 3000 }, texts: { amount: '3,000' } }] })

test('저장 표: 선택·exportable:false 칸 빠짐, 고정 칸 수는 저장 칸 기준, 같은 값 병합은 mergeBy 안에서만, 금액 글자는 숫자로', () => {
  const t = exportTable()
  assert.equal(t.columns.map((c) => c.key).join(','), 'no,name,amount,memo')
  assert.equal(t.freeze, 1)
  assert.equal(t.headerRows, 2)
  assert.deepEqual(t.merges, [{ row: 0, col: 1, rowSpan: 2 }])
  assert.equal(t.body[1][2].value, 2000)
  assert.equal(t.body[2][2].value, null)
  assert.deepEqual(t.foot[0].map((c) => c.value), ['합계', null, 3000, null])
})

test('CSV: BOM·CRLF·따옴표, 수식처럼 보이는 글자는 앞에 따옴표(숫자는 그대로)', () => {
  const csv = toCsv(exportTable())
  assert.ok(csv.startsWith('\uFEFF번호,계약 이름,금액,비고\r\n'))
  assert.ok(csv.includes("1,A,1000,'=1+1\r\n"))
  assert.ok(csv.includes('1,A,2000,-3\r\n'))
  assert.ok(csv.includes('2,A,,"x,""y"""\r\n'))
})

test('xlsx 조각: 칸 이름·날짜 일련번호·crc32, 병합·틀 고정·숫자 서식', () => {
  assert.equal(columnName(0), 'A'); assert.equal(columnName(25), 'Z'); assert.equal(columnName(26), 'AA'); assert.equal(columnName(701), 'ZZ'); assert.equal(columnName(702), 'AAA')
  assert.equal(excelDate('2025-12-31'), 46022)
  assert.equal(excelDate('1900-03-01'), 61)
  assert.equal(excelDate('2025-12-31 12:00'), 46022.5)
  assert.equal(excelDate('2025-13-45x'), null)
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
  const parts = xlsxParts(exportTable())
  const sheet = parts['xl/worksheets/sheet1.xml']
  assert.ok(sheet.includes('<mergeCell ref="B3:B4"/>'))
  assert.ok(sheet.includes('<mergeCell ref="A1:A2"/>'))
  assert.ok(sheet.includes('xSplit="1" ySplit="2" topLeftCell="B3"'))
  assert.ok(sheet.includes('<t xml:space="preserve">=1+1</t>'), '수식이 아니라 글자로')
  assert.ok(!sheet.includes('<autoFilter'), '병합이 있으면 거르기 단추 없음')
  assert.ok(parts['xl/styles.xml'].includes('formatCode="#,##0"'))
  assert.equal(exportCellOf({ key: 'd' }, { d: '2026-01-02' }).date, true)
  assert.equal(exportCellOf({ key: 'b', editor: 'checkbox' }, { b: false }).text, 'N')
})

import { filterRows, filterKindOf, filterOptionsOf, parseRange, normalizeDateText, isFilterTextValid, expandDateRange } from '../dist/core/filter.js'

const F_COLUMNS = [
  { key: 'name', title: '이름', filter: true },
  { key: 'qty', title: '수량', editor: 'number', filter: true },
  { key: 'amount', title: '금액', filter: 'number', value: (r) => (r.amount == null ? '' : r.amount.toLocaleString('ko-KR')) },
  { key: 'date', title: '날짜', editor: 'date', filter: true },
  { key: 'kind', title: '구분', editor: 'select', options: [{ value: 'A', label: '물품' }, { value: 'B', label: '용역' }], filter: true },
  { key: 'sel', title: '', type: 'check', filter: true },
]
const F_ROWS = [
  { id: 1, name: '버미큘라이트 50L', qty: 3, amount: 37500, date: '2025-01-15', kind: 'A' },
  { id: 2, name: '상토 50L', qty: 10, amount: 12500, date: '2025-03-31', kind: 'A' },
  { id: 3, name: '현수막 제작', qty: 1, amount: 3340820, date: '2025-12-30', kind: 'B' },
  { id: 4, name: '공지(고정)', qty: null, amount: null, date: null, kind: null },
]
const ids = (rows) => rows.map((r) => r.id).join(',')

test('거르기 종류: 칸 형식대로, 선택·단추 칸은 없음', () => {
  assert.deepEqual(F_COLUMNS.map((c) => filterKindOf(c)), ['text', 'number', 'number', 'date', 'select', null])
  assert.equal(filterKindOf({ key: 'x', title: 'x' }), null)
})

test('거르기: 글자 포함(낱말 모두), 숫자 범위, 꾸민 금액도 원래 값, 날짜 달 단위, 목록, 고정 행은 늘 남김', () => {
  const run = (filters, keep) => ids(filterRows(F_ROWS, F_COLUMNS, filters, keep))
  assert.equal(run({ name: { text: '50l' } }), '1,2')
  assert.equal(run({ name: { text: '50L 상토' } }), '2')
  assert.equal(run({ qty: { text: '2~10' } }), '1,2')
  assert.equal(run({ qty: { text: '>3' } }), '2')
  assert.equal(run({ qty: { text: '<=3' } }), '1,3')
  assert.equal(run({ qty: { text: '10' } }), '2')
  assert.equal(run({ amount: { text: '>= 1,000,000' } }), '3')
  assert.equal(run({ date: { text: '2025-01~2025-03' } }), '1,2')
  assert.equal(run({ date: { text: '2025-12' } }), '3')
  assert.equal(run({ date: { text: '20250101~20250131' } }), '1')
  assert.equal(run({ date: { text: '>2025-03' } }), '3')
  assert.equal(run({ date: { text: '2025-01~03' } }), '1,2')
  assert.equal(expandDateRange('2025-01-05~20'), '2025-01-05~2025-01-20')
  assert.equal(run({ kind: { values: ['용역'] } }), '3')
  assert.equal(run({ kind: { values: [''] } }), '4')
  assert.equal(run({ kind: { values: ['물품'] }, qty: { text: '>5' } }), '2')
  assert.equal(run({ qty: { text: '>5' } }, (r) => r.id === 4), '2,4')
  assert.equal(run({ qty: { text: '10~abc' } }), '1,2,3,4', '못 읽는 글은 거르지 않음')
})

test('거르기 도우미: 범위 글 읽기·날짜 다듬기·형식 검사·값 목록', () => {
  assert.deepEqual(parseRange('10~', Number), { min: 10 })
  assert.deepEqual(parseRange('~20', Number), { max: 20 })
  assert.deepEqual(parseRange('<5', Number), { max: 5, maxOpen: true })
  assert.equal(normalizeDateText('2025.1.5'), '2025-01-05')
  assert.equal(normalizeDateText('202512'), '2025-12')
  assert.equal(isFilterTextValid('number', '1~x'), false)
  assert.equal(isFilterTextValid('date', '2025-01~2025-03'), true)
  assert.equal(isFilterTextValid('text', '아무 글'), true)
  assert.deepEqual(filterOptionsOf(F_COLUMNS[4], F_ROWS), ['물품', '용역'])
  // 고치지 않는 칸도 filter: 'select' + options면 그 목록·이름으로 거른다
  const _state = { key: 's', title: '상태', filter: 'select', options: [{ value: 'A', label: '접수' }, { value: 'B', label: '완료' }] }
  assert.deepEqual(filterOptionsOf(_state, [{ s: 'A' }]), ['접수', '완료'])
  assert.deepEqual(filterRows([{ s: 'A' }, { s: 'B' }], [_state], { s: { values: ['완료'] } }), [{ s: 'B' }])
  assert.deepEqual(filterOptionsOf({ key: 'name', title: '' }, [{ name: 'b' }, { name: '' }, { name: 'a10' }, { name: 'a9' }]), ['a9', 'a10', 'b', ''])
})

// ---------------------------------------------------------------- 보기 설정 (8·16번)
import { normalizeAppearance, appearanceVars, isDark, THEMES, COLOR_CHOICES, saveAppearance, subscribeAppearance } from '../dist/core/appearance.js'

test('보기 설정: 저장 값 다듬기', () => {
  assert.deepEqual(normalizeAppearance(null), { v: 1 })
  assert.deepEqual(normalizeAppearance({ theme: 'warm', colors: { head: '#ffffff', even: 'red', bad: '#000000' }, fontSize: 'giant', rowHeight: 7, handleSize: 'x', density: 'compact', striped: false, sortIndicator: 'always', font: 'Comic' }),
    { v: 1, theme: 'warm', colors: { head: '#ffffff' }, density: 'compact', striped: false, sortIndicator: 'always' })
})

test('보기 설정: CSS 변수 (테마·진한 머리글·글자·행 높이)', () => {
  // 아무것도 안 고르면 빈 값 (호스트 CSS가 이김)
  assert.deepEqual(appearanceVars({ v: 1 }, undefined), {})
  const _nature = appearanceVars({ v: 1, theme: 'nature' }, undefined)
  assert.equal(_nature['--cg-head-bg'], '#eff2ee')
  assert.equal(_nature['--cg-accent'], '#3f7a3a')
  // 개발자 기본 테마 + 사용자 항목 색
  const _mixed = appearanceVars({ v: 1, colors: { hover: '#e9ecef' }, fontSize: 'large', density: 'compact' }, 'navy')
  assert.equal(_mixed['--cg-hover-bg'], '#e9ecef')
  assert.equal(_mixed['--cg-head-color'], '#ffffff')
  assert.ok(_mixed['--cg-filter-bg'].includes('#34405a'))
  assert.equal(_mixed['--cg-font-size'], '14px')
  assert.equal(_mixed['--cg-cell-padding'], '4px 8px')
  assert.equal(isDark('#34405a'), true)
  assert.equal(isDark('#fcc419'), false)
})

test('보기 설정: 테마 색은 단계 규칙(줄무늬 < 올림 < 선택 어둡기)을 지킨다', () => {
  const _lum = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.2126 + ((n >> 8) & 255) * 0.7152 + (n & 255) * 0.0722 }
  for (const theme of THEMES) {
    const c = theme.colors
    assert.ok(_lum(c.even) > _lum(c.hover), `${theme.name} 줄무늬 > 올림`)
    assert.ok(_lum(c.hover) >= _lum(c.current), `${theme.name} 올림 >= 지금 행`)
    assert.ok(_lum(c.current) >= _lum(c.selected) - 12, `${theme.name} 지금 행 ~ 선택`)
    for (const item of ['head', 'even', 'hover', 'current', 'selected']) assert.ok(/^#[0-9a-f]{6}$/.test(c[item]))
  }
  for (const list of Object.values(COLOR_CHOICES)) for (const c of list) assert.ok(/^#[0-9a-f]{6}$/.test(c.value), c.name)
})

test('보기 설정: 같은 묶음 그리드끼리 바로 알림', () => {
  const _seen = []
  const _a = subscribeAppearance('test-group', (v) => _seen.push(v.theme))
  saveAppearance('test-group', { v: 1, theme: 'gray' })
  assert.deepEqual(_seen, ['gray'])
  _a.unsubscribe()
  saveAppearance('test-group', null)
  assert.deepEqual(_seen, ['gray'])
})

// ---------------------------------------------------------------- 칸 순서 묶음 규칙 (6번)
import { arrangeShown, groupRuns, joinPosition, moveItem, moveRun, groupPath, shownPosition } from '../dist/core/columnOrder.js'

const O = [{ key: 'a' }, { key: 'b1', group: 'B' }, { key: 'b2', group: 'B' }, { key: 'b3', group: 'B' }, { key: 'c' }, { key: 'd1', group: 'D' }, { key: 'd2', group: 'D' }]
const keys = (l) => l.map((x) => x.key).join(',')

test('칸 순서: 묶음 덩어리', () => {
  assert.deepEqual(groupRuns(O), [{ group: 'B', path: ['B'], level: 0, start: 1, end: 3 }, { group: 'D', path: ['D'], level: 0, start: 5, end: 6 }])
})

test('칸 순서: 묶음 칸은 자기 묶음 안에서만', () => {
  assert.equal(keys(moveItem(O, 1, 2)), 'a,b2,b1,b3,c,d1,d2') // 묶음 안
  assert.equal(keys(moveItem(O, 1, 6)), 'a,b2,b3,b1,c,d1,d2') // 밖으로 → 묶음 끝까지
  assert.equal(keys(moveItem(O, 3, 0)), 'a,b3,b1,b2,c,d1,d2') // 위로 밖 → 묶음 앞
  assert.equal(keys(moveItem(O, 1, 6, true)), 'a,b2,b3,c,d1,d2,b1') // free
})

test('칸 순서: 묶음 없는 칸은 묶음 가운데에 못 낌', () => {
  assert.equal(keys(moveItem(O, 0, 2)), 'b1,b2,b3,a,c,d1,d2') // 아래로 → 묶음 뒤
  assert.equal(keys(moveItem(O, 4, 2)), 'a,c,b1,b2,b3,d1,d2') // 위로 → 묶음 앞
  assert.equal(keys(moveItem(O, 4, 6)), 'a,b1,b2,b3,d1,d2,c') // 맨 끝
})

test('칸 순서: 묶음째 옮기기', () => {
  assert.equal(keys(moveRun(O, 5, 6, 0)), 'd1,d2,a,b1,b2,b3,c')
  assert.equal(keys(moveRun(O, 1, 3, 2)), 'a,c,b1,b2,b3,d1,d2') // rest=a,c,d1,d2 의 2 → c 뒤
  assert.equal(keys(moveRun(O, 1, 3, 3)), 'a,c,d1,d2,b1,b2,b3') // D 가운데 → D 뒤
})

// 두 단계 묶음: 예산 › 사업(2칸)·예산 › 집행(2칸), 그리고 단독 칸
const N = [{ key: 'a' }, { key: 'p1', group: ['예산', '사업'] }, { key: 'p2', group: ['예산', '사업'] }, { key: 'x1', group: ['예산', '집행'] }, { key: 'x2', group: ['예산', '집행'] }, { key: 'z' }]

test('칸 순서: 두 단계 묶음', () => {
  assert.deepEqual(groupPath(['a', 'b', 'c']), ['a', 'b']) // 3단계 이상은 앞 2개 (경고)
  assert.deepEqual(groupRuns(N, 0).map((r) => [r.group, r.start, r.end]), [['예산', 1, 4]])
  assert.deepEqual(groupRuns(N, 1).map((r) => [r.group, r.start, r.end]), [['사업', 1, 2], ['집행', 3, 4]])
  // 안쪽 묶음 칸은 안쪽 묶음 안에서만
  assert.equal(keys(moveItem(N, 1, 4)), 'a,p2,p1,x1,x2,z')
  // 안쪽 묶음째: 바깥 묶음 안에서 순서만 (집행을 맨 앞으로 → 예산 안 맨 앞)
  assert.equal(keys(moveRun(N, 3, 4, 0, false, 1)), 'a,x1,x2,p1,p2,z')
  // 바깥 묶음째 맨 뒤로
  assert.equal(keys(moveRun(N, 1, 4, 2, false, 0)), 'a,z,p1,p2,x1,x2')
  // 묶음 없는 칸은 바깥 묶음 가운데에 못 낌
  assert.equal(keys(moveItem(N, 5, 3)), 'a,z,p1,p2,x1,x2')
})

test('칸 순서: 보이는 컬럼의 새 순서에 숨긴 컬럼 끼우기', () => {
  const _pick = (list, names) => names.split(',').map((k) => list.find((x) => x.key === k))
  // 숨긴 x2는 자기 묶음(집행) 끝, 숨긴 z는 원래 앞 컬럼(x2) 뒤
  assert.equal(keys(arrangeShown(N, _pick(N, 'x1,p2,p1,a'))), 'x1,x2,p2,p1,z,a')
  // 묶음이 모두 숨었으면 바깥 묶음 끝
  assert.equal(keys(arrangeShown(N, _pick(N, 'z,p1,p2,a'))), 'z,p1,p2,x1,x2,a')
  // 맨 앞에 있던 숨긴 컬럼은 맨 앞에 남는다
  assert.equal(keys(arrangeShown(O, _pick(O, 'c,b1,b2,b3,d1,d2'))), 'a,c,b1,b2,b3,d1,d2')
  // 다시 보일 때: 자기 묶음 끝 → 바깥 묶음 끝 → 맨 뒤
  assert.equal(shownPosition(_pick(N, 'a,p1,x1,z'), N[2]), 2)
  assert.equal(shownPosition(_pick(N, 'a,x1,z'), N[2]), 2)
  assert.equal(shownPosition(_pick(N, 'a,z'), N[2]), 2)
})

test('엑셀: 두 단계 묶음 머리글 3줄과 병합', () => {
  const cols = [
    { key: 'a', title: 'A' },
    { key: 'p1', title: 'P1', group: ['예산', '사업'] }, { key: 'p2', title: 'P2', group: ['예산', '사업'] },
    { key: 'x1', title: 'X1', group: ['예산', '집행'] },
    { key: 'g', title: 'G', group: '계약' },
  ]
  const table = buildExportTable({ layout: { fileName: 'f', sheetName: 's', freeze: 0, sort: [] }, columns: cols, allColumns: cols, widths: {}, rows: [{ a: 1 }] })
  assert.equal(table.headerRows, 3)
  const xml = xlsxParts(table)['xl/worksheets/sheet1.xml']
  for (const m of ['A1:A3', 'B1:D1', 'B2:C2', 'E2:E3']) assert.ok(xml.includes(`<mergeCell ref="${m}"/>`), m)
  // 사용자가 바깥 묶음 줄을 숨기면 2줄
  const two = buildExportTable({ layout: { fileName: 'f', sheetName: 's', freeze: 0, sort: [] }, columns: cols, allColumns: cols, widths: {}, rows: [], groupLevels: 1 })
  assert.equal(two.headerRows, 2)
  assert.equal(two.columns[1].group, '사업')
})

// ------------------------------------------------------------------ 트리
test('다른 묶음으로 옮길 자리: 어디에 놓아도 묶음이 쪼개지지 않는다', () => {
  const _paths = [[], ['A'], ['A', 'x'], ['A', 'y'], ['B'], ['B', 'x'], ['B', 'z']]
  let _seed = 7
  const _pickOf = (n) => (_seed = (_seed * 1103515245 + 12345) % 2147483648) % n
  /** 묶음마다 덩어리가 하나인지 (묶음 없는 것은 빼고) */
  const _isWhole = (list) => [0, 1].every((level) => {
    const _keys = groupRuns(list, level).map((r) => groupPath(list[r.start].group).slice(0, level + 1)).filter((p) => p.length > level).map((p) => p.join('/'))
    return new Set(_keys).size === _keys.length
  })
  let _list = [{ key: 'a', group: ['A', 'x'] }, { key: 'b', group: ['A', 'x'] }, { key: 'c', group: ['A', 'y'] }, { key: 'd', group: [] }, { key: 'e', group: ['B', 'x'] }, { key: 'f', group: ['B', 'z'] }, { key: 'g', group: ['B', 'z'] }]
  for (let i = 0; i < 3000; i++) {
    const _from = _pickOf(_list.length), _path = _paths[_pickOf(_paths.length)]
    const _rest = _list.filter((_, n) => n !== _from)
    const _to = joinPosition(_rest, _path, _pickOf(_rest.length + 1))
    assert.ok(_to >= 0 && _to <= _rest.length)
    _rest.splice(_to, 0, { ..._list[_from], group: _path })
    assert.ok(_isWhole(_rest), `${i}: ${_rest.map((x) => `${x.key}(${x.group.join('/')})`).join(' ')}`)
    _list = _rest
  }
})

test('옮긴 묶음: 정의에 있는 이름만 따르고, 정의와 같으면 저장하지 않는다', () => {
  const _columns = [{ key: 'a', title: 'a', group: ['A', 'x'] }, { key: 'b', title: 'b', group: 'B' }, { key: 'c', title: 'c' }]
  const _load = (groups, scope) => resolveColumns(_columns, normalizeSettings({ v: 1, columns: _columns.map((c, i) => ({ key: c.key, visible: true, ...(groups[i] ? { group: groups[i] } : {}) })) }), scope)
  const _moved = _load([['B'], ['A', 'x'], ['없는 이름']])
  assert.deepEqual(_moved.map((r) => r.group), [['B'], ['A', 'x'], undefined])
  assert.deepEqual(toColumnSettings(_moved).map((c) => c.group), [['B'], ['A', 'x'], undefined])
  assert.deepEqual(_load([['A', 'x'], ['B'], []]).map((r) => r.group), [undefined, undefined, undefined])
  assert.deepEqual(_load([[], null, null])[0].group, [])
  assert.deepEqual(_load([['B'], null, null], 'width').map((r) => r.group), [undefined, undefined, undefined])
  assert.equal(normalizeSettings({ v: 1, columns: [{ key: 'a', visible: true, group: 'A' }] }).columns[0].group, undefined)
})

import { buildTreeIndex, flattenTree, withAncestors, descendantKeys } from '../dist/core/tree.js'

// 견적: 키보드(k) › 키스킨(ks), 마우스(m), 모니터(mo) › 받침대(st) › 나사(sc). 순서는 일부러 섞음
const T = [
  { id: 'ks', p: 'k', n: 3 }, { id: 'k', n: 1 }, { id: 'm', n: 2 }, { id: 'sc', p: 'st', n: 6 }, { id: 'mo', n: 4 }, { id: 'st', p: 'mo', n: 5 },
  { id: 'x', p: 'gone', n: 7 }, // 부모를 못 찾음 → 맨 위
  { id: 'c1', p: 'c2', n: 8 }, { id: 'c2', p: 'c1', n: 9 }, // 순환 → 끊어서 보임
]
const tk = (r) => r.id
const tp = (r) => r.p

test('트리: 색인·펼치기·순환·못 찾는 부모', () => {
  const ix = buildTreeIndex(T, tk, tp)
  // 맨 위: k·m·mo·x + 순환 둘 중 하나
  const roots = ix.roots.map(tk)
  assert.equal(roots.filter((k) => !k.startsWith('c')).join(','), 'k,m,mo,x')
  assert.equal(roots.filter((k) => k.startsWith('c')).length, 1)
  // 순환 두 행 중 하나는 맨 위, 나머지는 그 자식 → 둘 다 보인다
  const all = flattenTree(ix, tk)
  assert.equal(all.length, T.length)
  assert.equal(all.map(tk).join(','), 'k,ks,m,mo,st,sc,x,' + all.slice(7).map(tk).join(','))
  assert.equal(ix.level.get('sc'), 2)
  // 접기
  assert.equal(flattenTree(ix, tk, { isCollapsed: (k) => k === 'mo' }).map(tk).slice(0, 5).join(','), 'k,ks,m,mo,x')
  // 형제끼리만 정렬 (n 내림차순): 자식은 부모 아래 그대로
  const desc = (list) => [...list].sort((a, b) => b.n - a.n)
  assert.equal(flattenTree(ix, tk, { sortSiblings: desc }).map(tk).filter((k) => !k.startsWith('c')).join(','), 'x,mo,st,sc,m,k,ks')
  assert.deepEqual(descendantKeys(ix, tk, 'mo'), ['st', 'sc'])
})

test('트리: 거르기에 걸린 자식이 있으면 조상도', () => {
  const ix = buildTreeIndex(T, tk, tp)
  assert.equal(withAncestors([T.find((r) => r.id === 'sc')], T, tk, ix).map(tk).join(','), 'sc,mo,st')
})

test('엑셀: 트리 행 개요(outlineLevel)와 들여쓰기', () => {
  const cols = [{ key: 'id', title: '품목' }, { key: 'n', title: '수량' }]
  const rows = [{ id: 'k', n: 1 }, { id: 'ks', n: 3 }, { id: 'kk', n: 1 }]
  const table = buildExportTable({ layout: { fileName: 'f', sheetName: 's', freeze: 0, sort: [] }, columns: cols, allColumns: cols, widths: {}, rows, rowLevels: [0, 1, 2], treeColumnKey: 'id' })
  assert.deepEqual(table.rowLevels, [0, 1, 2])
  assert.equal(table.treeColumn, 0)
  const xml = xlsxParts(table)['xl/worksheets/sheet1.xml']
  assert.ok(xml.includes('<outlinePr summaryBelow="0"/>'))
  assert.ok(xml.includes('outlineLevelRow="2"'))
  assert.ok(xml.includes('<row r="3" outlineLevel="1">'))
  assert.ok(!xml.includes('<row r="2" outlineLevel'))
  assert.ok(xlsxParts(table)['xl/styles.xml'].includes('indent="2"'))
  // 서버로 보낼 모양에는 행 깊이가 안 들어감
  assert.equal(exportLayoutOf(table).rowLevels, undefined)
  // 트리가 아니면 그대로
  const flat = buildExportTable({ layout: { fileName: 'f', sheetName: 's', freeze: 0, sort: [] }, columns: cols, allColumns: cols, widths: {}, rows })
  assert.equal(flat.rowLevels, undefined)
  assert.ok(!xlsxParts(flat)['xl/worksheets/sheet1.xml'].includes('outline'))
})

// ---------------------------------------------------------------- 다국어 (12-20): 언어 파일 하나 = 그 언어 전부
test('언어 파일: ko·en·zh가 같은 칸을 모두 갖고, 바꾸면 숫자·정렬·예아니요·엑셀 글꼴이 따라간다', async () => {
  const i18n = await import('../dist/i18n/index.js')
  const { convertText } = await import('../dist/core/edit.js')
  const { sortRows } = await import('../dist/core/sort.js')
  const { ko, en, zh } = i18n
  const keys = (o) => Object.keys(o).sort().join(',')
  // 같은 칸 (빠진 번역이 없게)
  assert.equal(keys(en.texts), keys(ko.texts))
  assert.equal(keys(zh.texts), keys(ko.texts))
  assert.equal(keys(en.colors), keys(ko.colors))
  assert.equal(keys(zh.colors), keys(ko.colors))
  assert.equal(keys(en.themes), keys(ko.themes))
  assert.equal(keys(en.sortColors), keys(ko.sortColors))
  assert.equal(keys(zh.sortColors), keys(ko.sortColors))
  // {n}·{name}·{rows} 자리표시가 번역에서도 그대로
  const holes = (t) => (t.match(/\{\w+\}/g) ?? []).sort().join()
  for (const k of Object.keys(ko.texts)) {
    assert.equal(holes(en.texts[k]), holes(ko.texts[k]), `en ${k}`)
    assert.equal(holes(zh.texts[k]), holes(ko.texts[k]), `zh ${k}`)
  }
  // 바꾸기: 'zh-CN'도 zh로, 없는 언어는 false·그대로
  assert.equal(i18n.currentLocale(), 'ko')
  let heard = 0
  const off = i18n.onLocaleChange(() => heard++)
  assert.equal(i18n.setLocale('zh-CN'), true)
  assert.equal(i18n.currentLocale(), 'zh')
  assert.equal(i18n.setLocale('xx'), false)
  assert.equal(i18n.currentLocale(), 'zh')
  assert.equal(heard, 1)
  // 예/아니요: 등록된 모든 언어 낱말 (언어가 바뀌어도 붙여 넣은 한글 "예"가 깨지지 않게)
  const bool = { key: 'ok', editor: 'checkbox' }
  assert.deepEqual(convertText(bool, '是'), { value: true })
  assert.deepEqual(convertText(bool, '예'), { value: true })
  assert.deepEqual(convertText(bool, '否'), { value: false })
  // 남이 만든 언어 파일: 빠진 칸은 영어
  const ja = i18n.addLocale({ code: 'ja', name: '日本語', texts: { empty: 'データがありません。' }, yes: ['はい'] })
  assert.equal(ja.texts.empty, 'データがありません。')
  assert.equal(ja.texts.toolbarExcel, en.texts.toolbarExcel)
  assert.deepEqual(convertText(bool, 'はい'), { value: true })
  assert.ok(i18n.getLocales().some((l) => l.code === 'ja'))
  // 정렬은 지금 언어 기준 (숫자 자연 정렬은 어느 언어나)
  const rows = [{ v: '항목10' }, { v: '항목2' }]
  assert.deepEqual(sortRows(rows, [{ key: 'v', direction: 'ASC' }], [{ key: 'v' }]).map((r) => r.v), ['항목2', '항목10'])
  i18n.setLocale('ko')
  assert.equal(heard, 2)
  off()
})

test('언어 파일: 엑셀 기본 글꼴이 언어를 따른다 (한국어 맑은 고딕·charset 129, 영어 Calibri)', async () => {
  const i18n = await import('../dist/i18n/index.js')
  const { buildExportTable } = await import('../dist/core/export.js')
  const cols = [{ key: 'a', title: 'A' }]
  const table = buildExportTable({ layout: { fileName: 'f', sheetName: 's', freeze: 0, sort: [] }, columns: cols, allColumns: cols, widths: {}, rows: [{ a: 1 }] })
  assert.ok(xlsxParts(table)['xl/styles.xml'].includes('<name val="맑은 고딕"/><family val="3"/><charset val="129"/>'))
  i18n.setLocale('en')
  const styles = xlsxParts(table)['xl/styles.xml']
  assert.ok(styles.includes('<name val="Calibri"/><family val="2"/>') && !styles.includes('charset'))
  i18n.setLocale('ko')
})

test('정렬 표시 색: 미리 정한 이름·직접 고른 색은 남기고 이상한 값은 버림, CSS 변수로', async () => {
  const { normalizeAppearance, appearanceVars } = await import('../dist/core/appearance.js')
  assert.equal(normalizeAppearance({ sortColor: 'purple' }).sortColor, 'purple')
  assert.equal(normalizeAppearance({ sortColor: '#ab12cd' }).sortColor, '#ab12cd')
  assert.equal(normalizeAppearance({ sortColor: 'text' }).sortColor, 'text') // 기본과 같은 색도 고른 값이면 남는다
  assert.equal(normalizeAppearance({ sortColor: 'red;background:url(x)' }).sortColor, undefined)
  assert.equal(appearanceVars({ v: 1, sortColor: 'purple' })['--cg-sort-color'], '#7b4fd6')
  assert.equal(appearanceVars({ v: 1, sortColor: '#ab12cd' })['--cg-sort-color'], '#ab12cd')
  assert.equal(appearanceVars({ v: 1 })['--cg-sort-color'], undefined)
})

test('보기 설정 더하기: 허용 값만 남기고, 선·머리글·카드 폭은 CSS 변수로, 날짜 모양·빈 값 표시', async () => {
  const { normalizeAppearance, appearanceVars } = await import('../dist/core/appearance.js')
  const { displayText } = await import('../dist/core/edit.js')
  const a = normalizeAppearance({ v: 1, gridLines: 'rows', lineTone: 'strong', cellText: 'clip', headWeight: 'normal', headWrap: true, negativeRed: true, emptyMark: 'dash', dateFormat: 'dot', enterMove: 'right', askConfirm: false, pagerPosition: 'top', cardSize: 'wide' })
  assert.deepEqual(Object.keys(a).sort(), ['askConfirm', 'cardSize', 'cellText', 'dateFormat', 'emptyMark', 'enterMove', 'gridLines', 'headWeight', 'headWrap', 'lineTone', 'negativeRed', 'pagerPosition', 'v'].sort())
  assert.deepEqual(normalizeAppearance({ v: 1, gridLines: 'x', askConfirm: 'yes', cardSize: 9, dateFormat: 'yy' }), { v: 1 })
  const vars = appearanceVars(a)
  assert.equal(vars['--cg-line-v'], 'transparent')
  assert.equal(vars['--cg-line'], '#d3d9e1')
  assert.equal(vars['--cg-head-weight'], '400')
  assert.equal(vars['--cg-card-min'], '420px')
  assert.equal(appearanceVars({ v: 1, gridLines: 'none' })['--cg-line'], 'transparent')
  const date = { key: 'd', editor: 'date' }
  assert.equal(displayText(date, '2026-12-20', { date: 'dot' }), '2026.12.20')
  assert.equal(displayText(date, '2026-12-20 10:30', { date: 'short' }), '26.12.20 10:30')
  assert.equal(displayText(date, '2026-12-20', { date: 'slash' }), '2026/12/20')
  assert.equal(displayText({ key: 't' }, '2026-12-20', { date: 'dot' }), '2026-12-20') // 날짜 칸이 아니면 그대로
  assert.equal(displayText({ key: 't' }, '', { empty: '-' }), '-')
  assert.equal(displayText({ key: 't' }, null, { empty: '(없음)' }), '(없음)')
  assert.equal(displayText({ key: 'n', editor: 'number' }, 0, { empty: '-' }), '0')
})

test('행 고정·스크롤 선택: 허용 값만 남김', async () => {
  const { normalizeAppearance } = await import('../dist/core/appearance.js')
  assert.deepEqual(normalizeAppearance({ v: 1, rowFreeze: true, scrollMode: 'inner' }), { v: 1, rowFreeze: true, scrollMode: 'inner' })
  assert.deepEqual(normalizeAppearance({ v: 1, rowFreeze: false, scrollMode: 'page' }), { v: 1, rowFreeze: false, scrollMode: 'page' })
  assert.deepEqual(normalizeAppearance({ v: 1, rowFreeze: 'yes', scrollMode: 'auto' }), { v: 1 })
})

test('플러그인: 한 번만 붙고 destroy 때 거꾸로 떼며, 본체는 sheet 폴더를 모른다', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  // 본체 소스 어디에서도 sheet 폴더를 import하지 않음 (스프레드시트는 따로 불러오는 진입점)
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  const { exports } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const { sheet, SHEET_PLUGIN } = await import('../dist/sheet/index.js')
  const { list, LIST_PLUGIN } = await import('../dist/list/index.js')
  // 편집 모드: 본체에는 연결 자리만 있다
  const editImports = /^\s*(import|export)\b[^\n]*from\s+['"][^'"]*\/edit\/[^'"]*['"]/m
  assert.deepEqual(walk('src').filter((f) => f.endsWith('.ts') && !f.split(path.sep).includes('edit')).filter((f) => editImports.test(fs.readFileSync(f, 'utf8'))), [])
  assert.ok(!fs.readFileSync('dist/comb-grid.iife.js', 'utf8').includes('cg-edit-line-input'), '본체 번들에 edit 코드가 없어야 함')
  assert.ok(fs.existsSync(exports['./edit'].default) && fs.existsSync(exports['./edit'].types))
  for (const { folder, plugin, name, mark } of [
    { folder: 'sheet', plugin: sheet(), name: SHEET_PLUGIN, mark: 'cg-spreadsheet' },
    { folder: 'list', plugin: list(), name: LIST_PLUGIN, mark: 'cg-list' },
  ]) {
    const imports = new RegExp(`^\\s*(import|export)\\b[^\\n]*from\\s+['"][^'"]*/${folder}(/index)?(\\.js)?['"]`, 'm')
    const offenders = walk('src').filter((f) => f.endsWith('.ts') && !f.split(path.sep).includes(folder)).filter((f) => imports.test(fs.readFileSync(f, 'utf8')))
    assert.deepEqual(offenders, [])
    assert.ok(!new RegExp(`['"]${mark}['"]`).test(fs.readFileSync('dist/comb-grid.iife.js', 'utf8')), `본체 번들에 ${folder} 코드가 없어야 함`)
    assert.ok(fs.existsSync(exports[`./${folder}`].default) && fs.existsSync(exports[`./${folder}`].types))
    // 진입점이 플러그인 모양
    assert.equal(plugin.name, name)
    const classes = new Set()
    const host = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) }, addEventListener() {}, removeEventListener() {} }
    const off = plugin.install({ setViews() {}, getViews: () => [], note() {} }, host)
    assert.ok(classes.has(mark))
    off()
    assert.ok(!classes.has(mark))
  }
})
