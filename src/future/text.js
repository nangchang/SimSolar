// 먼 미래의 설명. 값의 근거는 reference/README.md 21번에 있다. 글의 형식은 src/past/text.js 와 같다.
import { NOW } from '../birth/model.js'
import { num, yearsText } from '../birth/words.js'
import { BODY } from '../bodies.js'
import { orbitOf } from '../ephemeris.js'
import { flowOn } from '../past/text.js'
import { BARE, DRY, END, SPENT, TIP, line, toMs } from './clock.js'
import { eatenBy, goneAt, leaving } from './history.js'
import { sunAhead } from './sun.js'

export const whenText = t => `약 ${yearsText(t * 1e6 + 74)} 뒤` // 지금(2026년)부터 2100년까지 74년
// 정보 창과 막대에 적는 때. 빠르게 바뀌는 동안에는 그 일을 기준으로 센다
export function momentText(t) {
  const from = (at, before, after) => { const years = yearsText(Number((Math.abs(t - at) * 1e6).toPrecision(2))); return Math.abs(t - at) < 1e-4 ? before.replace(/기$/, '는 때') : t < at ? `${before} ${years} 전` : `${after} ${years}` }
  if (t > TIP - 5 && t < TIP + 2) return from(TIP, '태양이 가장 커지기', '태양이 가장 커진 뒤')
  if (t > BARE - .5 && t < BARE + 1) return from(BARE, '겉껍질을 다 벗기', '겉껍질을 다 벗은 뒤')
  return t < BARE ? `태양의 나이 약 ${yearsText((t + NOW) * 1e6)}` : `백색왜성이 된 뒤 약 ${yearsText((t - BARE) * 1e6)}`
}
export const flowText = (t, pace) => flowOn(line, t, pace)
export const SURE = {
  model: ['예측', '모형', '별의 진화 모형으로 내다본 모습입니다. 때와 크기는 모형마다 다릅니다. 궤도 위의 자리와 표면은 보기용입니다.'],
  guess: ['가설', '가설', '행성이 흩어지는 차례와 때는 한 가지로 정할 수 없어, 계산의 경향에 맞춰 고른 것입니다. 실제로 이렇게 될지는 모릅니다.'],
}
export const sureAt = t => t < 3e4 ? 'model' : 'guess'

// 그때의 값. orbit: { a(km), e }
export function factsAt(id, t, orbit) {
  const b = BODY[id], moon = b.parent && b.parent !== 'sun', { R, L, T, M } = sunAhead(t), times = x => x > 1e-3 ? `${num(x, x < 10 ? 3 : 2)}배` : `${yearsText(1 / x).replace(/년$/, '').trim()}분의 1`
  if (id === 'sun') return [['반지름', `지금의 ${times(R)}<br>${R < .1 ? `${num(R * 695700)} km` : `${num(R * 695700 / 149597870.7, 3)} AU`}`], ['밝기', `지금의 ${times(L)}`], ['표면 온도', `약 ${num(T, T < 100 ? 1 : 2)} K`], ['질량', `지금의 ${num(M * 100, 3)}%`]]
  const around = moon ? orbitOf(b.parent, toMs(t)) : orbit
  if (leaving(moon ? b.parent : id, t)) return [['궤도', '태양을 떠나는 중']]
  return [
    ['궤도의 크기', moon ? `${num(orbit.a / BODY[b.parent].radiusKm[0])} × ${BODY[b.parent].name} 반지름` : `${num(orbit.a / 149597870.7, 3)} AU`],
    ['궤도의 찌그러짐', !moon && num(orbit.e)],
    ['받는 햇빛', `지금 지구의 ${times(L / (around.a / 149597870.7) ** 2)}`],
  ].filter(r => r[1])
}
export const STORY = {
  warm: [
    ['모형', '태양은 중심의 수소가 줄수록 오히려 뜨거워져, 10억 년 뒤에는 지금보다 약 10% 밝아집니다.'],
    ['모형', '지구의 공기에 산소가 많은 때는 앞으로 약 10억 년(±1억 4000만 년)이라는 계산이 있습니다. 식물은 16억~18억 년 뒤까지 버틴다는 계산도 있습니다.'],
    ['가설', '수성의 궤도가 크게 찌그러져 태양이나 금성에 부딪칠 가능성이 50억 년 안에 약 1%입니다. 여기서는 그런 일이 없는 쪽을 그렸습니다.'],
  ],
  dry: [
    ['모형', '햇빛이 지금보다 10% 남짓 세지면 지구의 바다가 증발하기 시작합니다. 때는 10억 년 뒤라는 계산과 15억 년보다 뒤라는 계산이 있습니다.'],
    ['모형', '우리은하와 안드로메다은하가 100억 년 안에 합쳐질 가능성은 반반입니다. 화면에는 그리지 않았습니다.'],
    ['보기용', '마른 지구의 색과 땅 모양은 만들어 낸 것입니다.'],
  ],
  swell: [
    ['모형', '약 54억 년 뒤 중심의 수소가 바닥납니다. 그 둘레의 수소가 타기 시작하면서 태양은 부풀고 붉어집니다.'],
    ['보기용', '태양이 행성을 삼키는 모습이 보이게, 전체 보기의 화면을 안쪽 행성으로 천천히 다가가게 했습니다.'],
  ],
  giant: [
    ['모형', '태양은 약 76억 년 뒤 지금의 256배까지 커집니다. 그동안 질량의 3분의 1을 바람으로 잃어, 남은 행성의 궤도가 약 1.5배로 넓어집니다.'],
    ['모형', '수성과 금성은 거의 모든 계산에서 태양에 삼켜집니다.'],
    ['가설', '지구의 운명은 계산마다 다릅니다. 여기서는 삼켜진다는 2008년의 계산을 따랐습니다. 살아남을 가능성이 높다는 2026년의 계산도 있습니다.'],
  ],
  helium: [
    ['모형', '중심의 헬륨에 불이 붙으면 태양은 지금의 약 11배로 오그라들어, 1억 년쯤 헬륨을 태웁니다.'],
    ['모형', '헬륨도 바닥나면 다시 부풀어 오릅니다.'],
  ],
  shed: [
    ['모형', '태양은 몇 차례 크게 부풀었다 오그라들며 겉껍질을 모두 날려 보냅니다. 횟수와 폭은 보기용입니다.'],
    ['모형', '드러난 중심이 3만 도를 넘으면 흩어지는 기체가 빛납니다. 이것이 행성상성운이며, 약 1만 년 동안 보입니다.'],
    ['가설', '태양은 보이는 성운을 만들 수 있는 가장 가벼운 별에 가깝습니다. 어둡더라도 보일 것이라는 계산을 따랐습니다. 모양과 색의 경계는 만들어 낸 것입니다.'],
  ],
  dwarf: [
    ['모형', '지구보다 조금 큰 백색왜성이 남습니다. 질량은 지금 태양의 54%이고, 더 태울 것이 없어 식기만 합니다.'],
    ['모형', '태양이 가벼워진 만큼 남은 행성의 궤도는 지금의 약 1.85배로 넓어져 있습니다.'],
  ],
  scatter: [
    ['가설', '넓어진 궤도는 지나가는 별에 흔들리기 쉽습니다. 한 계산에서는 약 300억 년 뒤 목성과 토성의 맞물림이 깨지고, 그 뒤 100억 년 사이에 거대 행성이 하나만 남고 모두 튕겨 나갔습니다.'],
    ['가설', '마지막 거대 행성은 다시 약 500억 년 뒤, 바짝 지나가는 별에 떨어져 나갑니다. 목성일 가능성이 가장 높습니다.'],
    ['보기용', '떠나는 차례와 길은 고른 것입니다. 스쳐 가는 별은 그리지 않았습니다.'],
  ],
  dark: [
    ['모형', '새 별을 만들 기체도 떨어져, 약 100조 년 뒤에는 하늘의 별이 거의 다 꺼집니다.'],
    ['모형', '백색왜성이 절대온도 5도까지 식는 데 약 1000조 년이 걸린다는 어림이 있습니다. 빛을 내지 않는 흑색왜성이 되는 것입니다.'],
    ['보기용', '검은 별이 보이도록 아주 옅은 빛을 남겨 두었습니다.'],
  ],
}
// 바로 갈 수 있는 사건. 형식은 src/past/text.js 와 같다
export const EVENTS = [
  { t: 290, kind: '가설', name: '토성의 고리가 사라지다', focus: 'saturn', lead: 6 },
  { t: DRY + 100, kind: '모형', name: '지구의 바다가 마르기 시작하다', focus: 'earth', lead: 2.5 },
  { t: SPENT, kind: '모형', name: '태양 중심의 수소가 바닥나다', focus: 'sun' },
  { t: goneAt('mercury'), kind: '모형', name: '수성이 삼켜지다', focus: 'sun', lead: 4 },
  { t: goneAt('venus'), kind: '모형', name: '금성이 삼켜지다', focus: 'sun', lead: 4 },
  { t: goneAt('earth'), kind: '가설', name: '지구가 삼켜지다', focus: 'sun', lead: 4 },
  { t: TIP, kind: '모형', name: '태양이 가장 커졌다가 오그라들다', focus: 'sun', lead: 1.5 },
  { t: BARE, kind: '모형', name: '태양이 겉껍질을 벗다', focus: 'sun', lead: 6 },
  { t: BARE + .006, kind: '가설', name: '행성상성운이 빛나다', focus: 'sun', lead: 1 },
  { t: goneAt('neptune'), kind: '가설', name: '해왕성이 태양계를 떠나다', focus: 'sun', lead: 4 },
  { t: goneAt('jupiter'), kind: '가설', name: '마지막 거대 행성이 떠나다', focus: 'sun', lead: 4 },
  { t: goneAt('mars'), kind: '가설', name: '마지막 행성이 떠나다', focus: 'sun', lead: 4 },
  { t: END * .9, kind: '모형', name: '태양이 흑색왜성이 되다', focus: 'sun', lead: 1 },
]
export const COMMON = {
  model: ['보기용', '궤도 위의 자리와 도는 빠르기는 보기 좋게 정했고, 별 배경과 자전축은 지금 것입니다.'],
  guess: ['보기용', '궤도 위의 자리와 도는 빠르기는 보기 좋게 정했습니다. 남은 행성은 실제로 받는 빛보다 훨씬 밝게 그렸습니다.'],
}

const upTo = (t, ...list) => list.filter(([from, to]) => t >= from && t < to).map(([, , ...claim]) => claim)
const DWARF = ['보기용', '왜소행성이 언제 떠나는지는 계산된 적이 없어, 바깥에 있어 먼저 흔들린다고 보고 골랐습니다.']
const GIANT = t => upTo(t, [0, 3e4, '보기용', '색과 구름무늬가 어떻게 바뀔지 몰라 지금 모습으로 그립니다.'], [3e4, END, '가설', '떠나는 차례와 때는 고른 것입니다. 계산마다 다릅니다.'])
const ICY = (t, more) => upTo(t, [0, TIP - 20, ...more], [TIP - 20, END, '모형', '적색거성 때에는 지금 지구보다 센 햇빛을 받아 겉의 얼음이 날아갑니다. 얼마나 남을지는 모릅니다. 드러난 땅의 색은 만들어 낸 것입니다.'])
const JOVIAN = ['모형', '적색거성이 된 태양의 생명 가능 지대가 한때 목성까지 물러납니다. 약 3억 7000만 년 동안이라는 계산이 있습니다.']
export const CLAIMS = {
  sun: t => upTo(t, [0, SPENT, '모형', '지금의 표면 무늬는 그대로 두었습니다. 그때의 흑점과 플레어는 알 수 없습니다.'],
    [SPENT, BARE, '모형', '적색거성의 표면은 몇 개의 큰 대류 덩이로 덮입니다. 가까운 적색거성의 사진에서 볼 수 있습니다. 무늬는 만들어 낸 것입니다.'],
    [TIP - 5, TIP + 2, '모형', '질량을 얼마나 빨리 잃는지가 가장 불확실합니다. 여기에 행성들의 운명이 달려 있습니다.'],
    [BARE, END + 1, '모형', '처음에는 10만 도가 넘지만 100억 년이 지나면 약 4000도까지 식습니다.'], [1e5, END + 1, '보기용', '1000억 년 뒤부터의 온도는 1000조 년에 5 K가 되도록 이은 값입니다.']),
  mercury: () => [['모형', '태양에 가장 가까워 가장 먼저 삼켜집니다. 때는 고른 값입니다.'], ['보기용', '삼켜지기 전의 녹은 표면은 만들어 낸 것입니다.']],
  venus: () => [['모형', '수성 다음으로 삼켜집니다. 지구가 삼켜지기 약 100만 년 전입니다.'], ['보기용', '두꺼운 대기가 언제 벗겨질지는 모릅니다. 녹은 표면은 만들어 낸 것입니다.']],
  earth: t => upTo(t, [0, DRY, '보기용', '대륙은 계속 움직이지만 먼 앞날의 모양을 알 수 없어 지금 지도로 그립니다. 밤의 불빛은 곧 사라지게 했습니다.'],
    [DRY, 7540, '모형', '수증기가 온실효과를 키우고, 높은 하늘에서 쪼개진 수소가 우주로 빠져나가면서 물이 사라집니다.'], [DRY, 7540, '보기용', '바다가 다 마르는 데 걸리는 시간은 고른 값입니다.'],
    [7540, TIP, '가설', '태양이 가벼워지며 궤도가 넓어지지만, 부푼 태양의 조석이 다시 안으로 끌어당깁니다. 어느 쪽이 이길지는 태양이 질량을 얼마나 빨리 잃는지에 달려 있습니다.']),
  moon: t => upTo(t, [0, SPENT, '모형', '지금은 해마다 3.8cm씩 멀어집니다. 바다가 마르면 훨씬 느려집니다. 앞으로의 거리는 고른 값입니다.'],
    [SPENT, TIP, '가설', '부푼 태양의 옅은 기체에 끌려 지구로 떨어지다가 부서져 고리가 된다는 의견도 있습니다. 여기서는 지구와 함께 삼켜집니다.']),
  mars: t => upTo(t, [0, TIP, '모형', '태양이 가장 커졌을 때에도 그 바깥에 남을 가능성이 높습니다.'], [SPENT, BARE, '보기용', '달궈진 표면은 만들어 낸 것입니다.'],
    [BARE, END, '가설', '작은 궤도를 돌아 지나가는 별에 잘 흔들리지 않습니다. 그래서 마지막까지 남는 행성으로 그렸습니다. 거대 행성이 흩어질 때 함께 튕겨 나갈 수도 있습니다.']),
  jupiter: t => [...upTo(t, [SPENT, BARE, ...JOVIAN]), ...GIANT(t)],
  saturn: t => [...upTo(t, [0, 1500, '모형', '고리의 얼음 알갱이가 토성으로 비처럼 떨어지고 있습니다. 약 3억 년, 빠르면 1억 년 안에 사라진다는 계산을 따랐습니다. 훨씬 오래간다는 주장도 있습니다.']), ...GIANT(t)],
  uranus: GIANT, neptune: GIANT,
  io: t => [...upTo(t, [SPENT, BARE, ...JOVIAN]), ['보기용', '표면은 지금 모습으로 그립니다.']],
  europa: t => ICY(t, JOVIAN), ganymede: t => ICY(t, JOVIAN), callisto: t => ICY(t, JOVIAN),
  ceres: t => [...ICY(t, ['보기용', '태양이 부풀기 전까지는 지금 모습으로 그립니다.']), ...upTo(t, [3e4, END, '보기용', '떠나는 때는 고른 값입니다.'])],
  pluto: t => [...upTo(t, [SPENT, BARE, '모형', '태양이 가장 밝은 동안에는 이곳도 지금 지구와 비슷한 세기의 햇빛을 받습니다. 질소와 메탄 얼음은 날아갑니다.']), ...upTo(t, [0, SPENT, '보기용', '태양이 부풀기 전까지는 지금 모습으로 그립니다.']), ...upTo(t, [SPENT, END, ...DWARF])],
  charon: () => [['보기용', '명왕성과 함께 다니는 것으로 그립니다.']],
  haumea: () => [DWARF], makemake: () => [DWARF], eris: () => [DWARF],
}
// 이제 없는 천체에 대한 한마디
export const goneText = id => eatenBy(id) ? '태양에 삼켜졌습니다.' : '태양계를 떠났습니다.'
