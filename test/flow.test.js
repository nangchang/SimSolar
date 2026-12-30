import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshStandardMaterial, ShaderLib, Texture } from 'three'
import { flowWeight, frameAt, framesToLoad, lonShift } from '../src/flow.js'
import { patchJupiter, stormAt } from '../src/jupiter.js'
import { upload } from '../src/upload.js'

const H = 3600000
const m = { epochMs: Date.UTC(2025, 0, 1), frameHours: 5, frames: 24, lon0Deg: 40, driftDegPerDay: -3.7 }
const at = x => frameAt(m.epochMs + x * 5 * H, m)
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`)

test('목성 잔구름은 흐름 지도와 같은 주기로 이어지고 되감아도 같다', () => {
  const material = new MeshStandardMaterial(), update = patchJupiter(material)
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} }
  material.onBeforeCompile(shader)
  const at = (hours, rate = 1) => {
    update(hours, rate)
    return shader.uniforms.uJpClock.value.toArray()
  }
  const start = at(-3.5)
  assert.notDeepEqual(at(2.5), start)
  assert.deepEqual(at(24 * 24 - 3.5), start)
  assert.deepEqual(at(-3.5, -1), start)
  assert.deepEqual(at(2.5, Infinity), at(7.25, -129600))
})
test('목성 번개는 짧고 고위도에서 나타나며 역재생과 고배속을 따른다', () => {
  const flash = stormAt(2.5, 1)
  assert.equal(flash.w, 1)
  near(Math.hypot(flash.x, flash.y, flash.z), 1)
  assert.ok(flash.y > 0.5)
  assert.equal(stormAt(2.5 + 1 / 3600, 1).w, 0)
  assert.deepEqual(stormAt(2.5, -1), flash)
  assert.equal(stormAt(2.5, 21600).w, 0)
  assert.equal(stormAt(2.5, Infinity).w, 0)
})

test('프레임 번호: 시작, 중간, 끝에서 처음으로, 기준 시각 이전', () => {
  assert.deepEqual(at(0), { i: 0, j: 1, f: 0 })
  assert.deepEqual(at(7.5), { i: 7, j: 8, f: 0.5 })
  assert.deepEqual(at(23.25), { i: 23, j: 0, f: 0.25 })
  assert.deepEqual(at(24), { i: 0, j: 1, f: 0 })
  assert.deepEqual(at(-0.25), { i: 23, j: 0, f: 0.75 })
  assert.deepEqual(at(-24), { i: 0, j: 1, f: 0 })
  assert.deepEqual(at(-24.5), { i: 23, j: 0, f: 0.5 })
  for (const ms of [Date.UTC(1900, 0, 1), Date.UTC(2100, 0, 1)]) {
    const { i, j, f } = frameAt(ms, m)
    assert.ok(i >= 0 && i < 24 && j === (i + 1) % 24 && f >= 0 && f < 1)
  }
})
test('경도 이동: lon0 + drift × 일, 0~1로 접는다', () => {
  near(lonShift(m.epochMs, m), 40 / 360)
  near(lonShift(m.epochMs + 2 * 24 * H, m), (40 - 7.4) / 360)
  near(lonShift(m.epochMs - 24 * H, m), 43.7 / 360)
  near(lonShift(m.epochMs + 20 * 24 * H, m), (40 - 74 + 360) / 360)
  for (const d of [-40000, 40000]) { const s = lonShift(m.epochMs + d * 24 * H, m); assert.ok(s >= 0 && s < 1) }
})
test('흐름의 몫: 속도의 크기만 보고 1에서 0으로 줄어든다', () => {
  const w = perSec => flowWeight(perSec * 5 * 3600, m)
  assert.equal(w(0), 1); assert.equal(w(3), 1); assert.equal(w(6), 0); assert.equal(w(1000), 0)
  near(w(4.5), 0.5)
  assert.equal(w(-4), w(4))
  for (let k = 30; k < 60; k++) assert.ok(w((k + 1) / 10) < w(k / 10))
})
test('받을 순서: 지금 두 장 먼저, 다음은 시간이 흐르는 쪽', () => {
  assert.deepEqual(framesToLoad(5, 3600, 24), [5, 6, 7, 8, 9])
  assert.deepEqual(framesToLoad(5, 0, 24), [5, 6, 7, 8, 9])
  assert.deepEqual(framesToLoad(5, -3600, 24), [5, 6, 4, 3, 2])
  assert.deepEqual(framesToLoad(22, 1, 24), [22, 23, 0, 1, 2])
  assert.deepEqual(framesToLoad(1, -1, 24), [1, 2, 0, 23, 22])
  assert.deepEqual(framesToLoad(0, 1, 3), [0, 1, 2]) // 프레임이 적으면 겹치지 않는다
})
test('띠로 올리기: 두 장이 함께 올라가도 화면 한 번에 한 띠, 모든 행을 한 번씩, 밉맵은 마지막 띠에서만', async t => {
  let frame = 0, due = [] // 같은 화면에 부른 것은 같은 번호를 받는다
  globalThis.requestAnimationFrame = f => { if (due.push(f) === 1) setImmediate(() => { const now = due; due = []; frame++; now.forEach(g => g(frame)) }) }
  t.after(() => { delete globalThis.requestAnimationFrame })
  const log = [], strips = [], renderer = { copyTextureToTexture: ({ image: { y, width, height, closed } }, tex, _, at) => log.push({ tex, frame, y0: y, y1: y + height, at: at.y, px: width * height, mip: tex.mipmapsAutoUpdate, closed }) }
  const image = (width, height, rows = Math.min(height, 2 ** 20 / width)) => ({
    width, height, rows, closed: 0, close() { this.closed++ },
    read: async y => strips[strips.push({ y, width, height: Math.min(rows, height - y), closed: 0, close() { this.closed++ } }) - 1],
  })
  const a = new Texture(), b = new Texture(), big = image(8192, 4096), odd = image(4096, 700)
  await Promise.all([upload(renderer, a, big), upload(renderer, b, odd)])
  assert.equal(new Set(log.map(l => l.frame)).size, log.length)
  for (const [tex, img] of [[a, big], [b, odd]]) {
    const mine = log.filter(l => l.tex === tex)
    let y = 0
    for (const l of mine) { assert.equal(l.y0, y); assert.equal(l.at, y); assert.ok(l.px <= 2 ** 20 && !l.closed); y = l.y1 }
    assert.equal(y, img.height)
    assert.deepEqual(mine.map(l => l.mip), mine.map((_, i) => i === mine.length - 1))
    assert.equal(img.closed, 1)
  }
  assert.ok(strips.every(s => s.closed === 1))
  const version = a.version
  await upload(renderer, a, image(8192, 4096)) // 재사용할 때 자리를 다시 잡으면 그림이 지워진다
  assert.equal(a.version, version)
  const left = image(8192, 4096), before = log.length
  await upload(renderer, new Texture(), left, () => log.length === before + 3) // 떠난 천체의 지도는 그만 올린다
  assert.equal(log.length, before + 3)
  assert.equal(left.closed, 1)
  const torn = { ...image(8192, 4096), read: async () => null } // 워커가 띠를 자르지 못했다
  await assert.rejects(upload(renderer, new Texture(), torn))
  assert.equal(torn.closed, 1)
})
