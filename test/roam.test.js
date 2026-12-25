import test from 'node:test'
import assert from 'node:assert/strict'
import { anchorOf, stride } from '../src/roam.js'

test('함께 갈 천체: 가까우면 행성, 멀면 태양이고, 경계에서 이리저리 바뀌지 않는다', () => {
  const pick = (sun, earth, moon, now) => anchorOf([{ id: 'sun', gap: sun }, { id: 'earth', gap: earth }, { id: 'moon', gap: moon }], now)
  assert.equal(pick(1.5e8, 1e6, 1.2e6, 'sun'), 'earth')
  assert.equal(pick(1.5e8, 3e5, 1e5, 'earth'), 'moon')
  assert.equal(pick(1e9, 9e8, 9e8, 'earth'), 'sun') // 지구를 떠나 멀리 왔다
  for (const now of ['earth', 'moon']) for (const gap of [0.9e5, 1e5, 1.1e5]) assert.equal(pick(1.5e8, 1e5, gap, now), now)
})
test('한 걸음은 표면까지의 거리를 넘지 않고, 잘게 나누어도 다가간 거리가 같다', () => {
  assert.equal(stride(5, 1, 0), 0)
  assert.ok(stride(5, 10, 0.25) < 5)
  let gap = 5
  for (let k = 0; k < 60; k++) gap -= stride(gap, 2, 1 / 60)
  assert.ok(Math.abs(5 - gap - stride(5, 2, 1)) < 1e-9)
})
