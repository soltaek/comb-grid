import test from 'node:test'
import assert from 'node:assert/strict'
import { convertText, displayText } from '../dist/core/edit.js'
import { filterRows, filterKindOf } from '../dist/core/filter.js'
import { exportCellOf, exportKindOf } from '../dist/core/export.js'
import { parseDay, parseDays } from '../dist/view/Calendar.js'

const at = { key: 'at', title: 'At', editor: 'datetime' }

test('datetime: text is read as a date with an optional time', () => {
  for (const [text, value] of [['2026-12-28 09:30', '2026-12-28 09:30'], ['2026.12.28 9:05', '2026-12-28 09:05'], ['20261228 18:20:07', '2026-12-28 18:20:07'], ['2026-12-28T18:20:07.123', '2026-12-28 18:20:07'], ['2026/1/2', '2026-01-02'], ['20261228', '2026-12-28'], ['2026 1 2 9:30', '2026-01-02 09:30'], ['', null], ['  ', null]]) {
    assert.deepEqual(convertText(at, text), { value }, text)
  }
  for (const text of ['2026-12-28 25:00', '2026-12-28 12:60', '2026-02-30 10:00', '2026-12-28 morning', '9:30', 'x']) {
    const { value, error } = convertText(at, text)
    assert.equal(value, text)
    assert.ok(error, text)
  }
})

test('datetime: behaves like a date elsewhere', () => {
  const _rows = [{ at: '2026-11-30 23:59' }, { at: '2026-12-01 00:00' }, { at: '2026-12-31 23:59:59' }, { at: null }]
  assert.equal(filterKindOf({ ...at, filter: true }), 'date')
  assert.equal(filterRows(_rows, [{ ...at, filter: true }], { at: { text: '2026-12-01~2026-12-31' } }).length, 2)
  assert.equal(exportKindOf(at), 'date')
  assert.equal(exportCellOf(at, _rows[2]).date, true)
  assert.equal(displayText(at, '2026-12-28 09:30', { date: 'dot' }), '2026.12.28 09:30')
})

test('calendar: reads what is in the input', () => {
  assert.deepEqual(parseDay('2026.2.28'), { day: { y: 2026, m: 2, d: 28 }, time: '' })
  assert.deepEqual(parseDay('2026-02-28 9:05'), { day: { y: 2026, m: 2, d: 28 }, time: '09:05' })
  assert.deepEqual(parseDay('20260228 18:00:01').time, '18:00:01')
  for (const text of ['', '2026-02', '2026-02-29', '2026-13-01', 'x']) assert.equal(parseDay(text), null, text)
})

test('calendar: reads a filter as first and last day', () => {
  const _text = (text) => { const _days = parseDays(text); return _days && [_days.from, _days.to].map((x) => x && `${x.y}-${x.m}-${x.d}`) }
  assert.deepEqual(_text('2026-02'), ['2026-2-1', '2026-2-28'])
  assert.deepEqual(_text('2024'), ['2024-1-1', '2024-12-31'])
  assert.deepEqual(_text('2025-01~03'), ['2025-1-1', '2025-3-31'])
  assert.deepEqual(_text('2025-01-05~20'), ['2025-1-5', '2025-1-20'])
  assert.deepEqual(_text('~2025-03'), [null, '2025-3-31'])
  assert.deepEqual(_text('>=2025-03-02'), ['2025-3-2', null])
  assert.equal(_text('abc'), null)
})
