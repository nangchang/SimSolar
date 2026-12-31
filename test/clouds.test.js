import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { DataUtils, RepeatWrapping } from 'three'
import { cloudUniforms, readMoves } from '../src/clouds.js'
import { flowWeight, frameAt } from '../src/flow.js'

const path = name => new URL(`../public/flow/earth/${name}`, import.meta.url), meta = JSON.parse(readFileSync(path('meta.json')))
const raw = readFileSync(path('velocity.bin')), { width, height, full } = meta.velocity
const moves = readMoves(meta.velocity, meta.frames, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
// 위도 띠의 구름이 움직인 빠르기의 평균(m/s, 동쪽이 +)
const drift = (south, north) => {
  let sum = 0, n = 0
  for (let k = 0; k < meta.frames; k++) for (let j = 0; j < height; j++) {
    const lat = (j + .5) / height * 180 - 90
    if (lat < south || lat > north) continue
    for (let i = 0; i < width; i++) sum += DataUtils.fromHalfFloat(moves.image.data[2 * ((k * height + j) * width + i)]) * 40075e3 * Math.cos(lat * Math.PI / 180) / (meta.frameHours * 3600), n++
  }
  return sum / n
}

test('구름 자료: 그림과 움직임이 빠짐없이 있고 너무 크지 않다', () => {
  let total = raw.length
  for (let k = 0; k < meta.frames; k++) total += statSync(path(`frame_${String(k).padStart(3, '0')}.webp`)).size
  assert.ok(!existsSync(path(`frame_${String(meta.frames).padStart(3, '0')}.webp`)))
  assert.equal(raw.length, 2 * width * height * meta.frames)
  assert.ok(total < 45e6, `${total}`)
  assert.equal(meta.epochMs, Date.UTC(2025, 8, 17))
  assert.equal(meta.frames * meta.frameHours, 240) // 열흘. 하루의 정수배라야 낮과 밤에 맞춰 생기는 구름이 이음매에서 어긋나지 않는다
})
test('구름의 움직임: 중위도에서는 동쪽으로, 적도 북쪽에서는 서쪽으로 간다', () => {
  assert.equal(moves.wrapS, RepeatWrapping)
  assert.ok(full.every(x => x > 0 && x < .1), `${full}`)
  assert.ok(drift(-55, -35) > 4 && drift(-55, -35) < 25, `남반구 ${drift(-55, -35)}`)
  assert.ok(drift(35, 55) > 3 && drift(35, 55) < 25, `북반구 ${drift(35, 55)}`)
  assert.ok(drift(5, 18) < 0 && drift(5, 18) > -10, `열대 ${drift(5, 18)}`)
})
test('구름: 자료가 오기 전과 옛 시대에는 멈춘 그림이고, 되풀이의 처음은 자료의 첫 시각이다', () => {
  const u = cloudUniforms()
  assert.deepEqual([u.flowOn.value, ...u.flowMix.value.toArray()], [0, 1, 0, 0])
  assert.deepEqual(frameAt(Date.UTC(2025, 8, 21), meta), { i: 32, j: 33, f: 0 })
  assert.deepEqual(frameAt(Date.UTC(2025, 8, 27), meta), { i: 0, j: 1, f: 0 })
  assert.equal(flowWeight(3600, meta), 1)
  assert.equal(flowWeight(86400, meta), 0)
  assert.throws(() => readMoves(meta.velocity, meta.frames, new ArrayBuffer(8)), /크기/)
})
