import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { BODIES, BODY, MAX_MS, MIN_MS, PROBES, RING_KM } from '../src/bodies.js'
import { info, orientation, positionKm, relativeKm, velocityKms } from '../src/ephemeris.js'
import { loadProbes, probeHost, probeNodes, probeSpan, probeState, toMs } from '../src/probes.js'
import { scaledPositionKm, scaledRadii, scaleProbe } from '../src/scale.js'
import { unpackTracks } from '../src/track.js'

const D2R = Math.PI / 180, AU = 149597870.7, EPS = 84381.448 / 3600 * D2R
const REF = new URL('../reference/horizons/', import.meta.url), DATA = new URL('../public/probes/', import.meta.url)
const IDS = PROBES.map(p => p.id), len = v => Math.hypot(v[0], v[1], v[2]), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const eqToEcl = ([x, y, z]) => [x, y * Math.cos(EPS) + z * Math.sin(EPS), z * Math.cos(EPS) - y * Math.sin(EPS)]
const utc = ms => new Date(ms).toISOString(), label = o => `s=${o.sizeScale} p=${o.distPower}`
const GRID = [1, 10, 100, 600, 2000].flatMap(sizeScale => [0.35, 0.5, 0.75, 1].map(distPower => ({ sizeScale, distPower })))

// 받기 전의 값을 먼저 물어 두고, 앱처럼 받는다
const opts = GRID[9], early = IDS.map(id => { const { ms } = BODY[id].events[0]; return [positionKm(id, ms), info(id, ms), orientation(id, ms), scaledPositionKm(id, ms, opts), probeSpan(id), probeState(id, ms), probeNodes(id)] })
globalThis.fetch = async url => { try { return new Response(readFileSync(new URL(url))) } catch { return new Response('', { status: 404 }) } }
await loadProbes(DATA.href)
const { times, states, probes } = unpackTracks(JSON.parse(readFileSync(new URL('tracks.json', DATA))), new Uint8Array(readFileSync(new URL('tracks.bin', DATA))).buffer)

// 살펴볼 시각: 사건 앞뒤 3시간, 행성 중심 구간의 매듭(많으면 건너뛰되 가까이 지나는 때는 모두), 전 기간에 고르게
const SAMPLES = Object.fromEntries(IDS.map(id => {
  const { startMs, endMs } = probeSpan(id), out = [startMs, endMs]
  for (const { ms } of BODY[id].events) for (let k = -18; k <= 18; k++) out.push(ms + k * 6e5)
  for (const l of probes[id].legs.slice(1)) {
    const d = k => len(states.subarray(6 * (l.first + k)))
    for (let k = 0; k < l.count; k++) if (l.count < 1000 || k % 40 === 0 || k && k < l.count - 1 && d(k) <= d(k - 1) && d(k) <= d(k + 1)) out.push(toMs(times[l.first + k]))
  }
  for (let k = 0; k < 400; k++) out.push(startMs + (endMs - startMs) * k / 400)
  return [id, out.filter(ms => ms >= startMs && ms <= endMs).sort((a, b) => a - b)]
}))

test('자료를 받기 전과 기간 밖은 null 이고, 받은 뒤에는 나타난다. 없는 파일은 오류다', async () => {
  assert.ok(early.flat().every(x => x === null))
  for (const id of IDS) {
    const { startMs, endMs } = probeSpan(id)
    for (const ms of [startMs, endMs, BODY[id].events[0].ms]) assert.ok([positionKm(id, ms), orientation(id, ms), scaledPositionKm(id, ms, opts), Object.values(info(id, ms)).slice(0, 3)].flat().every(Number.isFinite), id)
    for (const ms of [startMs - 2, endMs + 2, startMs - 1e12, endMs + 1e13]) for (const f of [positionKm, info, orientation, probeState, (a, b) => scaledPositionKm(a, b, opts)]) assert.equal(f(id, ms), null, `${id} ${ms}`)
  }
  await assert.rejects(loadProbes(new URL('none/', DATA).href), /404/)
})

test('표: 사건은 모두 자료가 있는 때이고, 가까이 지난다는 천체에서 가장 가까운 때다', () => {
  for (const { id, events, show, launchMs, before, after } of PROBES) {
    const { startMs, endMs, forecastMs } = probeSpan(id)
    assert.ok(launchMs < startMs && startMs - launchMs < 2 * 36e5 && events[show] && BODY[before] && BODY[after], id)
    assert.ok(forecastMs === null ? id === 'cassini' : forecastMs > events.at(-1).ms && forecastMs < endMs, id)
    events.forEach(({ name, ms, near }, i) => {
      assert.ok(positionKm(id, ms) && ms >= startMs && (!i || ms > events[i - 1].ms), `${id} ${name}`)
      if (!i || name === '대기 진입') return
      const d = dt => len(sub(positionKm(id, ms + dt), positionKm(near, ms + dt)))
      assert.ok(d(0) < d(-72e5) && d(0) < d(72e5), `${id} ${name}`)
    })
  }
})

test('Horizons 와 비교: 위치는 태양 거리의 1e-5, 행성 거리의 1e-3(적어도 50km)에 두 이론의 행성 위치 차이를 더한 만큼, 속도는 0.5% + 0.02km/s 이내', t => {
  for (const file of readdirSync(REF).map(f => f.replace('.txt', ''))) {
    const [id, center] = file.split('_')
    if (!IDS.includes(id)) continue
    let km = 0, pct = 0
    for (const line of readFileSync(new URL(`${file}.txt`, REF), 'utf8').split('$$SOE')[1].split('$$EOE')[0].trim().split('\n')) {
      const c = line.split(','), tt = Number(c[0]) - 2451545, ms = toMs(tt), p = eqToEcl(c.slice(2, 5).map(Number)).map(x => x * AU), v = eqToEcl(c.slice(5, 8).map(Number)).map(x => x * AU / 86400)
      const { near } = probeState(id, ms), sun = positionKm(id, ms), at = center ? positionKm(center, ms) : [0, 0, 0]
      // 행성의 위치가 astronomy-engine 과 JPL 사이에 0.32′ 어긋난다. 행성 곁에서 태양을 기준으로 잴 때와, 중력권 바깥쪽에서 행성을 기준으로 잴 때 그만큼 더해진다.
      const shift = near && (!center || len(near.rel) > 0.4 * probeHost(id, tt).soi) ? 1e-4 * len(sun) : 0
      const e = len(sub(sub(sun, at), p)), ev = len(sub(center ? sub(probeState(id, ms).vel, velocityKms(center, ms)) : probeState(id, ms).vel, v))
      assert.ok(e < (center ? Math.max(50, 1e-3 * len(p)) : 1e-5 * len(p)) + shift, `${file} ${c[1]}: ${e}km`)
      assert.ok(ev < 0.005 * len(v) + 0.02, `${file} ${c[1]}: ${ev} km/s`)
      if (center) { assert.equal(near.id, center); assert.ok(len(sub(near.rel, p)) < Math.max(50, 1e-3 * len(p)), file) }
      km = Math.max(km, e); pct = Math.max(pct, ev / len(v) * 100)
    }
    t.diagnostic(`${file}: 최대 ${km.toFixed(0)}km, 속도 ${pct.toFixed(2)}%`)
  }
})

test('분사로 속도가 바뀐 때에도 속력이 맞다: 카시니 2004-08-23, Horizons 0.6736km/s', () => {
  assert.ok(Math.abs(info('cassini', Date.parse('2004-08-23T16:55:07Z')).near.speedKms / 0.6736 - 1) < 0.02)
})

test('뉴허라이즌스는 앱의 명왕성에서 13,676km 를 2015-07-14 11:48:28 에 지난다', t => {
  const t0 = Date.UTC(2015, 6, 14, 11, 48, 28), d = s => len(sub(positionKm('newhorizons', t0 + s * 1000), positionKm('pluto', t0 + s * 1000)))
  let best = 0
  for (let s = -1200; s <= 1200; s++) if (d(s) < d(best)) best = s
  t.diagnostic(`${d(best).toFixed(0)}km, ${best}초`)
  assert.ok(Math.abs(d(best) - 13676) < 50 && Math.abs(best) <= 30)
  const { near, distSunKm, speedKms } = info('newhorizons', t0)
  assert.ok(near.id === 'pluto' && Math.abs(near.distKm - 13676) < 50 && Math.abs(near.speedKms - 13.78) < 0.05 && Math.abs(speedKms - 14.5) < 0.5 && Math.abs(distSunKm / AU - 32.9) < 0.1)
})

test('자세: 단위 쿼터니언이고 +y 가 지구(파커는 태양)를 향한다', () => {
  for (const id of IDS) for (const ms of SAMPLES[id].filter((_, i) => i % 9 === 0)) {
    const [x, y, z, w] = orientation(id, ms), p = positionKm(id, ms), to = sub(id === 'parker' ? [0, 0, 0] : positionKm('earth', ms), p)
    const up = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], scene = [to[0], to[2], -to[1]] // 쿼터니언으로 돌린 +y
    assert.ok(Math.abs(Math.hypot(x, y, z, w) - 1) < 1e-12 && len(sub(up, scene.map(v => v / len(scene)))) < 1e-9, `${id} ${utc(ms)}`)
  }
})

test('시간에 대해 끊기지 않는다: 실제 위치와 배율을 준 위치', t => {
  // 매듭 사이마다 가장 많이 움직인 쪽으로 반씩 좁혀 0.02ms 안에서 움직인 거리를 잰다. 이어져 있으면 그 앞뒤 1초 동안 움직인 거리에 비례해 작아진다.
  let worst = 0
  for (const o of [null, { sizeScale: 100, distPower: 0.5 }, { sizeScale: 2000, distPower: 1 }, { sizeScale: 2000, distPower: 0.35 }]) for (const id of IDS) {
    const { startMs, endMs } = probeSpan(id), f = ms => o ? scaledPositionKm(id, ms, o) : positionKm(id, ms), clamp = ms => Math.min(endMs, Math.max(startMs, ms))
    const T = [...new Set([...SAMPLES[id], ...probes[id].legs.flatMap(l => l.count < 1000 ? Array.from(times.subarray(l.first, l.first + l.count), toMs) : [l.from, l.to].map(toMs)).map(clamp)])].sort((a, b) => a - b)
    for (let i = 1; i < T.length; i++) {
      let a = T[i - 1], b = T[i], pa = f(a), pb = f(b)
      while (b - a > 0.02) { const m = (a + b) / 2, pm = f(m); if (len(sub(pm, pa)) > len(sub(pb, pm))) b = m, pb = pm; else a = m, pa = pm }
      const jump = len(sub(pa, pb)), second = len(sub(f(clamp(a + 500)), f(clamp(a - 500))))
      assert.ok(jump < 1e-3 * second + 1e-3, `${id} ${o && label(o)} ${utc(a)}: ${jump}km / ${second}km`)
      worst = Math.max(worst, jump / (second + 1))
    }
  }
  t.diagnostic(`0.02ms 동안 움직인 거리는 1초 동안의 ${worst.toExponential(1)}배 이하`)
})

test('토성 고리 끝을 넘나들 때 화면 위치가 건너뛰지 않는다', () => {
  const ms = BODY.cassini.events[4].ms, c = positionKm('saturn', ms)
  for (const o of GRID) {
    const [a, b] = [-0.5, 0.5].map(x => scaleProbe(c.map((v, i) => v + [0.6, 0.64, 0.48][i] * (RING_KM[1] + x)), id => relativeKm(id, ms), o))
    assert.ok(len(sub(a, b)) < 2 * o.sizeScale, `${label(o)}: ${len(sub(a, b))}km`)
  }
})

test('s=1, p=1 은 정확히 실제 위치다', () => {
  for (const id of IDS) for (const ms of SAMPLES[id]) assert.deepEqual(scaledPositionKm(id, ms, { sizeScale: 1, distPower: 1 }), positionKm(id, ms))
})

// 천체의 중심에서 v 만큼 떨어진 곳이 적도 반지름 R 로 키운 타원체의 겉에서 몇 배 거리인지. 1 보다 크면 겉이다.
function level(id, ms, v, R) {
  const [a, c] = BODY[id].radiusKm, [x, y, z, w] = orientation(id, ms)
  const north = [2 * (x * y - z * w), -2 * (y * z + x * w), 1 - 2 * (x * x + z * z)], h = v[0] * north[0] + v[1] * north[1] + v[2] * north[2]
  return Math.sqrt(Math.max(0, len(v) ** 2 - h * h) + (h * a / c) ** 2) / R
}

test('모든 배율에서 태양, 행성, 위성, 토성 고리의 겉에 있다', t => {
  const worst = {}
  for (const o of GRID) {
    const r = scaledRadii(o), ring = r.saturn * RING_KM[1] / BODY.saturn.radiusKm[0]
    for (const id of IDS) for (const ms of SAMPLES[id]) {
      const p = positionKm(id, ms), v = scaledPositionKm(id, ms, o)
      for (const { id: b } of BODIES) {
        const d = sub(v, scaledPositionKm(b, ms, o)), n = len(d), note = (key, x) => { if (x < (worst[key]?.[0] ?? 9)) worst[key] = [x, `${id} ${utc(ms)} ${label(o)}`] }
        if (b === 'saturn' && len(sub(p, positionKm(b, ms))) > RING_KM[1]) note('고리 끝', n / ring)
        if (n < 3 * r[b]) note(b, level(b, ms, d, r[b]))
      }
    }
  }
  t.diagnostic(Object.entries(worst).map(([k, [x, at]]) => `${k} ${x.toFixed(3)} (${at})`).join(', '))
  for (const k in worst) assert.ok(worst[k][0] > 1, `${k}: ${worst[k]}`)
})

test('천체에서 멀어지면 화면에서도 멀어진다: 껍질 안 어디에서도 표면 위에 있고, 되돌아가는 폭은 10% 안쪽이다', t => {
  let back = 0, at
  for (const o of GRID) for (const { id } of BODIES) for (const k of [0, 1, 2]) {
    if (id === 'ceres') continue // scale.js 의 shortcut: 가는 탐사선이 없다
    const ms = MIN_MS + (MAX_MS - MIN_MS) * (k + 0.3) / 3, c = positionKm(id, ms), C = scaledPositionKm(id, ms, o), r = scaledRadii(o)[id], R = BODY[id].radiusKm[0], u = [[0.6, 0.8, 0], [-0.8, 0.36, 0.48], [0, -0.6, -0.8]][k]
    let far = 0
    for (let d = 1.05; d < 3000; d *= 1.15) {
      const n = len(sub(scaleProbe(c.map((x, i) => x + u[i] * d * R), b => relativeKm(b, ms), o), C))
      assert.ok(n > r, `${id} ${label(o)} ${d}R: ${n / r}`)
      far = Math.max(far, n)
      if (1 - n / far > back) { back = 1 - n / far; at = `${id} ${label(o)} ${d.toFixed(0)}R` }
    }
  }
  t.diagnostic(`${(back * 100).toFixed(2)}% (${at})`)
  assert.ok(back < 0.1)
})

test('1900~2100년 어느 때 어느 천체 곁에 있어도 겉에 있다(세레스는 빼고)', () => {
  // 배율이 태양에서의 거리로 껍질 후보를 고르므로, 그 범위가 좁으면 여기서 걸린다
  for (const { id } of BODIES) for (let k = 0; k < 300; k++) {
    if (id === 'ceres') continue // scale.js 의 shortcut: 가는 탐사선이 없다
    const ms = MIN_MS + (MAX_MS - MIN_MS) * k / 299, c = positionKm(id, ms), a = k * 2.4, h = ((k * 0.618) % 1) * 2 - 1, R = BODY[id].radiusKm[0]
    const u = [Math.cos(a) * Math.sqrt(1 - h * h), Math.sin(a) * Math.sqrt(1 - h * h), h]
    for (const o of [GRID[4], GRID[9], GRID[15], GRID[16]]) for (const d of [1.2, 3]) {
      const v = scaleProbe(c.map((x, i) => x + u[i] * d * R), b => relativeKm(b, ms), o)
      assert.ok(len(sub(v, scaledPositionKm(id, ms, o))) > scaledRadii(o)[id], `${id} ${utc(ms)} ${label(o)} ${d}`)
    }
  }
})
