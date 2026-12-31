// 옛 시대의 설명. 값의 근거는 reference/README.md 19번에 있다.
import { NOW } from '../birth/model.js'
import { ageText, num, sinceText, yearsText } from '../birth/words.js'
import { BODY } from '../bodies.js'
import { L, plural } from '../lang.js'
import { IMPACT, SHAKE, line } from './clock.js'
import { LEAVE, massAt, sizeAt } from './history.js'

export const momentText = t => line.partAt(line.placeOf(t)).id === 'moon' ? sinceText((t - IMPACT) * 8766e6) : ageText(t)
export function agoText(t) {
  const text = yearsText((NOW - t) * 1e6 + 126) // 1900년에서 지금까지 126년
  return L(`약 ${text} 전`, `About ${text} ago`)
}
// 재생 1초에 흐르는 시간
export const flowText = (t, pace) => flowOn(line, t, pace)
export function flowOn(line, t, pace) {
  const s = line.placeOf(t), d = .1 / line.total, a = Math.max(0, s - d), b = Math.min(1, s + d)
  const years = (line.timeAt(b) - line.timeAt(a)) / (b - a) / line.total * pace * 1e6
  const text = years < 1 ? L(`${num(years * 8766)}시간`, plural(num(years * 8766), 'hour')) : yearsText(Number(years.toPrecision(2)))
  return L(`1초에 ${text}`, `${text}/s`)
}
// 확실한 정도: 1900년 뒤는 실제 위치, 5000만 년 전까지는 천체역학이 궤도를 되짚을 수 있는 구간, 그 앞은 가설
export const SURE = {
  real: [L('실제 위치', 'Real positions'), '측정', L('천문 계산으로 구한 실제 위치입니다.', 'Real positions from astronomical calculations.')],
  theory: [L('이론', 'Theory'), '모형', L('행성의 궤도는 약 5000만 년 전까지 계산으로 되짚을 수 있습니다. 궤도의 크기는 지금과 거의 같았습니다. 궤도 위의 자리와 표면은 보기용입니다.', 'Planetary orbits can be calculated back to about 50 million years ago. They were almost the same size as today. Surfaces and positions along the orbits are illustrative.')],
  guess: [L('가설', 'Hypothesis'), '가설', L('여러 가설에서 고른 때와 자리로 재구성한 모습입니다. 실제로 이랬는지는 모릅니다.', 'A reconstruction using times and places chosen from several hypotheses. We do not know whether it really happened this way.')],
}
export const sureAt = t => t === null ? 'real' : NOW - t < 50 ? 'theory' : 'guess'

// 그때의 값. orbit: { a(km), e }
export function factsAt(id, t, orbit) {
  const b = BODY[id], m = massAt(id, t), moon = b.parent && b.parent !== 'sun'
  if (id === 'lost' && t > LEAVE) orbit = null // 튕겨 나가는 동안에는 닫힌 궤도가 아니다
  return [
    [L('질량', 'Mass'), m < .995 && L(`${b.kind === 'gone' ? '다 자란 때' : '지금'}의 ${num(m * 100)}%`, `${num(m * 100)}% of ${b.kind === 'gone' ? 'its final mass' : 'today’s'}`)],
    [L('반지름', 'Radius'), `${L('약', 'about')} ${num(b.radiusKm[0] * sizeAt(id, t), 3)} km`],
    [L('궤도의 크기', 'Orbit size'), orbit && (moon ? `${num(orbit.a / BODY[b.parent].radiusKm[0])} ${L(`× ${BODY[b.parent].name} 반지름`, `${BODY[b.parent].name} radii`)}` : `${num(orbit.a / 149597870.7, 3)} AU`)],
    [L('궤도의 찌그러짐', 'Eccentricity'), orbit && !moon && num(orbit.e)],
  ].filter(r => r[1])
}
// ---- 글: [종류, 글]. 종류의 뜻은 src/birth/words.js 의 KIND ----
export const STORY = {
  cloud: [
    ['모형', L('기체와 먼지 구름이 제 무게로 무너져 가운데에 태양이 생기고, 둘레에 납작한 원반이 남습니다.', 'A cloud of gas and dust collapses under its own weight. The Sun forms at the center, and a flat disk is left around it.')],
    ['측정', L('운석에서 가장 먼저 굳은 알갱이의 나이는 약 45억 6730만 년입니다. 이때를 0으로 셉니다.', 'The first grains to solidify, now found in meteorites, are about 4.5673 billion years old. We count that moment as time zero.')],
    ['가설', L('구름이 무너지기 시작한 때는 연구마다 다릅니다. 여기서는 첫 고체보다 15만 년 앞으로 골랐습니다.', 'Studies disagree on when the cloud began to collapse. Here we chose 150,000 years before the first solids.')],
  ],
  disk: [
    ['모형', L('기체는 첫 고체 뒤 약 500만 년 안에 사라졌습니다. 기체로 된 거대 행성은 그 전에 자라야 합니다.', 'The gas was gone within about 5 million years after the first solids. The gas-rich giant planets had to grow before then.')],
    ['가설', L('거대 행성은 지금보다 서로 가까이 모여 있었다고 봅니다. 자리와 이동은 발표된 계산 하나를 따랐고, 다섯째 거대 행성이 있었다고 보는 계산입니다.', 'The giant planets are thought to have been closer together than they are today. Their positions and movements follow one published calculation, which assumes there was a fifth giant planet.')],
    ['가설', L('목성의 큰 위성 넷은 목성이 다 자랄 무렵 그 둘레의 기체 원반에서 생긴 것으로 봅니다.', 'Jupiter’s four large moons are thought to have formed in a disk of gas around the planet as it was finishing its growth.')],
    ['보기용', L('안쪽 행성은 처음부터 하나씩 그렸습니다. 실제로는 작은 천체 여럿이 부딪쳐 합쳐졌으며, 그 과정은 ‘태양계의 탄생’에서 볼 수 있습니다.', 'Each inner planet is drawn as a single body from the start. In reality, many smaller bodies collided and merged. You can watch that process in “Birth of the Solar System.”')],
  ],
  chaos: [
    ['모형', L('해왕성이 바깥 원반의 작은 천체를 흩뜨리며 멀어지다가, 거대 행성의 가지런한 궤도가 깨집니다.', 'Neptune moves outward as it scatters small bodies in the outer disk. Then the orderly orbits of the giant planets break down.')],
    ['가설', L('다섯째 거대 행성이 목성에 튕겨 태양계 밖으로 나갑니다. 행성 넷만으로 설명하는 연구도 있습니다.', 'Jupiter flings the fifth giant planet out of the Solar System. Some studies explain the events with only four giant planets.')],
    ['가설', L('이 일이 언제 일어났는지는 모릅니다. 여기서는 따른 계산대로 기체가 걷히고 630만 년 뒤로 골랐습니다.', 'We do not know when this happened. Here it takes place 6.3 million years after the gas cleared, as in the calculation we follow.')],
  ],
  rocks: [
    ['가설', L('1 AU 부근의 좁은 고리에 모인 재료가 부딪쳐 금성과 지구가 되고, 고리 밖으로 밀려난 것이 수성과 화성이 되었다고 보면 작은 화성이 잘 설명됩니다.', 'Suppose material gathered in a narrow ring near 1 AU collided to form Venus and Earth, and what was pushed out of the ring became Mercury and Mars. That would explain well why Mars is small.')],
    ['모형', L('해왕성이 흩뜨린 천체 가운데 몇이 지금의 명왕성, 하우메아, 마케마케, 에리스의 자리에 남습니다.', 'A few of the bodies scattered by Neptune end up where Pluto, Haumea, Makemake and Eris are today.')],
  ],
  moon: [
    ['가설', L('화성만 한 천체 테이아가 지구에 부딪쳐 달이 생겼다는 설명이 가장 널리 받아들여집니다. 때는 첫 고체 뒤 3000만~2억 년으로 연구마다 다르고, 여기서는 6000만 년으로 골랐습니다.', 'The most widely accepted explanation is that the Moon formed when Theia, a body the size of Mars, struck Earth. Studies put the date anywhere from 30 to 200 million years after the first solids. Here we chose 60 million years.')],
    ['모형', L('부딪치는 몇 시간은 입자 6만 개로 미리 계산한 결과입니다. 지구 무게의 13%인 천체가 탈출 속도로 45° 비스듬히 부딪치면, 이 계산에서는 달 무게의 약 1.4배가 지구 둘레에 남고 그 가운데 약 80%가 테이아에서 옵니다.', 'The first few hours were calculated in advance with 60,000 particles. A body with 13% of Earth’s mass strikes at a 45° angle and at escape velocity. In this calculation, about 1.4 times the Moon’s mass stays around Earth, and about 80% of that comes from Theia.')],
    ['보기용', L('갈라진 겉과 잔 파편, 원반이 달로 뭉치는 모습과 걸리는 시간은 만들어 낸 것입니다. 원반을 거치지 않고 몇 시간 만에 달이 바로 떨어져 나왔다는 계산도 있습니다.', 'The cracked surface, the fine debris, and how the disk gathers into the Moon and how long that takes are made up for display. Other calculations have the Moon splitting off directly within hours, without a disk.')],
    ['모형', L('부딪친 뒤 지구는 약 1000년 동안 뜨거운 암석 증기에 싸여 빛났고, 그다음에는 두꺼운 수증기 구름이 녹은 땅을 가렸습니다.', 'After the impact, Earth glowed for about 1,000 years, wrapped in hot rock vapor. Then thick clouds of water vapor hid the molten ground.')],
  ],
  settle: [
    ['모형', L('지구에서는 녹은 표면이 몇백만 년 만에 굳고, 식은 수증기가 비로 내려 바다가 됩니다.', 'On Earth, the molten surface hardens within a few million years. Water vapor cools, falls as rain and forms the oceans.')],
    ['측정', L('달의 어두운 ‘바다’는 대부분 38억~33억 년 전에 흘러나온 용암입니다.', 'Most of the Moon’s dark “seas” are lava that flowed out 3.8 to 3.3 billion years ago.')],
    ['보기용', L('지금의 표면이 생기기 전에는 천체마다 만들어 낸 표면을 씌웠습니다.', 'Before its present surface formed, each body is shown with a made-up one.')],
  ],
  air: [
    ['모형', L('지구의 대륙은 오랫동안 거의 물에 잠겨 있었던 것으로 봅니다.', 'Earth’s continents are thought to have been almost entirely under water for a long time.')],
    ['측정', L('지구에는 33억~32억 년 전에 처음 드러난 땅이 있고, 25억 년 전쯤 육지가 빠르게 늘어난 흔적이 있습니다.', 'Some land on Earth first emerged 3.3 to 3.2 billion years ago, and there are signs that land area grew quickly around 2.5 billion years ago.')],
    ['측정', L('약 24억 3000만 년 전부터 지구의 공기에 산소가 쌓였습니다. 비슷한 때에 적도까지 얼어붙은 적도 있지만 화면에는 그리지 않았습니다.', 'Oxygen began to build up in Earth’s air about 2.43 billion years ago. Around the same time, Earth also froze all the way to the equator, but this is not shown.')],
    ['보기용', L('지구의 대륙 모양은 만들어 낸 것입니다.', 'The shapes of Earth’s continents are made up.')],
  ],
  life: [
    ['측정', L('7억 1700만~6억 5900만 년 전과 약 6억 4500만~6억 3500만 년 전에는 지구가 적도의 바다까지 얼음에 덮였습니다.', 'Ice covered Earth, even the oceans at the equator, from 717 to 659 million years ago and again from about 645 to 635 million years ago.')],
    ['측정', L('육지 식물의 흔적은 약 4억 8000만 년 전, 숲의 흔적은 약 3억 9000만 년 전부터 나옵니다.', 'Traces of land plants go back about 480 million years, and traces of forests about 390 million years.')],
    ['보기용', L('지구의 지금 지도는 약 6000만 년 전부터 서서히 나타나게 했습니다. 그 앞의 대륙은 실제 모양이 아닙니다.', 'Today’s map of Earth fades in gradually from about 60 million years ago. Before that, the continents do not have their real shapes.')],
  ],
}
// 바로 갈 수 있는 사건. 화면에 그 일이 보이는 것만 담는다. kind: 그 일과 때의 근거, lead: 몇 초 앞에서 시작해 재생하는가(적지 않으면 1, 음수면 그만큼 뒤)
export const EVENTS = [
  { t: -.15, kind: '가설', name: L('태양이 생기다', 'The Sun forms'), focus: 'sun' },
  { t: .1, kind: '모형', name: L('목성이 자라기 시작하다', 'Jupiter starts to grow'), focus: 'jupiter', lead: -.1 },
  { t: 4, kind: '가설', name: L('목성의 큰 위성이 생기다', 'Jupiter’s large moons form'), focus: 'jupiter' },
  { t: 5, kind: '모형', name: L('원반의 기체가 걷히다', 'The disk’s gas clears'), focus: 'sun', lead: 6 },
  { t: 8, kind: '가설', name: L('카론이 생기다', 'Charon forms'), focus: 'pluto' },
  { t: SHAKE, kind: '가설', name: L('다섯째 거대 행성이 튕겨 나가다', 'The fifth giant planet is ejected'), focus: 'sun', target: 'lost', lead: 4 },
  { t: IMPACT, kind: '가설', name: L('달을 만든 충돌', 'The Moon-forming impact'), focus: 'earth', lead: 4 },
  { t: IMPACT + 2, kind: '모형', name: L('지구에 바다가 생기다', 'Oceans form on Earth'), focus: 'earth' },
  { t: 767, kind: '측정', name: L('달의 ‘바다’에 용암이 흐르다', 'Lava flows into the Moon’s “seas”'), focus: 'moon' },
  { t: 867, kind: '측정', name: L('화성의 강과 호수가 마르다', 'Mars’s rivers and lakes dry up'), focus: 'mars', lead: 2.2 },
  { t: 1267, kind: '측정', name: L('지구에 대륙이 드러나기 시작하다', 'Continents begin to emerge on Earth'), focus: 'earth', lead: 0 },
  { t: 2067, kind: '측정', name: L('지구의 육지가 빠르게 늘어나다', 'Earth’s land area grows quickly'), focus: 'earth', lead: 2.4 },
  { t: 3850.3, kind: '측정', name: L('지구가 얼음에 덮이다', 'Ice covers Earth'), focus: 'earth', lead: 5 },
  { t: 4087, kind: '측정', name: L('육지에 식물이 퍼지다', 'Plants spread on land'), focus: 'earth' },
  { t: 4407, kind: '가설', name: L('토성의 고리가 생기다', 'Saturn’s rings form'), focus: 'saturn', lead: 5.5 },
]
export const COMMON = {
  guess: ['보기용', L('궤도 위의 자리와 도는 빠르기는 보기 좋게 정했고, 별 배경과 자전축은 지금 것입니다.', 'Positions along the orbits and orbital speeds are chosen for easy viewing. The background stars and rotation axes are those of today.')],
  theory: ['모형', L('궤도는 지금의 크기와 모양으로 그렸습니다. 실제로는 모양과 기울기가 수만~수십만 년에 걸쳐 조금씩 오르내렸습니다. 궤도 위의 자리, 별 배경, 자전축은 보기용입니다.', 'Orbits are drawn with today’s size and shape. In reality, their shape and tilt varied slightly over tens to hundreds of thousands of years. Positions along the orbits, the background stars and the rotation axes are illustrative.')],
}

const upTo = (t, ...list) => list.filter(([from, to]) => t >= from && t < to).map(([, , ...claim]) => claim), END = Infinity
const DWARF = L('생긴 자리는 20~30 AU의 바깥 원반이라는 것까지만 짐작합니다. 처음 자리, 자란 빠르기, 옮겨 간 길은 고른 값입니다.', 'All we can infer is that it formed in the outer disk, 20 to 30 AU from the Sun. We chose its starting place, its growth rate and the path it took.')
const PLAIN = L('가까이에서 찍은 사진이 없어 표면은 상상으로 그린 것입니다.', 'There are no close-up photos, so the surface is imagined.')
export const CLAIMS = {
  sun: t => upTo(t, [-1, .1, '보기용', L('구름이 다 떨어지기 전 태양의 크기는 근거가 없어 만들어 낸 것입니다.', 'There is no evidence for the Sun’s size before all of the cloud had fallen in, so the size shown is made up.')],
    [.1, 60, '모형', L('갓 태어난 태양은 지금보다 크고 붉었으며, 수천만 년에 걸쳐 오그라들었습니다.', 'The newborn Sun was larger and redder than it is today, and it shrank over tens of millions of years.')],
    [60, END, '모형', L('오그라들기를 마쳤을 때의 밝기는 지금의 약 70%였고, 그 뒤 조금씩 밝아졌습니다.', 'When it finished shrinking, the Sun was about 70% as bright as today. It has slowly brightened since.')],
    [.1, 1000, '측정', L('젊은 별을 보면 젊은 태양은 더 빨리 돌고 흑점과 플레어도 훨씬 많았을 것입니다. 화면에는 그리지 않았습니다.', 'Judging from young stars, the young Sun probably spun faster and had far more sunspots and flares. These are not shown.')]),
  mercury: t => upTo(t, [0, 200, '가설', L('고리의 안쪽 끝에서 생겨 안으로 옮겨 간 것으로 그렸습니다. 처음 자리와 때는 모릅니다.', 'Mercury is shown forming at the inner edge of the ring and moving inward. Its original place and time of formation are unknown.')],
    [0, 1000, '가설', L('유난히 큰 철 핵은 충돌로 바깥 암석이 벗겨진 탓이라는 설명이 많지만, 언제였는지는 모릅니다.', 'Mercury’s unusually large iron core is often explained by a collision that stripped away its outer rock, but we do not know when that happened.')],
    [200, END, '모형', L('지금 보이는 넓은 용암 평원은 약 37억~35억 년 전에 생겼습니다.', 'The broad lava plains we see today formed about 3.7 to 3.5 billion years ago.')]),
  venus: t => upTo(t, [0, 200, '가설', L('금성에서 가져온 암석이 없어 언제 자랐는지 재지 못합니다.', 'We have no rocks brought back from Venus, so we cannot measure when it grew.')],
    [60, 4000, '가설', L('옛 금성에 바다가 있었다는 계산과 한 번도 없었다는 계산이 맞섭니다.', 'Some calculations find that ancient Venus had oceans. Others find that it never did.')],
    [160, END, '보기용', L('지금의 구름이 언제 생겼는지는 모릅니다.', 'We do not know when today’s clouds formed.')]),
  earth: t => upTo(t, [0, IMPACT, '모형', L('텅스텐 동위원소로 보면 지구는 수천만 년에 걸쳐 자랐습니다. 얼마나 빨랐는지는 계산에 따라 다릅니다.', 'Tungsten isotopes indicate that Earth grew over tens of millions of years. Calculations differ on how fast it grew.')],
    [IMPACT, 500, '측정', L('가장 오래된 광물(지르콘)은 약 44억 년 전의 것이고, 43억 년 전쯤 물이 있었다는 간접 증거가 있습니다.', 'The oldest minerals (zircons) date from about 4.4 billion years ago, and there is indirect evidence of water around 4.3 billion years ago.')],
    [IMPACT + 8, 1000, '가설', L('처음 바다가 오래 뜨거웠는지, 얼음에 덮였는지는 모릅니다.', 'We do not know whether the first oceans stayed hot for a long time or were covered in ice.')]),
  moon: t => upTo(t, [IMPACT, 217, '가설', L('지구 반지름의 서너 배 거리에서 생겨 빠르게 멀어졌습니다. 처음 1억 5000만 년 동안의 거리는 계산마다 크게 다릅니다.', 'The Moon formed at a distance of three to four Earth radii and moved away quickly. Calculations differ widely on its distance during the first 150 million years.')],
    [217, END, '모형', L('밀물과 썰물의 힘으로 조금씩 멀어집니다. 거리는 조석 계산을 따랐고, 옛 퇴적층에서 잰 값과 대체로 맞습니다.', 'Tides slowly push the Moon away. Its distance follows a tidal calculation, which broadly agrees with values measured from ancient sediments.')],
    [IMPACT, END, '모형', L('생긴 뒤 곧 자전이 붙잡혀 늘 같은 쪽을 지구로 향했습니다.', 'Soon after the Moon formed, its rotation became locked, so the same side always faced Earth.')]),
  mars: t => upTo(t, [0, 60, '모형', L('동위원소로 셈하면 화성은 지구보다 훨씬 빨리, 약 1000만 년 안에 다 자랐습니다.', 'Isotopes indicate that Mars grew much faster than Earth and was fully grown within about 10 million years.')], [0, 60, '가설', L('1 AU 부근에서 생겨 바깥으로 밀려난 것으로 그렸습니다. 처음 자리는 모릅니다.', 'Mars is shown forming near 1 AU and being pushed outward. Its original place is unknown.')],
    [300, 1000, '측정', L('약 37억 년 전까지 강과 호수가 있던 흔적이 있습니다.', 'There are traces of rivers and lakes that lasted until about 3.7 billion years ago.')], [300, 1000, '가설', L('북쪽 저지대에 바다가 있었는지는 의견이 갈립니다.', 'Opinions differ on whether the northern lowlands once held an ocean.')],
    [1000, END, '가설', L('붉은 먼지가 언제 온 표면을 덮었는지는 확실하지 않습니다.', 'It is not certain when red dust came to cover the whole surface.')]),
  jupiter: t => upTo(t, [0, SHAKE, '가설', L('핵이 지금 자리 가까이에서 생겼다는 설명을 따랐습니다. 18 AU나 30 AU 밖에서 생겨 안으로 옮겨 왔다는 설명도 있습니다.', 'We follow the explanation that Jupiter’s core formed near its present place. Other explanations have it forming beyond 18 AU or 30 AU and moving inward.')],
    [3, 100, '모형', L('기체가 걷힐 무렵에는 지금보다 두 배쯤 부풀어 있었다는 계산이 있습니다.', 'One calculation finds that Jupiter was puffed up to about twice its present size around the time the gas cleared.')], [SHAKE, 200, '가설', L('다섯째 행성을 튕겨 내며 안쪽으로 조금 옮겨 온 것으로 그렸습니다.', 'Jupiter is shown moving slightly inward as it flings out the fifth planet.')],
    [0, END, '보기용', L('옛 구름무늬는 모르므로 지금의 색으로 띠만 그렸습니다. 대적점은 1831년에 처음 기록되었습니다.', 'The ancient cloud patterns are unknown, so only bands are drawn, in today’s colors. The Great Red Spot was first recorded in 1831.')]),
  saturn: t => upTo(t, [0, 200, '보기용', L('언제 자랐는지 잰 값이 없습니다. 기체가 걷히기 전에 다 자라게 골랐습니다.', 'There are no measurements of when it grew. We chose to have it fully grown before the gas cleared.')],
    [0, END, '가설', L('고리가 약 1억~4억 년 전에 생겼다는 주장과 토성만큼 오래되었다는 주장이 맞섭니다. 여기서는 약 1억 6000만 년 전에 나타나게 했습니다.', 'Some argue that the rings formed about 100 to 400 million years ago, others that they are as old as Saturn. Here they appear about 160 million years ago.')]),
  uranus: t => upTo(t, [0, 200, '보기용', L('언제 자랐는지 잰 값이 없습니다. 기체가 걷히기 전에 다 자라게 골랐습니다.', 'There are no measurements of when it grew. We chose to have it fully grown before the gas cleared.')], [200, END, '보기용', L('옛 색과 무늬는 모르므로 지금 것으로 그렸습니다.', 'The ancient colors and patterns are unknown, so today’s are shown.')]),
  neptune: t => upTo(t, [0, 200, '모형', L('약 22 AU에서 출발해 바깥 원반을 흩뜨리며 30 AU까지 멀어집니다. 카이퍼대의 모양이 이 이동을 뒷받침합니다.', 'Neptune starts at about 22 AU and moves out to 30 AU, scattering the outer disk as it goes. The shape of the Kuiper Belt supports this migration.')], [0, 200, '보기용', L('언제 자랐는지 잰 값이 없습니다.', 'There are no measurements of when it grew.')],
    [200, END, '보기용', L('옛 무늬는 모르므로 지금의 색으로 띠만 그렸습니다.', 'The ancient patterns are unknown, so only bands are drawn, in today’s colors.')]),
  lost: () => [['가설', L('계산을 지금의 태양계와 맞추려고 더한 행성입니다. 실제로 있었다는 증거는 없습니다. 색과 크기는 만들어 낸 것입니다.', 'This planet was added to make the calculations match today’s Solar System. There is no evidence that it really existed. Its color and size are made up.')]],
  theia: () => [['가설', L('달을 만든 천체로, 지구 무게의 약 13%로 보는 계산을 따랐습니다. 그 전에 어디를 돌았는지는 몰라서 부딪치기 직전에만 그립니다. 겉모습도 만들어 낸 것입니다.', 'This is the body whose impact made the Moon. We follow a calculation that gives it about 13% of Earth’s mass. We do not know where it orbited before, so it appears only shortly before the impact. Its appearance is also made up.')]],
  io: () => [['모형', L('유로파, 가니메데와 1:2:4로 맞물린 뒤로 목성의 조석력으로 속이 데워졌을 것입니다.', 'Since Io locked into a 1:2:4 resonance with Europa and Ganymede, its interior has probably been heated by Jupiter’s tides.')], ['보기용', L('용암이 표면을 계속 덮으므로 옛 무늬는 남아 있지 않습니다. 비슷한 색으로 만들었습니다.', 'Lava keeps covering the surface, so no ancient patterns remain. The surface shown is made up in similar colors.')]],
  europa: t => upTo(t, [0, 60, '가설', L('처음 자리에서 안쪽으로 옮겨 와 이오와 맞물린 것으로 그렸습니다.', 'Europa is shown moving inward from its original place and locking into resonance with Io.')], [0, END, '모형', L('지금의 얼음 표면은 수천만 년에서 길어야 2억 년 남짓 된 것으로 계산합니다. 그 앞의 무늬는 만들어 낸 것입니다.', 'Calculations put the age of today’s icy surface at tens of millions of years, or a little over 200 million at most. Earlier patterns are made up.')]),
  ganymede: t => upTo(t, [0, 60, '가설', L('이오, 유로파 다음으로 옮겨 와 1:2:4로 맞물린 것으로 그렸습니다. 맞물린 차례는 연구마다 다릅니다.', 'Ganymede is shown moving inward after Io and Europa and joining them in a 1:2:4 resonance. Studies disagree on the order in which they locked together.')], [0, END, '모형', L('크레이터로 어림한 나이는 어두운 땅이 약 34억 년, 밝은 땅이 약 30억 년입니다. 둘 다 41억 년이 넘는다는 계산도 있습니다.', 'Ages estimated from craters are about 3.4 billion years for the dark terrain and about 3 billion years for the bright terrain. Another calculation puts both at more than 4.1 billion years.')]),
  callisto: t => upTo(t, [0, 60, '모형', L('속이 덜 나뉜 것으로 보아 늦고 느리게 자란 것으로 봅니다. 기체가 걷힌 뒤까지 자랐다는 계산도 있습니다.', 'Callisto’s interior is only partly separated into layers, so it is thought to have grown late and slowly. One calculation finds that it kept growing even after the gas cleared.')], [0, END, '모형', L('크레이터로 어림한 표면의 나이는 약 41억 년으로, 아주 오래되었습니다.', 'The surface is very old: about 4.1 billion years, as estimated from craters.')]),
  ceres: t => upTo(t, [0, 200, '가설', L('목성 밖의 추운 곳에서 생겨, 목성이 빠르게 자랄 때 안으로 던져졌다는 설명을 따랐습니다. 지금 자리에서 생겼다는 설명도 있습니다.', 'We follow the explanation that Ceres formed in the cold beyond Jupiter and was thrown inward while Jupiter was growing quickly. Another explanation is that it formed where it is now.')],
    [0, 200, '모형', L('속의 열을 따진 계산으로는 400만~500만 년 뒤에야 생겨야 해서, 이 설명과 잘 맞지 않습니다.', 'Calculations of its internal heat require it to have formed no earlier than 4 to 5 million years after the first solids, which does not fit this explanation well.')],
    [200, END, '모형', L('크레이터 속 밝은 점은 최근 수천만 년 안에 생긴 것입니다. 지금의 표면 전체가 언제 생겼는지는 확실하지 않습니다.', 'The bright spots inside craters formed within the last few tens of millions of years. It is not certain when the present surface as a whole formed.')],
    [3700, END, '보기용', L('지금 지도를 그대로 써서, 밝은 점이 생기기 전의 화면에도 밝은 점이 보입니다.', 'Today’s map is used as is, so the bright spots are visible even at times before they formed.')]),
  pluto: t => upTo(t, [0, 300, '가설', DWARF], [0, 300, '모형', L('나중에 해왕성과 3:2로 맞물려, 해왕성이 멀어지는 대로 함께 밀려났습니다.', 'Pluto later locked into a 3:2 resonance with Neptune and was pushed outward along with it.')],
    [400, END, '모형', L('어두운 지역은 약 40억 년 되었고, 하트 모양의 왼쪽 평원을 채운 얼음은 백만 년도 안 되어 새로 바뀝니다. 약 39억 년 전부터는 지금 지도를 그대로 씁니다.', 'The dark regions are about 4 billion years old. The ice filling the plain on the left side of the heart-shaped region is renewed in less than a million years. From about 3.9 billion years ago onward, today’s map is used as is.')]),
  charon: () => [['가설', L('명왕성에 큰 천체가 천천히 부딪쳐 생겼다고 봅니다. 때는 처음 수천만 년 안으로만 짐작하며, 여기서는 첫 고체 뒤 800만 년으로 골랐습니다.', 'Charon is thought to have formed when a large body struck Pluto at low speed. The timing can only be narrowed to the first few tens of millions of years. Here we chose 8 million years after the first solids.')], ['모형', L('가까이에서 생겨, 둘이 늘 같은 쪽을 마주 볼 때까지 멀어졌습니다.', 'It formed close to Pluto and moved away until the two always kept the same sides facing each other.')]],
  haumea: t => upTo(t, [0, 300, '가설', DWARF], [60, END, '가설', L('첫 고체 뒤 약 1억 5000만 년에 얼음 조각을 흩뿌려 하우메아족을 만들었다는 설명이 있습니다. 화면에는 그리지 않았습니다.', 'One explanation is that Haumea scattered pieces of ice about 150 million years after the first solids, creating the Haumea family. This is not shown.')], [0, END, '보기용', PLAIN]),
  makemake: t => upTo(t, [0, 300, '가설', DWARF], [0, END, '보기용', PLAIN]),
  eris: t => upTo(t, [0, 300, '가설', DWARF], [0, 300, '모형', L('해왕성에 튕겨 멀어진 뒤, 근일점이 서서히 해왕성에서 떨어져 나온 것으로 그렸습니다.', 'Eris is shown being flung outward by Neptune, with its perihelion then slowly moving away from Neptune.')], [0, END, '보기용', PLAIN]),
}
