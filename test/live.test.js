import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ageOf, birthAt } from '../src/live/clouds.js'
import { hexagonField, randomPatches } from '../src/live/fluid.js'
import { elapsedText } from '../src/live/ui.js'

const file = name => readFileSync(new URL(`../public/live/${name}`, import.meta.url)), heads = Object.fromEntries(['jupiter', 'saturn'].map(p => [p, JSON.parse(file(`${p}.json`))]))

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
for (const [planet, head] of Object.entries(heads)) test(`새로 생기는 작은 소용돌이(${planet}): 수와 자리와 크기가 자료의 범위 안이다`, () => {
  let seed = 1
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, { forcing } = head, all = Array.from({ length: 50 }, () => randomPatches(forcing, random)).flat()
  assert.equal(all.length, 50 * (Math.round(forcing.count) + forcing.regions.reduce((s, g) => s + g.count, 0)))
  assert.ok(all.length / 50 < 512) // fluid.js 의 MAX_PATCHES
  for (const p of all) assert.ok(Math.abs(p.lon) <= 180 && Math.abs(p.lat) < 90 && p.radiusKm >= 220 && p.radiusKm <= 900 && Number.isFinite(p.amp))
  assert.ok(Math.abs(all.reduce((s, p) => s + p.amp, 0) / all.length) < .1) // 도는 방향은 반반
})
test('출발 자료의 크기가 머리 자료와 맞는다', () => {
  for (const [planet, { nx, ny, hexagon }] of Object.entries(heads)) assert.equal(file(`${planet}.bin`).length, ny * 32 + nx * ny * 2 + (hexagon ? 4 * (3 * ny + nx) : 0))
})
test('토성의 육각형: 60°마다 되풀이되고, 동서 평균이 0이며, 북위 60° 아래에는 없다', () => {
  const { nx, ny } = heads.saturn, b = file('saturn.bin'), psi = hexagonField(heads.saturn, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), row = lat => { const j = Math.round((lat + 90) / 180 * ny); return Array.from({ length: nx }, (_, i) => psi[2 * (j * nx + i)]) }
  const edge = row(78), size = Math.max(...edge.map(Math.abs)), at = lon => { const x = lon / 360 * nx, i = Math.floor(x); return edge[i % nx] + (x - i) * (edge[(i + 1) % nx] - edge[i % nx]) }
  assert.ok(size > 0 && Math.abs(edge.reduce((a, c) => a + c, 0) / nx) < 1e-3 * size)
  for (let lon = 0; lon < 300; lon += 7) assert.ok(Math.abs(at(lon) - at(lon + 60)) < .02 * size, `${lon}°`)
  assert.ok(Math.abs(at(30) - at(0)) > .5 * size) // 변의 가운데와 모서리
  assert.ok(Math.max(...row(60).map(Math.abs)) < 1e-3 * size)
})
test('흐른 시간', () => { assert.deepEqual([0, 5.9, 24, 77, 24 * 365, 24 * 800].map(elapsedText), ['0시간', '5시간', '1일 0시간', '3일 5시간', '365일 0시간', '2년 69일']) })
