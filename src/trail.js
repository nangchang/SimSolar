// 탐사선이 지나온 길과 갈 길. 꼭짓점은 probeNodes 의 시각에 놓여 화면에서 움직이지 않고, 지금 위치만 그 사이를 지나간다.
// 한 번 부르는 데 1년/초 재생에서도 중앙값 0.25ms, 95% 0.8ms(M4, node). 배율을 바꾸는 동안은 0.6ms, 탐사선을 처음 고를 때만 한 번 3~30ms 든다. 꼭짓점은 궤적을 받은 뒤 5ms씩 나눠 미리 구해 둔다(main.js).
// 꼭짓점 수로 길이를 정하면 순항 때는 발사부터 지금까지가 모두 들고, 궤도를 돌 때는 여섯 바퀴 안쪽이 된다(한 바퀴가 약 140개다).
import { relativeKm, time } from './ephemeris.js'
import { probeHost, probeNodes, probeSpan, probeState, smooth, toMs } from './probes.js'
import { scaledPositionKm, scaleProbe, scaleRelative } from './scale.js'

const BACK = 800, AHEAD = 280, N = BACK + AHEAD + 2
// x: 지금에서 센 꼭짓점 수. 지금에서 이어지고 개수로 잘리는 두 끝에서 0 이라 꼭짓점이 들고 나도 선이 튀지 않는다(자료가 시작하고 끝나는 곳에서는 그대로 끊긴다). 갈 길은 흐리게.
const fade = x => x < 0 ? 0.8 * (1 + x / BACK) : (0.3 + 0.5 * Math.exp(-x / 6)) * (1 - x / AHEAD)

// 행성 곁의 길은 행성과 함께 옮긴다. 중력권의 0.17배(주노와 카시니가 도는 범위) 안에서는 통째로, 거기서 중력권의 3배까지 서서히 줄여 태양 둘레의 길과 잇는다.
function hold(id, tt, pos, rel) {
  const host = probeHost(id, tt), p = rel(host.id), d = Math.hypot(pos[0] - p[0], pos[1] - p[1], pos[2] - p[2])
  return { leg: host.leg, id: host.id, weight: smooth(Math.log(3 * host.soi / d) / Math.log(3 / 0.17)) }
}

// trail(id, ms, opts) → { count, points, alpha } 또는 위치가 없으면 null. 앞의 count 개만 쓴다. 배열은 다음 호출에서 다시 쓴다.
// points: 지금 탐사선의 화면 위치에서 뺀 황도 J2000 km. 한 꼭짓점은 정확히 [0, 0, 0] 이다.
export function createTrail() {
  const points = new Float64Array(3 * N), alpha = new Float32Array(N), nodes = new Map()
  let times = null, scale = {}
  function add(id, i) {
    const { startMs, endMs } = probeSpan(id), ms = Math.min(endMs, Math.max(startMs, toMs(times[i]))), seen = {}
    const { pos } = probeState(id, ms), rel = b => seen[b] ??= relativeKm(b, ms)
    const node = { pos, rel, host: hold(id, times[i], pos, rel), at: null, seat: null }
    nodes.set(i, node)
    return node
  }
  return (id, ms, opts) => {
    const state = probeState(id, ms)
    if (!state) return null
    if (times !== probeNodes(id)) times = probeNodes(id), nodes.clear()
    if (scale.s !== opts.sizeScale || scale.p !== opts.distPower) {
      scale = { s: opts.sizeScale, p: opts.distPower }
      for (const v of nodes.values()) v.at = null
    }
    const tt = time(ms).tt
    let a = 0, b = times.length - 1
    while (b - a > 1) { const m = (a + b) >> 1; if (times[m] <= tt) a = m; else b = m }
    const x = a + (tt - times[a]) / (times[b] - times[a])
    const first = Math.max(0, Math.ceil(x - BACK)), last = Math.min(times.length - 1, Math.floor(x + AHEAD))
    for (const i of nodes.keys()) if (i < first || i > last) nodes.delete(i)

    const here = scaledPositionKm(id, ms, opts), host = hold(id, tt, state.pos, b => relativeKm(b, ms)), seat = scaledPositionKm(host.id, ms, opts)
    let n = 0
    for (let i = first; i <= last; i++) {
      if (i === b) { points.fill(0, 3 * n, 3 * n + 3); alpha[n++] = fade(0) }
      const v = nodes.get(i) ?? add(id, i)
      if (!v.at) {
        v.at = scaleProbe(v.pos, v.rel, opts)
        v.seat = scaleRelative(v.host.id, v.rel(v.host.id), opts)
      }
      const carry = v.host.leg === host.leg ? host.weight * v.host.weight : 0 // 지난번 통과까지 지금의 금성으로 끌려오지 않게 같은 구간끼리만
      for (let k = 0; k < 3; k++) points[3 * n + k] = v.at[k] - here[k] + carry * (seat[k] - v.seat[k])
      alpha[n++] = fade(i - x)
    }
    return { count: n, points, alpha }
  }
}
