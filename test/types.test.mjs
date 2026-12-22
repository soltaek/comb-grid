// 컬럼 타입 등록 시험 (DOM 없음). 실행: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defineColumnType, expandColumns } from '../dist/core/columnTypes.js'

defineColumnType('money2', { editor: 'money', align: 'right', width: 110, cellClassName: 'money' })
defineColumnType('rowActions', { type: 'money2', width: 90 })
defineColumnType('btn2', { type: 'button', buttons: [{ name: 'remove', text: '삭제' }] })
defineColumnType('button', { type: 'button', hideable: false, card: 'actions' })

test('타입 기본값 위에 컬럼 값을 덮고, type은 바탕 종류가 된다', () => {
  const [c] = expandColumns([{ key: 'price', title: '가격', type: 'money2', width: 130 }])
  assert.equal(c.editor, 'money')
  assert.equal(c.align, 'right')
  assert.equal(c.width, 130)
  assert.equal(c.type, 'data')
  assert.equal(c.cellClassName, 'money cg-type-money2')
})

test('타입이 없거나 바탕 종류면 같은 객체 그대로', () => {
  const a = { key: 'a', title: 'A' }
  const b = { key: 'b', title: 'B', type: 'check' }
  const [x, y] = expandColumns([a, b])
  assert.equal(x, a)
  assert.equal(y, b)
})

test('타입이 다른 등록 타입을 바탕으로 하면 이어서 펼친다', () => {
  const [c] = expandColumns([{ key: 'x', title: 'X', type: 'rowActions' }])
  assert.equal(c.editor, 'money')
  assert.equal(c.width, 90)
  assert.equal(c.type, 'data')
  assert.equal(c.cellClassName, 'money cg-type-rowActions')
})

test('button 바탕 타입은 type이 button으로 남는다', () => {
  const [c] = expandColumns([{ key: 'act', title: '', type: 'btn2' }])
  assert.equal(c.type, 'button')
  assert.equal(c.hideable, false)
  assert.equal(c.card, 'actions')
  assert.equal(c.buttons[0].name, 'remove')
})

test('그리드 타입(columnTypes)이 등록 타입보다 먼저', () => {
  const [c] = expandColumns([{ key: 'p', title: 'P', type: 'money2' }], { money2: { width: 77 } })
  assert.equal(c.width, 77)
  assert.equal(c.editor, undefined)
})

test('모르는 타입은 data로', () => {
  const [c] = expandColumns([{ key: 'q', title: 'Q', type: 'nope' }])
  assert.equal(c.type, 'data')
})

test('바탕 종류 이름은 등록할 수 없다', () => {
  assert.throws(() => defineColumnType('data', {}))
})
