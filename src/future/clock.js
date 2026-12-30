// 먼 미래(2100년보다 뒤)의 시계. 앱의 시각은 어디서나 timeMs 하나이고, 여기서는 그것을 t(2100년을 0 으로 센 백만 년)로 읽는다.
// ms 의 가장 작은 간격은 76억 년 뒤에 32초, 1000조 년 뒤에 약 50일이다. Date 와 천문 계산 라이브러리에는 넘기지 않는다.
import { createAdvance, createTimeline } from '../birth/timeline.js'
import { MAX_MS } from '../bodies.js'
import { L } from '../lang.js'

const MYR = 1e6 * 365.25 * 864e5
export const DRY = 1000, SPENT = 5420, TIP = 7590, BARE = 7720 // 바다가 마르기 시작, 중심의 수소가 바닥남, 적색거성이 가장 큰 때, 겉껍질을 다 벗은 때
export const END = 1e9 // 1000조 년
export const ahead = ms => (ms - MAX_MS) / MYR
export const toMs = t => MAX_MS + t * MYR
export const isAhead = ms => ms > MAX_MS

// 장마다 흐르는 빠르기가 다르다. bend 는 timeline.js 에 있다(음수면 뒤로 갈수록 느리다). 이름이 없는 것은 앞 장에 이어진다.
export const line = createTimeline([
  { id: 'warm', name: L('밝아지는 태양', 'The brightening Sun'), from: 0, to: DRY, seconds: 20, bend: 1.5 },
  { id: 'dry', name: L('바다를 잃은 지구', 'Earth without oceans'), from: DRY, to: DRY + 1300, seconds: 11 },
  { id: 'dry', from: DRY + 1300, to: SPENT, seconds: 5 },
  { id: 'swell', name: L('부푸는 태양', 'The swelling Sun'), from: SPENT, to: 7540, seconds: 16, bend: -3 },
  { id: 'giant', name: L('적색거성', 'Red giant'), from: 7540, to: TIP - 5, seconds: 8, bend: -2 },
  { id: 'giant', from: TIP - 5, to: TIP, seconds: 22, bend: -1.5 },
  { id: 'helium', name: L('헬륨을 태우는 태양', 'Helium burning'), from: TIP, to: TIP + 2, seconds: 5 },
  { id: 'helium', from: TIP + 2, to: BARE - .5, seconds: 11, bend: -3 },
  { id: 'shed', name: L('벗겨지는 겉껍질', 'Shedding the outer layers'), from: BARE - .5, to: BARE, seconds: 10 },
  { id: 'shed', from: BARE, to: BARE + .06, seconds: 20, bend: 2 },
  { id: 'dwarf', name: L('식어 가는 백색왜성', 'Cooling white dwarf'), from: BARE + .06, to: 3e4, seconds: 16, bend: 12 },
  { id: 'scatter', name: L('흩어지는 행성', 'The planets scatter'), from: 3e4, to: 5e4, seconds: 22 },
  { id: 'scatter', from: 5e4, to: 1e5, seconds: 10 },
  { id: 'dark', name: L('마지막 어둠', 'The final dark'), from: 1e5, to: END, seconds: 18, bend: 9 },
])
export const END_MS = toMs(END)
export const advance = createAdvance(line, ahead, toMs, (ms, s) => s <= 0 ? MAX_MS : Math.max(MAX_MS + 1, Math.min(ms, END_MS)))
export const secondsAt = t => line.placeOf(t) * line.total // 2100년부터 이 시각까지 재생에 걸리는 초
