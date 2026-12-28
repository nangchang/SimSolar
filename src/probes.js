// 탐사선의 자료: public/probes/tracks.json, tracks.bin (만드는 법과 배치는 tools/prepare_orbits.py, src/track.js).
import { AstroTime } from 'astronomy-engine'
import { BODIES, MAX_MS } from './bodies.js'
import { relativeKm, time, velocityKms } from './ephemeris.js'
import { trackAt, unpackTracks } from './track.js'

const J2000 = Date.UTC(2000, 0, 1, 12), DAY = 864e5
export const toMs = tt => J2000 + AstroTime.FromTerrestrialTime(tt).ut * DAY
const len = v => Math.hypot(v[0], v[1], v[2])
let data = null, nodes = {}, plots = {}

export const useProbes = unpacked => { data = unpacked; nodes = {}; plots = {} }
export async function loadProbes(baseUrl) {
  const get = async name => { const r = await fetch(baseUrl + name); if (!r.ok) throw new Error(`${name}을 읽지 못했습니다 (${r.status})`); return r }
  const [json, bin] = await Promise.all([get('tracks.json').then(r => r.json()), get('tracks.bin').then(r => r.arrayBuffer())])
  useProbes(unpackTracks(json, bin))
}

// 자료가 있는 기간. 자료는 2100년을 하루쯤 넘기지만 그 뒤는 먼 미래의 재구성이라 쓰지 않는다. forecastMs(UTC 자정) 뒤는 예측이나 계획이다(없으면 null). 아직 받지 못했으면 null.
export function probeSpan(id) {
  const p = data?.probes[id]
  return p ? { startMs: Math.ceil(toMs(p.start)), endMs: Math.min(MAX_MS, Math.floor(toMs(p.end))), forecastMs: p.forecast && J2000 + p.forecast * DAY } : null
}

const read = (leg, tt) => trackAt(data.times, data.states, leg.first, leg.count, tt)
// 행성 중심 구간의 중력권 반지름(km). 구간은 중력권을 넘나드는 때나 자료의 끝에서 시작하고 끝난다.
const reach = leg => Math.max(...[leg.first, leg.first + leg.count - 1].map(k => len(data.states.subarray(6 * k))))
export const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

// 태양 중심 위치 pos(km)와 속도 vel(km/s). 자료가 없거나 기간 밖이면 null.
// near: 중력권 안에 든 행성(또는 명왕성) { id, rel, vel }. rel, vel 은 그 중심에서 본 값이다. 없으면 null.
export function probeState(id, ms) {
  const probe = ms <= MAX_MS && data?.probes[id], tt = time(ms).tt, sun = probe && read(probe.legs[0], tt)
  if (!sun) return null
  const pos = sun.slice(0, 3), vel = sun.slice(3), leg = probe.legs.find((l, i) => i && l.from <= tt && tt <= l.to)
  if (!leg) return { pos, vel, near: null }
  const s = read(leg, tt), near = { id: leg.center, rel: s.slice(0, 3), vel: s.slice(3) }
  // 두 구간은 행성 위치의 출처가 달라 최대 0.32′(목성에서 7만 km) 어긋난다. 중력권의 절반 안에서는 행성 중심 구간만 쓰고 가장자리까지 서서히 섞는다.
  const w = smooth((0.98 - len(near.rel) / reach(leg)) / 0.48), mix = (a, b, c) => a.map((x, k) => x + w * (b[k] + c[k] - x))
  return { pos: mix(pos, relativeKm(leg.center, ms), near.rel), vel: mix(vel, velocityKms(leg.center, ms), near.vel), near }
}

// ---- 궤적선에 쓰는 것 ----
// 시간으로 가장 가까운 행성 구간: { leg: 번호, id: 행성, soi: 중력권 반지름 }
export function probeHost(id, tt) {
  const away = l => Math.max(l.from - tt, tt - l.to), { legs } = data.probes[id]
  let leg = 1
  for (let i = 2; i < legs.length; i++) if (away(legs[i]) < away(legs[leg])) leg = i
  return { leg, id: legs[leg].center, soi: reach(legs[leg]) }
}
const TURN = Math.cos(5 * Math.PI / 180), GROW = 1.4
const straight = (a, b, i = 0) => a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] > TURN * Math.hypot(a[i], a[i + 1], a[i + 2]) * Math.hypot(b[i], b[i + 1], b[i + 2])
const level = (a, b) => { const r = len(a) / len(b); return r < GROW && r > 1 / GROW }
// 꼭짓점이 놓일 시각(TT 날짜 수, 오름차순). 자료의 매듭을 따라가되 행성 곁에서는 행성 중심 구간의 매듭을 쓴다.
// 매듭 사이에서 위치나 속도의 방향이 5° 넘게 돌거나, 행성에서의 거리가 1.4배 넘게 변하면 반씩 나눈다. 위성 곁(반지름의 60배 안)에서는 위성에서 본 위치도 같은 식으로 본다.
// 모두 합쳐 0.15초쯤 걸려서 나눠 할 수 있다: until(performance.now 의 값)을 넘기면 그만두고 null 을 돌려준다. 다시 부르면 이어서 한다.
export function probeNodes(id, until = Infinity) {
  if (!data?.probes[id]) return null
  if (nodes[id]) return nodes[id]
  const plot = plots[id] ??= plotNodes(id, data.probes[id])
  let step
  do step = plot.next(); while (!step.done && performance.now() < until)
  return step.done ? nodes[id] = step.value : null
}
function* plotNodes(id, probe) {
  const [sun, ...near] = probe.legs, inside = (a, b) => near.find(l => l.from <= a && b <= l.to)
  const knots = probe.legs.flatMap(l => Array.from(data.times.subarray(l.first, l.first + l.count)).filter(t => l !== sun || !inside(t, t))).sort((a, b) => a - b)
  const out = [knots[0]]
  for (let k = 1; k < knots.length; k++) {
    const leg = inside(knots[k - 1], knots[k]), moons = leg ? BODIES.filter(b => b.parent === leg.center) : [], host = leg ? null : probeHost(id, (knots[k - 1] + knots[k]) / 2)
    const from = (id, t, s) => relativeKm(id, toMs(t)).map((x, i) => s[i] - x)
    const at = t => { const s = read(leg ?? sun, t); return { t, s, rel: leg ? s : from(host.id, t, s), near: [] } } // s: 태양이나 행성에서 본 상태, rel: 행성에서 본 위치
    // 위성에서 본 위치. 위성의 자리는 계산이 느려서 탐사선이 그 궤도의 거리를 지날 때만 구한다(달의 거리는 가장 가까울 때보다 14%까지 멀어진다).
    const seen = (p, i) => p.near[i] ??= from(moons[i].id, p.t, p.s)
    const orbits = moons.map(m => len(relativeKm(m.id, toMs(knots[k]))))
    const away = (p, i) => { const far = 60 * moons[i].radiusKm[0]; return Math.abs(len(p.s) - orbits[i]) > far + 0.15 * orbits[i] || len(seen(p, i)) > far }
    const clear = (a, b) => moons.every((m, i) => away(a, i) && away(b, i) || straight(seen(a, i), seen(b, i)) && level(seen(a, i), seen(b, i)))
    const fine = (a, b) => straight(a.s, b.s) && straight(a.s, b.s, 3) && (host && Math.min(len(a.rel), len(b.rel)) > 4 * host.soi || straight(a.rel, b.rel) && level(a.rel, b.rel)) && clear(a, b)
    const split = (a, b) => {
      if (b.t - a.t < 1e-5 || fine(a, b)) return out.push(b.t)
      const m = at((a.t + b.t) / 2)
      split(a, m); split(m, b)
    }
    split(at(knots[k - 1]), at(knots[k]))
    yield
  }
  return Float64Array.from(out)
}
