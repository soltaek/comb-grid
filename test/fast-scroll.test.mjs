// 스크롤바를 멀리 끌 때 미끄러지는 시간: 0.1초에서 0.3초 사이, 멀수록 길게
import test from 'node:test'
import assert from 'node:assert/strict'
import { glideTime } from '../dist/view/FastScroll.js'

test('가까우면 0.1초, 아주 멀면 0.3초', () => {
  for (const near of [1, 50, -50]) assert.equal(glideTime(near), 100)
  for (const far of [50000, -50000, 5000000]) assert.equal(glideTime(far), 300)
})

test('멀수록 길고, 위아래가 같다', () => {
  const times = [100, 500, 2000, 10000, 40000].map(glideTime)
  assert.deepEqual([...times].sort((a, b) => a - b), times)
  assert.equal(new Set(times).size, times.length)
  assert.equal(glideTime(-2000), glideTime(2000))
})
