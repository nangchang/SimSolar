import { AstroTime, GeoMoon, HelioVector, JupiterMoons, KM_PER_AU, RotateVector, RotationAxis, Rotation_EQD_EQJ, Rotation_EQJ_ECL, SiderealTime, Vector } from 'astronomy-engine'
import { eccentric, onOrbit, place } from './birth/orbits.js'
import { BODY, MAX_MS, MIN_MS } from './bodies.js'
import { COMET_TRACKS } from './comets.js'
import { DWARF_TRACKS } from './dwarfs.js'
import { AHEAD, PAST, eraOf } from './era.js'
import { isPast, myr, secondsLeft } from './past/clock.js'
import { G, LEAVE, LOCKED, anomaly, elements, exists, leavingKm, theiaKm, toKm } from './past/history.js'
import { probeState } from './probes.js'
import { trackAt, unpackGrid } from './track.js'

const D2R = Math.PI / 180, DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12)
const EQJ_ECL = Rotation_EQJ_ECL()
const isProbe = id => BODY[id].kind === 'probe'
// Date 로 만들면 1ms 미만이 잘리므로 날짜 수로 만든다.
export const time = ms => new AstroTime((ms - J2000) / DAY)
const ecl = v => { const e = RotateVector(EQJ_ECL, v); return [e.x, e.y, e.z] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const memo = fn => { // 천체마다 마지막 시각 하나만 기억한다
  const last = {}
  return (id, ms) => (last[id]?.ms === ms ? last[id] : (last[id] = { ms, v: fn(id, ms) })).v
}

// ---- 위치: 모천체 기준 황도 J2000 km. ----
let jup = {}
const jupiterMoons = ms => jup.ms === ms ? jup : (jup = { ms, ...JupiterMoons(time(ms)) })
const GRIDS = { ...Object.fromEntries(Object.entries(DWARF_TRACKS).map(([id, g]) => [id, unpackGrid(g)])), ...COMET_TRACKS }
// 명왕성에서 카론까지. 서로 경도 0° 쪽을 마주 보며 거의 원으로 돈다(이심률 0.0002).
const CHARON_KM = 19596, CHARON_SHARE = BODY.charon.mass / (BODY.charon.mass + BODY.pluto.mass)
function rawRelative(id, ms) {
  if (id === 'sun') return [0, 0, 0]
  const { parent } = BODY[id], grid = GRIDS[id]
  if (grid) return trackAt(grid.times, grid.states, 0, grid.times.length, time(ms).tt).slice(0, 3)
  if (id === 'charon') return axes('pluto', ms)[0].map(x => x * CHARON_KM)
  if (id === 'pluto') { // HelioVector 는 카론과의 질량 중심이다
    const toCharon = axes('pluto', ms)[0]
    return ecl(HelioVector('Pluto', time(ms))).map((x, i) => x * KM_PER_AU - toCharon[i] * CHARON_KM * CHARON_SHARE)
  }
  const v = parent === 'jupiter' ? jupiterMoons(ms)[id] : id === 'moon' ? GeoMoon(time(ms)) : HelioVector(engineName(id), time(ms))
  return ecl(v).map(x => x * KM_PER_AU)
}
const engineName = id => id[0].toUpperCase() + id.slice(1)
// 1900년보다 앞(옛 시대)은 src/past/ 의, 2100년보다 뒤(먼 미래)는 src/future/ 의 재구성이다. 그때의 요소는 맞닿는 해의 접촉 궤도에서 이어지므로 이 순간 자리가 이어진다.
const ends = { [MIN_MS]: {}, [MAX_MS]: {} }
const end = (id, edge = MIN_MS) => ends[edge][id] ??= elements(rawRelative(id, edge), velocityKms(id, edge), G * (BODY[BODY[id].parent].mass + (BODY[id].mass ?? 0)))
// 옛 시대와 먼 미래의 궤도 요소 { a(km), e, inc, node, peri, mean }. ms 가 1900년이면 끝의 요소다.
export const orbitOf = memo((id, ms) => { const era = eraOf(ms) ?? PAST; return era.orbit(id, era.t(ms), BODY[id].kind !== 'gone' && end(id, era.edge)) })
function pastRelative(id, ms) {
  const t = myr(ms)
  if (!exists(id, t)) return null
  if (id === 'sun') return [0, 0, 0]
  if (id === 'theia') return theiaKm(t)
  if (id === 'lost' && t > LEAVE) return leavingKm(t)
  const o = orbitOf(id, ms)
  return toKm(place(o, o.mean))
}
const aheadRelative = (id, ms) => !AHEAD.exists(id, AHEAD.t(ms)) ? null : id === 'sun' ? [0, 0, 0] : AHEAD.placeKm(id, AHEAD.t(ms), orbitOf(id, ms))
// 옛 시대에 1900년의 자세에서 북극 둘레로 더 돈 각. 한쪽 면만 보이는 위성(과 명왕성)은 궤도를 따라 돌고, 나머지는 보기용이다.
function farTurn(id, ms, { edge }) {
  const k = id === 'pluto' ? 'charon' : id
  return LOCKED.has(k) ? anomaly(orbitOf(k, ms)) - anomaly(end(k, edge)) : (edge === MIN_MS ? -0.4 * secondsLeft(ms) : AHEAD.spinAt(AHEAD.t(ms))) * Math.sign(BODY[id].rotationDays)
}
const relative = memo((id, ms) => BODY[id].kind === 'comet' && eraOf(ms) ? null : isPast(ms) ? pastRelative(id, ms) : ms > MAX_MS ? aheadRelative(id, ms) : BODY[id].kind === 'gone' ? null : rawRelative(id, ms))
export const relativeKm = (id, ms) => relative(id, ms) && [...relative(id, ms)]
// 탐사선은 자료를 받기 전이거나 기간 밖이면 null. 받은 뒤에 나타나야 하므로 null 을 기억해 두지 않는다. 옛 시대에 아직 없거나 사라진 천체도 null 이다.
export function positionKm(id, ms) {
  if (isProbe(id)) return eraOf(ms) ? null : probeState(id, ms)?.pos ?? null
  const { parent } = BODY[id], r = relativeKm(id, ms)
  return r && parent ? r.map((x, i) => x + relative(parent, ms)[i]) : r
}

// 햇빛을 가리는 천체 by 의 자리. id 의 중심 기준 황도 J2000 km. 지금 id 에 닿는 빛이 by 곁을 지나던 때(달은 1.3초 전)의 것이다.
// 그 사이 둘 다 태양을 돌아 움직이므로, 지금 자리를 쓰면 지구에서 그림자가 약 35km 어긋난다.
const LIGHT_KMS = 299792.458
export const AIR_KM = 88 // 지구의 대기도 햇빛을 막아 월식의 그림자를 키운다. Astronomy Engine 과 같은 값
export function shadeKm(id, by, ms) {
  const p = positionKm(id, ms), d = Math.hypot(...sub(positionKm(by, ms), p))
  return sub(positionKm(by, ms - d / LIGHT_KMS * 1000), p)
}

// 처음과 끝이 만나고 floor(n/2)번째 점이 정확히 ms 의 위치인 한 공전.
// 섭동 때문에 한 바퀴 뒤에 제자리로 오지 않으므로 그 차이를 ms 에서 먼 쪽일수록 많이 나눠 메운다.
export function orbitPathKm(id, ms, n) {
  if (eraOf(ms)) { // 타원 그대로. floor(n/2)번째가 지금 자리다
    const o = orbitOf(id, ms), at = onOrbit(o), out = new Float64Array(3 * n)
    for (let k = 0; k < n; k++) out.set(toKm(at(o.mean + 2 * Math.PI * (k - (n >> 1)) / (n - 1))), 3 * k)
    return out
  }
  if (BODY[id].kind === 'comet') { // 길쭉한 궤도를 시간으로 고르게 나누면 근일점을 뭉텅 건너뛴다. 그때의 타원을 이심 근점각으로 고르게 나눈다
    const o = elements(rawRelative(id, ms), velocityKms(id, ms), G * BODY.sun.mass), at = onOrbit(o), E0 = eccentric(o.mean, o.e), out = new Float64Array(3 * n)
    for (let k = 0; k < n; k++) { const E = E0 + 2 * Math.PI * (k - (n >> 1)) / (n - 1); out.set(toKm(at(E - o.e * Math.sin(E))), 3 * k) }
    return out
  }
  const { orbitDays, orbitYears } = BODY[id], step = (orbitDays ?? orbitYears * 365.25) * DAY / (n - 1), mid = n >> 1
  const out = new Float64Array(3 * n)
  for (let k = 0; k < n; k++) out.set(rawRelative(id, ms + (k - mid) * step), 3 * k)
  const gap = sub(out.slice(-3), out)
  for (let i = 0; i < 3 * n; i++) out[i] -= gap[i % 3] * (Math.floor(i / 3) - mid) / (n - 1)
  return out
}

// 모천체 기준 공전 속도 [x, y, z] km/s
export const velocityKms = (id, ms) => sub(rawRelative(id, ms + 6e4), rawRelative(id, ms - 6e4)).map(x => x / 120)

// 탐사선이 1초에 그 천체까지 거리의 몇 배를 가는가. 그 천체가 하늘에서 1초에 도는 각(rad)은 이보다 크지 않다.
export function pace(id, body, ms) {
  const from = t => sub(positionKm(id, t), positionKm(body, t)), r = from(ms)
  return Math.hypot(...sub(from(ms + 1000), r)) / Math.hypot(...r)
}

// 탐사선의 speedKms 는 태양 기준이고, near 는 중력권 안에 있는 행성(또는 명왕성)의 중심에서 잰 거리와 속력이다.
export function info(id, ms) {
  const probe = isProbe(id) ? probeState(id, ms) : null, p = positionKm(id, ms)
  if (!p) return null
  const near = probe?.near
  return {
    distSunKm: Math.hypot(...p),
    distEarthKm: Math.hypot(...sub(p, positionKm('earth', ms))),
    speedKms: Math.hypot(...probe?.vel ?? velocityKms(id, ms)),
    ...probe && { near: near && { id: near.id, distKm: Math.hypot(...near.rel), speedKms: Math.hypot(...near.vel) } },
  }
}

// ---- 자전 ----
// astronomy-engine 에 없는 천체. 목성 위성, 세레스, 카론: reference/jpl/pck00011.tpc. 하우메아, 마케마케, 에리스: 논문값과 가정(reference/README.md 15번).
// ra, dec: J2000 북극 [도, 도/율리우스세기], w: 본초자오선 [도, 도/일]. terms 는 목성 위성의 흔들림이다.
// J1~J8: [도, 도/율리우스세기]. 항: [J 번호, 적경 sin, 적위 cos, W sin]
const J = [[73.32, 91472.9], [24.62, 45137.2], [283.90, 4850.7], [355.80, 1191.3], [119.90, 262.1], [229.80, 64.3], [352.25, 2382.6], [113.35, 6070.0]]
const SPIN = {
  io: { ra: [268.05, -0.009], dec: [64.50, 0.003], w: [200.39, 203.4889538], terms: [[3, 0.094, 0.040, -0.085], [4, 0.024, 0.011, -0.022]] },
  europa: { ra: [268.08, -0.009], dec: [64.51, 0.003], w: [36.022, 101.3747235], terms: [[4, 1.086, 0.468, -0.980], [5, 0.060, 0.026, -0.054], [6, 0.015, 0.007, -0.014], [7, 0.009, 0.002, -0.008]] },
  ganymede: { ra: [268.20, -0.009], dec: [64.57, 0.003], w: [44.064, 50.3176081], terms: [[4, -0.037, -0.016, 0.033], [5, 0.431, 0.186, -0.389], [6, 0.091, 0.039, -0.082]] },
  callisto: { ra: [268.72, -0.009], dec: [64.83, 0.003], w: [259.51, 21.5710715], terms: [[5, -0.068, -0.029, 0.061], [6, 0.590, 0.254, -0.533], [8, 0.010, -0.004, -0.009]] },
  ceres: { ra: [291.418, 0], dec: [66.764, 0], w: [170.650, 952.1532] },
  charon: { ra: [132.993, 0], dec: [-6.163, 0], w: [122.695, 56.3625225] },
  haumea: { ra: [285.1, 0], dec: [-10.6, 0], w: [253.13, 2206.704346] },
  makemake: { ra: [276.5, 0], dec: [-9.2, 0], w: [0, 378.505777] },
  eris: { ra: [36.17, 0], dec: [44.51, 0], w: [291.84, 22.80516301] },
  halley: { ra: [0, 0], dec: [90, 0], w: [0, 360 / 2.2] }, // 보기용. 실제 자전은 축이 흔들려 복잡하다
}
function poleAndSpin(id, t) { // [적경, 적위, W] 도
  const g = SPIN[id]
  if (!g) { const a = RotationAxis(engineName(id), t); return [a.ra * 15, a.dec, a.spin] } // a.ra 는 시간 단위
  const T = t.tt / 36525
  let ra = g.ra[0] + g.ra[1] * T, dec = g.dec[0] + g.dec[1] * T, w = g.w[0] + g.w[1] * t.tt
  for (const [j, a, d, p] of g.terms ?? []) {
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

// 탐사선: +y(주 안테나)가 지구를, 파커의 방열판은 태양을 향한다. 나머지 두 축의 방향은 기록이 아니라 황도 북극에 맞춰 정한 것이다.
function probeAxes(id, ms) {
  const p = positionKm(id, ms)
  if (!p) return null
  const unit = v => v.map(x => x / Math.hypot(...v)), y = unit(id === 'parker' ? p.map(x => -x) : sub(positionKm('earth', ms), p))
  return [unit(cross(y, Math.abs(y[2]) < 0.999 ? [0, 0, 1] : [1, 0, 0])), y]
}

const toScene = ([x, y, z]) => [x, z, -y]
export function orientation(id, ms) {
  const era = eraOf(ms)
  if (era) { // 자전축은 맞닿는 해의 것이고, 도는 각만 보기용이다
    if (isProbe(id)) return null
    if (BODY[id].kind === 'gone') return [0, 0, 0, 1]
    const [x, y, z, w] = orientation(id, era.edge), a = farTurn(id, ms, era) / 2, s = Math.sin(a), c = Math.cos(a)
    return [x * c - z * s, y * c + w * s, z * c + x * s, w * c - y * s] // 오른쪽에 +y 둘레의 회전을 곱한다
  }
  const pair = isProbe(id) ? probeAxes(id, ms) : axes(id, ms)
  if (!pair) return null
  const [x, y] = pair.map(toScene), z = cross(x, y) // 행렬의 열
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
