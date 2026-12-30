// 먼 미래의 설명. 값의 근거는 reference/README.md 21번에 있다. 글의 형식은 src/past/text.js 와 같다.
import { NOW } from '../birth/model.js'
import { num, yearsText } from '../birth/words.js'
import { BODY } from '../bodies.js'
import { orbitOf } from '../ephemeris.js'
import { EN, L } from '../lang.js'
import { flowOn } from '../past/text.js'
import { BARE, DRY, END, SPENT, TIP, line, toMs } from './clock.js'
import { eatenBy, goneAt, leaving } from './history.js'
import { sunAhead } from './sun.js'

export const whenText = t => EN ? `In about ${yearsText(t * 1e6 + 74)}` : `약 ${yearsText(t * 1e6 + 74)} 뒤` // 지금(2026년)부터 2100년까지 74년
// 정보 창과 막대에 적는 때. 빠르게 바뀌는 동안에는 그 일을 기준으로 센다
export function momentText(t) {
  if (EN) return momentEn(t)
  const from = (at, before, after) => { const years = yearsText(Number((Math.abs(t - at) * 1e6).toPrecision(2))); return Math.abs(t - at) < 1e-4 ? before.replace(/기$/, '는 때') : t < at ? `${before} ${years} 전` : `${after} ${years}` }
  if (t > TIP - 5 && t < TIP + 2) return from(TIP, '태양이 가장 커지기', '태양이 가장 커진 뒤')
  if (t > BARE - .5 && t < BARE + 1) return from(BARE, '겉껍질을 다 벗기', '겉껍질을 다 벗은 뒤')
  return t < BARE ? `태양의 나이 약 ${yearsText((t + NOW) * 1e6)}` : `백색왜성이 된 뒤 약 ${yearsText((t - BARE) * 1e6)}`
}
function momentEn(t) {
  const from = (at, event, when) => Math.abs(t - at) < 1e-4 ? when : `${yearsText(Number((Math.abs(t - at) * 1e6).toPrecision(2)))} ${t < at ? 'before' : 'after'} ${event}`
  if (t > TIP - 5 && t < TIP + 2) return from(TIP, 'the Sun’s peak', 'When the Sun is at its largest')
  if (t > BARE - .5 && t < BARE + 1) return from(BARE, 'the core is exposed', 'When the core is exposed')
  return t < BARE ? `Sun’s age: about ${yearsText((t + NOW) * 1e6)}` : `White dwarf for about ${yearsText((t - BARE) * 1e6)}`
}
export const flowText = (t, pace) => flowOn(line, t, pace)
export const SURE = {
  model: [L('예측', 'Forecast'), '모형', L('별의 진화 모형으로 내다본 모습입니다. 때와 크기는 모형마다 다릅니다. 궤도 위의 자리와 표면은 보기용입니다.', 'A forecast from models of how stars evolve. Times and sizes differ from model to model. Surfaces and positions along the orbits are illustrative.')],
  guess: [L('가설', 'Hypothesis'), '가설', L('행성이 흩어지는 차례와 때는 한 가지로 정할 수 없어, 계산의 경향에 맞춰 고른 것입니다. 실제로 이렇게 될지는 모릅니다.', 'The order and timing of the planets’ scattering cannot be pinned down, so we chose them to follow the general trend of the calculations. We do not know whether it will really happen this way.')],
}
export const sureAt = t => t < 3e4 ? 'model' : 'guess'

const timesEn = x => { const part = yearsText(1 / x).replace(/ years?$/, ''); return x > 1e-3 ? `${num(x, x < 10 ? 3 : 2)}×` : part.includes(' ') ? `one ${part.replace(/^1 /, '').replace(' ', '-')}th of` : `1/${part} of` } // 뒤에 견주는 값이 온다
// 그때의 값. orbit: { a(km), e }
export function factsAt(id, t, orbit) {
  const b = BODY[id], moon = b.parent && b.parent !== 'sun', { R, L: lum, T, M } = sunAhead(t), times = x => EN ? timesEn(x) : x > 1e-3 ? `${num(x, x < 10 ? 3 : 2)}배` : `${yearsText(1 / x).replace(/년$/, '').trim()}분의 1`
  if (id === 'sun') return [[L('반지름', 'Radius'), `${L(`지금의 ${times(R)}`, `${times(R)} today’s`)}<br>${R < .1 ? `${num(R * 695700)} km` : `${num(R * 695700 / 149597870.7, 3)} AU`}`], [L('밝기', 'Brightness'), L(`지금의 ${times(lum)}`, `${times(lum)} today’s`)], [L('표면 온도', 'Surface temperature'), `${L('약', 'about')} ${num(T, T < 100 ? 1 : 2)} K`], [L('질량', 'Mass'), L(`지금의 ${num(M * 100, 3)}%`, `${num(M * 100, 3)}% of today’s`)]]
  const around = moon ? orbitOf(b.parent, toMs(t)) : orbit
  if (leaving(moon ? b.parent : id, t)) return [[L('궤도', 'Orbit'), L('태양을 떠나는 중', 'Leaving the Sun')]]
  const light = lum / (around.a / 149597870.7) ** 2
  return [
    [L('궤도의 크기', 'Orbit size'), moon ? `${num(orbit.a / BODY[b.parent].radiusKm[0])} ${L(`× ${BODY[b.parent].name} 반지름`, `${BODY[b.parent].name} radii`)}` : `${num(orbit.a / 149597870.7, 3)} AU`],
    [L('궤도의 찌그러짐', 'Eccentricity'), !moon && num(orbit.e)],
    [L('받는 햇빛', 'Sunlight received'), L(`지금 지구의 ${times(light)}`, `${times(light)} Earth’s today`)],
  ].filter(r => r[1])
}
export const STORY = {
  warm: [
    ['모형', L('태양은 중심의 수소가 줄수록 오히려 뜨거워져, 10억 년 뒤에는 지금보다 약 10% 밝아집니다.', 'As the hydrogen in its core runs down, the Sun actually gets hotter. In 1 billion years it will be about 10% brighter than today.')],
    ['모형', L('지구의 공기에 산소가 많은 때는 앞으로 약 10억 년(±1억 4000만 년)이라는 계산이 있습니다. 식물은 16억~18억 년 뒤까지 버틴다는 계산도 있습니다.', 'One calculation finds that Earth’s air will stay rich in oxygen for about 1 billion more years (±140 million years). Another finds that plants will hold on until 1.6–1.8 billion years from now.')],
    ['가설', L('수성의 궤도가 크게 찌그러져 태양이나 금성에 부딪칠 가능성이 50억 년 안에 약 1%입니다. 여기서는 그런 일이 없는 쪽을 그렸습니다.', 'There is about a 1% chance that, within 5 billion years, Mercury’s orbit will become so stretched that it hits the Sun or Venus. Here we show the case where that does not happen.')],
  ],
  dry: [
    ['모형', L('햇빛이 지금보다 10% 남짓 세지면 지구의 바다가 증발하기 시작합니다. 때는 10억 년 뒤라는 계산과 15억 년보다 뒤라는 계산이 있습니다.', 'Once sunlight is a little over 10% stronger than today, Earth’s oceans begin to evaporate. One calculation puts this 1 billion years from now, another more than 1.5 billion years from now.')],
    ['모형', L('우리은하와 안드로메다은하가 100억 년 안에 합쳐질 가능성은 반반입니다. 화면에는 그리지 않았습니다.', 'There is a 50–50 chance that the Milky Way and the Andromeda Galaxy will merge within 10 billion years. This is not shown on screen.')],
    ['보기용', L('마른 지구의 색과 땅 모양은 만들어 낸 것입니다.', 'The colors and landforms of the dry Earth are made up.')],
  ],
  swell: [
    ['모형', L('약 54억 년 뒤 중심의 수소가 바닥납니다. 그 둘레의 수소가 타기 시작하면서 태양은 부풀고 붉어집니다.', 'In about 5.4 billion years, the hydrogen in the core runs out. Hydrogen around the core starts to burn, and the Sun swells and reddens.')],
    ['보기용', L('태양이 행성을 삼키는 모습이 보이게, 전체 보기의 화면을 안쪽 행성으로 천천히 다가가게 했습니다.', 'The view of the whole Solar System slowly moves in on the inner planets so that you can see the Sun swallow them.')],
  ],
  giant: [
    ['모형', L('태양은 약 76억 년 뒤 지금의 256배까지 커집니다. 그동안 질량의 3분의 1을 바람으로 잃어, 남은 행성의 궤도가 약 1.5배로 넓어집니다.', 'In about 7.6 billion years, the Sun grows to 256 times its present size. Along the way it loses a third of its mass in a stellar wind, so the orbits of the remaining planets widen to about 1.5 times their present size.')],
    ['모형', L('수성과 금성은 거의 모든 계산에서 태양에 삼켜집니다.', 'In almost every calculation, the Sun swallows Mercury and Venus.')],
    ['가설', L('지구의 운명은 계산마다 다릅니다. 여기서는 삼켜진다는 2008년의 계산을 따랐습니다. 살아남을 가능성이 높다는 2026년의 계산도 있습니다.', 'Earth’s fate differs from one calculation to the next. Here we follow a 2008 calculation in which it is swallowed. A 2026 calculation finds that it is likely to survive.')],
  ],
  helium: [
    ['모형', L('중심의 헬륨에 불이 붙으면 태양은 지금의 약 11배로 오그라들어, 1억 년쯤 헬륨을 태웁니다.', 'When the helium in its core ignites, the Sun shrinks to about 11 times its present size and burns helium for about 100 million years.')],
    ['모형', L('헬륨도 바닥나면 다시 부풀어 오릅니다.', 'When the helium runs out too, the Sun swells again.')],
  ],
  shed: [
    ['모형', L('태양은 몇 차례 크게 부풀었다 오그라들며 겉껍질을 모두 날려 보냅니다. 횟수와 폭은 보기용입니다.', 'The Sun swells and shrinks dramatically several times, blowing off all of its outer layers. The number and size of these pulses are illustrative.')],
    ['모형', L('드러난 중심이 3만 도를 넘으면 흩어지는 기체가 빛납니다. 이것이 행성상성운이며, 약 1만 년 동안 보입니다.', 'Once the exposed core is hotter than 30,000 K, the escaping gas glows. This is a planetary nebula, and it stays visible for about 10,000 years.')],
    ['가설', L('태양은 보이는 성운을 만들 수 있는 가장 가벼운 별에 가깝습니다. 어둡더라도 보일 것이라는 계산을 따랐습니다. 모양과 색의 경계는 만들어 낸 것입니다.', 'The Sun is close to the lowest mass a star can have and still make a visible nebula. We follow a calculation that finds the nebula would be visible, even if faint. The shape and the color boundaries are made up.')],
  ],
  dwarf: [
    ['모형', L('지구보다 조금 큰 백색왜성이 남습니다. 질량은 지금 태양의 54%이고, 더 태울 것이 없어 식기만 합니다.', 'A white dwarf slightly larger than Earth is left. It has 54% of the Sun’s present mass, and with nothing left to burn, it only cools.')],
    ['모형', L('태양이 가벼워진 만큼 남은 행성의 궤도는 지금의 약 1.85배로 넓어져 있습니다.', 'Because the Sun has become lighter, the orbits of the remaining planets have widened to about 1.85 times their present size.')],
  ],
  scatter: [
    ['가설', L('넓어진 궤도는 지나가는 별에 흔들리기 쉽습니다. 한 계산에서는 약 300억 년 뒤 목성과 토성의 맞물림이 깨지고, 그 뒤 100억 년 사이에 거대 행성이 하나만 남고 모두 튕겨 나갔습니다.', 'Widened orbits are easily disturbed by passing stars. In one calculation, the resonance between Jupiter and Saturn broke after about 30 billion years, and over the next 10 billion years all but one of the giant planets were thrown out.')],
    ['가설', L('마지막 거대 행성은 다시 약 500억 년 뒤, 바짝 지나가는 별에 떨어져 나갑니다. 목성일 가능성이 가장 높습니다.', 'About 50 billion years after that, a star passing close by pulls the last giant planet away. That planet is most likely to be Jupiter.')],
    ['보기용', L('떠나는 차례와 길은 고른 것입니다. 스쳐 가는 별은 그리지 않았습니다.', 'We chose the order and paths of departure. The passing stars are not shown.')],
  ],
  dark: [
    ['모형', L('새 별을 만들 기체도 떨어져, 약 100조 년 뒤에는 하늘의 별이 거의 다 꺼집니다.', 'The gas for making new stars runs out too, and in about 100 trillion years almost all the stars in the sky will have gone dark.')],
    ['모형', L('백색왜성이 절대온도 5도까지 식는 데 약 1000조 년이 걸린다는 어림이 있습니다. 빛을 내지 않는 흑색왜성이 되는 것입니다.', 'One estimate is that a white dwarf takes about 1 quadrillion years to cool to 5 K. It becomes a black dwarf, which gives off no light.')],
    ['보기용', L('검은 별이 보이도록 아주 옅은 빛을 남겨 두었습니다.', 'A very faint glow is kept so that you can see the black star.')],
  ],
}
// 바로 갈 수 있는 사건. 형식은 src/past/text.js 와 같다
export const EVENTS = [
  { t: 290, kind: '가설', name: L('토성의 고리가 사라지다', 'Saturn’s rings disappear'), focus: 'saturn', lead: 6 },
  { t: DRY + 100, kind: '모형', name: L('지구의 바다가 마르기 시작하다', 'Earth’s oceans start to dry up'), focus: 'earth', lead: 2.5 },
  { t: SPENT, kind: '모형', name: L('태양 중심의 수소가 바닥나다', 'The Sun’s core runs out of hydrogen'), focus: 'sun', lead: 2,
    note: L(' · 단면 모식도에서 밝은 수소 연소층이 핵을 둘러쌉니다.', ' · Schematic cutaway showing a bright hydrogen-burning shell around the core.') },
  { t: goneAt('mercury'), target: 'mercury', kind: '모형', name: L('수성이 삼켜지다', 'Mercury is swallowed'), focus: 'sun', lead: 4 },
  { t: goneAt('venus'), target: 'venus', kind: '모형', name: L('금성이 삼켜지다', 'Venus is swallowed'), focus: 'sun', lead: 4 },
  { t: goneAt('earth'), target: 'earth', kind: '가설', name: L('지구가 삼켜지다', 'Earth is swallowed'), focus: 'sun', lead: 4 },
  { t: TIP, kind: '모형', name: L('태양이 가장 커졌다가 오그라들다', 'The Sun peaks in size, then shrinks'), focus: 'sun', lead: 1.5 },
  { t: BARE, kind: '모형', name: L('태양이 겉껍질을 벗다', 'The Sun sheds its outer layers'), focus: 'sun', lead: 6 },
  { t: BARE + .006, kind: '가설', name: L('행성상성운이 빛나다', 'The planetary nebula glows'), focus: 'sun', lead: 1 },
  { t: goneAt('neptune'), target: 'neptune', kind: '가설', name: L('해왕성이 태양계를 떠나다', 'Neptune leaves the Solar System'), focus: 'sun', lead: 4 },
  { t: goneAt('jupiter'), target: 'jupiter', kind: '가설', name: L('마지막 거대 행성이 떠나다', 'The last giant planet leaves'), focus: 'sun', lead: 4 },
  { t: goneAt('mars'), target: 'mars', kind: '가설', name: L('마지막 행성이 떠나다', 'The last planet leaves'), focus: 'sun', lead: 4 },
  { t: END * .9, kind: '모형', name: L('태양이 흑색왜성이 되다', 'The Sun becomes a black dwarf'), focus: 'sun', lead: 19 },
]
export const COMMON = {
  model: ['보기용', L('궤도 위의 자리와 도는 빠르기는 보기 좋게 정했고, 별 배경과 자전축은 지금 것입니다.', 'We chose the orbital speeds and the positions along the orbits for easy viewing. The background stars and rotation axes are those of today.')],
  guess: ['보기용', L('궤도 위의 자리와 도는 빠르기는 보기 좋게 정했습니다. 남은 행성은 실제로 받는 빛보다 훨씬 밝게 그렸습니다.', 'We chose the orbital speeds and the positions along the orbits for easy viewing. The remaining planets are drawn much brighter than they would look in the light they really receive.')],
}

const upTo = (t, ...list) => list.filter(([from, to]) => t >= from && t < to).map(([, , ...claim]) => claim)
const DWARF = ['보기용', L('왜소행성이 언제 떠나는지는 계산된 적이 없어, 바깥에 있어 먼저 흔들린다고 보고 골랐습니다.', 'No one has calculated when the dwarf planets leave. We chose the times by assuming that, being far out, they are disturbed first.')]
const GIANT = t => upTo(t, [0, 3e4, '보기용', L('색과 구름무늬가 어떻게 바뀔지 몰라 지금 모습으로 그립니다.', 'How its colors and cloud patterns will change is unknown, so it is shown as it looks today.')], [3e4, END, '가설', L('떠나는 차례와 때는 고른 것입니다. 계산마다 다릅니다.', 'We chose the order and times of departure. They differ from one calculation to the next.')])
const ICY = (t, more) => upTo(t, [0, TIP - 20, ...more], [TIP - 20, END, '모형', L('적색거성 때에는 지금 지구보다 센 햇빛을 받아 겉의 얼음이 날아갑니다. 얼마나 남을지는 모릅니다. 드러난 땅의 색은 만들어 낸 것입니다.', 'While the Sun is a red giant, sunlight here is stronger than on Earth today, and the surface ice is driven off. How much will remain is unknown. The color of the exposed ground is made up.')])
const JOVIAN = ['모형', L('적색거성이 된 태양의 생명 가능 지대가 한때 목성까지 물러납니다. 약 3억 7000만 년 동안이라는 계산이 있습니다.', 'When the Sun is a red giant, its habitable zone moves out as far as Jupiter for a time. One calculation finds that this lasts about 370 million years.')]
export const CLAIMS = {
  sun: t => upTo(t, [0, SPENT, '모형', L('지금의 표면 무늬는 그대로 두었습니다. 그때의 흑점과 플레어는 알 수 없습니다.', 'Today’s surface pattern is kept as it is. The sunspots and flares of that time cannot be known.')],
    [SPENT, BARE, '모형', L('적색거성의 표면은 몇 개의 큰 대류 덩이로 덮입니다. 가까운 적색거성의 사진에서 볼 수 있습니다. 무늬는 만들어 낸 것입니다.', 'A red giant’s surface is covered by a few large convection cells. They can be seen in images of nearby red giants. The pattern here is made up.')],
    [TIP - 5, TIP + 2, '모형', L('질량을 얼마나 빨리 잃는지가 가장 불확실합니다. 여기에 행성들의 운명이 달려 있습니다.', 'How fast the Sun loses mass is the biggest uncertainty. The fate of the planets depends on it.')],
    [BARE, END + 1, '모형', L('처음에는 10만 도가 넘지만 100억 년이 지나면 약 4000도까지 식습니다.', 'It starts out hotter than 100,000 K, but after 10 billion years it has cooled to about 4,000 K.')], [1e5, END + 1, '보기용', L('1000억 년 뒤부터의 온도는 1000조 년에 5 K가 되도록 이은 값입니다.', 'From 100 billion years on, the temperature follows a curve drawn to reach 5 K at 1 quadrillion years.')]),
  mercury: () => [['모형', L('태양에 가장 가까워 가장 먼저 삼켜집니다. 때는 고른 값입니다.', 'It is closest to the Sun, so it is swallowed first. We chose the time.')], ['보기용', L('삼켜지기 전의 녹은 표면은 만들어 낸 것입니다.', 'The molten surface before it is swallowed is made up.')]],
  venus: () => [['모형', L('수성 다음으로 삼켜집니다. 지구가 삼켜지기 약 100만 년 전입니다.', 'It is swallowed after Mercury, about 1 million years before Earth is.')], ['보기용', L('두꺼운 대기가 언제 벗겨질지는 모릅니다. 녹은 표면은 만들어 낸 것입니다.', 'When its thick atmosphere will be stripped away is unknown. The molten surface is made up.')]],
  earth: t => upTo(t, [0, DRY, '보기용', L('대륙은 계속 움직이지만 먼 앞날의 모양을 알 수 없어 지금 지도로 그립니다. 밤의 불빛은 곧 사라지게 했습니다.', 'The continents keep moving, but their shapes in the far future cannot be known, so today’s map is used. We made the lights on the night side fade out early on.')],
    [DRY, 7540, '모형', L('수증기가 온실효과를 키우고, 높은 하늘에서 쪼개진 수소가 우주로 빠져나가면서 물이 사라집니다.', 'Water vapor strengthens the greenhouse effect. High in the atmosphere it is split apart, its hydrogen escapes to space, and the water is lost.')], [DRY, 7540, '보기용', L('바다가 다 마르는 데 걸리는 시간은 고른 값입니다.', 'We chose how long the oceans take to dry up completely.')],
    [7540, TIP, '가설', L('태양이 가벼워지며 궤도가 넓어지지만, 부푼 태양의 조석이 다시 안으로 끌어당깁니다. 어느 쪽이 이길지는 태양이 질량을 얼마나 빨리 잃는지에 달려 있습니다.', 'As the Sun gets lighter, Earth’s orbit widens, but tides from the swollen Sun pull it back in. Which side wins depends on how fast the Sun loses mass.')]),
  moon: t => upTo(t, [0, SPENT, '모형', L('지금은 해마다 3.8cm씩 멀어집니다. 바다가 마르면 훨씬 느려집니다. 앞으로의 거리는 고른 값입니다.', 'The Moon now moves away by 3.8 cm a year. Once the oceans dry up, this becomes much slower. We chose its future distances.')],
    [SPENT, TIP, '가설', L('부푼 태양의 옅은 기체에 끌려 지구로 떨어지다가 부서져 고리가 된다는 의견도 있습니다. 여기서는 지구와 함께 삼켜집니다.', 'Some suggest that drag from the swollen Sun’s thin gas would make the Moon fall toward Earth and break up into a ring. Here it is swallowed together with Earth.')]),
  mars: t => upTo(t, [0, TIP, '모형', L('태양이 가장 커졌을 때에도 그 바깥에 남을 가능성이 높습니다.', 'Mars is likely to stay outside the Sun even when the Sun is at its largest.')], [SPENT, BARE, '보기용', L('달궈진 표면은 만들어 낸 것입니다.', 'The scorched surface is made up.')],
    [BARE, END, '가설', L('작은 궤도를 돌아 지나가는 별에 잘 흔들리지 않습니다. 그래서 마지막까지 남는 행성으로 그렸습니다. 거대 행성이 흩어질 때 함께 튕겨 나갈 수도 있습니다.', 'Its orbit is small, so passing stars do not easily disturb it. That is why it is shown as the last planet to remain. It could also be thrown out when the giant planets scatter.')]),
  jupiter: t => [...upTo(t, [SPENT, BARE, ...JOVIAN]), ...GIANT(t)],
  saturn: t => [...upTo(t, [0, 1500, '모형', L('고리의 얼음 알갱이가 토성으로 비처럼 떨어지고 있습니다. 약 3억 년, 빠르면 1억 년 안에 사라진다는 계산을 따랐습니다. 훨씬 오래간다는 주장도 있습니다.', 'Ice grains from the rings are raining down onto Saturn. We follow a calculation in which the rings vanish within about 300 million years, or in as little as 100 million. Some argue that they will last much longer.')]), ...GIANT(t)],
  uranus: GIANT, neptune: GIANT,
  io: t => [...upTo(t, [SPENT, BARE, ...JOVIAN]), ['보기용', L('표면은 지금 모습으로 그립니다.', 'The surface is shown as it looks today.')]],
  europa: t => ICY(t, JOVIAN), ganymede: t => ICY(t, JOVIAN), callisto: t => ICY(t, JOVIAN),
  ceres: t => [...ICY(t, ['보기용', L('태양이 부풀기 전까지는 지금 모습으로 그립니다.', 'Until the Sun swells, it is shown as it looks today.')]), ...upTo(t, [3e4, END, '보기용', L('떠나는 때는 고른 값입니다.', 'We chose the time of departure.')])],
  pluto: t => [...upTo(t, [SPENT, BARE, '모형', L('태양이 가장 밝은 동안에는 이곳도 지금 지구와 비슷한 세기의 햇빛을 받습니다. 질소와 메탄 얼음은 날아갑니다.', 'While the Sun is at its brightest, even this place gets sunlight about as strong as Earth gets today. Its nitrogen and methane ices are driven off.')]), ...upTo(t, [0, SPENT, '보기용', L('태양이 부풀기 전까지는 지금 모습으로 그립니다.', 'Until the Sun swells, it is shown as it looks today.')]), ...upTo(t, [SPENT, END, ...DWARF])],
  charon: () => [['보기용', L('명왕성과 함께 다니는 것으로 그립니다.', 'It is shown traveling together with Pluto.')]],
  haumea: () => [DWARF], makemake: () => [DWARF], eris: () => [DWARF],
}
// 이제 없는 천체에 대한 한마디
export const goneText = id => eatenBy(id) ? L('태양에 삼켜졌습니다.', 'it has been swallowed by the Sun.') : L('태양계를 떠났습니다.', 'it has left the Solar System.')
