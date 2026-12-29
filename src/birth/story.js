// 이야기의 장. 시각은 백만 년(CAI 가 굳은 때 = 0), 불안정과 달을 만든 충돌의 때는 계산 결과에서 온다.
import { L } from '../lang.js'
import { GAS_GONE, NOW } from './model.js'

const HOUR = 1 / 24 / 365.25 / 1e6
// view: 카메라가 물러난 거리(화면 단위)의 처음과 끝. scene 이 moon 이면 지구 곁의 장면이다.
export const chaptersOf = ({ lost, moon, end }) => [
  { id: 'cloud', name: L('구름이 무너지다', 'A cloud collapses'), from: -.17, to: .1, seconds: 24, view: [215, 26] },
  { id: 'disk', name: L('원반과 거대 행성', 'The disk and the giants'), from: .1, to: GAS_GONE, seconds: 34, bend: 1.6, view: [15, 12] },
  { id: 'calm', name: L('기체가 걷힌 뒤', 'After the gas clears'), from: GAS_GONE, to: lost - .6, seconds: 14, bend: 1.5, view: [12, 13] },
  { id: 'chaos', name: L('거대 행성이 흔들리다', 'The giants go unstable'), from: lost - .6, to: lost - .04, seconds: 11, view: [13, 14] },
  { id: 'chaos', from: lost - .04, to: lost, seconds: 7, view: [14, 15] }, // 튕겨 나가는 4만 년은 늦추어 보인다
  { id: 'chaos', from: lost, to: lost + 1.4, seconds: 9, view: [15, 15] },
  { id: 'rocks', name: L('부딪쳐 자라는 땅', 'Rocky worlds grow'), from: lost + 1.4, to: moon - 6 * HOUR, seconds: 24, bend: 1, view: [4.4, 3.2] },
  { id: 'moon', name: L('달을 만든 충돌', 'The Moon-forming impact'), from: moon - 6 * HOUR, to: moon, seconds: 6, bend: -2, scene: 'moon', view: [16, 11] }, // 빠르기를 나눈 까닭은 src/past/clock.js 에 있다
  { id: 'moon', from: moon, to: moon + 10 * HOUR, seconds: 15, bend: 1.5, scene: 'moon', view: [11, 13] },
  { id: 'moon', from: moon + 10 * HOUR, to: moon + 3e4 * HOUR, seconds: 18, bend: 9.6, scene: 'moon', view: [13, 15] },
  { id: 'moon', from: moon + 3e4 * HOUR, to: moon + 1, seconds: 8, bend: 13.9, scene: 'moon', view: [15, 34] },
  { id: 'settle', name: L('자리를 잡다', 'Settling down'), from: moon + 1, to: end, seconds: 14, bend: 1, view: [6, 14.5] },
  { id: 'now', name: L('지금까지 45억 년', '4.5 billion years to now'), from: end, to: NOW, seconds: 18, bend: 1, view: [14.5, 14.5] },
]
