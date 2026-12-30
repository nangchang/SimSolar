// 먼 미래의 줄거리: 천체마다 언제까지 남고 궤도가 어떻게 바뀌는가. 모두 시각만의 함수다. 근거는 reference/README.md 21번.
// 계산이 아니라 논문의 값과 고른 값을 매끄럽게 이은 것이고, 처음은 2100년의 실제 궤도와 정확히 맞는다.
// 태양이 가벼워지면 궤도는 그 비만큼 넓어진다(단열 팽창). 아래 표는 거기에 더하는 변화만 적는다.
import { ease } from '../birth/model.js'
import { place } from '../birth/orbits.js'
import { BODY } from '../bodies.js'
import { curve } from '../past/curve.js'
import { TURN } from '../past/clock.js'
import { LAP, MOONS, STEP, escapeKm, toKm } from '../past/history.js'
import { BARE, END, SPENT, TIP, line, secondsAt } from './clock.js'
import { sunAhead } from './sun.js'

const AU = 149597870.7, D2R = Math.PI / 180, TAU = 2 * Math.PI
// 한 줄은 [t, 궤도 크기(AU), 이심률, 기울기(도)]. 크기를 비우면 넓어지기만 하고, x 로 적으면 넓어진 값의 배수다. 이심률과 기울기를 비우면 2100년의 값이다. 첫 줄은 늘 비운다. 달은 2100년 거리의 배수.
// gone: 사라지는 때, into: 삼킨 천체(없으면 태양계를 떠난다)
const x = k => ({ k })
const STORY = {
  mercury: { gone: TIP - 4.3, into: 'sun', path: [[0], [7420], [TIP - 14, , .05], [TIP - 4.3, .37, 0]] }, // 부푼 태양의 조석이 궤도를 둥글게 하고 안으로 끌어당긴다
  venus: { gone: TIP - 1.5, into: 'sun', path: [[0], [7420], [TIP - 5], [TIP - 1.5, .71, 0]] },
  earth: { gone: TIP - .5, into: 'sun', path: [[0], [7420], [TIP - 1.6, 1.12, .01], [TIP - .5, .99, 0]] },
  mars: { gone: 4e8, path: [[0], [7540], [TIP, , .06], [3e4, , .06], [38000, , .1], [46000, , .2]] },
  jupiter: { gone: 98000, path: [[0], [3e4], [38500, x(.99), .08], [45000, x(.94), .22]] },
  saturn: { gone: 45000, path: [[0], [3e4], [38500, x(1), .1], [42000, x(1.05), .16], [44600, x(1.15), .3, 6]] },
  uranus: { gone: 41500, path: [[0], [3e4], [38000, x(1.02), .1], [41000, x(1.2), .3, 9]] },
  neptune: { gone: 38500, path: [[0], [3e4], [34000, x(1.02), .06], [38000, x(1.3), .3, 12]] },
  ceres: { gone: 43500, path: [[0], [3e4], [38500, , .15], [43000, x(1.05), .3, 16]] },
  pluto: { gone: 37000, path: [[0], [3e4], [36500, x(1.3), .34]] },
  haumea: { gone: 34500, path: [[0], [3e4], [34000, x(1.3), .3]] },
  makemake: { gone: 36000, path: [[0], [3e4], [35500, x(1.3), .3]] },
  eris: { gone: 32500, path: [[0], [3e4], [32000, x(1.3), .55]] },
  // 지금 해마다 3.8cm 씩 멀어진다. 바다가 마르면 밀물의 마찰이 줄어 훨씬 느려진다
  moon: { path: [[0], [1000, 1.05], [SPENT, 1.08]] },
}
export const goneAt = id => Math.min(STORY[id]?.gone ?? Infinity, BODY[id].parent ? goneAt(BODY[id].parent) : Infinity)
export const eatenBy = id => STORY[id]?.into ?? (BODY[id].parent && eatenBy(BODY[id].parent)) // 달은 지구와 함께 삼켜진다
export const exists = (id, t) => BODY[id].kind !== 'gone' && t < goneAt(id)
const left = (id, t) => secondsAt(Math.min(goneAt(id), END)) - secondsAt(t) // 사라질 때까지 재생에 걸리는 초
const LEAVE = 2.5, SINK = 1.2 // 떠나는 모습, 삼켜지는 모습을 보이는 재생 초
export const leaving = (id, t) => STORY[id]?.gone && !STORY[id].into && left(id, t) < LEAVE
export const fadeAt = (id, t) => goneAt(id) < Infinity && !eatenBy(id) ? ease(left(id, t) / .8) : 1
export const sizeAt = (id, t) => id === 'sun' ? sunAhead(t).R : 1
export const massAt = (id, t) => id === 'sun' ? sunAhead(t).M : 1
export const room = t => 1 / sunAhead(t).M // 2100년에 대한 행성계 크기의 비. 크기 배율의 한계(src/scale.js)는 흩어지는 궤도를 따르지 않고 이것만 쓴다

// 전체 보기에 담을 크기(AU): 안쪽 행성으로 다가갔다가, 성운을 보러 물러났다가, 끝에는 남은 별로 다가간다
const STAGE = [[0, 30.07], [SPENT, 30.07], [7540, 5.5], [TIP - 5, 2.2], [TIP, 2.2], [TIP + 2, 3], [BARE - .5, 4], [BARE, 7], [BARE + .003, 14000], [BARE + .015, 70000], [BARE + .05, 110000], [BARE + .2, 9000], [BARE + 3, 57], [3e4, 62], [38500, 90], [46000, 60], [1e5, 14], [1e6, 5], [2e8, 5], [6e8, .02], [END, .02]]
const stage = curve(STAGE.map(q => secondsAt(q[0])), STAGE.map(q => [Math.log(q[1])]))
export const stageAU = t => Math.exp(stage(secondsAt(t))[0])

const tracks = {}
function track(id, end) { // [넓어진 궤도에 대한 비의 로그, 이심률, 기울기]
  const { path } = STORY[id] ?? { path: [[0]] }, moon = BODY[id].parent !== 'sun'
  return curve(path.map(q => secondsAt(q[0])), path.map(([t, a, e, i]) => [
    Math.log(a === undefined ? 1 : moon ? a : a.k ?? a * AU / (end.a * room(t))), e ?? end.e, i === undefined ? end.inc : i * D2R]))
}
function orbitAt(id, t, end) { // 2100년의 요소 end 에서 → { a(km), e, inc } 와 end 의 방향
  const [k, e, inc] = (tracks[id] ??= track(id, end))(secondsAt(t))
  return { a: end.a * Math.exp(k) * (BODY[id].parent === 'sun' ? room(t) : 1), e, inc, node: end.node, peri: end.peri, mean: 0 }
}
// 도는 자리: 2100년의 자리에서 앞으로 각속도를 쌓은 표. 보기용 빠르기이고, 넓어진 궤도에서도 움직임이 보이게 행성이 흩어질 때는 5배로 돌린다.
const tables = {}, N = Math.ceil(line.total / STEP)
let knots
function meanAt(id, s, end) {
  knots ??= Float64Array.from({ length: N + 1 }, (_, k) => line.timeAt(Math.min(1, k * STEP / line.total)))
  const q = tables[id] ??= (() => {
    const w = Float64Array.from(knots, t => {
      const { a } = orbitAt(id, t, end)
      return Math.min(LAP, MOONS[id] ? MOONS[id] * (a / end.a) ** -1.5 : TURN * (a / AU) ** -1.5 / Math.sqrt(room(t)) * (1 + 4 * ease((secondsAt(t) - secondsAt(BARE + 1)) / 8)))
    }), sum = new Float64Array(N + 1)
    for (let k = 0; k < N; k++) sum[k + 1] = sum[k] + (w[k] + w[k + 1]) / 2 * STEP
    return { w, sum }
  })()
  const at = Math.min(N, s / STEP), k = Math.min(N - 1, Math.floor(at)), f = at - k
  return (end.mean + q.sum[k] + f * (q.w[k] + (q.w[k + 1] - q.w[k]) * f / 2) * STEP) % TAU
}
export const orbit = (id, t, end) => { const o = orbitAt(id, t, end); o.mean = meanAt(id, secondsAt(t), end); return o }
// 모천체 기준 황도 km. 삼켜지는 행성은 마지막에 태양 속으로 가라앉고, 떠나는 행성은 궤도가 휘며 멀어지게 그린다
export function placeKm(id, t, o) {
  const s = left(id, t), u = 1 - s / LEAVE
  if (leaving(id, t)) return escapeKm(o, u)
  const k = STORY[id]?.into ? 1 - .5 * ease(1 - s / SINK) : 1
  return toKm(place(o, o.mean)).map(v => v * k)
}
export const spinAt = t => .4 * secondsAt(t) // 2100년의 자세에서 북극 둘레로 더 돈 각(보기용)
