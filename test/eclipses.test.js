import test from 'node:test'
import assert from 'node:assert/strict'
import { AstroTime } from 'astronomy-engine'
import { BODY, MAX_MS, MIN_MS, blockers } from '../src/bodies.js'
import { nextEclipse, shadowSpot } from '../src/eclipses.js'
import { AIR_KM, orientation, positionKm, shadeKm } from '../src/ephemeris.js'

const D2R = Math.PI / 180, DAY = 864e5, MINUTE = 6e4
const at = utc => Date.parse(utc + 'Z'), ofTd = td => Date.UTC(2000, 0, 1, 12) + AstroTime.FromTerrestrialTime((at(td) - Date.UTC(2000, 0, 1, 12)) / DAY).ut * DAY
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a)
// 화면 코드를 쓰지 않고 그림자의 축을 지구 타원체와 만나게 해 측지 위도와 동경을 구한다. 빗나가면 null
function ground(ms) {
  const [x, y, z, w] = orientation('earth', ms), [eq, pole] = BODY.earth.radiusKm, flat = v => [v[0] / eq, v[1] / pole, v[2] / eq]
  const local = ([a, b, c]) => { // 황도 → 화면 좌표 → 천체 고정 좌표(q⁻¹ v q)
    const v = [a, c, -b], q = [-x, -y, -z], t = [q[1] * v[2] - q[2] * v[1], q[2] * v[0] - q[0] * v[2], q[0] * v[1] - q[1] * v[0]].map(k => 2 * k)
    return [v[0] + w * t[0] + q[1] * t[2] - q[2] * t[1], v[1] + w * t[1] + q[2] * t[0] - q[0] * t[2], v[2] + w * t[2] + q[0] * t[1] - q[1] * t[0]]
  }
  const moon = flat(local(shadeKm('earth', 'moon', ms))), sun = flat(local(positionKm('earth', ms).map(v => -v))), s = sun.map((v, i) => v - moon[i])
  const b = dot(moon, s), in2 = b * b - dot(s, s) * (dot(moon, moon) - 1)
  if (in2 < 0) return null
  const p = moon.map((v, i) => v + (-b + Math.sqrt(in2)) / dot(s, s) * s[i]) // 해 쪽에서 만나는 점
  return [Math.atan2(p[1] / pole, Math.hypot(p[0], p[2]) / eq) / D2R, Math.atan2(-p[2], p[0]) / D2R]
}
const km = ([a, b], [c, d]) => 6371 * Math.acos(Math.min(1, Math.sin(a * D2R) * Math.sin(c * D2R) + Math.cos(a * D2R) * Math.cos(c * D2R) * Math.cos((b - d) * D2R)))

test('일식: 본그림자의 중심이 NASA 경로표와 10km 안에서 맞는다', () => { // reference/README.md 20번. 빛이 달에서 오는 1.3초를 빼면 34~61km 어긋난다
  for (const [utc, lat, lon] of [
    ['2024-04-08T17:00', 1 + 42.7 / 60, -(129 + 41.2 / 60)], ['2024-04-08T18:00', 20 + 19.2 / 60, -(108 + 45.8 / 60)], ['2024-04-08T19:00', 37 + 19.7 / 60, -(89 + 46.6 / 60)],
    ['2035-09-02T00:40', 39 + 41.5 / 60, 122 + 11.5 / 60], ['2035-09-02T00:50', 38 + 44.1 / 60, 129 + 27.5 / 60], ['2035-09-02T02:00', 28 + 17.9 / 60, 159 + 32 / 60],
  ]) {
    const got = ground(at(utc)), off = km(got, [lat, lon])
    assert.ok(off < 10, `${utc}: ${got} ${off}km`)
  }
})
test('부분일식에서는 축이 지구를 비켜 가고, 볼 자리는 축에 가장 가까운 가장자리다', () => {
  const ms = ofTd('2025-03-29T10:48:36'), spot = shadowSpot(ms), sun = positionKm('earth', ms).map(v => -v)
  assert.equal(ground(ms), null)
  assert.ok(Math.abs(len(spot) - 1) < 1e-9 && Math.abs(dot(spot, sun) / len(sun)) < 0.01, `${spot}`)
  const t = at('2024-04-08T18:17:18'), total = shadowSpot(t)
  assert.ok(Math.abs(len(total) - 1) < 1e-9 && dot(total, positionKm('earth', t)) < 0)
  // 볼 자리에서 달 그림자의 축까지의 거리(km). 반대쪽 가장자리나 해 바로 아래를 가리키면 수천 km 다.
  const off = (spot, ms) => { const m = shadeKm('earth', 'moon', ms), s = positionKm('earth', ms), d = m.map((v, i) => v - spot[i] * BODY.earth.radiusKm[0]), a = dot(d, s) / dot(s, s); return len(d.map((v, i) => v - a * s[i])) }
  assert.ok(off(spot, ms) < 300 && off(total, t) < 1, `${off(spot, ms)} ${off(total, t)}`)
})
// 달의 중심이 지구 그림자의 축에서 떨어진 거리와, 달이 있는 곳의 본그림자 반지름(km)
function umbra(ms) {
  const earth = shadeKm('moon', 'earth', ms), sun = positionKm('moon', ms).map(v => -v), far = len(sun), s = sun.map(v => v / far), along = dot(earth, s)
  return { off: len(earth.map((v, i) => v - along * s[i])), r: BODY.earth.radiusKm[0] + AIR_KM - (BODY.sun.radiusKm[0] - BODY.earth.radiusKm[0]) / far * along, along }
}
const minutes = (from, inside) => { let n = 0; for (let t = from - 4 * 36e5; t < from + 4 * 36e5; t += MINUTE / 4) n += inside(umbra(t)) ? 0.25 : 0; return n }
test('월식: 본그림자에 걸치는 시간과 다 잠기는 시간이 NASA 표와 3분 안에서 맞는다', () => {
  const R = BODY.moon.radiusKm[0]
  for (const [td, part, full] of [['2025-03-14T06:59:56', 218.3, 65.4], ['2025-09-07T18:12:58', 209.4, 82.1], ['2026-08-28T04:14:04', 198.1, 0], ['2024-03-25T07:13:59', 0, 0]]) {
    const a = minutes(ofTd(td), u => u.off < u.r + R), b = minutes(ofTd(td), u => u.off < u.r - R)
    assert.ok(Math.abs(a - part) < 3 && Math.abs(b - full) < 3, `${td}: ${a} ${b}`)
  }
})
// 가리는 천체 by 의 그림자가 id 에 닿는가. edge: 닿은 것으로 칠 거리(id 의 적도 반지름의 배수)
const hits = (id, by, t, edge) => { const s = positionKm(id, t).map(v => -v), m = shadeKm(id, by, t), a = dot(m, s) / len(s); return a > 0 && len(m.map((v, i) => v - a * s[i] / len(s))) < edge * BODY[id].radiusKm[0] }
test('목성: 2015-01-24 에 세 위성의 그림자가 함께 진 때가 관측 예보와 5분 안에서 맞는다', () => { // 예보는 지구에서 보는 때라, 빛이 목성에서 오는 36분을 더해 견준다
  const all = []
  for (let t = at('2015-01-24T04:00'); t < at('2015-01-24T09:00'); t += MINUTE / 4) if (['io', 'europa', 'callisto'].every(m => hits('jupiter', m, t, 1))) all.push(t)
  const late = t => t + len(positionKm('jupiter', t).map((v, i) => v - positionKm('earth', t)[i])) / 299792.458 * 1000, off = [late(all[0]) - at('2015-01-24T06:27'), late(all.at(-1)) - at('2015-01-24T06:53')].map(v => v / MINUTE)
  assert.ok(off.every(v => Math.abs(v) < 5), `${off}분`)
})
test('목성: 이오는 한 바퀴에 한 번 그림자를 드리우고 한 번 목성에 가린다', () => {
  let cast = 0, hid = 0, was = {}
  for (let t = at('2026-03-01T00:00'), k = 0; k < 10 * 1.769 * 1440 / 5; k++, t += 5 * MINUTE) {
    const now = { cast: hits('jupiter', 'io', t, 0.93), hid: hits('io', 'jupiter', t, 0.93 * BODY.jupiter.radiusKm[0] / BODY.io.radiusKm[0]) }
    assert.ok(!(now.cast && now.hid))
    cast += now.cast && !was.cast; hid += now.hid && !was.hid; was = now
  }
  assert.ok(Math.abs(cast - 10) <= 1 && Math.abs(hid - 10) <= 1, `${cast} ${hid}`)
})
test('가리는 천체: 모행성과 위성끼리만, 방향이 1~2° 어긋나는 카론은 뺀다', () => {
  assert.deepEqual(['earth', 'moon', 'jupiter', 'io', 'saturn', 'sun', 'pluto', 'charon'].map(blockers), [['moon'], ['earth'], ['io', 'europa', 'ganymede', 'callisto'], ['jupiter'], [], [], [], []])
})
test('이전·다음 식: NASA 표의 때와 종류가 맞고, 반영월식은 건너뛰며, 찾아간 식에 갇히지 않는다', () => {
  const near = (e, td, name) => assert.ok(Math.abs(e.ms - ofTd(td)) < 2 * MINUTE && e.name === name, `${td}: ${new Date(e.ms).toISOString()} ${e.name}`)
  const from = at('2024-01-01T00:00'), first = nextEclipse('solar', from, 1)
  near(first, '2024-04-08T18:18:29', '개기일식')
  near(nextEclipse('solar', at('2025-01-01T00:00'), 1), '2025-03-29T10:48:36', '부분일식')
  near(nextEclipse('solar', at('2012-06-01T00:00'), -1), '2012-05-20T23:53:54', '금환일식')
  near(nextEclipse('solar', at('1919-05-01T00:00'), 1), '1919-05-29T13:08:55', '개기일식')
  near(nextEclipse('lunar', at('2024-10-01T00:00'), 1), '2025-03-14T06:59:56', '개기월식')
  near(nextEclipse('lunar', at('2026-09-30T00:00'), -1), '2026-08-28T04:14:04', '부분월식')
  assert.ok(nextEclipse('lunar', at('2024-03-20T00:00'), 1).ms > at('2024-09-01T00:00')) // 2024-03-25 는 반영월식
  for (const kind of ['solar', 'lunar']) for (const dir of [1, -1]) { // 찾아간 식에서 조금 앞뒤로 흐른 뒤에 눌러도 다음 것으로 간다
    const a = nextEclipse(kind, from, dir)
    for (const drift of [-36e5, 0, 36e5]) { const b = nextEclipse(kind, a.ms + drift, dir, a.ms); assert.ok((b.ms - a.ms) * dir > DAY, `${kind} ${dir} ${drift}`) }
  }
  for (const days of [3, 100]) for (const dir of [1, -1]) assert.ok(Math.abs(nextEclipse('solar', first.ms - dir * days * DAY, dir, first.ms).ms - first.ms) < MINUTE) // 멀리 흐른 뒤에는 그 식으로 돌아간다
  near(nextEclipse('solar', at('2024-10-01T22:20'), 1, at('2024-10-01T22:20')), '2024-10-02T18:46:13', '금환일식') // seen 이 하루 안의 플레어여도 식을 건너뛰지 않는다
  near(nextEclipse('solar', at('2024-10-03T12:18'), -1, at('2024-10-03T12:18')), '2024-10-02T18:46:13', '금환일식')
  for (const kind of ['solar', 'lunar']) for (let e = nextEclipse(kind, from, 1), k = 0; k < 40; k++, e = nextEclipse(kind, e.ms, 1, e.ms)) for (const m of [1, 5, 12]) { // 삭이나 망은 지나고 최대는 아직인 몇 분에도 놓치지 않는다
    assert.ok(Math.abs(nextEclipse(kind, e.ms - m * MINUTE, 1).ms - e.ms) < MINUTE / 2, `${kind} ${new Date(e.ms).toISOString()} ${m}분 전`)
  }
  assert.ok(Math.abs(nextEclipse('lunar', at('1948-11-09T13:33:48'), -1).ms - at('1948-04-23T13:39')) < 5 * MINUTE)
  assert.ok(nextEclipse('solar', MIN_MS, -1) === null && nextEclipse('solar', MAX_MS, 1) === null && nextEclipse('lunar', MIN_MS, -1) === null && nextEclipse('lunar', MAX_MS, 1) === null)
  let n = 0, last = MIN_MS
  for (let e = nextEclipse('solar', MIN_MS, 1); e; e = nextEclipse('solar', e.ms, 1, e.ms)) n++, assert.ok(e.ms > last && e.ms <= MAX_MS), last = e.ms
  let back = 0
  for (let e = nextEclipse('solar', MAX_MS, -1); e; e = nextEclipse('solar', e.ms, -1, e.ms)) back++
  assert.deepEqual([n, back], [452, 452])
})
