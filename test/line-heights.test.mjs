// 가상 스크롤의 줄 높이: 자리 ↔ 줄 계산을 하나씩 더한 값과 견준다
import test from 'node:test'
import assert from 'node:assert/strict'
import { LineHeights } from '../dist/core/lineHeights.js'

test('안 잰 줄은 짐작한 높이로 센다', () => {
  const h = new LineHeights()
  h.reset(1000, 30)
  assert.equal(h.offsetOf(0), 0)
  assert.equal(h.offsetOf(1000), 30000)
  assert.equal(h.lineAt(0), 0)
  assert.equal(h.lineAt(29.9), 0)
  assert.equal(h.lineAt(30), 1)
  assert.equal(h.lineAt(-5), 0)
  assert.equal(h.lineAt(9e9), 999)
})

test('높이가 제각각이어도 하나씩 더한 것과 같다', () => {
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const count of [1, 2, 7, 64, 1000, 1025]) {
    const h = new LineHeights()
    h.reset(count, 33)
    const plain = new Array(count).fill(33)
    for (let n = 0; n < count; n++) {
      const line = Math.floor(random() * count)
      plain[line] = 20 + Math.floor(random() * 200)
      h.set(line, plain[line])
    }
    let top = 0
    for (let i = 0; i < count; i++) {
      assert.equal(h.offsetOf(i), top)
      assert.equal(h.heightOf(i), plain[i])
      assert.equal(h.lineAt(top), i)
      assert.equal(h.lineAt(top + plain[i] - 0.5), i)
      top += plain[i]
    }
    assert.equal(h.offsetOf(count), top)
  }
})

test('다시 시작하면 잰 것을 버린다', () => {
  const h = new LineHeights()
  h.reset(10, 30)
  h.set(3, 90)
  assert.ok(h.isMeasured(3))
  h.reset(5)
  assert.ok(!h.isMeasured(3))
  assert.equal(h.offsetOf(5), 150)
})
