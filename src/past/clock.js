// 옛 시대(1900년보다 앞)의 시계. 앱의 시각은 어디서나 timeMs 하나이고, 여기서는 그것을 t(가장 오래된 고체가 굳은 때를 0 으로 센 백만 년)로 읽는다.
// 45억 년 전에서 timeMs 의 가장 작은 간격은 16초다. Date 와 천문 계산 라이브러리에는 옛 시각을 넘기지 않는다.
import { NOW } from '../birth/model.js'
import { createTimeline } from '../birth/timeline.js'
import { MIN_MS } from '../bodies.js'

const MYR = 1e6 * 365.25 * 864e5, HOUR = 1 / 24 / 365.25 / 1e6
export const IMPACT = 60, SHAKE = 11.3 // 달을 만든 충돌, 거대 행성의 불안정(다섯째 행성을 잃은 때. 기체가 걷힌 5 에 계산의 6.3 을 더한 것)
export const myr = ms => NOW + (ms - MIN_MS) / MYR
export const toMs = t => MIN_MS + (t - NOW) * MYR
export const isPast = ms => ms < MIN_MS

// 장마다 흐르는 빠르기가 다르다. bend 는 timeline.js 에 있다(음수면 뒤로 갈수록 느리다). 이름이 없는 것은 앞 장에 이어진다.
export const line = createTimeline([
  { id: 'cloud', name: '구름이 무너지다', from: -.17, to: .1, seconds: 20 },
  { id: 'disk', name: '원반과 거대 행성', from: .1, to: 5, seconds: 30, bend: 1.6 },
  { id: 'chaos', name: '거대 행성이 흔들리다', from: 5, to: SHAKE - .3, seconds: 5 },
  { id: 'chaos', from: SHAKE - .3, to: SHAKE + .1, seconds: 14 },
  { id: 'rocks', name: '부딪쳐 자라는 땅', from: SHAKE + .1, to: IMPACT - 6 * HOUR, seconds: 20, bend: 1 },
  { id: 'moon', name: '달을 만든 충돌', from: IMPACT - 6 * HOUR, to: IMPACT + 18 * HOUR, seconds: 11 },
  { id: 'moon', from: IMPACT + 18 * HOUR, to: IMPACT + 1, seconds: 14, bend: 20 },
  { id: 'settle', name: '식어 가는 행성', from: IMPACT + 1, to: 1100, seconds: 20, bend: 3 },
  { id: 'air', name: '바다와 산소', from: 1100, to: 3840, seconds: 14 },
  { id: 'life', name: '얼음과 생명', from: 3840, to: 3945, seconds: 7 },
  { id: 'life', from: 3945, to: NOW, seconds: 20, bend: -9 },
])
export const START_MS = toMs(line.parts[0].from)
// 재생 1초마다 막대의 자리가 고르게 나아간다. pace: 배속(음수는 거꾸로)
// last: 반올림하기 전의 자리. ms 의 간격이 16초라, 충돌 장면을 느리게 볼 때 ms 에서 자리를 다시 구하면 시간이 멈추거나 빨라진다.
let last = {}
export function advance(ms, seconds, pace) {
  const from = last.ms === ms ? last.s : line.placeOf(myr(ms)), s = Math.min(1, Math.max(0, from + seconds * pace / line.total))
  last = { s, ms: s >= 1 ? MIN_MS : Math.max(START_MS, Math.min(toMs(line.timeAt(s)), MIN_MS - 1)) }
  return last.ms
}
export const TURN = .6 // 보기용 공전: 1 AU 의 행성이 재생 1초에 도는 각(라디안)
export const secondsAt = t => line.placeOf(t) * line.total // 막대의 처음부터 이 시각까지 재생에 걸리는 초
export const secondsLeft = ms => line.total - secondsAt(myr(ms))
