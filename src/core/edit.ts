/**
 * 데이터그리드 편집 규칙 (DOM 없음, 시험 가능).
 * - 엑셀 복사 글(탭 구분) 읽기·만들기
 * - 칸 형식(editor)별 글자 → 값 바꾸기와 검사
 * - 붙여넣기 계획: 머리글 줄을 같이 복사했으면 이름으로, 아니면 누른 칸부터 차례로
 */
import type { AnyRow, CombGridColumn, EditorOption } from './types.js'
import { booleanWords, formatNumber, ko } from '../i18n/index.js'
import { imageCellValue, imageText } from './images.js'

/**
 * 엑셀에서 복사한 글(탭 구분)을 행·칸으로 나눈다.
 * 엑셀은 칸 안에 줄바꿈(Alt+Enter)이나 큰따옴표가 있으면 그 칸을 "..."로 감싸고, 안의 "는 ""로 적는다.
 * 줄 단위로 자르면 그런 칸이 두 줄로 쪼개지므로 글자 단위로 읽는다.
 * 칸 끝에 닫는 "가 없으면 감싼 칸이 아니라 "로 시작하는 보통 글자다(뒤 칸까지 삼키지 않게).
 */
export function parseTsv(text: string): string[][] {
  const _rows: string[][] = []
  let _row: string[] = []
  let _cell = ''
  let _position = 0
  const _wrapped = /"([^"]*(?:""[^"]*)*)"(?=[\t\n]|$)/y
  const _source = text.replace(/\r\n?/g, '\n')
  while (_position < _source.length) {
    const _char = _source[_position]
    if (_char === '"' && _cell === '') { // 칸 첫 글자의 "만 감싸기 시작
      _wrapped.lastIndex = _position
      const _match = _wrapped.exec(_source)
      if (_match) { _cell = _match[1].replace(/""/g, '"'); _position = _wrapped.lastIndex; continue }
    }
    if (_char === '\t') { _row.push(_cell); _cell = ''; _position++; continue }
    if (_char === '\n') { _row.push(_cell); _rows.push(_row); _row = []; _cell = ''; _position++; continue }
    _cell += _char; _position++
  }
  if (_cell !== '' || _row.length) { _row.push(_cell); _rows.push(_row) }
  // 끝의 빈 줄만 뺀다. 가운데 빈 줄은 엑셀처럼 빈 행으로 남긴다(빼면 아래 줄이 위로 밀린다)
  while (_rows.length && _rows[_rows.length - 1].every((c) => c.trim() === '')) _rows.pop()
  const _width = widthOf(_rows)
  return _rows.map((r) => (r.every((c) => c.trim() === '') ? Array<string>(_width).fill('') : r))
}

/** 가장 긴 행의 칸 수. 수십만 행도 붙여넣을 수 있어 배열을 인자로 펼치지 않는다 */
const widthOf = (rows: string[][]) => rows.reduce((max, r) => Math.max(max, r.length), 0)

/** 행·칸 → 엑셀에 붙일 수 있는 글 (탭·줄바꿈·"가 있는 칸은 "..."로 감쌈) */
export function toTsv(cells: string[][]): string {
  const _quote = (v: string) => (/[\t\n\r"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return cells.map((r) => r.map(_quote).join('\t')).join('\r\n')
}

// 옵션 값은 숫자일 수도 있다(JS에서 { value: 1 }). 비교는 글자로, 돌려주는 값은 원래 값 그대로
const optionOf = (o: EditorOption) => (typeof o === 'object' && o !== null ? { value: o.value, label: String(o.label) } : { value: o, label: String(o) })
const normalizeName = (s: unknown) => String(s ?? '').replace(/\s+/g, '').toLowerCase()

/** 선택 목록 칸에 보일 글자 (값 → 이름) */
export function optionLabel(column: CombGridColumn<AnyRow>, value: unknown): string {
  if (value === null || value === undefined) return ''
  const _option = (column.options ?? []).map(optionOf).find((x) => String(x.value) === String(value))
  return _option ? _option.label : String(value)
}

// 늘 알아듣는 낱말 + 등록된 언어 파일들의 yes/no (예·네·是 …)
const TRUE_WORDS = ['y', 'yes', 'true', '1', 'o', 'v', '✓', '✔']
const FALSE_WORDS = ['', 'n', 'no', 'false', '0', 'x']

/** 편집 문구 (기본 한국어, 그리드 texts로 바꿈) */
export interface EditTexts {
  required: string
  notNumber: string
  notMoney: string
  /** {n} = 자릿수 */
  tooManyDecimals: string
  notInteger: string
  /** {n} = 최대 글자 수 */
  tooLong: string
  notDate: string
  notOption: string
  notBool: string
}

/** 편집 문구 기본값 (한국어, 언어 파일 i18n/ko.ts에서) */
export const DEFAULT_EDIT_TEXTS: EditTexts = {
  required: ko.texts.required,
  notNumber: ko.texts.notNumber,
  notMoney: ko.texts.notMoney,
  tooManyDecimals: ko.texts.tooManyDecimals,
  notInteger: ko.texts.notInteger,
  tooLong: ko.texts.tooLong,
  notDate: ko.texts.notDate,
  notOption: ko.texts.notOption,
  notBool: ko.texts.notBool,
}

/**
 * 글자 → 칸 형식의 값. 바꿀 수 없으면 글자를 그대로 두고 error를 돌려준다(붙인 내용을 보고 고칠 수 있게).
 * - number: 쉼표·공백 빼고 숫자, 빈 칸은 null
 * - date: 2026-12-17 · 2026.12.17 · 2026/12/17 · 20261217 → '2026-12-17', 빈 칸은 null
 * - select: 값이나 이름(공백·대소문자 무시)으로 찾아 값으로
 * - checkbox: Y/N·1/0·예/아니오·O/X → true/false
 * - image: 글자를 주소로 (빈 칸은 null, 여러 개 칸은 빈 배열)
 * - text(기본): 글자 그대로
 */
export function convertText(column: CombGridColumn<AnyRow>, text: string, texts: EditTexts = DEFAULT_EDIT_TEXTS): { value: unknown; error?: string } {
  const _source = text ?? ''
  switch (column.editor ?? 'text') {
    case 'number':
    case 'money': {
      const _money = column.editor === 'money'
      let _cleaned = _source.replace(/[,\s]/g, '')
      if (_money) _cleaned = _cleaned.replace(/^(₩|\\|KRW)/i, '').replace(/(원|KRW)$/i, '')
      if (_cleaned === '') return { value: null }
      const _number = Number(_cleaned)
      if (!(Number.isFinite(_number) && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(_cleaned))) return { value: _source, error: _money ? texts.notMoney : texts.notNumber }
      const _error = findDecimalsError(column, _number, texts)
      return _error ? { value: _source, error: _error } : { value: _number }
    }
    case 'datetime': {
      const _trimmed = _source.trim()
      const _time = /^(.*\d)[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(_trimmed)
      const _day = convertText({ ...column, editor: 'date' }, _time ? _time[1] : _source, texts)
      if (_day.error || _day.value === null) return _day.error ? { value: _source, error: _day.error } : _day
      if (!_time) return /^\d{4}[-./\s]\s*\d{1,2}[-./\s]\s*\d{1,2}\.?$|^\d{8}$/.test(_trimmed) ? _day : { value: _source, error: texts.notDate }
      if (Number(_time[2]) > 23 || Number(_time[3]) > 59 || Number(_time[4] ?? 0) > 59) return { value: _source, error: texts.notDate }
      return { value: `${_day.value} ${_time[2].padStart(2, '0')}:${_time[3]}${_time[4] ? `:${_time[4]}` : ''}` }
    }
    case 'date': {
      const _cleaned = _source.trim().replace(/\.$/, '')
      if (_cleaned === '') return { value: null }
      const _match = _cleaned.match(/^(\d{4})[-./\s]\s*(\d{1,2})[-./\s]\s*(\d{1,2})(?:\D.*)?$/) ?? _cleaned.match(/^(\d{4})(\d{2})(\d{2})$/)
      if (_match) {
        const [_year, _month, _day] = [Number(_match[1]), Number(_match[2]), Number(_match[3])]
        const _date = new Date(Date.UTC(_year, _month - 1, _day))
        if (_date.getUTCFullYear() === _year && _date.getUTCMonth() === _month - 1 && _date.getUTCDate() === _day) {
          return { value: `${_match[1]}-${String(_month).padStart(2, '0')}-${String(_day).padStart(2, '0')}` }
        }
      }
      return { value: _source, error: texts.notDate }
    }
    case 'select': {
      if (_source.trim() === '') return { value: null }
      const _normalized = normalizeName(_source)
      const _option = (column.options ?? []).map(optionOf).find((x) => normalizeName(x.value) === _normalized || normalizeName(x.label) === _normalized)
      return _option ? { value: _option.value } : { value: _source, error: texts.notOption }
    }
    case 'checkbox': {
      const _normalized = normalizeName(_source)
      const _words = booleanWords()
      if (TRUE_WORDS.includes(_normalized) || _words.yes.has(_normalized)) return { value: true }
      if (FALSE_WORDS.includes(_normalized) || _words.no.has(_normalized)) return { value: false }
      return { value: _source, error: texts.notBool }
    }
    case 'image':
      return { value: imageCellValue(column, _source.trim() ? [_source.trim()] : []) }
    default:
      return { value: _source }
  }
}

/** 숫자 형식(number·money)인지 */
export const isNumeric = (c: CombGridColumn<AnyRow>) => c.editor === 'number' || c.editor === 'money'

/** 소수 자릿수. 아주 작은 수는 글자가 "3e-7" 모양이라 지수도 함께 센다 */
export function decimalPlaces(value: number): number {
  if (Number.isInteger(value)) return 0
  const [_digits, _exponent = '0'] = String(value).split('e')
  return Math.max(0, (_digits.split('.')[1] ?? '').length - Number(_exponent))
}

/** 소수 자릿수 제한 (number는 decimals가 있을 때만, money는 기본 0) */
function findDecimalsError(column: CombGridColumn<AnyRow>, value: number, texts: EditTexts): string | undefined {
  const _max = column.decimals ?? (column.editor === 'money' ? 0 : undefined)
  if (_max === undefined) return undefined
  if (decimalPlaces(value) <= _max) return undefined
  return _max === 0 ? texts.notInteger : texts.tooManyDecimals.replace('{n}', String(_max))
}

/**
 * 숫자 형식 컬럼의 값을 숫자로. 글자로 온 숫자('9000')도 읽는다. 숫자가 아니면 null.
 * 0으로 시작하는 코드('007')와 숫자로 바꾸면 값이 달라지는 긴 글자는 그대로 두게 null
 */
export function numberIn(column: CombGridColumn<AnyRow>, value: unknown): number | null {
  if (!isNumeric(column)) return null
  if (typeof value === 'number') return value
  if (typeof value !== 'string') return null
  const _text = value.trim()
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(_text) || _text.replace(/\D/g, '').length > 15) return null
  return Number(_text)
}

/**
 * 화면에 보일 글자 (표·카드 같은 규칙). 체크박스는 따로 그린다.
 * - number·money: 천 단위 쉼표(comma가 false가 아니면)
 * - select: 값 대신 이름
 */
export function formatValue(column: CombGridColumn<AnyRow>, value: unknown): string {
  if (value === null || value === undefined) return ''
  const _number = numberIn(column, value)
  if (_number !== null) {
    if (column.editor === 'number' && column.comma === false) return String(value)
    return formatNumber(_number, { maximumFractionDigits: column.decimals ?? 10, useGrouping: column.comma !== false })
  }
  if (column.editor === 'select') return optionLabel(column, value)
  if (column.editor === 'image') return imageText(value)
  return valueText(value)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Date → 현지 'YYYY-MM-DD' (시각이 0시가 아니면 ' HH:mm:ss'까지). 없는 날짜면 '' */
export function dateText(date: Date): string {
  if (Number.isNaN(date.getTime())) return ''
  const _day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const _hasTime = date.getHours() || date.getMinutes() || date.getSeconds()
  return _hasTime ? `${_day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : _day
}

/** 값 → 글자 (복사·편집창·필터·합계 공통). 빈 값과 없는 날짜는 '', Date는 dateText */
export function valueText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return value instanceof Date ? dateText(value) : String(value)
}

/** 참거짓 칸의 값. 'Y'·'N'·1·0처럼 글자나 숫자로 온 값도 읽는다. 참거짓이 아니면 null */
export function boolOf(column: CombGridColumn<AnyRow>, value: unknown): boolean | null {
  if (typeof value === 'boolean') return value
  if (value === null || value === undefined) return null
  const _value = convertText({ ...column, editor: 'checkbox' }, String(value)).value
  return typeof _value === 'boolean' ? _value : null
}

const BOOL_PAIRS: [string, string][] = [['Y', 'N'], ['1', '0'], ['true', 'false'], ['T', 'F'], ['yes', 'no'], ['O', 'X'], ['on', 'off'], ['예', '아니오']]

/** 참거짓을 sample과 같은 모양으로: 'Y' → 'Y'·'N', 1 → 1·0. sample이 참거짓이거나 모르는 모양이면 true·false */
export function boolLike(sample: unknown, on: boolean): unknown {
  if (typeof sample === 'number') return on ? 1 : 0
  if (typeof sample !== 'string') return on
  const _sample = sample.trim()
  const _pair = BOOL_PAIRS.find((pair) => pair.some((word) => word.toLowerCase() === _sample.toLowerCase()))
  if (!_pair) return on
  const _word = _pair[on ? 0 : 1]
  if (_sample === _sample.toLowerCase()) return _word.toLowerCase()
  return _sample === _sample.toUpperCase() ? _word.toUpperCase() : _word[0].toUpperCase() + _word.slice(1).toLowerCase()
}

/** 사용자 보기 설정의 값 표시 (빈 값 표시·날짜 모양). 화면용 — 복사·엑셀은 원래 값 */
export interface DisplayOptions {
  /** 빈 값 자리에 보일 글자 (표에서만) */
  empty?: string
  /** 날짜 모양 */
  date?: 'dot' | 'slash' | 'short'
}

/** 날짜 칸인지 (편집기가 date이거나 거르기가 date) */
export const isDateColumn = (column: CombGridColumn<any>) => column.editor === 'date' || column.editor === 'datetime' || column.filter === 'date'

/** 화면에 보일 글자: formatValue + 날짜 모양 + 빈 값 표시 */
export function displayText(column: CombGridColumn<AnyRow>, value: unknown, display?: DisplayOptions): string {
  let _text = formatValue(column, value)
  if (display?.date && (typeof value === 'string' || value instanceof Date) && isDateColumn(column)) {
    const _match = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(_text)
    if (_match) {
      const [, _y, _m, _d, _rest] = _match
      _text = display.date === 'dot' ? `${_y}.${_m}.${_d}${_rest}` : display.date === 'slash' ? `${_y}/${_m}/${_d}${_rest}` : `${_y.slice(2)}.${_m}.${_d}${_rest}`
    }
  }
  return _text === '' && display?.empty ? display.empty : _text
}

/** 칸 정렬: 지정이 없으면 숫자·금액은 오른쪽 */
export const alignOf = (c: CombGridColumn<any>) => c.align ?? (c.editor === 'number' || c.editor === 'money' ? 'right' : undefined)

/** 값이 비었는지 (필수 검사·빈 줄 판단). 빈 배열도 빈 값 */
export const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && !v.length)

/** 값 검사: 형식 → 필수 → 컬럼 validate 순서. 문제가 없으면 undefined */
export function checkValue<R>(column: CombGridColumn<R>, value: unknown, row: R, texts: EditTexts = DEFAULT_EDIT_TEXTS): string | undefined {
  const _edit = column.editor ?? 'text'
  // 형식 검사: 이미 바뀐 값(숫자·참거짓·Date)은 통과, 글자로 남은 값은 다시 바꿔 보고 안 되면 그 오류
  if (!isBlank(value) && !column.setValue && _edit !== 'text' && _edit !== 'image') {
    const _numeric = _edit === 'number' || _edit === 'money'
    const _typed = (_numeric && typeof value === 'number') || (_edit === 'checkbox' && typeof value === 'boolean') || ((_edit === 'date' || _edit === 'datetime') && value instanceof Date && !Number.isNaN(value.getTime()))
    const _error = _typed
      ? _numeric ? findDecimalsError(column as CombGridColumn<AnyRow>, value as number, texts) : undefined
      : convertText(column as CombGridColumn<AnyRow>, String(value), texts).error
    if (_error) return _error
  }
  if (column.maxLength !== undefined && _edit === 'text' && !column.setValue && typeof value === 'string' && [...value].length > column.maxLength) {
    return texts.tooLong.replace('{n}', String(column.maxLength))
  }
  if (column.required && (isBlank(value) || value === false)) return texts.required
  return column.validate?.(value, row) || undefined
}

/** 붙여넣기 계획: 어느 글자 칸이 어느 컬럼으로 가는지 */
export interface PastePlan {
  /** 머리글 줄로 컬럼을 맞췄는지 */
  header: boolean
  /** 붙일 행들 (머리글 줄과 그 위 줄은 뺌) */
  rows: string[][]
  /** 글자 칸 순서대로 컬럼 키 (null = 버림) */
  keys: (string | null)[]
}

const namesOf = (c: CombGridColumn<AnyRow>) => [c.title, c.label, ...(c.pasteAliases ?? [])].filter((x): x is string => !!x).map(normalizeName)

/**
 * 머리글 줄 찾기: 앞 5줄 안에서 컬럼 이름(title·label·pasteAliases)과 2개 이상, 그리고 글이 있는 칸의 절반 이상이 맞는 줄.
 * 이름이 같은 칸이 여러 개면(예: 제조사 두 칸) 앞에서부터 아직 안 쓴 컬럼에 차례로 붙인다.
 */
export function findHeader(cells: string[][], columns: CombGridColumn<AnyRow>[]): { index: number; keys: (string | null)[] } | null {
  const _data = columns.filter((c) => (c.type ?? 'data') === 'data')
  for (let i = 0; i < Math.min(5, cells.length); i++) {
    const _used = new Set<string>()
    let _hit = 0
    const _keys = cells[i].map((header) => {
      const _normalized = normalizeName(header)
      if (!_normalized) return null
      const _column = _data.find((col) => !_used.has(col.key) && namesOf(col).includes(_normalized))
      if (!_column) return null
      _used.add(_column.key)
      _hit++
      return _column.key
    })
    const _filled = cells[i].filter((h) => h.trim() !== '').length
    if (_hit >= 2 && _hit * 2 >= _filled) return { index: i, keys: _keys }
  }
  return null
}

/**
 * 붙여넣기 계획 세우기.
 * @param visibleKeys 화면에 보이는 데이터 컬럼 키 (화면 순서, 선택 칸 제외)
 * @param startKey 붙이기 시작한 칸의 컬럼 키 (머리글로 맞추면 쓰지 않음)
 */
export function planPaste(cells: string[][], columns: CombGridColumn<AnyRow>[], visibleKeys: string[], startKey: string): PastePlan {
  const _head = findHeader(cells, columns)
  if (_head) return { header: true, rows: cells.slice(_head.index + 1), keys: _head.keys }
  const _start = Math.max(0, visibleKeys.indexOf(startKey))
  const _width = widthOf(cells)
  const _keys = Array.from({ length: _width }, (_, i) => visibleKeys[_start + i] ?? null)
  return { header: false, rows: cells, keys: _keys }
}
