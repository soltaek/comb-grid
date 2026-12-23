// 데이터그리드 편집 규칙 시험 (DOM 없음). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTsv, toTsv, convertText, checkValue, planPaste, findHeader, formatValue, decimalPlaces } from '../dist/core/edit.js'

test('엑셀 복사 글: 탭·줄바꿈, 따옴표 칸 안 줄바꿈과 "", 끝 빈 줄만 빼기 (CG-B05: 가운데 빈 줄은 빈 행)', () => {
  const text = '품명\t용도\r\n볼펜\t"연구용\n(일반)"\r\n\t\r\n"큰 ""A"" 상자"\t1\r\n\r\n'
  assert.deepEqual(parseTsv(text), [['품명', '용도'], ['볼펜', '연구용\n(일반)'], ['', ''], ['큰 "A" 상자', '1']])
  // 빈 줄이 탭 없이 오면 가장 넓은 줄 폭만큼 빈 칸
  assert.deepEqual(parseTsv('가\t10\n\n다\t30'), [['가', '10'], ['', ''], ['다', '30']])
})

test('그리드 → 엑셀 글은 다시 읽으면 같다', () => {
  const cells = [['a', 'b\tc'], ['줄\n바꿈', '"따옴"']]
  assert.deepEqual(parseTsv(toTsv(cells)), cells)
})

test('수십만 줄을 붙여넣어도 멈추지 않는다', () => {
  const cells = parseTsv(Array.from({ length: 200000 }, (_, i) => `${i}\t가`).join('\n'))
  assert.equal(cells.length, 200000)
  assert.deepEqual(planPaste(cells, [{ key: 'a', title: '가격' }, { key: 'b', title: '이름' }], ['a', 'b'], 'a').keys, ['a', 'b'])
})

test('소수 자릿수: 아주 작은 수("5e-7" 모양)도 센다', () => {
  assert.deepEqual([12, 0.25, 5e-7, 1.5e-7, 1.5e21].map(decimalPlaces), [0, 2, 7, 8, 0])
  assert.ok(checkValue({ key: 'v', title: 'v', editor: 'money' }, 5e-7, {}))
})

test('숫자: 쉼표 빼기, 빈 칸은 null, 글자는 오류(글자는 남김)', () => {
  const c = { key: 'q', title: '수량', editor: 'number' }
  assert.deepEqual(convertText(c, '1,234'), { value: 1234 })
  assert.deepEqual(convertText(c, ' '), { value: null })
  assert.equal(convertText(c, '-3.5').value, -3.5)
  const bad = convertText(c, '12개')
  assert.equal(bad.value, '12개')
  assert.ok(bad.error)
})

test('날짜: 여러 모양 → YYYY-MM-DD, 없는 날짜는 오류', () => {
  const c = { key: 'd', title: '날짜', editor: 'date' }
  for (const s of ['2026-12-07', '2026.12.7', '2026. 12. 7.', '2026/12/07', '20261207', '2026-12-07 13:00']) {
    assert.equal(convertText(c, s).value, '2026-12-07', s)
  }
  assert.ok(convertText(c, '2026-02-30').error)
  assert.ok(convertText(c, '내일').error)
})

test('선택 목록: 값이나 이름으로, 공백·대소문자 무시', () => {
  const c = { key: 's', title: '상태', editor: 'select', options: [{ value: 'OPEN', label: '진행 중' }, 'CLOSED'] }
  assert.equal(convertText(c, '진행중').value, 'OPEN')
  assert.equal(convertText(c, 'open').value, 'OPEN')
  assert.equal(convertText(c, 'closed').value, 'CLOSED')
  assert.ok(convertText(c, '보류').error)
})

test('체크: Y/N·예/아니오·1/0', () => {
  const c = { key: 'b', title: '사용', editor: 'checkbox' }
  assert.equal(convertText(c, 'Y').value, true)
  assert.equal(convertText(c, '예').value, true)
  assert.equal(convertText(c, '0').value, false)
  assert.equal(convertText(c, '').value, false)
  assert.ok(convertText(c, '아마').error)
})

test('검사: 필수, 형식, 컬럼 validate', () => {
  const req = { key: 'n', title: '품명', required: true }
  assert.ok(checkValue(req, '', {}))
  assert.equal(checkValue(req, '볼펜', {}), undefined)
  const num = { key: 'q', title: '수량', editor: 'number', validate: (v) => (v <= 0 ? '1 이상' : null) }
  assert.equal(checkValue(num, 3, {}), undefined)
  assert.equal(checkValue(num, 0, {}), '1 이상')
  assert.ok(checkValue(num, '세 개', {}))
})

const cols = [
  { key: 'no', title: '#' },
  { key: 'itemName', title: '품명', editable: true },
  { key: 'specDesc', title: '규격', editable: true },
  { key: 'quantity', title: '수량', editable: true, editor: 'number' },
  { key: 'maker1', title: '제조사', pasteAliases: ['제조사(참조용)'], editable: true },
  { key: 'maker2', title: '제조사2', pasteAliases: ['제조사(참조용)'], editable: true, visible: false },
]
const visible = ['no', 'itemName', 'specDesc', 'quantity', 'maker1']

test('머리글 없이: 누른 칸부터 차례로, 넘치는 칸은 버림', () => {
  const p = planPaste([['볼펜', '0.5mm', '3', 'A사', '남는 칸']], cols, visible, 'itemName')
  assert.equal(p.header, false)
  assert.deepEqual(p.keys, ['itemName', 'specDesc', 'quantity', 'maker1', null])
})

test('머리글 줄을 같이 복사하면 이름으로 맞춤 (위 제목 줄·순번 칸은 버림, 같은 이름 두 칸은 차례로)', () => {
  const cells = [
    ['견적요구내역'],
    ['순번', '품명', '규격', '수량', '제조사(참조용)', '제조사(참조용)'],
    ['1', '볼펜', '0.5mm', '3', 'A사', 'B사'],
  ]
  const p = planPaste(cells, cols, visible, 'quantity')
  assert.equal(p.header, true)
  assert.deepEqual(p.keys, [null, 'itemName', 'specDesc', 'quantity', 'maker1', 'maker2'])
  assert.deepEqual(p.rows, [['1', '볼펜', '0.5mm', '3', 'A사', 'B사']])
})

test('데이터 줄이 우연히 이름 하나와 같아도 머리글로 보지 않음', () => {
  assert.equal(findHeader([['품명', '볼펜', '3']], cols), null)
})

test('금액·숫자 옵션: 원·₩ 떼기, 정수, 소수 자릿수, 쉼표 끄기', () => {
  const money = { key: 'p', title: '금액', editor: 'money' }
  assert.deepEqual(convertText(money, '1,200원'), { value: 1200 })
  assert.deepEqual(convertText(money, '₩ 35,000'), { value: 35000 })
  assert.equal(convertText(money, '12.5').error, '소수점 없이 입력해 주세요')
  assert.equal(convertText(money, '많이').error, '금액이 아닙니다')
  assert.equal(formatValue(money, 1234567), '1,234,567')
  const rate = { key: 'r', title: '비율', editor: 'number', decimals: 2 }
  assert.deepEqual(convertText(rate, '3.14'), { value: 3.14 })
  assert.equal(convertText(rate, '3.141').error, '소수 2자리까지 입력할 수 있습니다')
  assert.equal(checkValue(rate, 1.234, {}), '소수 2자리까지 입력할 수 있습니다')
  assert.equal(formatValue({ key: 'y', title: '연도', editor: 'number', comma: false }, 2026), '2026')
  assert.equal(formatValue({ key: 'n', title: '수', editor: 'number' }, 2026), '2,026')
})

test('글자 최대 길이: 넘으면 틀린 칸 (한글도 한 글자)', () => {
  const name = { key: 'n', title: '품명', maxLength: 5 }
  assert.equal(checkValue(name, '가나다라마', {}), undefined)
  assert.equal(checkValue(name, '가나다라마바', {}), '5자까지 입력할 수 있습니다')
  assert.equal(checkValue({ ...name, required: true }, '', {}), '꼭 입력해야 합니다')
})
