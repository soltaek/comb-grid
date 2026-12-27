/**
 * 결과 내 검색. DOM 없음.
 * - 띄어 쓴 낱말은 모두 들어 있어야 한다. 낱말마다 다른 컬럼에서 찾아도 된다
 * - 숫자는 쉼표를 빼고, 날짜는 구분 기호(- . /)를 가리지 않고 찾는다 (화면에 보이는 대로 적어도 맞게)
 */
import { filterTextOf } from './filter.js'
import { isNumeric } from './edit.js'
import type { AnyRow, CombGridColumn } from './types.js'

const NUMBER_WORD = /^[-+]?\d[\d,]*(\.\d*)?$/
const DATE_WORD = /^\d{1,4}([-./]\d{1,2}){1,2}[-./]?$/

/** 찾을 낱말 (소문자) */
export function searchWords(text: string): string[] {
  return text.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

/** 찾는 컬럼인지: 체크·단추 칸과 searchable: false는 뺀다 */
export function isSearchable(column: CombGridColumn<any>): boolean {
  return column.searchable !== false && column.type !== 'check' && column.type !== 'radio' && column.type !== 'button' && column.editor !== 'image'
}

/** 행 찾기. columns = 지금 보이는 컬럼, keep = 늘 남길 행 */
export function searchRows<R>(rows: R[], columns: CombGridColumn<R>[], text: string, keep?: (row: R) => boolean): R[] {
  const _words = searchWords(text).map((word) => ({
    word,
    number: NUMBER_WORD.test(word) ? word.replace(/[,+]/g, '') : '',
    date: DATE_WORD.test(word) ? word.replace(/[./]/g, '-') : '',
  }))
  if (!_words.length) return rows
  const _columns = columns.filter(isSearchable)
  const _isNumber = _columns.map((c) => isNumeric(c as CombGridColumn<AnyRow>))
  const _test = (row: R) => {
    const _texts: string[] = []
    return _words.every(({ word, number, date }) => _columns.some((column, i) => {
      const _text = (_texts[i] ??= filterTextOf(column, row).toLowerCase())
      return _text !== '' && (_text.includes(word) || (number !== '' && _isNumber[i] && _text.includes(number)) || (date !== '' && _text.includes(date)))
    }))
  }
  return rows.filter((row) => (keep?.(row) ?? false) || _test(row))
}

/** 화면 글자에서 찾은 자리를 표시할 식 (낱말이 없으면 null). 긴 낱말부터 견준다 */
export function searchPattern(text: string): RegExp | null {
  const _parts = searchWords(text).sort((a, b) => b.length - a.length).map((word) => {
    if (NUMBER_WORD.test(word)) return [...word.replace(/[,+]/g, '')].map((c) => (c === '.' ? '\\.' : c)).join(',?')
    if (DATE_WORD.test(word)) return word.replace(/[-./]/g, '[-./]')
    return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  })
  return _parts.length ? new RegExp(_parts.join('|'), 'gi') : null
}
