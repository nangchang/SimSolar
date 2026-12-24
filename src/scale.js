import { BODIES, BODY, RING_KM } from './bodies.js'
import { relativeKm } from './ephemeris.js'

// 크기 배율 s, 거리 압축 지수 p. s=1, p=1 이면 모든 배수가 정확히 1 이라 실제 값 그대로다.
//  · 행성 거리: r' = 1au·(r/1au)^p, 방향 유지.
//  · 행성(과 그 위성)의 반지름 배수: m = min(s, 안쪽 이웃과의 한계, 바깥쪽 이웃과의 한계).
//  · 위성 거리: d' = d + (m−1)·C, C = R·(dmax/R)^¼ (R 모행성 반지름). 모행성과 함께 커지되 큰 m 에서는 간격이 촘촘해진다.
//  · 계의 끝(고리나 바깥 위성)은 A + m·K 이므로, 이웃한 두 계가 최소 간격의 90% 를 채우는 m 이 한계다:
//    m = (0.9·간격(p) − A₁ − A₂)/(K₁ + K₂). 간격은 두 궤도 껍질 사이라 어느 날짜에도 닿지 않는다.
//  · 태양: 수성 근일점(압축 뒤)의 절반까지만 커진다.
const AU = 149597870.7
// 1900~2100년 태양 거리의 최소·최대(au), 위성 거리의 최대(km). ephemeris.js 로 훑어 바깥쪽으로 반올림했다. 너무 좁으면 scale.test.js 의 껍질 간격 검사가 실패한다.
const RANGE_AU = {
  mercury: [0.3074, 0.4668], venus: [0.7183, 0.7284], earth: [0.9831, 1.0169], mars: [1.3810, 1.6664],
  jupiter: [4.947, 5.458], saturn: [9.012, 10.071], uranus: [18.28, 20.10], neptune: [29.80, 30.34],
}
const MOON_MAX_KM = { moon: 406800, io: 423700, europa: 677900, ganymede: 1073800, callisto: 1897700 }

const radius = id => BODY[id].radiusKm[0]
const spacing = id => { const R = radius(BODY[id].parent); return R * (MOON_MAX_KM[id] / R) ** 0.25 } // C
const extent = id => { // 계의 끝 [A, K]
  const far = Object.keys(MOON_MAX_KM).findLast(m => BODY[m].parent === id)
  return far ? [MOON_MAX_KM[far] - spacing(far), spacing(far) + radius(far)] : [0, id === 'saturn' ? RING_KM[1] : radius(id)]
}
const PLANETS = Object.entries(RANGE_AU).map(([id, [min, max]]) => ({ id, min, max, end: extent(id) }))

let last = {}
function multipliers({ sizeScale: s, distPower: p }) {
  if (last.s === s && last.p === p) return last.m
  const pair = PLANETS.slice(1).map((b, i) => {
    const a = PLANETS[i]
    return (0.9 * AU * (b.min ** p - a.max ** p) - a.end[0] - b.end[0]) / (a.end[1] + b.end[1])
  })
  const m = { sun: Math.min(s, 0.5 * AU * RANGE_AU.mercury[0] ** p / radius('sun')) }
  PLANETS.forEach(({ id }, i) => { m[id] = Math.min(s, pair[i - 1] ?? s, pair[i] ?? s) })
  for (const id in MOON_MAX_KM) m[id] = m[BODY[id].parent]
  last = { s, p, m }
  return m
}

export function scaledRadii(opts) {
  const m = multipliers(opts)
  return Object.fromEntries(BODIES.map(({ id }) => [id, radius(id) * m[id]]))
}
export function scaleRelative(id, vecKm, opts) {
  const d = Math.hypot(...vecKm)
  const k = BODY[id].parent === 'sun' ? (d / AU) ** (opts.distPower - 1) : 1 + (multipliers(opts)[id] - 1) * spacing(id) / d
  return vecKm.map(x => x * k)
}
export function scaledPositionKm(id, ms, opts) {
  const { parent } = BODY[id]
  if (!parent) return [0, 0, 0]
  const p = scaledPositionKm(parent, ms, opts)
  return scaleRelative(id, relativeKm(id, ms), opts).map((x, i) => x + p[i])
}
// 배율을 바꾼 뒤 태양을 보는 거리. a, b: 바꾸기 전과 뒤의 { r: 태양 반지름, system: 해왕성까지 거리 }.
// 가까이에서는 태양의 크기를, 태양계 밖에서는 태양계의 크기를 지키고 그 사이는 로그로 잇는다. 되돌리면 처음 거리로 돌아온다.
export function keepSunView(d, a, b) {
  const near = Math.min(16, a.system / a.r / 2, b.system / b.r / 2), from = near * a.r, to = near * b.r
  if (d <= from) return d * b.r / a.r
  if (d >= a.system) return d * b.system / a.system
  return to * (b.system / to) ** (Math.log(d / from) / Math.log(a.system / from))
}
