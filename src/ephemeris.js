import { AstroTime, GeoMoon, HelioVector, JupiterMoons, KM_PER_AU, RotateVector, RotationAxis, Rotation_EQD_EQJ, Rotation_EQJ_ECL, SiderealTime, Vector } from 'astronomy-engine'
import { BODY } from './bodies.js'

const D2R = Math.PI / 180, DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12)
const EQJ_ECL = Rotation_EQJ_ECL()
// Date 로 만들면 1ms 미만이 잘리므로 날짜 수로 만든다.
const time = ms => new AstroTime((ms - J2000) / DAY)
const ecl = v => { const e = RotateVector(EQJ_ECL, v); return [e.x, e.y, e.z] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const memo = fn => { // 천체마다 마지막 시각 하나만 기억한다
  const last = {}
  return (id, ms) => (last[id]?.ms === ms ? last[id] : (last[id] = { ms, v: fn(id, ms) })).v
}

// ---- 위치: 모천체 기준 황도 J2000 km. ----
let jup = {}
const jupiterMoons = ms => jup.ms === ms ? jup : (jup = { ms, ...JupiterMoons(time(ms)) })
function rawRelative(id, ms) {
  if (id === 'sun') return [0, 0, 0]
  const { parent } = BODY[id]
  const v = parent === 'jupiter' ? jupiterMoons(ms)[id] : id === 'moon' ? GeoMoon(time(ms)) : HelioVector(engineName(id), time(ms))
  return ecl(v).map(x => x * KM_PER_AU)
}
const engineName = id => id[0].toUpperCase() + id.slice(1)
const relative = memo(rawRelative)
export const relativeKm = (id, ms) => [...relative(id, ms)]
export function positionKm(id, ms) {
  const { parent } = BODY[id], r = relativeKm(id, ms)
  return parent ? r.map((x, i) => x + relative(parent, ms)[i]) : r
}

// 처음과 끝이 만나고 floor(n/2)번째 점이 정확히 ms 의 위치인 한 공전.
// 섭동 때문에 한 바퀴 뒤에 제자리로 오지 않으므로 그 차이를 ms 에서 먼 쪽일수록 많이 나눠 메운다.
export function orbitPathKm(id, ms, n) {
  const { orbitDays, orbitYears } = BODY[id], step = (orbitDays ?? orbitYears * 365.25) * DAY / (n - 1), mid = n >> 1
  const out = new Float64Array(3 * n)
  for (let k = 0; k < n; k++) out.set(rawRelative(id, ms + (k - mid) * step), 3 * k)
  const gap = sub(out.slice(-3), out)
  for (let i = 0; i < 3 * n; i++) out[i] -= gap[i % 3] * (Math.floor(i / 3) - mid) / (n - 1)
  return out
}

export function info(id, ms) {
  const p = positionKm(id, ms)
  return {
    distSunKm: Math.hypot(...p),
    distEarthKm: Math.hypot(...sub(p, positionKm('earth', ms))),
    speedKms: Math.hypot(...sub(rawRelative(id, ms + 6e4), rawRelative(id, ms - 6e4))) / 120, // 모천체 기준 공전 속도
  }
}

// ---- 자전 ----
// astronomy-engine 에 없는 목성 위성: reference/jpl/pck00011.tpc 의 BODY501~504.
// J1~J8: [도, 도/율리우스세기]. 항: [J 번호, 적경 sin, 적위 cos, W sin]
const J = [[73.32, 91472.9], [24.62, 45137.2], [283.90, 4850.7], [355.80, 1191.3], [119.90, 262.1], [229.80, 64.3], [352.25, 2382.6], [113.35, 6070.0]]
const GALILEAN = {
  io: { ra: 268.05, dec: 64.50, w: [200.39, 203.4889538], terms: [[3, 0.094, 0.040, -0.085], [4, 0.024, 0.011, -0.022]] },
  europa: { ra: 268.08, dec: 64.51, w: [36.022, 101.3747235], terms: [[4, 1.086, 0.468, -0.980], [5, 0.060, 0.026, -0.054], [6, 0.015, 0.007, -0.014], [7, 0.009, 0.002, -0.008]] },
  ganymede: { ra: 268.20, dec: 64.57, w: [44.064, 50.3176081], terms: [[4, -0.037, -0.016, 0.033], [5, 0.431, 0.186, -0.389], [6, 0.091, 0.039, -0.082]] },
  callisto: { ra: 268.72, dec: 64.83, w: [259.51, 21.5710715], terms: [[5, -0.068, -0.029, 0.061], [6, 0.590, 0.254, -0.533], [8, 0.010, -0.004, -0.009]] },
}
function poleAndSpin(id, t) { // [적경, 적위, W] 도
  const g = GALILEAN[id]
  if (!g) { const a = RotationAxis(engineName(id), t); return [a.ra * 15, a.dec, a.spin] } // a.ra 는 시간 단위
  const T = t.tt / 36525
  let ra = g.ra - 0.009 * T, dec = g.dec + 0.003 * T, w = g.w[0] + g.w[1] * t.tt
  for (const [j, a, d, p] of g.terms) {
    const th = (J[j - 1][0] + J[j - 1][1] * T) * D2R
    ra += a * Math.sin(th); dec += d * Math.cos(th); w += p * Math.sin(th)
  }
  return [ra, dec, w]
}
// 황도 J2000 에서 본 [본초자오선 방향, 북극 방향]
const axes = memo((id, ms) => {
  const t = time(ms)
  if (id === 'earth') { // RotationAxis 의 지구 적경은 극 근처라 불안정하다(reference/README.md 3번)
    const R = Rotation_EQD_EQJ(t), th = SiderealTime(t) * 15 * D2R
    return [[Math.cos(th), Math.sin(th), 0], [0, 0, 1]].map(v => ecl(RotateVector(R, new Vector(...v, t))))
  }
  const [ra, dec, w] = poleAndSpin(id, t).map(x => x * D2R)
  const north = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]
  const node = [-Math.sin(ra), Math.cos(ra), 0], m = cross(north, node)
  const prime = node.map((q, i) => q * Math.cos(w) + m[i] * Math.sin(w))
  return [prime, north].map(v => ecl(new Vector(...v, t)))
})

const toScene = ([x, y, z]) => [x, z, -y]
export function orientation(id, ms) {
  const [x, y] = axes(id, ms).map(toScene), z = cross(x, y) // 행렬의 열
  // 4·q·qᵀ 의 네 행은 모두 q 에 비례한다. 대각 성분이 가장 큰 행을 쓰면 0 으로 나누지 않는다.
  const rows = [
    [1 + x[0] - y[1] - z[2], y[0] + x[1], z[0] + x[2], y[2] - z[1]],
    [y[0] + x[1], 1 - x[0] + y[1] - z[2], z[1] + y[2], z[0] - x[2]],
    [z[0] + x[2], z[1] + y[2], 1 - x[0] - y[1] + z[2], x[1] - y[0]],
    [y[2] - z[1], z[0] - x[2], x[1] - y[0], 1 + x[0] + y[1] + z[2]],
  ]
  const q = rows.reduce((a, r, i) => r[i] > a[1] ? [r, r[i]] : a, [null, 0])[0], len = Math.hypot(...q)
  return q.map(c => c / len)
}

// 황도 J2000 방향 v 가 바로 위에 보이는 곳의 [동경 −180~180, 행성중심위도]
function lonLatUnder(id, ms, v) {
  const [prime, north] = axes(id, ms), x = dot(v, prime), y = dot(v, cross(north, prime))
  return [Math.atan2(y, x) / D2R, Math.atan2(dot(v, north), Math.hypot(x, y)) / D2R]
}
export const subsolarLonLat = (id, ms) => lonLatUnder(id, ms, positionKm(id, ms).map(x => -x))
// 지구 바로 아래의 카링턴 경도 0~360. 광행시간을 넣지 않아 천문 연감 값보다 약 0.08° 작다(빛이 오는 8.3분의 자전).
export const sunL0 = ms => (lonLatUnder('sun', ms, positionKm('earth', ms))[0] + 360) % 360
