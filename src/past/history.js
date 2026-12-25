// 옛 시대의 재구성: 천체마다 생긴 때와 자리, 그 뒤 궤도가 옮겨 간 길, 자란 정도. 모두 시각만의 함수다. 근거는 reference/README.md 19번.
// 계산이 아니라 가설에서 고른 몇 점을 매끄럽게 이은 것이고, 끝은 1900년의 실제 궤도와 정확히 맞는다.
// 궤도 위의 어디에 있었는지는 아무도 모른다. 막대를 따라 보기 좋은 빠르기로 돌리되, 1900년에 실제 자리에 오게 한다.
import { place } from '../birth/orbits.js'
import { approach, giantMass, radiusOf, starMass, sunAt } from '../birth/model.js'
import { BODY } from '../bodies.js'
import { IMPACT, SHAKE, TURN, line, secondsAt } from './clock.js'

const AU = 149597870.7, D2R = Math.PI / 180, TAU = 2 * Math.PI, HOUR = 1 / 8766e6 // 백만 년
export const G = 6.6743e4 // km³/s² ÷ 10²⁴ kg
const { cos, sin, hypot, sqrt } = Math
const clamp = x => Math.min(1, Math.max(0, x)), ease = x => { const u = clamp(x); return u * u * (3 - 2 * u) }

// 1900년의 자리 r 과 속도 v 에서 접촉 궤도 요소를 구한다. place() 의 역이다. a 의 단위는 r 과 같다.
export function elements(r, v, mu) {
  const d = hypot(...r), h = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]], hh = hypot(...h)
  const a = 1 / (2 / d - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) / mu), rv = r[0] * v[0] + r[1] * v[1] + r[2] * v[2]
  const inc = Math.acos(h[2] / hh), node = Math.atan2(h[0], -h[1]), ec = 1 - d / a, es = rv / sqrt(mu * a), e = hypot(ec, es), E = Math.atan2(es, ec)
  const lat = Math.atan2(r[2] / sin(inc), r[0] * cos(node) + r[1] * sin(node)), nu = Math.atan2(sqrt(1 - e * e) * es, ec - e * e)
  return { a, e, inc, node, peri: lat - nu, mean: E - es }
}

// ---- 궤도가 옮겨 간 길 ----
// 한 줄은 [t, 궤도 크기, 이심률, 기울기(도)]. 비운 값은 지금 값이고, 마지막 줄은 늘 비운다. 단위는 행성이 AU, 위성이 모천체의 반지름.
// born: 처음 보이는 때. 확실한 때를 모르는 것은 가설이 말하는 범위에서 고른 값이다.
// 거대 행성은 불안정까지 발표된 계산 하나(Nesvorný 2018, Fig. 3. 다섯째 행성이 있었다는 전제)를 읽은 값이고, 그 뒤 지금 궤도까지는 이은 것이다. 달은 217 부터 Farhat 외 2022 의 표를 따르고, 그 앞은 조석의 식(궤도 크기의 6.5제곱이 시간에 비례)으로 이었다.
const S = SHAKE, M = IMPACT
const HISTORY = {
  sun: { born: -.15 },
  jupiter: { born: .1, path: [[.1, 5.47, .01, .3], [8, 5.45, .01, .3], [S - .2, 5.4, .03, .4], [S, 5.09, .065, 1], [S + 190]] },
  saturn: { born: 1.05, path: [[1, 7.5, .01, .3], [8, 7.5, .01, .3], [S - .2, 7.56, .04, .4], [S, 9.09, .1, 1.5], [S + 190]] },
  uranus: { born: 1.1, path: [[1, 16.1, .01, .3], [5, 16.1, .01, .3], [8, 16.7, .01, .3], [S - .2, 17.2, .03, .4], [S, 17, .19, 1.5], [20, 17.6, .15], [30, 18, .12], [60, 18.8, .11], [100, 19.1, .1], [250]] },
  neptune: { born: 1.3, path: [[1, 22.2, .01, .3], [5, 22.2, .01, .3], [6, 24, .01, .3], [8, 25.8, .01, .3], [10, 26.9, .01, .3], [S - .2, 27.7, .02, .4], [S, 28.1, .14, 1], [20, 28.6, .066], [30, 29, .04], [55, 29.7, .031], [105, 30, .018], [250]] },
  lost: { born: 1.1, gone: S, path: [[1, 10.1, .01, .3], [5, 10.1, .01, .3], [S - .28, 10.7, .03, .4], [S - .2, 6.5, .42, 12], [S, 13, .55, 28]] },
  mercury: { born: .5, path: [[.5, .62, .03, 1], [3, .62, .03, 1], [10, .52, .05, 2], [30, .45, .1, 4], [100]] },
  venus: { born: .5, path: [[.5, .75, .02, .5], [S, .745, .04, 1], [30, .735, .05, 2], [200]] },
  earth: { born: .5, path: [[.5, 1, .02, .5], [S, 1, .04, 1], [30, 1, .05, 2], [200]] },
  mars: { born: .5, path: [[.5, 1.12, .02, .5], [4, 1.12, .02, .5], [10, 1.52, .08], [200]] },
  moon: { born: M + 3e-7, path: [[M, 3.8, .02], [M + 1e-4, 4, .02], [M + .001, 4.86, .02], [M + .01, 6.7, .03], [M + .1, 9.55, .03], [M + 1, 13.6, .04], [M + 10, 19.4], [217, 29.57], [267, 31.24], [367, 32.85], [567, 34.85], [767, 36.61], [1067, 39.56], [1157, 41.01], [1217, 43.72], [1267, 45.49], [1367, 46.66], [1567, 48.09], [2107, 50.25], [2567, 51.57], [3167, 53.19], [3567, 54.49], [3947, 55.94], [4067, 57.43], [4167, 57.64], [4467, 59.55], [4567.3]] },
  io: { born: 4, path: [[4, 8, .002], [4.15]] },
  europa: { born: 4.15, path: [[4.15, 10, .002], [4.3]] },
  ganymede: { born: 4.3, path: [[4.3, 17, .002], [4.6]] },
  callisto: { born: 4.4, path: [[4.4, 27, .007], [4.9]] },
  ceres: { born: 2, path: [[2, 8.8, .02, .5], [3, 8.8, .02, .5], [3.7]] },
  // 해왕성이 바깥 원반을 뚫고 나아가며 차례로 흩뜨린다. 처음 자리의 순서에는 근거가 없다
  eris: { born: 3.5, path: [[3.5, 25, .015, 1], [6.2, 25.2, .03, 1], [9, 31, .22, 5], [S, 36, .32, 7], [25, 60, .53, 18], [45, 67, .55, 39], [100]] },
  pluto: { born: 3.5, path: [[3.5, 26, .015, 1], [7.2, 26.2, .03, 1], [S, 30, .15, 5], [20, 34, .2, 10], [45, 38.5, .215, 15], [100, 39.3, .24, 16.5], [200]] },
  haumea: { born: 3.5, path: [[3.5, 27, .015, 1], [8, 27.2, .03, 1], [S + 1, 31, .2, 7], [16, 40, .27, 18], [22, 43.1, .12, 28], [150, 43.1, .12, 28], [3650]] },
  makemake: { born: 3.5, path: [[3.5, 28.5, .015, 1], [S, 28.7, .03, 2], [15, 38, .28, 12], [19, 45.2, .26, 27], [26, 45.5, .16, 29], [200]] },
  charon: { born: 8, path: [[8, 4, .2], [8.01, 8.1, .2], [8.1, 11.6, .2], [8.6, 15.2, .15], [9]] },
  theia: { born: M - 6 * HOUR, gone: M + 2.5 * HOUR },
}
export const bornAt = id => HISTORY[id].born
export const exists = (id, t) => id === 'sun' || t >= HISTORY[id].born && t < (HISTORY[id].gone ?? Infinity) // 태양의 자리는 구름의 가운데라 막대의 맨 앞에도 있다
const since = (id, t) => secondsAt(t) - secondsAt(HISTORY[id].born) // 생긴 뒤 재생에 걸린 초
export const fadeAt = (id, t) => HISTORY[id] ? ease(since(id, t) / 1.2) * (id === 'lost' ? 1 - ease((secondsAt(t) - secondsAt(SHAKE) + .8) / .8) : 1) : 1 // 점과 빛무리가 나타나고 사라지는 정도. 탐사선은 여기에 없다
// 전체 보기에 담을 크기(AU): 구름에서 원반으로, 다시 지금의 행성계로
export const stageAU = t => {
  const keys = [[-.17, 6000], [.1, 96], [5, 48], [SHAKE + 90, 30.07]], k = keys.findIndex(q => t < q[0])
  if (k < 0) return 30.07
  const [p, q] = [keys[k - 1] ?? keys[0], keys[k]], u = p === q ? 0 : ease((secondsAt(t) - secondsAt(p[0])) / (secondsAt(q[0]) - secondsAt(p[0])))
  return p[1] ** (1 - u) * q[1] ** u
}

// 줄 사이는 넘치거나 멈칫거리지 않는 곡선으로 잇는다(Fritsch·Carlson 의 단조 3차식). 가로축은 재생 시간이다.
function track(id, end) { // end: 1900년의 요소
  const { path } = HISTORY[id], unit = BODY[id].parent === 'sun' ? AU : BODY[BODY[id].parent].radiusKm[0], n = path.length
  const x = path.map(q => secondsAt(q[0]))
  const y = path.map(([, a, e, i]) => [Math.log(a ? a * unit : end.a), e ?? end.e, i === undefined ? end.inc : i * D2R])
  const slope = y.map((_, k) => [0, 1, 2].map(c => {
    if (k === 0 || k === n - 1) return 0
    const l = (y[k][c] - y[k - 1][c]) / (x[k] - x[k - 1]), r = (y[k + 1][c] - y[k][c]) / (x[k + 1] - x[k])
    return l * r > 0 ? 2 * l * r / (l + r) : 0
  }))
  return { x, y, slope }
}
const tracks = {}
export function orbitAt(id, s, end) { // s: 막대의 처음부터 잰 초 → { a(km), e, inc } 와 end 의 방향
  const { x, y, slope } = tracks[id] ??= track(id, end), k = Math.max(0, x.findLastIndex(v => s >= v))
  const [a, e, inc] = k === x.length - 1 || s <= x[0] ? y[k] : y[k].map((p, c) => {
    const h = x[k + 1] - x[k], u = (s - x[k]) / h, v = 1 - u
    return p * v * v * (1 + 2 * u) + y[k + 1][c] * u * u * (3 - 2 * u) + h * u * v * (slope[k][c] * v - slope[k + 1][c] * u)
  })
  return { a: Math.exp(a), e, inc, node: end.node, peri: end.peri, mean: 0 }
}

// ---- 도는 자리: 1900년의 자리에서 거꾸로 각속도를 쌓은 표 ----
const LAP = 3, STEP = 1 / 30 // 가장 빠른 각속도(라디안/초), 표의 간격(초)
const MOONS = { moon: 1, io: 2.4, europa: 1.2, ganymede: .6, callisto: .26, charon: .8 } // 지금 거리에서 위성이 재생 1초에 도는 각. 갈릴레이 위성은 실제의 비를 따른다
const tables = {}
let knots // 표의 매듭마다의 초. 모든 천체가 함께 쓴다
function meanAt(id, s, end) {
  const n = Math.ceil(line.total / STEP), speed = k => {
    const { a } = orbitAt(id, knots[k], end)
    return Math.min(LAP, MOONS[id] ? MOONS[id] * (a / end.a) ** -1.5 : TURN * (a / AU) ** -1.5)
  }
  let q = tables[id]
  if (!q) {
    knots ??= Float64Array.from({ length: n + 1 }, (_, k) => secondsAt(line.timeAt(Math.min(1, k * STEP / line.total))))
    q = tables[id] = { w: Float64Array.from({ length: n + 1 }, (_, k) => speed(k)), sum: new Float64Array(n + 1) }
    for (let k = n - 1; k >= 0; k--) q.sum[k] = q.sum[k + 1] + (q.w[k] + q.w[k + 1]) / 2 * STEP
  }
  const x = Math.min(n, s / STEP), k = Math.min(n - 1, Math.floor(x)), f = 1 - (x - k) // 다음 매듭까지 남은 만큼
  const left = f * (q.w[k + 1] + (q.w[k] - q.w[k + 1]) * f / 2) * STEP
  const over = (n * STEP - line.total) * q.w[n] // 표의 끝은 막대의 끝을 조금 지난다
  return (end.mean - q.sum[k + 1] - left + over) % TAU
}
const LOST = { a: 13 * AU, e: .5, inc: .4, node: .7, peri: 1.3, mean: 0 } // 끝이 지금에 닿지 않는 천체의 방향. 고른 값이다
export const pastOrbit = (id, t, end) => { const s = secondsAt(t), o = orbitAt(id, s, end || LOST); o.mean = meanAt(id, s, end || LOST); return o }
export const toKm = p => [p[0], -p[2], p[1]] // place() 의 화면 좌표 → 황도 좌표
export const LOCKED = new Set(Object.keys(MOONS))
export const anomaly = o => { const [x, , z] = place({ ...o, inc: 0, node: 0, peri: 0 }, o.mean); return Math.atan2(-z, x) } // 근일점에서 잰 각

// ---- 자란 정도 ----
const GIANT = { jupiter: 0, saturn: 1, lost: 2, uranus: 3, neptune: 4 }
// 지금 질량에 대한 비. 자라는 곡선은 가설에 맞춘 모형식이다
export function massAt(id, t) {
  const g = GIANT[id]
  if (g !== undefined) return Math.min(1, giantMass(g, t) / giantMass(g, 100))
  switch (id) {
    case 'sun': return starMass(t)
    case 'mercury': return 1 - Math.exp(-t / 5)
    case 'venus': return 1 - Math.exp(-t / 7)
    case 'earth': return .87 * (1 - Math.exp(-t / 9.5)) + .13 * ease((t - IMPACT) / HOUR / 6) // 나머지는 달을 만든 충돌이 보탠다
    case 'mars': return Math.tanh(t / 1.8) ** 3
    case 'moon': return ease((Math.log10(Math.max(t - IMPACT, HOUR) / HOUR) - 2.2) / 2.4)
    case 'theia': return 1
    case 'ceres': return ease(t - 2)
    case 'pluto': case 'haumea': case 'makemake': case 'eris': return ease((t - 3.5) / 1.3)
    case 'charon': return ease((t - 8) / .15)
    default: return ease((t - HISTORY[id].born) / (HISTORY[id].path.at(-1)[0] - HISTORY[id].born)) // 목성의 위성은 옮겨 가는 동안 자란다
  }
}
// 갓 태어난 목성은 부풀어 있었다. 약 380만 년에 지금의 2배쯤이었다는 값(Batygin·Adams 2025)에서 빠르게 오그라들게 이었다. 다른 거대 행성은 값을 찾지 못해 부풀리지 않는다.
const PUFF = [[3, 0], [4, 1], [4.6, .6], [15, .3], [100, .15], [1000, .05], [4560, 0]]
function puff(t) {
  const k = PUFF.findIndex(q => t < q[0])
  if (k <= 0) return 0
  const [p, q] = [PUFF[k - 1], PUFF[k]]
  return p[1] + (q[1] - p[1]) * Math.log(t / p[0]) / Math.log(q[0] / p[0])
}
// 지금 반지름에 대한 비
export function sizeAt(id, t) {
  const m = Math.max(massAt(id, t), 1e-5), g = GIANT[id] // 0 이면 그 천체를 보는 카메라의 거리도 0 이 된다
  if (id === 'sun') return sunAt(t).R * Math.cbrt(Math.max(m, .05)) * Math.max(.02, ease(since(id, t) / 2)) // 유입이 끝나기 전의 크기는 근거가 없어 만들어 낸 것이다
  if (id === 'theia') return Math.max(.02, ease(since(id, t) / .6))
  return g === undefined ? Math.cbrt(m) : radiusOf(m * giantMass(g, 100)) / radiusOf(giantMass(g, 100)) * (id === 'jupiter' ? 1 + puff(t) : 1)
}

// ---- 사라진 천체의 마지막 ----
// 튕겨 나가는 다섯째 행성: 마지막 6만 년은 그 자리에서 바깥으로 곧장 멀어지게 그린다
export const LEAVE = SHAKE - .06
export function leavingKm(t) {
  const o = pastOrbit('lost', LEAVE), u = (t - LEAVE) / (SHAKE - LEAVE)
  return toKm(place(o, o.mean)).map(x => x * (1 + 50 * u * u))
}
// 테이아: 지구에서 본 자리. 탈출 속도로 45° 스치는 포물선이고, 닿은 뒤에는 묻힌다
export const TOUCH = (sizeAt('earth', IMPACT) + BODY.theia.radiusKm[0] / BODY.earth.radiusKm[0]) * BODY.earth.radiusKm[0]
export function theiaKm(t) {
  const h = (t - IMPACT) / HOUR, R = BODY.earth.radiusKm[0], sink = 1 - ease(h / 2.5)
  return [...approach(h, TOUCH / R).map(x => x * R * sink), 0]
}
