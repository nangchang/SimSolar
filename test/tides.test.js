import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { alignment, lattice, levelAt, LEVELS, readTides, spread, wave } from '../src/tides.js'
import { boostRate, createState } from '../src/state.js'
import { nextEclipse } from '../src/eclipses.js'

const file = name => readFileSync(new URL(`../public/tides/${name}`, import.meta.url)), raw = file('earth.bin')
const head = JSON.parse(file('earth.json')), tides = readTides(head, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), HOUR = 3600000
const start = Date.UTC(2026, 0, 1), hours = (days, from = start) => Array.from({ length: days * 24 }, (_, i) => from + i * HOUR)
// 그 자리의 수위에서 분조 하나의 진폭과 지각을 되찾는다. 한 해를 다 보면 다른 분조는 서로 지워진다
function harmonic(lat, lon, name) {
  let re = 0, im = 0, total = 0
  for (const ms of hours(365)) {
    const [c, s] = wave(name, ms), z = tides.at(lon, lat, ms)[0]
    re += z * c; im += z * s; total += (c * c + s * s) / 2
  }
  return [Math.hypot(re, im) / total, (Math.atan2(im, re) * 180 / Math.PI + 360) % 360]
}
const swing = (lat, lon, from, days) => { const z = hours(days, from).map(ms => tides.at(lon, lat, ms)[0]); return Math.max(...z) - Math.min(...z) }

test('조석 자료: 파일의 크기, 바다와 땅', () => {
  assert.equal(raw.length, head.nx * head.ny / 8 + 6 * head.cells * head.constituents.length)
  for (const [lat, lon] of [[0, -150], [37.3, 126.2], [-70, 180.2], [36, 18]]) assert.ok(tides.at(lon, lat, start), `${lat},${lon}`)
  for (const [lat, lon] of [[23, 10], [-25, 135], [50, 100], [-85, 0], [42, 51]]) assert.equal(tides.at(lon, lat, start), null, `${lat},${lon}`)
})
test('조석: 분조의 위상은 준비 도구와 같다', () => { // tools/prepare_tides.py 의 factors(1788000000)
  const want = { M2: [.2357, -.9387], S2: [.766, -.6428], N2: [.9303, .2671], K2: [.3029, -1.2381], K1: [.6842, .8623], O1: [-.7314, -.9041], P1: [.0408, -.9992], Q1: [.9282, -.7006] }
  for (const [k, [re, im]] of Object.entries(want)) { const w = wave(k, 1788000000000); assert.ok(Math.hypot(w[0] - re, w[1] - im) < 2e-3, k) }
})
test('조석: 검조소에서 잰 분조의 진폭(m)과 지각(°)에 가깝다', () => { // 관측은 NOAA 와 TICON-4. reference/README.md 24번
  for (const [name, lat, lon, k, size, lag] of [['보스턴', 42.3, -70.7, 'M2', 1.37, 109], ['샌프란시스코', 37.7, -122.8, 'K1', .37, 225], ['브레스트', 48.3, -4.7, 'M2', 2.05, 109], ['다윈', -12.3, 130.7, 'M2', 1.85, 249], ['나하', 26.2, 127.6, 'M2', .57, 303]]) {
    const [a, g] = harmonic(lat, lon, k)
    assert.ok(Math.abs(a / size - 1) < .25 && Math.abs((g - lag + 540) % 360 - 180) < 20, `${name} ${k}: ${a.toFixed(2)} m ${g.toFixed()}°`)
  }
})
test('조석: 인천 앞바다는 하루 두 번 크게, 지중해 가운데는 거의 움직이지 않으며, 사리가 조금보다 크다', () => {
  const z = hours(28).map(ms => tides.at(126.2, 37.3, ms)[0]), tops = z.filter((x, i) => i && i < z.length - 1 && x > z[i - 1] && x >= z[i + 1]).length
  assert.ok(Math.abs(tops - 28 * 24 / 12.42) <= 2, `${tops}`)
  assert.ok(swing(37.3, 126.2, start, 28) > 6 && swing(35.2, 18.2, start, 28) < .4)
  const full = nextEclipse('lunar', start, 1).ms // 월식은 보름이다
  assert.ok(alignment(full) > .97 && alignment(full + 7.4 * 24 * HOUR) < -.9)
  assert.ok(swing(37.3, 126.2, full + 24 * HOUR, 2) > 1.5 * swing(37.3, 126.2, full + 8.4 * 24 * HOUR, 2))
})
test('조류: 도버 해협은 세고 태평양 한가운데는 약하다', () => {
  const most = (lat, lon) => Math.max(...hours(15).map(ms => { const [, u, v] = tides.at(lon, lat, ms); return Math.hypot(u, v) }))
  assert.ok(most(50.8, 1.3) > .6 && most(50.8, 1.3) < 2.5, `${most(50.8, 1.3)}`)
  assert.ok(most(20, -150) < .08, `${most(20, -150)}`)
})
test('조석의 화살: 모든 바다의 자리를 성긴 것부터 겹치지 않게 늘어놓는다', () => {
  const { order, levels } = lattice(tides, head.nx, head.ny)
  assert.equal(new Set(order).size, order.length)
  assert.equal(levels[0], order.length)
  for (let k = 1; k < levels.length; k++) assert.ok(levels[k - 1] / levels[k] > 3 && levels[k - 1] / levels[k] < 5)
})
test('조석의 색: 범례의 자리는 고르게 커지고, 물가 바깥은 이웃한 바다로 메운다', () => {
  const at = LEVELS.map(([v]) => levelAt(v))
  assert.deepEqual([at[0], at[2], at[4]], [0, .5, 1])
  assert.ok(at.every((x, i) => !i || x > at[i - 1]))
  const f = Float32Array.from([1, NaN, NaN, NaN, NaN, NaN, 3, NaN]), known = spread([f], Uint8Array.from([1, 0, 0, 0, 0, 0, 1, 0]), 8, 1, 1) // 동서로 이어진 한 줄
  assert.deepEqual([...f], [1, 1, 0, 0, 0, 3, 3, 2])
  assert.deepEqual([...known], [1, 1, 0, 0, 0, 1, 1, 1])
})
test('조석을 볼 때의 속도: 너무 빠르면 1시간/초로 낮추고, 떠나면 되돌린다. 볼 만한 속도는 그대로 둔다', () => {
  const s = createState({ view: 'surface', focusId: 'earth', rate: 864000, ocean: '' }), go = p => { s.set(p); return s.rate }
  boostRate(s)
  assert.equal(go({ ocean: 'tides' }), 3600)
  assert.equal(go({ ocean: 'currents' }), 864000)
  assert.equal(go({ ocean: 'tides' }), 3600)
  assert.equal(go({ ocean: '' }), 864000)
  s.set({ rate: 7200 })
  assert.equal(go({ ocean: 'tides' }), 7200)
})
