import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { FROM, unpack } from '../src/birth/impact.js'
import { TARGET, THEIA, approach } from '../src/birth/model.js'
import { BODY } from '../src/bodies.js'
import { sizeAt } from '../src/past/history.js'
import { IMPACT } from '../src/past/clock.js'
import { STORY } from '../src/past/text.js'

const head = JSON.parse(readFileSync(new URL('../public/moon/impact.json', import.meta.url)))
const bytes = inflateSync(readFileSync(new URL('../public/moon/impact.bin', import.meta.url)))
const data = unpack(head, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
const { count: n, disk, t, step, start, orbit, path, width, rows } = data
const at = (f, i) => { const k = (f * width * rows + i) * 4; return [path[k] * step, path[k + 1] * step, path[k + 2] * step] }
const mean = (f, which) => { const s = [0, 0, 0]; let c = 0; for (let i = 0; i < n; i++) if (which(i)) { c++; at(f, i).forEach((x, d) => s[d] += x) } return s.map(x => x / c) }
const theia = i => start[4 * i + 3] === 1

test('충돌 자료: 길이가 맞고 시각이 늘어나며, 입자가 한 프레임에 튀지 않는다', () => {
  assert.equal(bytes.length, 8 * t.length * n + 8 * n + 24 * disk)
  assert.ok(t.every((x, k) => !k || x > t[k - 1]) && t[0] < FROM && t.at(-1) > 8)
  let far = 0
  for (let f = 1; f < t.length; f++) for (let i = 0; i < n; i++) {
    const a = at(f - 1, i), b = at(f, i), v = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / (t[f] - t[f - 1])
    if (Math.abs(b[0]) < 60 && Math.abs(b[1]) < 60 && Math.abs(b[2]) < 60) far = Math.max(far, v)
  }
  assert.ok(far < 20, `${far} 지구 반지름/시간`) // 닿는 빠르기는 약 5.5 다
})

test('충돌 자료: 입자로 바뀌는 때에 두 천체의 자리와 크기가 원래 모습과 맞는다', () => {
  const f = t.findIndex(x => Math.abs(x - FROM) < 1e-6), size = i => Math.hypot(...start.subarray(4 * i, 4 * i + 3)) / 16384
  assert.ok(f >= 0)
  // 맨 겉의 입자가 가운데에서 떨어진 평균 거리. 테이아는 이때 이미 지구의 조석력으로 조금 길쭉해서 가장 먼 입자로는 재지 못한다
  const skin = (c, which) => { const d = [...Array(n).keys()].filter(i => which(i) && size(i) > .94).map(i => { const p = at(f, i); return Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) / size(i) }); return d.reduce((a, b) => a + b) / d.length }
  const [x, y] = approach(FROM, TARGET + THEIA), c = mean(f, theia), R = skin([0, 0, 0], i => !theia(i)), r = skin(c, theia)
  assert.ok(Math.hypot(c[0] - x, c[1] - y) < .06, `${c} / ${x}, ${y}`)
  assert.ok(Math.abs(R - TARGET) < .02 && Math.abs(r - THEIA) < .02, `지구 ${R} / ${TARGET}, 테이아 ${r} / ${THEIA}`)
  assert.ok(Math.abs(sizeAt('earth', IMPACT) - TARGET) < .02 && Math.abs(BODY.theia.radiusKm[0] / BODY.earth.radiusKm[0] - THEIA) < .02)
})

test('충돌 자료: 원반의 궤도는 지구에 닿지 않고, 계산이 끝난 자리에서 이어진다', () => {
  const last = t.length - 1
  let off = 0
  for (let i = 0; i < disk; i++) {
    const [a, e, inc, node, peri, M] = orbit.slice(6 * i, 6 * i + 6)
    assert.ok(a > 0 && e >= 0 && e < 1 && a * (1 - e) > .9, `${i}: ${a}, ${e}`)
    let E = M; for (let k = 0; k < 60; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
    const p = a * (Math.cos(E) - e), q = a * Math.sqrt(1 - e * e) * Math.sin(E), u = p * Math.cos(peri) - q * Math.sin(peri), v = p * Math.sin(peri) + q * Math.cos(peri)
    const here = [u * Math.cos(node) - v * Math.cos(inc) * Math.sin(node), u * Math.sin(node) + v * Math.cos(inc) * Math.cos(node), v * Math.sin(inc)], there = at(last, i)
    if (Math.max(...here.map(Math.abs)) < 60) off = Math.max(off, Math.hypot(...here.map((x, d) => x - there[d])))
  }
  assert.ok(disk > 100 && off < .05, `${disk}, ${off}`)
})

test('충돌의 설명: 글에 적은 수가 자료와 같다', () => {
  const { particles, disk: mass, theia: share } = head.made, said = STORY.moon.map(x => x[1]).join(' ')
  assert.ok(Math.abs(particles - 6e4) < 1500, `${particles}`)
  for (const word of [`약 ${Math.round(mass * 10) / 10}배`, `약 ${Math.round(share * 100)}%`]) assert.ok(said.includes(word), `${word}: ${said}`)
})
