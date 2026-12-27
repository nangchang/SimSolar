import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ageOf, birthAt } from '../src/live/clouds.js'
import { randomPatches } from '../src/live/fluid.js'
import { elapsedText } from '../src/live/ui.js'

const head = JSON.parse(readFileSync(new URL('../public/live/jupiter.json', import.meta.url)))

test('구름의 세대: 하루에 하나씩 태어나고, 그때 그 자리는 보이지 않으며, 하루 뒤의 그림을 쓴다', () => {
  for (let day = 0; day < 60; day++) {
    const { slot, frame } = birthAt(day * 24)
    assert.equal(ageOf(slot, day * 24), 0)
    assert.equal(frame, day * 4 % 96)
    assert.equal(birthAt(day * 24 + 1), null)
  }
  for (let h = 0; h < 200; h += .5) { // 어느 때나 셋의 나이가 고르게 벌어져 밝기의 합이 일정하다
    const sum = [0, 1, 2].reduce((s, k) => s + Math.sin(Math.PI * ageOf(k, h)) ** 2, 0)
    assert.ok(Math.abs(sum - 1.5) < 1e-9)
  }
})
test('새로 생기는 작은 소용돌이: 수와 자리와 크기가 자료의 범위 안이다', () => {
  let seed = 1
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, { forcing } = head, all = Array.from({ length: 50 }, () => randomPatches(forcing, random)).flat()
  assert.equal(all.length, 50 * (Math.round(forcing.count) + forcing.regions.reduce((s, g) => s + g.count, 0)))
  assert.ok(all.length / 50 < 512) // fluid.js 의 MAX_PATCHES
  for (const p of all) assert.ok(Math.abs(p.lon) <= 180 && Math.abs(p.lat) < 90 && p.radiusKm >= 220 && p.radiusKm <= 900 && Number.isFinite(p.amp))
  assert.ok(Math.abs(all.reduce((s, p) => s + p.amp, 0) / all.length) < .1) // 도는 방향은 반반
})
test('출발 자료의 크기가 머리 자료와 맞는다', () => {
  assert.equal(readFileSync(new URL('../public/live/jupiter.bin', import.meta.url)).length, head.ny * 32 + head.nx * head.ny * 2)
})
test('흐른 시간', () => { assert.deepEqual([0, 5.9, 24, 77].map(elapsedText), ['0시간', '5시간', '1일 0시간', '3일 5시간']) })
