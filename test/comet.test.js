import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KM_PER_AU } from 'astronomy-engine'
import { BODY, MAX_MS, MIN_MS } from '../src/bodies.js'
import { COMET_TRACKS } from '../src/comets.js'
import { info, orbitPathKm, orientation, positionKm, time } from '../src/ephemeris.js'
import { scaledPositionKm, scaledRadii } from '../src/scale.js'
import { AGES, activity, grainAt, tailAt } from '../src/tail.js'
import { trackAt } from '../src/track.js'

const DAY = 864e5, D2R = Math.PI / 180, EPS = 84381.448 / 3600 * D2R
const len = v => Math.hypot(...v), sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const { events } = BODY.halley

test('핼리: Horizons 와의 차이가 태양 거리의 1e-5 이내다', t => {
  const { times, states } = COMET_TRACKS.halley, rows = readFileSync(new URL('../reference/horizons/halley.txt', import.meta.url), 'utf8').split('$$SOE')[1].split('$$EOE')[0].trim().split('\n').map(l => l.split(','))
  assert.ok(rows.length >= 18)
  let worst = 0
  for (const c of rows) { // 적도 좌표로 받은 값을 J2000 황도 경사각으로 돌린다
    const tt = c[0] - 2451545, [x, y, z] = c.slice(2, 5).map(v => v * KM_PER_AU), p = [x, y * Math.cos(EPS) + z * Math.sin(EPS), z * Math.cos(EPS) - y * Math.sin(EPS)]
    assert.ok(times.every(k => Math.abs(k - tt) > 1 / 24), `${c[1]}: 매듭과 겹친다`)
    worst = Math.max(worst, len(sub(trackAt(times, states, 0, times.length, tt).slice(0, 3), p)) / len(p))
  }
  t.diagnostic(`최대 ${(worst * 1e5).toFixed(2)}e-5`)
  assert.ok(worst < 1e-5)
})
test('근일점: 사건의 시각에 태양에 가장 가깝고, 표에 적은 거리와 기울기가 맞는다', () => {
  for (const { ms } of events) {
    const r = t => len(positionKm('halley', t))
    assert.ok(r(ms) < r(ms - DAY / 24) && r(ms) < r(ms + DAY / 24))
    assert.ok(Math.abs(r(ms) / KM_PER_AU - BODY.halley.near) < 0.006)
  }
  const far = len(positionKm('halley', Date.UTC(2023, 11, 9))) / KM_PER_AU, p = positionKm('halley', events[1].ms), h = cross(p, sub(positionKm('halley', events[1].ms + DAY), p))
  assert.ok(Math.abs(far - BODY.halley.far) < 0.06 && Math.abs(Math.acos(h[2] / len(h)) / D2R - BODY.halley.tilt) < 1, `${far}`)
})
test('1900~2100년에만 있다', () => {
  const opts = { sizeScale: 600, distPower: 0.5 }
  for (const ms of [MIN_MS, MAX_MS]) assert.ok(positionKm('halley', ms) && info('halley', ms).speedKms > 0 && orientation('halley', ms).every(Number.isFinite))
  for (const ms of [MIN_MS - 1, MAX_MS + 1, -1e17, 1e17]) for (const f of [positionKm, info, (a, b) => scaledPositionKm(a, b, opts)]) assert.equal(f('halley', ms), null)
})
test('궤도선: 닫혀 있고 지금 자리를 지나며, 근일점까지 매끄럽게 돈다', () => {
  for (const ms of [MIN_MS, ...events.map(e => e.ms), Date.UTC(1995, 5), Date.UTC(2026, 11, 29), MAX_MS]) {
    const n = 257, path = orbitPathKm('halley', ms, n), at = k => [...path.slice(3 * k, 3 * k + 3)], r = Array.from({ length: n }, (_, k) => len(at(k)) / KM_PER_AU)
    assert.ok(len(sub(at(n >> 1), positionKm('halley', ms))) < 1000 && len(sub(at(0), at(n - 1))) < 1000)
    assert.ok(Math.abs(Math.min(...r) - 0.59) < 0.03 && Math.abs(Math.max(...r) - 35.1) < 1, `${Math.min(...r)} ${Math.max(...r)}`)
    for (let k = 2; k < n; k++) { const a = sub(at(k - 1), at(k - 2)), b = sub(at(k), at(k - 1)); assert.ok(dot(a, b) > Math.cos(8 * D2R) * len(a) * len(b), `${k}`) }
  }
})
test('크게 그린 천체와 겹치지 않는다', t => {
  let worst = Infinity, where
  const times = events.flatMap(({ ms }) => Array.from({ length: 961 }, (_, k) => ms + (k - 480) * DAY / 4)) // 근일점 앞뒤 120일. 그 밖에서는 화성보다 멀고 행성과 만나지 않는다
  for (const opts of [600, 2000].flatMap(sizeScale => [0.35, 0.5, 1].map(distPower => ({ sizeScale, distPower })))) {
    const r = scaledRadii(opts)
    for (const ms of times) { const p = scaledPositionKm('halley', ms, opts); for (const id of ['sun', 'mercury', 'venus', 'earth', 'mars']) { const k = len(sub(p, scaledPositionKm(id, ms, opts))) / (r.halley + r[id]); if (k < worst) worst = k, where = `${id} ${new Date(ms).toISOString()} ${JSON.stringify(opts)}` } }
  }
  t.diagnostic(`중심 거리 / 반지름 합 ≥ ${worst.toFixed(2)} (${where})`)
  assert.ok(worst > 1)
})
test('꼬리: 3 AU 안에서만 나고, 근일점 앞뒤 모두 태양의 반대쪽으로 뻗으며, 먼지는 지나온 쪽으로 휜다', () => {
  assert.deepEqual([activity(3), activity(35), activity(0.587)], [0, 0, 1])
  assert.equal(tailAt('halley', Date.UTC(2026, 11, 29)), null)
  for (const days of [-120, -40, 0, 40, 120]) {
    const ms = events[1].ms + days * DAY, p = positionKm('halley', ms), v = sub(positionKm('halley', ms + 1e6), p), { lines: [ion, ...dust] } = tailAt('halley', ms)
    const lean = line => { const d = sub(line.at(-1), p); return Math.acos(dot(d, p) / len(d) / len(p)) / D2R }
    assert.ok(len(sub(ion[0], p)) < 1 && lean(ion) < 10, `이온 ${days}: ${lean(ion)}`)
    const { tt } = time(ms), shrink = Math.sqrt(activity(len(p) / KM_PER_AU)), leans = dust.map(lean)
    assert.ok(leans.every((a, k) => !k || a > leans[k - 1]) && leans.at(-1) > lean(ion), `부채꼴 ${days}: ${leans}`) // 갓 떠난 먼지일수록 태양의 반대쪽에 가깝다
    for (const [k, line] of dust.entries()) {
      const still = grainAt('halley', tt, AGES[k] * shrink, 0) // 햇빛이 밀지 않은 먼지. 짧은 꼬리에서는 궤도 자료의 오차(1500km쯤)가 휜 만큼과 비슷해 여기서부터 잰다
      const d = sub(line.at(-1), p), away = p.map(x => x / len(p)), drift = v.map((x, i) => x - away[i] * dot(v, away)) // 태양 둘레를 도는 방향
      assert.ok(len(line.at(-1)) > len(p) * 0.98 && dot(sub(line.at(-1), still), drift) < 0, `먼지 ${days}: ${lean(line)}`)
    }
  }
})
test('먼지: 햇빛이 밀지 않으면 혜성과 함께 가고, 세게 밀수록 멀리 간다', () => {
  const { tt } = time(events[1].ms), p = positionKm('halley', events[1].ms), gone = beta => len(sub(grainAt('halley', tt, 40, beta), p))
  assert.ok(gone(0) < 1e5, `${gone(0)}`) // 40일 동안 1.6억 km 넘게 움직인다
  assert.ok(gone(0.1) > 20 * gone(0) && gone(0.3) > gone(0.1) && gone(0.6) > gone(0.3))
})
