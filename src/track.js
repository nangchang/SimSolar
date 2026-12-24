// 궤도표 보간. 왜소행성(src/dwarfs.js, 등간격)과 탐사선(public/probes/tracks.*, 가변 간격)이 함께 쓴다.
// 자료의 꼴: times[k] 는 J2000 부터의 TT 날짜 수(AstroTime.tt), states[6k..] 는 x, y, z(km), vx, vy, vz(km/s). 황도 J2000.
// 탐사선의 태양 중심 구간은 위치만 정한 오차 안에 있고, 행성 곁에서의 속도는 크게 틀린다. 거기서는 행성 중심 구간을 쓴다.
const DAY = 86400 // 초

// times 의 first 번째부터 count 개 매듭 사이를 3차 에르미트로 잇는다. [x, y, z, vx, vy, vz] 를 돌려준다.
// t 는 AstroTime 의 tt 다. ut 를 넣으면 70초쯤 어긋나 태양 곁의 파커가 1만 km 넘게 틀린다.
// 3초 안쪽의 매듭 쌍은 원자료가 끊긴 자리다. 위치는 그 사이에 건너가지만 속도는 두 매듭의 값을 잇는다.
// t 가 첫 매듭보다 앞이거나 끝 매듭보다 뒤면(NaN 도) null. 두 끝은 기간에 든다.
export function trackAt(times, states, first, count, t) {
  let a = first, b = first + count - 1
  if (!(t >= times[a] && t <= times[b])) return null
  while (b - a > 1) { const m = (a + b) >> 1; if (times[m] <= t) a = m; else b = m }
  const out = new Array(6), h = (times[b] - times[a]) * DAY, u = (t - times[a]) * DAY / h
  for (let i = 0; i < 3; i++) {
    const p = states[6 * a + i], d = states[6 * b + i] - p, v = states[6 * a + 3 + i] * h, w = states[6 * b + 3 + i] * h
    const c = 3 * d - 2 * v - w, e = v + w - 2 * d
    out[i] = p + u * (v + u * (c + u * e))
    out[3 + i] = (h < 3 ? v + u * (w - v) : v + u * (2 * c + 3 * u * e)) / h
  }
  return out
}

// DWARF_TRACKS 의 한 항목 → { times, states }. trackAt(times, states, 0, times.length, t) 로 읽는다.
export const unpackGrid = ({ t0, step, pv }) => ({ times: Float64Array.from({ length: pv.length / 6 }, (_, k) => t0 + k * step), states: pv })

// tracks.json 과 tracks.bin(ArrayBuffer) → { times, states, probes }. 구간 leg 은 trackAt(times, states, leg.first, leg.count, t) 로 읽는다.
export function unpackTracks({ layout, ...probes }, buffer) {
  const n = layout.count
  if (buffer.byteLength !== n * 32) throw new Error(`tracks.bin 의 크기가 다르다: ${buffer.byteLength} / ${n * 32}`)
  return { times: new Float64Array(buffer, 0, n), states: new Float32Array(buffer, 8 * n, 6 * n), probes }
}
