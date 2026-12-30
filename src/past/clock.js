// 옛 시대(1900년보다 앞)의 시계. 앱의 시각은 어디서나 timeMs 하나이고, 여기서는 그것을 t(가장 오래된 고체가 굳은 때를 0 으로 센 백만 년)로 읽는다.
// 45억 년 전에서 timeMs 의 가장 작은 간격은 16초다. Date 와 천문 계산 라이브러리에는 옛 시각을 넘기지 않는다.
import { NOW } from '../birth/model.js'
import { createAdvance, createTimeline } from '../birth/timeline.js'
import { MIN_MS } from '../bodies.js'
import { L } from '../lang.js'

const MYR = 1e6 * 365.25 * 864e5, HOUR = 1 / 24 / 365.25 / 1e6
export const IMPACT = 60, SHAKE = 11.3 // 달을 만든 충돌, 거대 행성의 불안정(다섯째 행성을 잃은 때. 기체가 걷힌 5 에 계산의 6.3 을 더한 것)
export const myr = ms => NOW + (ms - MIN_MS) / MYR
export const toMs = t => MIN_MS + (t - NOW) * MYR
export const isPast = ms => ms < MIN_MS

// 장마다 흐르는 빠르기가 다르다. bend 는 timeline.js 에 있다(음수면 뒤로 갈수록 느리다). 이름이 없는 것은 앞 장에 이어진다.
export const line = createTimeline([
  { id: 'cloud', name: L('구름이 무너지다', 'A cloud collapses'), from: -.17, to: .1, seconds: 20 },
  { id: 'disk', name: L('원반과 거대 행성', 'The disk and the giants'), from: .1, to: 4, seconds: 27, bend: 1.4 },
  { id: 'disk', from: 4, to: 5, seconds: 8 },
  { id: 'chaos', name: L('거대 행성이 흔들리다', 'The giants go unstable'), from: 5, to: 7.95, seconds: 3 },
  { id: 'chaos', from: 7.95, to: 8.2, seconds: 5 },
  { id: 'chaos', from: 8.2, to: SHAKE - .3, seconds: 3 },
  { id: 'chaos', from: SHAKE - .3, to: SHAKE + .1, seconds: 14 },
  { id: 'rocks', name: L('부딪쳐 자라는 땅', 'Rocky worlds grow'), from: SHAKE + .1, to: IMPACT - 6 * HOUR, seconds: 20, bend: 1 },
  { id: 'moon', name: L('달을 만든 충돌', 'The Moon-forming impact'), from: IMPACT - 6 * HOUR, to: IMPACT, seconds: 6, bend: -2 }, // 닿을 무렵은 천천히(1초에 약 20분), 뒤로 갈수록 빠르게 흐른다. 이어지는 곳에서는 빠르기가 거의 같다
  { id: 'moon', from: IMPACT, to: IMPACT + 10 * HOUR, seconds: 15, bend: 1.5 },
  { id: 'moon', from: IMPACT + 10 * HOUR, to: IMPACT + 3e4 * HOUR, seconds: 18, bend: 9.6 },
  { id: 'moon', from: IMPACT + 3e4 * HOUR, to: IMPACT + 1, seconds: 8, bend: 13.9 },
  { id: 'settle', name: L('식어 가는 행성', 'Cooling planets'), from: IMPACT + 1, to: IMPACT + 9, seconds: 6 },
  { id: 'settle', from: IMPACT + 9, to: 767, seconds: 13, bend: 2.5 },
  { id: 'settle', from: 767, to: 1100, seconds: 8 },
  { id: 'air', name: L('바다와 산소', 'Oceans and oxygen'), from: 1100, to: 2017, seconds: 8 },
  { id: 'air', from: 2017, to: 2117, seconds: 4 },
  { id: 'air', from: 2117, to: 3840, seconds: 7 },
  { id: 'life', name: L('얼음과 생명', 'Ice and life'), from: 3840, to: 3850.3, seconds: 6, bend: -2 },
  { id: 'life', from: 3850.3, to: 3945, seconds: 8 },
  { id: 'life', from: 3945, to: 4400, seconds: 12 },
  { id: 'life', from: 4400, to: 4410, seconds: 7 },
  { id: 'life', from: 4410, to: NOW, seconds: 15, bend: -7 },
])
export const START_MS = toMs(line.parts[0].from)
export const advance = createAdvance(line, myr, toMs, (ms, s) => s >= 1 ? MIN_MS : Math.max(START_MS, Math.min(ms, MIN_MS - 1)))
export const TURN = .6 // 보기용 공전: 1 AU 의 행성이 재생 1초에 도는 각(라디안)
export const secondsAt = t => line.placeOf(t) * line.total // 막대의 처음부터 이 시각까지 재생에 걸리는 초
export const secondsLeft = ms => line.total - secondsAt(myr(ms))
