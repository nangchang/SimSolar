// tools/birth/pack.py 가 묶은 중력 계산 결과를 풀어 시각 t(백만 년)의 궤도를 돌려준다.
// 크기(a)·모양(e)·기울기(i)·질량은 계산값이다(안쪽 천체와 튕겨 나가는 거대 행성은 앞뒤 기록을 평균한다). 궤도가 놓인 방향과 그 위의 자리는 보기용이며, 이것도 시각만의 함수다.
const TAU = 2 * Math.PI
const hash = x => { const s = Math.sin(x * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }
const before = (times, t) => { // times[k] ≤ t 인 가장 큰 k
  let lo = 0, hi = times.length - 1
  if (t < times[0]) return 0
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (times[mid] <= t) lo = mid; else hi = mid - 1 }
  return lo
}

// 케플러 방정식: 평균 근점각 → 이심 근점각. 첫 값이 그냥 mean 이면 e 가 0.97 을 넘을 때 튄다
export function eccentric(mean, e) {
  let E = mean + e * Math.sin(mean)
  for (let k = 0, was; k < 6 && E !== was; k++) was = E, E -= (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E))
  return E
}
// 궤도 요소를 태양 중심 자리(AU, 북쪽이 +y 인 화면 좌표)로 바꾸는 함수. 같은 궤도의 여러 점을 구할 때 방향을 한 번만 구한다. mean 은 평균 근점각.
export function onOrbit({ a, e, inc, node, peri }) { // peri: 승교점에서 근일점까지의 각
  const b = a * Math.sqrt(1 - e * e), cw = Math.cos(peri), sw = Math.sin(peri), cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(inc), si = Math.sin(inc)
  return (mean, out = [0, 0, 0]) => {
    const E = eccentric(mean, e), x = a * (Math.cos(E) - e), y = b * Math.sin(E), u = x * cw - y * sw, v = x * sw + y * cw
    out[0] = u * cn - v * ci * sn
    out[1] = v * si
    out[2] = -(u * sn + v * ci * cn)
    return out
  }
}
export const place = (o, mean, out) => onOrbit(o)(mean, out)

// 천체끼리 스칠 때마다 a 와 e 가 뛴다. 기록 간격이 화면의 한 프레임과 비슷해 그대로 그리면 순간이동하거나 거꾸로 도는 것처럼 보이므로 앞뒤 12개씩 평균한다(a 는 로그로).
// 끝까지 남는 천체(stays)는 마지막 12개에서 조금씩 마지막 기록으로 옮겨, 그 뒤로 그리는 궤도가 비교표와 같게 한다
const soften = (v, stays) => v.map((_, i) => {
  const end = v[v.length - 3 + i % 3], w = stays ? Math.max(0, 1 - (v.length / 3 - 1 - Math.floor(i / 3)) / 12) : 0
  let sum = 0
  for (let q = -12; q <= 12; q++) { const x = v[Math.min(v.length - 3, Math.max(0, i - i % 3 + 3 * q)) + i % 3]; sum += i % 3 ? x : Math.log(x) }
  return i % 3 ? sum / 25 * (1 - w) + end * w : Math.exp(sum / 25 * (1 - w) + Math.log(end) * w)
})

// 한 천체의 기록: times[from .. from + n - 1] 에서의 a, e, i. turnAt(t) 는 그 시각까지 1 AU 의 천체가 돈 보기용 각(라디안).
function createTrack(id, times, values, turnAt) {
  const n = values.length / 3, turns = times.map(turnAt), phase = new Float64Array(n), speed = k => values[3 * k] ** -1.5
  // a 가 달라져도 자리가 튀지 않게 각속도를 쌓는다
  for (let k = 1; k < n; k++) phase[k] = phase[k - 1] + (speed(k - 1) + speed(k)) / 2 * (turns[k] - turns[k - 1])
  const o = { a: 0, e: 0, inc: 0, node: TAU * hash(id), peri: TAU * hash(id + .37), mean: 0 }
  const track = t => {
    const k = Math.min(before(times, t), Math.max(0, n - 2)), f = n < 2 ? 0 : Math.min(1, Math.max(0, (t - times[k]) / (times[k + 1] - times[k])))
    const at = j => n < 2 ? values[j] : values[3 * k + j] * (1 - f) + values[3 * k + 3 + j] * f
    o.a = at(0); o.e = at(1); o.inc = at(2)
    const turned = turnAt(t) - turns[k], v0 = speed(k), v1 = n < 2 ? v0 : speed(k + 1)
    o.mean = (track.from + phase[k] + turned * (v0 + (v1 - v0) * f / 2)) % TAU // 사이에서는 각속도가 고르게 변한다고 본다
    return o
  }
  track.from = TAU * hash(id + .71) // 시작 자리. main.js 가 부딪칠 천체의 것을 바꾼다
  return track
}

const A0 = Math.log(.05), A1 = Math.log(2000) // pack.py 와 같아야 한다

// 거대 행성의 이름은 결과를 보고 붙인다. 목성과 토성은 늘 처음 둘이고, 나머지 셋 가운데 튕겨 나간 것이 다섯째 행성, 끝에 안쪽에 남은 것이 천왕성이다.
export function giantRoles(giants) { // → 천체마다 0 목성, 1 토성, 2 다섯째, 3 천왕성, 4 해왕성
  const ice = giants.slice(2).filter(b => !b.end).sort((x, y) => x.at(Infinity).a - y.at(Infinity).a)
  return giants.map((b, k) => k < 2 ? k : b.end ? 2 : 3 + ice.indexOf(b))
}

// system.json 에서 안쪽 행성만 다른 결과(run*.json)의 것으로 바꾼다
export const combine = (first, other) => ({ ...first, ...other, final: [...other.final, ...first.final.slice(first.left.length)], made: { ...first.made, ...other.made } })

export function decode(head, buffer, turnAt) {
  const raw = new Uint16Array(buffer)
  let at = 0
  const take = n => {
    const out = new Float32Array(3 * n)
    for (let k = 0; k < 3 * n; k += 3) {
      out[k] = Math.exp(A0 + (A1 - A0) * raw[at++] / 65535)
      out[k + 1] = raw[at++] / 65535
      out[k + 2] = raw[at++] / 65535 * Math.PI
    }
    return out
  }
  // head.*.bodies: { id, name?, from, n, mass: [[t, m], …], end?: { t, into?, sun? } } 순서대로 raw 에 이어져 있다. run*.json 에는 rocky 만 있다
  const read = (group, offset) => (group?.bodies ?? []).map((b, i) => {
    const times = group.t.slice(b.from, b.from + b.n), values = take(b.n), track = createTrack(offset + b.id, times, offset === 100 || b.end && !offset ? soften(values, !b.end) : values, turnAt)
    const masses = b.mass ?? []
    return { ...b, start: times[0], stop: b.end?.t ?? Infinity, at: track, massAt: t => masses.length ? masses[before(masses.map(m => m[0]), t)][1] : 0 }
  })
  const giants = read(head.giants, 0), rocky = read(head.rocky, 100), disk = read(head.disk, 1000)
  if (at !== raw.length) throw new Error(`태어나는 태양계 자료의 길이가 맞지 않습니다(${at}/${raw.length})`)
  return { giants, rocky, disk, hits: head.hits }
}
