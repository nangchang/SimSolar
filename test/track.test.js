import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { AstroTime, HelioVector, KM_PER_AU, RotateVector, Rotation_EQJ_ECL } from 'astronomy-engine'
import { MAX_MS, MIN_MS } from '../src/bodies.js'
import { DWARF_TRACKS } from '../src/dwarfs.js'
import { trackAt, unpackGrid, unpackTracks } from '../src/track.js'

const D2R = Math.PI / 180, DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12), SEC = 1 / 86400
const REF = new URL('../reference/horizons/', import.meta.url), DATA = new URL('../public/probes/', import.meta.url)
const len = a => Math.hypot(a[0], a[1], a[2]), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const msToTt = ms => new AstroTime((ms - J2000) / DAY).tt
// 만들 때 쓴 황도 좌표가 아니라 적도 좌표로 받은 값을 J2000 황도 경사각(84381.448″)으로 직접 돌려 견준다
const EPS = 84381.448 / 3600 * D2R
const eqToEcl = ([x, y, z]) => [x, y * Math.cos(EPS) + z * Math.sin(EPS), z * Math.cos(EPS) - y * Math.sin(EPS)]
const horizons = file => readFileSync(new URL(`${file}.txt`, REF), 'utf8').split('$$SOE')[1].split('$$EOE')[0].trim().split('\n').map(line => {
  const c = line.split(',')
  return { tt: Number(c[0]) - 2451545, date: c[1].trim(), p: eqToEcl(c.slice(2, 5).map(Number)).map(x => x * KM_PER_AU) }
})

const json = JSON.parse(readFileSync(new URL('tracks.json', DATA))), bin = new Uint8Array(readFileSync(new URL('tracks.bin', DATA))).buffer
const { times, states, probes } = unpackTracks(json, bin)
const RADIUS = { venus: 6051.8, earth: 6378.1, jupiter: 71492, saturn: 60268, uranus: 25559, neptune: 24764, pluto: 1188.3 }
const at = (leg, tt) => trackAt(times, states, leg.first, leg.count, tt)
const legAt = (id, center, tt) => probes[id].legs.find(l => l.center === center && l.from <= tt && tt <= l.to)
// DESIGN.md 의 오차 한도(km). d: 구간의 중심에서 잰 거리
const limit = (center, d) => center === 'sun' ? 1e-5 * d : d < 20 * RADIUS[center] ? Math.min(50, 1e-3 * d) : 1e-3 * d

test('trackAt: 간격이 달라도 3차식을 위치와 속도까지 그대로 되살리고, 기간 밖은 null', () => {
  const f = s => [s ** 3 - 2 * s, 5 * s * s, 7 - s, 3 * s * s - 2, 10 * s, -1] // s: 초
  const T = [-9, 1, 5, 10, 14, 40].map(s => s * SEC), S = [-9, 1, 5, 10, 14, 40].flatMap(f)
  for (const s of [1, 1.3, 5, 7.7, 10, 10.9, 14]) trackAt(T, S, 1, 4, s * SEC).forEach((x, i) => assert.ok(Math.abs(x - f(s)[i]) < 1e-9, `${s}`))
  for (const s of [0.99, 14.01, NaN, Infinity]) assert.equal(trackAt(T, S, 1, 4, s * SEC), null)
})

test('왜소행성: Horizons 와 0.1′ 이내, 1900~2100년 앞뒤로 공전 주기의 절반(적어도 5년)까지 있다', t => {
  const years = { ceres: 4.6, haumea: 283, makemake: 306, eris: 559 }
  assert.deepEqual(Object.keys(DWARF_TRACKS).sort(), Object.keys(years).sort())
  for (const id in years) {
    const { times, states } = unpackGrid(DWARF_TRACKS[id]), pad = Math.max(years[id] / 2, 5) * 365.25, ref = horizons(id)
    assert.ok(times[0] <= msToTt(MIN_MS) - pad && times.at(-1) >= msToTt(MAX_MS) + pad, id)
    assert.ok(ref.length >= 6)
    const worst = Math.max(...ref.map(({ tt, p }) => gap(trackAt(times, states, 0, times.length, tt), p) / len(p) / D2R * 60)) // 거리 오차까지 든 값
    t.diagnostic(`${id}: ${ref.length}개, 최대 ${worst.toFixed(3)}′`)
    assert.ok(worst < 0.1, `${id} ${worst}`)
  }
})

test('탐사선: Horizons 와의 차이가 태양 거리의 1e-5, 행성 거리의 1e-3(반지름 20배 안은 50km) 이내', t => {
  const seen = new Set()
  for (const file of readdirSync(REF).map(f => f.replace('.txt', ''))) {
    const [id, center = 'sun'] = file.split('_')
    if (!probes[id]) continue
    let worst = 0, km = 0
    for (const { tt, date, p } of horizons(file)) {
      const leg = legAt(id, center, tt), e = gap(at(leg, tt), p), lim = limit(center, len(p))
      assert.ok(times.subarray(leg.first, leg.first + leg.count).every(k => Math.abs(k - tt) > SEC), `${file} ${date}: 매듭과 겹친다`)
      assert.ok(e <= lim, `${file} ${date}: ${e}km > ${lim}km`)
      worst = Math.max(worst, e / lim); km = Math.max(km, e); seen.add(leg)
    }
    t.diagnostic(`${file}: 최대 ${km.toFixed(0)}km, 한도의 ${worst.toFixed(2)}배`)
  }
  for (const id in probes) for (const leg of probes[id].legs) assert.ok(seen.has(leg), `${id} ${leg.center} ${leg.from}: 검증 자료가 없다`)
})

test('근접 통과: 최근접 거리와 시각', t => {
  // Horizons 를 1초 간격으로 받아 찾은 값(UTC, 중심 거리 km)
  for (const [id, center, utc, km] of [
    ['voyager1', 'jupiter', '1979-03-05T12:04:36', 348435], ['voyager1', 'saturn', '1980-11-12T23:45:37', 184030],
    ['voyager2', 'jupiter', '1979-07-09T22:29:01', 721375], ['voyager2', 'saturn', '1981-08-26T03:24:05', 160691],
    ['voyager2', 'uranus', '1986-01-24T17:58:52', 107154], ['voyager2', 'neptune', '1989-08-25T03:55:39', 29236],
    ['pioneer10', 'jupiter', '1973-12-04T02:25:24', 203122],
    ['pioneer11', 'jupiter', '1974-12-03T05:21:30', 113513], ['pioneer11', 'saturn', '1979-09-01T16:29:34', 80859],
    ['newhorizons', 'jupiter', '2007-02-28T05:43:40', 2304505], ['newhorizons', 'pluto', '2015-07-14T11:48:28', 13676],
    ['cassini', 'venus', '1998-04-26T13:44:42', 6336], ['cassini', 'venus', '1999-06-24T20:29:55', 6654],
    ['cassini', 'earth', '1999-08-18T03:28:26', 7550], ['cassini', 'jupiter', '2000-12-30T10:04:22', 9794457],
    ['cassini', 'saturn', '2004-07-01T02:38:26', 80228], ['cassini', 'saturn', '2017-08-27T02:18:09', 61825],
    ['juno', 'earth', '2013-10-09T19:21:24', 6932], ['juno', 'jupiter', '2016-07-05T02:47:30', 75974],
    ['parker', 'venus', '2018-10-03T08:44:27', 8481], ['parker', 'venus', '2019-12-26T18:14:43', 9057],
    ['parker', 'venus', '2020-07-11T03:23:38', 6885], ['parker', 'venus', '2021-02-20T20:05:42', 8437],
    ['parker', 'venus', '2021-10-16T09:30:46', 9861], ['parker', 'venus', '2023-08-21T12:02:50', 10057],
    ['parker', 'venus', '2024-11-06T18:43:35', 6428],
    ['parker', 'sun', '2018-11-06T03:27:49', 24818594], ['parker', 'sun', '2024-12-24T11:40:52', 6862560],
  ]) {
    const t0 = msToTt(Date.parse(utc + 'Z')), leg = legAt(id, center, t0)
    let best = Infinity, when
    for (let s = -3600; s <= 3600; s++) {
      const d = len(at(leg, t0 + s * SEC))
      if (d < best) { best = d; when = s }
    }
    // 반지름 20배 밖(목성을 지나는 뉴허라이즌스와 카시니)은 거리가 거의 변하지 않아 시각이 15분쯤 흔들린다
    const lim = limit(center, km), late = km > 20 * RADIUS[center] ? 1200 : 30
    t.diagnostic(`${id} ${center} ${utc}: ${(best - km).toFixed(1)}km, ${when}초`)
    assert.ok(Math.abs(best - km) <= lim && Math.abs(when) <= late, `${id} ${center} ${utc}: ${best}km ${when}초`)
  }
})

test('구간: 태양 중심 구간이 전체를 덮고, 행성 중심 구간은 영향권 경계나 자료의 끝에서 시작하고 끝난다', () => {
  const SOI = { venus: 6.16e5, earth: 9.24e5, jupiter: 4.82e7, saturn: 5.48e7, uranus: 5.18e7, neptune: 8.67e7, pluto: 3.15e6 } // 라플라스 영향권 km
  assert.ok(bin.byteLength <= 3e6)
  let next = 0
  for (const [id, { start, end, legs }] of Object.entries(probes)) {
    assert.deepEqual([legs[0].center, legs[0].from, legs[0].to], ['sun', start, end], id)
    for (const leg of legs) {
      assert.equal(leg.first, next); next += leg.count
      assert.deepEqual([times[leg.first], times[next - 1]], [leg.from, leg.to], id)
      for (let k = leg.first + 1; k < next; k++) assert.ok(times[k] > times[k - 1], id)
      if (leg.center === 'sun') continue
      for (const tt of [leg.from, leg.to]) {
        if (tt === start || tt === end) continue
        const d = len(at(leg, tt))
        assert.ok(Math.abs(d / SOI[leg.center] - 1) < 0.005, `${id} ${leg.center}: ${d}`)
      }
      for (const q of legs) assert.ok(q === leg || q.center === 'sun' || q.to < leg.from || q.from > leg.to, `${id}: 행성 구간이 겹친다`)
    }
  }
  assert.equal(next, times.length)
})

test('구간의 이음: 행성 위치 + 행성 중심 구간 = 태양 중심 구간', t => {
  const R = Rotation_EQJ_ECL(), planet = (id, tt) => {
    const v = RotateVector(R, HelioVector(id[0].toUpperCase() + id.slice(1), AstroTime.FromTerrestrialTime(tt)))
    return [v.x, v.y, v.z].map(x => x * KM_PER_AU)
  }
  let worst = 0
  for (const [id, { legs }] of Object.entries(probes)) for (const leg of legs.slice(1)) for (const tt of [leg.from, (leg.from + leg.to) / 2, leg.to]) {
    const sun = at(legs[0], tt), near = at(leg, tt), p = planet(leg.center, tt), arcmin = gap(sun, p.map((x, i) => x + near[i])) / len(sun) / D2R * 60
    assert.ok(arcmin < 0.35 + (1e-5 + 1e-3 * len(near) / len(sun)) / D2R * 60, `${id} ${leg.center} ${arcmin}′`) // 0.32′ 은 astronomy-engine 과 JPL 의 행성 위치 차이
    worst = Math.max(worst, arcmin)
  }
  t.diagnostic(`이음의 최대 어긋남 ${worst.toFixed(3)}′`)
})

test('원자료가 끊긴 자리(1~2초 매듭 쌍)에서도 속도가 튀지 않는다', () => {
  let n = 0
  for (const { legs } of Object.values(probes)) for (const leg of legs) for (let k = leg.first + 1; k < leg.first + leg.count; k++) {
    if ((times[k] - times[k - 1]) / SEC > 3) continue
    const [a, b] = [k - 1, k].map(i => states.subarray(6 * i + 3, 6 * i + 6)), v = at(leg, (times[k - 1] + times[k]) / 2).slice(3)
    assert.ok(gap(v, a.map((x, i) => (x + b[i]) / 2)) < 1e-3 * len(a)); n++
  }
  assert.ok(n >= 5, `${n}`)
})

test('기간의 끝: 두 끝에서는 값이 있고 1초만 벗어나도 null. 태양계를 떠나는 다섯은 2100년 끝까지 있다', () => {
  for (const [id, { start, end, forecast, legs }] of Object.entries(probes)) {
    for (const tt of [start, end]) assert.ok(at(legs[0], tt).every(Number.isFinite), id)
    for (const tt of [start - SEC, end + SEC]) assert.equal(at(legs[0], tt), null, id)
    assert.ok(forecast === null || forecast > start && forecast < end, id)
    assert.equal(end >= msToTt(MAX_MS), !['cassini', 'juno', 'parker'].includes(id), id)
  }
  assert.equal(probes.cassini.forecast, null)
  assert.ok(Math.abs(probes.cassini.end - msToTt(Date.UTC(2017, 8, 15, 10, 32))) < 5 * SEC) // 대기에 들어간 때까지만. 몇 초는 ΔT 를 어림하는 차이
  // 자료가 끝난 2050년 뒤는 태양 중력만으로 잇는다: 이음에서 끊기지 않고 역학적 에너지가 그대로다
  for (const id of ['pioneer10', 'pioneer11', 'newhorizons']) {
    const f = msToTt(Date.UTC(2050, 0, 1)), { end, legs: [leg] } = probes[id], a = at(leg, f - 1), b = at(leg, f + 1), energy = s => (s[3] ** 2 + s[4] ** 2 + s[5] ** 2) / 2 - 132712440041.94 / len(s)
    assert.ok(gap(b, a.slice(0, 3).map((x, i) => x + a[3 + i] * 2 * 86400)) < 1e-5 * len(a), id)
    assert.ok(Math.abs(energy(at(leg, end)) / energy(at(leg, f + 1)) - 1) < 1e-3, id)
  }
})

test('덜 받은 tracks.bin 은 거절한다', () => assert.throws(() => unpackTracks(json, bin.slice(0, -32))))
