import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PROBES } from '../src/bodies.js'
import { time } from '../src/ephemeris.js'
import { probeNodes, probeSpan, probeState, toMs, useProbes } from '../src/probes.js'
import { scaledPositionKm, scaledRadii } from '../src/scale.js'
import { unpackTracks } from '../src/track.js'
import { createTrail } from '../src/trail.js'

const read = name => readFileSync(new URL(`../public/probes/${name}`, import.meta.url)), data = unpackTracks(JSON.parse(read('tracks.json')), new Uint8Array(read('tracks.bin')).buffer)
const REAL = { sizeScale: 1, distPower: 1 }, MODES = [REAL, { sizeScale: 100, distPower: 0.5 }, { sizeScale: 2000, distPower: 0.35 }]
const len = v => Math.hypot(v[0], v[1], v[2]), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const early = createTrail()('juno', PROBES.find(p => p.id === 'juno').events[2].ms, REAL)
useProbes(data)
// 앞의 count 개를 { p, a } 로 옮겨 담고, 지금 위치의 번호 now 를 찾는다
function line(trail, id, ms, o) {
  const t = trail(id, ms, o), v = Array.from({ length: t.count }, (_, k) => ({ p: [...t.points.subarray(3 * k, 3 * k + 3)], a: t.alpha[k] }))
  return { v, now: v.findIndex(({ p }) => p.every(x => x === 0)) }
}
const moments = ({ id, events }) => { const { startMs, endMs } = probeSpan(id); return [startMs, ...events.map(e => e.ms), ...[0.1, 0.3, 0.7].map(k => startMs + (endMs - startMs) * k), endMs] }

test('받기 전과 기간 밖은 null. 어느 때든 지금 위치를 지나고, 숫자가 아닌 값이 없고, 이웃한 꼭짓점은 앞뒤 시각의 위치다', () => {
  assert.equal(early, null)
  const trail = createTrail()
  for (const probe of PROBES) {
    const { id } = probe, { startMs, endMs } = probeSpan(id), times = probeNodes(id)
    for (const ms of [startMs - 2, endMs + 2]) assert.equal(trail(id, ms, REAL), null)
    assert.ok(times.every((t, k) => !k || t > times[k - 1]), id)
    for (const o of MODES) for (const ms of moments(probe)) {
      const { v, now } = line(trail, id, ms, o), next = times.findIndex(t => t > time(ms).tt)
      assert.ok(v.length > 1 && v.every(({ p, a }) => p.every(Number.isFinite) && a >= 0 && a <= 0.8 + 1e-6), `${id} ${ms}`)
      assert.ok(now >= 0 && Math.abs(v[now].a - 0.8) < 1e-6, id)
      // 지금에서 멀어질수록 흐려진다
      for (let k = 1; k < v.length; k++) assert.ok((v[k].a - v[k - 1].a) * (k <= now ? 1 : -1) > -1e-6, id)
      if (ms === startMs || ms === endMs) continue // 첫(끝) 꼭짓점이 지금 위치와 겹쳐 번호를 가릴 수 없다
      for (const [k, t] of [[now - 1, times[next - 1]], [now + 1, times[next]]]) {
        const at = Math.min(endMs, Math.max(startMs, toMs(t))), dt = Math.abs(at - ms)
        if (dt > 36e5) continue
        // 한 시간 안의 꼭짓점: 행성과 함께 옮긴 몫을 빼면 그 시각의 위치와 지금 위치의 차이다. 옮긴 몫은 행성이 그동안 간 거리(초속 50km 이하)를 넘지 않는다
        const e = len(sub(v[k].p, sub(scaledPositionKm(id, at, o), scaledPositionKm(id, ms, o))))
        assert.ok(e < 50 * dt / 1000 + 1, `${id} ${new Date(ms).toISOString()}: ${e}km`)
      }
    }
  }
})

test('시간이 흘러도 이어져 있다: 꼭짓점이 들고 날 때, 따라갈 행성이 바뀔 때 튀지 않는다', t => {
  const trail = createTrail()
  let move = 0, edge = 0
  for (const probe of PROBES) {
    const { id } = probe, { startMs, endMs } = probeSpan(id), times = probeNodes(id), { legs } = data.probes[id]
    const turns = legs.slice(2).map((l, k) => (l.from + legs[k + 1].to) / 2) // 두 행성 구간의 한가운데
    const picks = Array.from({ length: 60 }, (_, k) => times[Math.floor((k + 0.5) / 60 * (times.length - 1))])
    for (const o of MODES) for (const ms of [...picks, ...turns].map(toMs)) {
      if (ms - 1 < startMs || ms + 1 > endMs) continue
      const [a, b] = [ms - 1, ms + 1].map(x => { const { v, now } = line(trail, id, x, o); return v.filter((_, k) => k !== now) }) // 2ms 앞뒤
      const same = (i, j) => { // a[i..] 와 b[j..] 를 맞대어 어긋난 거리와 진하기, 짝이 없는 끝의 진하기
        const n = Math.min(a.length - i, b.length - j), rest = [...a.slice(0, i), ...a.slice(i + n), ...b.slice(0, j), ...b.slice(j + n)]
        let d = 0, c = 0
        for (let k = 0; k < n; k++) { d = Math.max(d, len(sub(a[i + k].p, b[j + k].p))); c = Math.max(c, Math.abs(a[i + k].a - b[j + k].a)) }
        return [d, Math.max(c, ...rest.map(v => v.a))]
      }
      const [d, c] = [same(0, 0), same(1, 0), same(0, 1)].reduce((x, y) => x[0] < y[0] ? x : y)
      assert.ok(d < 400 && c < 0.005, `${id} ${new Date(ms).toISOString()} ${JSON.stringify(o)}: ${d}km ${c}`)
      move = Math.max(move, d); edge = Math.max(edge, c)
    }
  }
  t.diagnostic(`2ms 동안 꼭짓점은 최대 ${move.toFixed(1)}km, 진하기는 ${edge.toFixed(4)} 달라진다`)
})

test('행성 곁의 길은 행성과 함께 옮긴다: 지금 토성 곁이면 지나온 토성 곁의 길도 지금의 토성을 돈다', () => {
  const trail = createTrail(), ms = Date.UTC(2010, 5, 1), times = probeNodes('cassini'), next = times.findIndex(t => t > time(ms).tt)
  const { v, now } = line(trail, 'cassini', ms, REAL), here = probeState('cassini', ms).near.rel
  let n = 0
  for (let k = 0; k < v.length; k++) {
    if (k === now) continue
    const { near } = probeState('cassini', toMs(times[next + k - now - (k > now ? 1 : 0)]))
    assert.ok(near.id === 'saturn' && len(near.rel) < 0.17 * 5.4e7)
    assert.ok(len(sub(v[k].p, sub(near.rel, here))) < 1, `${k}`); n++
  }
  assert.ok(n > 900)
})

test('중력권을 넘나드는 동안에도 지나온 길이 튀지 않는다', () => {
  const trail = createTrail(), times = probeNodes('cassini'), { from, to } = data.probes.cassini.legs.find(l => l.center === 'jupiter')
  for (const edge of [from, to]) {
    const node = times.findIndex(t => t > edge) - 30 // 지나온 꼭짓점 하나를 앞뒤 하루 동안 10분마다 따라간다
    let last = null
    for (let k = -144; k <= 144; k++) { // 5분 비켜 잰다: 꼭짓점의 시각과 똑같으면 0 인 꼭짓점이 둘이라 지금의 번호를 가릴 수 없다
      const ms = toMs(edge) + (k + 0.5) * 6e5, { v, now } = line(trail, 'cassini', ms, REAL), { p } = v[now - times.findIndex(t => toMs(t) > ms) + node]
      if (last) assert.ok(len(sub(p, last)) < 50 * 600, `${new Date(ms).toISOString()}: ${len(sub(p, last))}km`) // 초속 50km
      last = p
    }
  }
})

test('지난번 금성 통과의 길은 지금의 금성으로 끌려오지 않는다', () => {
  const trail = createTrail(), [, , venus1, venus2] = data.probes.parker.legs, ms = toMs((venus2.from + venus2.to) / 2), times = probeNodes('parker')
  assert.deepEqual([venus1.center, venus2.center], ['venus', 'venus'])
  const { v, now } = line(trail, 'parker', ms, REAL), next = times.findIndex(t => t > time(ms).tt), here = probeState('parker', ms).pos
  let n = 0
  times.forEach((t, i) => {
    const k = now - next + i
    if (t < venus1.from || t > venus1.to || !v[k]) return
    assert.ok(len(sub(v[k].p, sub(probeState('parker', toMs(t)).pos, here))) < 1, `${k}`); n++
  })
  assert.ok(n > 20, `${n}`)
})

test('시각과 배율만의 함수: 다른 탐사선, 시각, 배율을 거쳐 와도 같은 선이다', () => {
  const trail = createTrail(), ms = PROBES[7].events[3].ms, once = line(trail, 'parker', ms, MODES[1])
  for (const [id, x, o] of [['parker', ms, MODES[2]], ['parker', ms - 1e10, MODES[1]], ['voyager1', PROBES[0].events[1].ms, MODES[1]], ['parker', ms + 1e9, REAL]]) trail(id, x, o)
  assert.deepEqual(line(trail, 'parker', ms, MODES[1]), once)
})

test('위성을 스치는 순간, 앞뒤 한 시간의 길이 그 위성을 꿰뚫지 않는다', () => {
  const trail = createTrail(), times = probeNodes('juno')
  for (const { ms, near } of PROBES.find(p => p.id === 'juno').events.slice(3)) for (const o of [REAL, { sizeScale: 100, distPower: 0.5 }, { sizeScale: 600, distPower: 0.5 }]) {
    const { v, now } = line(trail, 'juno', ms, o), c = sub(scaledPositionKm(near, ms, o), scaledPositionKm('juno', ms, o)), R = scaledRadii(o)[near]
    const next = times.findIndex(t => toMs(t) > ms), at = k => k === now ? ms : toMs(times[next + k - now - (k > now ? 1 : 0)])
    let n = 0
    for (let k = 1; k < v.length; k++) {
      if (Math.abs(at(k - 1) - ms) > 36e5 || Math.abs(at(k) - ms) > 36e5) continue
      const a = sub(v[k - 1].p, c), d = sub(v[k].p, v[k - 1].p), u = Math.min(1, Math.max(0, -(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / len(d) ** 2))
      assert.ok(len(a.map((x, i) => x + u * d[i])) > 0.98 * R, `${near} s=${o.sizeScale} ${(at(k) - ms) / 6e4}분`); n++
    }
    assert.ok(n > 20, `${n}`)
  }
})
test('꼭짓점을 조금씩 나눠 구해도 끝이 나고, 한 번에 구한 것과 같다', () => {
  const whole = probeNodes('juno'); let n = 0, parts
  useProbes(data)
  while (!(parts = probeNodes('juno', 0)) && ++n < 1e4); // 이미 지난 시각을 넘기면 한 걸음씩만 간다
  assert.ok(n > 1 && parts !== whole)
  assert.deepEqual(parts, whole)
})
