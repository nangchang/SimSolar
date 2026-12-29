import { BODIES, BODY, COMETS, GONE, MAX_MS, MIN_MS, PROBES, RING_KM } from './bodies.js'
import { memo, orbitOf, positionKm, relativeKm } from './ephemeris.js'
import { AHEAD, eraOf, isNow } from './era.js'
import { isPast } from './past/clock.js'

// 크기 배율 s, 거리 압축 지수 p. s=1, p=1 이면 모든 배수가 정확히 1 이라 실제 값 그대로다.
//  · 행성 거리: r' = 1au·(r/1au)^p, 방향 유지.
//  · 행성(과 그 위성)의 반지름 배수: m = min(s, 안쪽 이웃과의 한계, 바깥쪽 이웃과의 한계).
//  · 위성 거리: d' = d + (m−1)·C, C = R·(dmax/R)^¼ (R 모행성 반지름). 모행성과 함께 커지되 큰 m 에서는 간격이 촘촘해진다.
//  · 계의 끝(고리나 바깥 위성)은 A + m·K 이므로, 이웃한 두 계가 최소 간격의 90% 를 채우는 m 이 한계다:
//    m = (0.9·간격(p) − A₁ − A₂)/(K₁ + K₂). 간격은 두 궤도 껍질 사이라 어느 날짜에도 닿지 않는다.
//  · 태양: 수성 근일점(압축 뒤)의 절반까지만 커진다.
//  · 왜소행성과 혜성의 핵: m = s. 위성(카론)은 위와 같다.
//  · 옛 시대(1900년보다 앞): 궤도가 지금과 달라 이웃과의 한계를 그 시각의 궤도로 다시 구하고, C 의 dmax 도 그때의 거리로 줄인다. 1900년에 지금 값과 같아진다.
//  · 먼 미래(2100년보다 뒤): 이웃과의 한계는 태양이 가벼워지며 고르게 넓어진 궤도로 구한다. 흩어지는 궤도는 서로 엇갈려 한계를 정할 수 없다.
//    태양은 지금 크기의 GIANT 배까지 부푸는 동안 그려 온 배수를 서서히 버리고, 그 뒤로는 거리와 똑같이 압축한다. 그래야 삼켜지는 행성의 궤도에 정확히 닿는다.
//    충돌하는 동안은 실제 비율대로 보이게 테이아의 C 는 d 그대로다. 옛 달의 C 는 거리의 0.058제곱으로만 줄여, 갓 생긴 달이 지구 반지름의 2.4배(실제 3.8배)에 놓인다.
//  · 탐사선: 늘 반지름 100km. 커진 천체 속으로 들어가지 않게 민다(아래 scaleProbe).
const AU = 149597870.7
// 1900~2100년 태양 거리의 최소·최대(au), 위성 거리의 최대(km). ephemeris.js 로 훑어 바깥쪽으로 반올림했다. 너무 좁으면 scale.test.js 의 껍질 간격 검사가 실패한다.
const RANGE_AU = {
  mercury: [0.3074, 0.4668], venus: [0.7183, 0.7284], earth: [0.9831, 1.0169], mars: [1.3810, 1.6664],
  jupiter: [4.947, 5.458], saturn: [9.012, 10.071], uranus: [18.28, 20.10], neptune: [29.80, 30.34],
}
const DWARF_AU = { ceres: [2.544, 2.988], pluto: [29.65, 48.94], haumea: [37.80, 51.52], makemake: [38.98, 52.80], eris: [83.93, 97.58] }
const MOON_MAX_KM = { moon: 406800, io: 423700, europa: 677900, ganymede: 1073800, callisto: 1897700, charon: 19597 }

const radius = id => BODY[id].radiusKm[0]
const radiusAt = (id, ms) => radius(id) * (eraOf(ms)?.sizeAt(id, eraOf(ms).t(ms)) ?? 1)
const ends = {}, endOf = id => ends[id] ??= orbitOf(id, MIN_MS) // 1900년의 궤도. orbitOf 는 마지막 시각만 기억하므로, 번갈아 물으면 둘 다 매번 다시 구한다
const grown = (id, ms) => ms < MIN_MS ? orbitOf(id, ms).a / endOf(id).a : 1 // 지금 궤도에 대한 크기의 비
const spacing = memo((id, ms) => { const R = radiusAt(BODY[id].parent, ms); if (id === 'moon') return R * (MOON_MAX_KM.moon / R) ** 0.25 * grown(id, ms) ** 0.058; return Math.max(R * (MOON_MAX_KM[id] * grown(id, ms) / R) ** 0.25, 1.1 * (R + radius(id))) }) // C. 궤도선을 그릴 때 꼭짓점마다 묻는다. 갓 생긴 카론은 아주 가까워서, 닿지 않게 두 반지름의 합보다 조금 크게 둔다
const extent = (id, ms = MIN_MS) => { // 계의 끝 [A, K]
  const far = Object.keys(MOON_MAX_KM).findLast(m => BODY[m].parent === id)
  return far ? [MOON_MAX_KM[far] * grown(far, ms) - spacing(far, ms), spacing(far, ms) + radius(far)] : [0, id === 'saturn' ? RING_KM[1] : radiusAt(id, ms)]
}
const PLANETS = Object.entries(RANGE_AU).map(([id, [min, max]]) => ({ id, min, max, end: extent(id) }))
const PROBE_KM = 100

// 옛 시대의 행성과 태양 거리. 1900년에 RANGE_AU 와 같아지게 그 비를 곱한다.
function rangeAt({ id, min, max, end: edge }, ms) {
  if (!isPast(ms)) { const k = AHEAD.room(AHEAD.t(ms)); return { id, min: min * k, max: max * k, end: edge } }
  const now = orbitOf(id, ms), end = endOf(id), at = (o, k) => o.a * (1 + k * o.e)
  return { id, min: min * at(now, -1) / at(end, -1), max: max * at(now, 1) / at(end, 1), end: extent(id, ms) }
}
let last = {}
function multipliers({ sizeScale: s, distPower: p }, ms = MIN_MS) {
  const at = isNow(ms) ? MIN_MS : ms
  if (last.s === s && last.p === p && last.at === at) return last.m
  const list = !isNow(ms) ? PLANETS.map(b => rangeAt(b, ms)) : PLANETS
  const pair = list.slice(1).map((b, i) => {
    const a = list[i]
    return (0.9 * AU * (b.min ** p - a.max ** p) - a.end[0] - b.end[0]) / (a.end[1] + b.end[1])
  })
  const m = { sun: Math.min(s, 0.5 * AU * RANGE_AU.mercury[0] ** p / radius('sun')) }
  PLANETS.forEach(({ id }, i) => { m[id] = Math.min(s, pair[i - 1] ?? s, pair[i] ?? s) })
  for (const id in DWARF_AU) m[id] = s
  for (const id in MOON_MAX_KM) m[id] = m[BODY[id].parent]
  m.lost = m.uranus; m.theia = m.earth
  last = { s, p, at, m }
  return m
}

const GIANT = 66 // 태양 반지름. 수성의 근일점과 같다
export function scaledRadii(opts, ms = MIN_MS) {
  const m = multipliers(opts, ms), p = opts.distPower
  const sun = R => { // 갓 태어난 큰 태양은 거리와 함께 눌러 안쪽 궤도를 덮지 않게 한다
    const drawn = m.sun * (radius('sun') / AU) ** (1 - p) // 거리와 똑같이 압축한 크기에 대한 지금 크기의 비
    return R ** (p - 1) * (ms > MAX_MS ? drawn ** -Math.min(1, Math.max(0, Math.log(R) / Math.log(GIANT))) : 1)
  }
  const size = id => { const R = radiusAt(id, ms) / radius(id); return R * (id === 'sun' && !isNow(ms) ? sun(R) : 1) }
  return Object.fromEntries([...[...BODIES, ...GONE].map(({ id }) => [id, radius(id) * m[id] * size(id)]), ...COMETS.map(({ id }) => [id, radius(id) * opts.sizeScale]), ...PROBES.map(({ id }) => [id, PROBE_KM])])
}
export function scaleRelative(id, vecKm, opts, ms = MIN_MS) {
  const d = Math.hypot(...vecKm)
  const C = () => id === 'theia' ? d : spacing(id, ms)
  const k = BODY[id].parent === 'sun' ? (d / AU) ** (opts.distPower - 1) : 1 + (multipliers(opts, ms)[id] - 1) * C() / d
  return vecKm.map(x => x * k)
}
export function scaledPositionKm(id, ms, opts) {
  const { parent, kind } = BODY[id]
  if (kind === 'probe') {
    const p = positionKm(id, ms)
    return p && scaleProbe(p, b => relativeKm(b, ms), opts)
  }
  const r = relativeKm(id, ms)
  if (!parent || !r) return r // 옛 시대에 아직 없는 천체는 null
  const p = scaledPositionKm(parent, ms, opts)
  return scaleRelative(id, r, opts, ms).map((x, i) => x + p[i])
}

// ---- 탐사선 ----
// 거리를 압축한 자리 H 에서 시작해, 껍질 안에 든 천체마다 V = H + (1−x)·[(rel − h)/(1 + (d−D)/L) + r̂·E(d)] 로 민다(d < D 에서는 분모가 1).
//  h: 천체의 화면 위치에서 H 까지, rel: 천체에서 본 실제 위치, d = |rel|
//  · 가운데 항은 천체 둘레에서 거리 압축을 되돌린다. 바깥 위성의 거리 D 까지는 온전히 되돌려 위성이 놓이는 식과 같게 한다.
//  · E = (m−1)·R·(d/R)^¼ 도 위성의 식과 같다. R 안쪽은 비례한다. 토성은 R 이 고리 끝이라 고리 둘레가 통째로 m 배가 된다.
//    바깥 위성의 2배(적어도 반지름의 30배)인 G 를 넘으면 E 가 더 늘지 않는다. 계속 늘면 껍질 경계에서 갑자기 되돌아가 궤적선이 꺾인다.
//  · x 는 h 가 start(D, 위성은 화면 반지름의 절반) 일 때 0, 껍질의 경계 B 에서 1. 밀어낸 거리의 합은 껍질 두께의 0.95배에서 자른다. 그래서 경계에서 이어지고, 멀어지는데 화면에서 되돌아오는 폭은 대개 1% 안쪽이고 가장 큰 곳(지구 껍질 끝)에서 11%다(기본 배율 6%).
//  · 행성(과 태양)의 껍질은 이웃과의 간격을 두 계의 끝(A + m·K) 비율로 나눈 것이라 서로 겹치지 않는다. 한 번에 하나만 민다.
//  · 위성과 왜소행성의 껍질은 계의 끝의 3.5배다. 이웃 위성의 껍질과 모행성의 표면에는 닿지 않는다(카론은 표면까지로 자른다).
//    shortcut: 목성의 껍질은 세레스 궤도까지 덮어, 세레스 바로 곁에서는 목성이 민 만큼 어긋난다. 세레스에 가는 탐사선(돈)을 넣을 때 고친다.
//  s=1, p=1 이면 rel = h, E = 0 이라 정확히 실제 위치다.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = v => Math.hypot(v[0], v[1], v[2])
function pushOut(q, center, rel, { m, R, D, G, L, start, B }) {
  const h = sub(q, center), left = 1 - Math.max(0, (len(h) - start) / (B - start))
  if (left <= 0) return q
  const d = len(rel), back = 1 / (1 + Math.max(0, d - D) / L), u = d / (1 + (d / G) ** 4) ** 0.25 / R
  const out = Math.min((m - 1) * R * (u < 1 ? u : u ** 0.25), 0.95 * (B - start) - back * (d - len(h))) / d
  return q.map((x, i) => x + left * (back * (rel[i] - h[i]) + out * rel[i]))
}
const shape = id => {
  const R = id === 'saturn' ? RING_KM[1] : radius(id), far = Object.keys(MOON_MAX_KM).findLast(m => BODY[m].parent === id), D = far ? MOON_MAX_KM[far] : R, G = Math.max(2 * D, 30 * radius(id))
  return { id, R, D, G, L: G, start: D }
}
let shellsOf = {}
function shells(opts) {
  const all = multipliers(opts)
  if (shellsOf.all === all) return shellsOf
  const p = opts.distPower, end = id => { const [A, K] = extent(id); return A + all[id] * K }
  // lo, hi: 탐사선이 이 껍질에 들 수 있는 태양 거리의 범위
  const make = (id, [min, max], B) => ({ ...shape(id), m: all[id], B, lo: AU * min ** p - B, hi: AU * max ** p + B })
  const list = Object.entries({ sun: [0, 0], ...RANGE_AU })
  const planets = list.map(([id, range], i) => make(id, range, Math.min(...[[list[i - 1], list[i]], [list[i], list[i + 1]]].filter(([a, b]) => a && b)
    .map(([[a, [, max]], [b, [min]]]) => AU * (min ** p - max ** p) * end(id) / (end(a) + end(b))))))
  Object.assign(planets[0], { D: 0, L: 0, G: 2 * planets[0].R }) // 태양은 거리 압축의 중심이라 되돌릴 것이 없다
  const dwarfs = Object.entries(DWARF_AU).map(([id, range]) => make(id, range, 3.5 * end(id))), moons = {}
  for (const id in MOON_MAX_KM) {
    const m = all[id], { parent } = BODY[id], room = MOON_MAX_KM[id] + (m - 1) * spacing(id, MIN_MS) - m * radius(parent) // 모행성 표면까지
    ;(moons[parent] ??= []).push({ ...shape(id), m, B: Math.min(3.5 * m * radius(id), room), start: m * radius(id) / 2 })
  }
  return shellsOf = { all, planets, dwarfs, moons }
}
// 탐사선의 화면 위치(태양 중심 km). p: 실제 위치, rel(id): 같은 시각 천체의 모천체 기준 실제 위치.
export function scaleProbe(p, rel, opts) {
  const { planets, dwarfs, moons } = shells(opts), k = (len(p) / AU) ** (opts.distPower - 1)
  let q = p.map(x => x * k)
  const r = len(q), add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  const visit = s => {
    const a = s.id === 'sun' ? [0, 0, 0] : rel(s.id), c = s.id === 'sun' ? a : scaleRelative(s.id, a, opts)
    q = pushOut(q, c, sub(p, a), s)
    for (const m of moons[s.id] ?? []) {
      const b = rel(m.id)
      q = pushOut(q, add(scaleRelative(m.id, b, opts), c), sub(p, add(b, a)), m)
    }
  }
  for (const s of [...planets, ...dwarfs]) if (r > s.lo && r < s.hi) visit(s)
  return q
}

// 배율을 바꾼 뒤 태양을 보는 거리. a, b: 바꾸기 전과 뒤의 { r: 태양 반지름, system: 해왕성까지 거리 }.
// 가까이에서는 태양의 크기를, 태양계 밖에서는 태양계의 크기를 지키고 그 사이는 로그로 잇는다. 되돌리면 처음 거리로 돌아온다.
export function keepSunView(d, a, b) {
  const near = Math.min(16, a.system / a.r / 2, b.system / b.r / 2), from = near * a.r, to = near * b.r
  if (d <= from) return d * b.r / a.r
  if (d >= a.system) return d * b.system / a.system
  return to * (b.system / to) ** (Math.log(d / from) / Math.log(a.system / from))
}
