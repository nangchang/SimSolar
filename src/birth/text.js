// 탄생 모드의 설명과 출처. 값의 근거와 확인한 방법은 reference/README.md 18번에 있다.
// STORY[장](head, run) → [[근거의 종류, HTML]…]. 종류는 words.js 의 KIND 에 있다. run 은 결과의 번호(1 이 처음 열리는 것)
import { EN, L, plural } from '../lang.js'
import { num, yearsText } from './words.js'

const REAL = [[L('수성', 'Mercury'), .39, .055], [L('금성', 'Venus'), .72, .815], [L('지구', 'Earth'), 1, 1], [L('화성', 'Mars'), 1.52, .107], [L('목성', 'Jupiter'), 5.2, 317.8], [L('토성', 'Saturn'), 9.54, 95.2], [L('천왕성', 'Uranus'), 19.2, 14.5], [L('해왕성', 'Neptune'), 30.1, 17.1]]
export const span = t => EN ? yearsText(t * 1e6) : t < 100 ? `${num(Math.round(t * 10) * 10, 3)}만 년` : `${num(t / 100, 3)}억 년` // t: 백만 년

function compare({ final, left = [], moon }) {
  const cell = r => r ? `${r[0]} ${num(r[1], 3)} AU · ${num(r[2], r[2] < 10 ? 2 : 3)}` : L('없음', 'None')
  const [rocky, giants] = [f => f[1] < 10, f => f[1] > 10].map(is => final.filter(is).map(f => ['', ...f]))
  // 안쪽은 거리가 가까운 것끼리 짝짓고, 1.5배 넘게 떨어졌으면 서로 다른 행성으로 본다. 달을 얻은 행성이 지구이고, 나머지는 그 안팎이 맞아야 한다
  const earth = rocky[left.indexOf(moon?.into)], mate = new Map(), near = rocky.flatMap(o => REAL.slice(0, 4).map(r => [Math.abs(Math.log(o[1] / r[1])), o, r])).filter(([d, o, r]) => (d < .4 || o === earth) && (!earth || Math.sign(o[1] - earth[1]) === Math.sign(r[1] - 1))).sort((x, y) => x[0] - y[0])
  for (const [, o, r] of near) if (!mate.has(o) && !mate.has(r)) mate.set(o, r).set(r, o)
  const pairs = [...REAL.slice(0, 4).map(r => [mate.get(r), r]), ...rocky.filter(o => !mate.has(o)).map(o => [o]), ...giants.map((o, k) => [o, REAL[4 + k]])]
  return `<table><thead><tr><th scope="col">${L('계산 결과', 'Calculated')}</th><th scope="col">${L('실제', 'Real')}</th></tr></thead><tbody>${pairs.map(([o, r]) => `<tr><td>${cell(o)}</td><td>${cell(r)}</td></tr>`).join('')}</tbody></table>`
}

// 모든 결과의 안쪽 행성을 한 줄씩. list[k]: { final, close }는 k + 1 번 결과, now: 지금 보는 번호. 원의 넓이가 무게다
export function allHtml(list, now) {
  const WIDTH = 2.6, at = au => `left:${(au / WIDTH * 100).toFixed(1)}%`
  const dots = (planets, words) => `<span class="orbit">${planets.map(([au, mass]) => `<i style="${at(au)};width:${(22 * Math.sqrt(mass)).toFixed(1)}px"></i>`).join('')}${words}</span>`
  const row = ({ final, close }, k) => {
    const planets = final.filter(([, mass]) => mass < 10) // 거대 행성은 모든 결과가 같다
    const label = L(`${k + 1}번 결과. ${planets.map(([au, mass]) => `${num(au, 3)} AU에 지구의 ${num(mass)}배`).join(', ')}. 여섯 조건 가운데 ${close}개를 맞춤`,
      `Result ${k + 1}. ${planets.map(([au, mass]) => `${num(mass)} times Earth’s mass at ${num(au, 3)} AU`).join(', ')}. Meets ${close} of the six criteria`)
    return `<li><a href="?run=${k + 1}"${k + 1 === now ? ' aria-current="true"' : ''} aria-label="${label}"><b>${L(`${k + 1}번`, `#${k + 1}`)}</b>${dots(planets, '')}<small>${close}/6</small></a></li>`
  }
  // 좁은 화면에서 영어 이름끼리 겹치지 않게 금성만 아래에 적는다
  return `<div class="runs"><p><b class="real">${L('실제', 'Real')}</b>${dots(REAL.slice(0, 4).map(r => r.slice(1)), REAL.slice(0, 4).map(([name, au], k) => `<small style="${at(au)}${EN && k === 1 ? ';top:29px' : ''}">${name}</small>`).join(''))}<small>${L('맞춘 조건', 'Criteria met')}</small></p>
<ol>${list.map(row).join('')}</ol>
<p class="scale"><b></b><span class="orbit">${[0, .5, 1, 1.5, 2, 2.5].map(au => `<small style="${at(au)}">${au}</small>`).join('')}</span><small>AU</small></p></div>`
}

const times = list => new Intl.ListFormat('en').format(list.map(span)) // 영어에서만 쓴다
// 없어진 천체들의 문장. 없으면 빈 글. 영어는 단수와 복수를 따로 적는다
const OUT = ['태양에서 100 AU보다 멀리 튕겨 나간다', 'is thrown out beyond 100 AU from the Sun', 'are thrown out beyond 100 AU from the Sun'], SUN = ['태양에 떨어진다', 'falls into the Sun', 'fall into the Sun']
const some = (bodies, [what, one, many]) => !bodies.length ? '' : EN ? `${bodies.length > 1 ? `${bodies.length > 2 ? bodies.length : 'Two'} protoplanets ${many}` : `One protoplanet ${one}`}, ${times(bodies.map(b => b.end.t).sort((a, b) => a - b))} after the first solids formed. `
  : `원시 행성 ${bodies.length > 1 ? `${bodies.length}개는` : '하나는'} 첫 고체가 굳은 뒤 ${bodies.map(b => b.end.t).sort((a, b) => a - b).map(span).join('과 ')}에 ${what}. `

export const STORY = {
  cloud: () => [
    ['측정', L('태양계에서 굳은 고체 가운데 가장 오래된 것은 운석 속의 흰 알갱이(CAI)다. 45억 6730만 년 전에 굳었다. 이 화면은 그때를 0으로 센다.',
      'The oldest solids that formed in the Solar System are the white grains (CAIs) found in meteorites. They solidified 4.5673 billion years ago. This display counts that moment as zero.')],
    ['모형', L('차갑고 짙은 구름이 제 무게로 안쪽부터 무너지는 식을 쓴다. 기체는 떨어지며 조금씩 돌기 때문에 가운데로 바로 가지 못하고 납작한 원반이 된다. 태양 하나 몫이 떨어지는 데 약 25만 년이 걸린다.',
      'This uses equations for a cold, dense cloud that collapses under its own weight, from the inside out. The gas turns slightly as it falls, so it cannot go straight to the center and instead forms a flat disk. It takes about 250,000 years for one Sun’s worth of gas to fall in.')],
    ['가설', L('구름이 언제 무너지기 시작했는지는 모른다. 첫 고체보다 수만 년에서 수십만 년 앞섰다는 견해 가운데 15만 년을 골랐다.',
      'No one knows when the cloud began to collapse. Some researchers think it was tens of thousands to hundreds of thousands of years before the first solids. From that range we chose 150,000 years.')],
    ['보기용', L('위아래로 뿜는 기체는 다른 어린 별에서 관측되지만 여기의 모양은 만든 것이다. 자라는 동안의 태양의 크기와 빛깔도 그렇다.',
      'Jets of gas shooting up and down are observed at other young stars, but their shape here is made up. So are the size and color of the growing Sun.')],
  ],
  disk: () => [
    ['모형', L('거대 행성은 태양이 다 만들어진 뒤에 생긴 것이 아니다. 원반의 기체가 태양으로 떨어지는 동안 함께 자랐다.',
      'The giant planets did not form after the Sun was finished. They grew alongside it, while gas from the disk was still falling onto the Sun.')],
    ['모형', L('점선으로 그린 눈선 밖에서는 물이 얼어 고체가 많다. 원반이 식으면서 눈선은 안쪽으로 다가온다. 눈선 안팎의 빛깔은 구별하려고 칠한 것이다.',
      'Beyond the snow line, drawn as a dashed line, water freezes, so there is more solid material. As the disk cools, the snow line moves inward. The colors on either side of it are only there to tell the two regions apart.')],
    ['가설', L('운석이 두 무리로 갈린 것을 목성이 물질의 길을 막은 흔적으로 보면, 목성의 핵은 100만 년 안에 지구 20개 무게가 되었다(Kruijer 2017). 같은 연구진은 뒤에 더 이르게 고쳤고, 목성이 막은 것이 아니라는 반론도 있다.',
      'Meteorites fall into two groups. If that is a sign that Jupiter blocked the flow of material, then Jupiter’s core reached 20 Earth masses within 1 million years (Kruijer 2017). The same team later revised this to an even earlier time, and others argue that Jupiter was not the barrier.')],
    ['모형', L('핵이 충분히 무거워지면 둘레의 기체가 한꺼번에 쏟아져 들어온다. 목성은 약 400만 년에 지금의 무게가 되게 했다. 토성, 천왕성, 해왕성이 자란 때를 직접 잰 자료는 없다.',
      'Once a core is heavy enough, the gas around it pours in all at once. Here Jupiter is set to reach its present mass at about 4 million years. There are no direct measurements of when Saturn, Uranus and Neptune grew.')],
    ['측정', L('운석에 남은 자기장으로 보면 원반의 기체는 늦어도 약 380만 년(안쪽)과 490만 년(바깥쪽)에는 사라져 있었다. 이 화면은 목성 안쪽을 350만~380만 년에, 바깥쪽을 460만~490만 년에 걷히게 했다.',
      'Magnetic fields recorded in meteorites show that the gas in the disk was gone by about 3.8 million years (inner part) and 4.9 million years (outer part) at the latest. This display clears the gas inside Jupiter’s orbit at 3.5 to 3.8 million years and the gas outside it at 4.6 to 4.9 million years.')],
    ['보기용', L('행성은 늘 실제보다 크게, 도는 빠르기는 훨씬 느리게 그린다. 기체 속에서 행성이 옮겨 다닌 과정은 그리지 않았다.',
      'Planets are always drawn larger than they really are, and they orbit far more slowly than in reality. The way planets migrated through the gas is not shown.')],
  ],
  calm: ({ disk }) => [
    ['모형', L(`여기부터는 중력 계산이다. 거대 행성 다섯과 바깥의 얼음 미행성 ${disk.bodies.length}개(미행성을 다 합쳐 지구 20개 무게)가 서로 끌며 움직인 기록을 재생한다. 미행성끼리 끄는 힘은 넣지 않았다.`,
      `From here on, this is a gravity calculation. It replays the recorded motion of five giant planets and ${disk.bodies.length} outer icy planetesimals (the planetesimals add up to 20 Earth masses) as they pull on one another. The pull of planetesimals on each other is left out.`)],
    ['가설', L('거대 행성은 지금보다 서로 가까이 모여 박자를 맞춰 돌았다고 본다. 목성이 세 바퀴 도는 동안 토성은 두 바퀴 돈다. 다섯째 행성이 있었다는 것도 가설이다.',
      'The giant planets are thought to have been closer together than today, orbiting in step with one another. For every three orbits of Jupiter, Saturn makes two. That there was a fifth planet is also a hypothesis.')],
    ['모형', L('행성이 미행성을 튕겨 내면 그만큼 자기도 조금씩 옮겨 간다. 이 작은 변화가 쌓여 박자가 깨진다.',
      'When a planet flings a planetesimal away, the planet itself shifts a little too. These small changes add up until the planets fall out of step.')],
    ['보기용', L('실제 미행성은 훨씬 작고 많았다. 계산한 미행성 하나를 점 여섯 개로 나누어 그렸다. 궤도만 계산을 따르고, 궤도 위의 자리는 고르게 흩어 놓았다.',
      'Real planetesimals were much smaller and far more numerous. Each calculated planetesimal is drawn as six dots. Only the orbits follow the calculation; the positions along each orbit are spread out evenly.')],
  ],
  chaos: ({ giants, made }) => [
    ['모형', L(`이 계산에서는 첫 고체가 굳은 뒤 ${span(giants.bodies.find(b => b.end).end.t)}에 행성 하나가 태양계 밖으로 튕겨 나간다. 그 반동으로 목성은 안쪽으로 옮겨 간다. 천왕성과 해왕성은 이때 행성끼리 스치고, 그 뒤 남은 미행성을 흩뜨리며 바깥으로 간다.`,
      `In this calculation, one planet is thrown out of the Solar System ${span(giants.bodies.find(b => b.end).end.t)} after the first solids formed. The recoil moves Jupiter inward. Uranus and Neptune have close encounters with other planets at this time, then drift outward as they scatter the remaining planetesimals.`)],
    ['보기용', L(`결과는 처음 자리를 아주 조금만 바꿔도 달라진다. ${made.tries.giants[0]}번 계산해 ${made.tries.giants[1] > 1 ? `조건을 통과한 ${made.tries.giants[1]}번 가운데 지금의 태양계와 가장 닮은 하나를 골랐다` : '조건을 통과한 단 하나를 보인다'}. 꼭 이렇게 되었다는 뜻이 아니다.`,
      `Even a tiny change in the starting positions changes the outcome. Out of ${plural(made.tries.giants[0], 'run')}, this is ${made.tries.giants[1] > 1 ? `the one most like today’s Solar System among the ${made.tries.giants[1]} that met the conditions` : 'the only one that met the conditions'}. It does not mean that things happened exactly this way.`)],
    ['가설', L('이런 일이 언제 일어났는지는 정해지지 않았다. 기체가 걷힌 직후라는 연구도, 6000만~1억 년 뒤라는 연구도 있다. 늦어도 기체가 걷힌 뒤 약 1억 년 안이라는 데에는 대체로 뜻이 모인다. 이 화면은 이른 쪽을 따른다.',
      'It is not settled when this happened. Some studies say right after the gas cleared, others 60 to 100 million years later. Most agree that it came no later than about 100 million years after the gas cleared. This display follows the early view.')],
    ['가설', L('39억 년 전에 일어나 달에 충돌을 쏟아부었다는 옛 설명은 근거가 약해졌다.',
      'An older account says this happened 3.9 billion years ago and sent a barrage of impacts onto the Moon. The evidence for it has weakened.')],
  ],
  rocks: ({ rocky, made }, run = 1, lost = rocky.bodies.filter(b => b.end && b.end.into === undefined)) => [
    ['모형', L(`안쪽도 중력 계산이다. 화성만 한 원시 행성 ${rocky.bodies.length}개가 서로 끌고 부딪쳐 합쳐진다. 그 가운데 여럿은 앞의 두 장 동안 이미 합쳐졌다. 앞 장의 목성과 토성이 안쪽을 흔드는 것까지 넣었다. ${some(lost.filter(b => !b.end.sun), OUT)}${some(lost.filter(b => b.end.sun), SUN)}부딪치면 합쳐지게 했지만, 연구에 따라 큰 충돌의 28~49%는 스치고 달아난다.`,
      `The inner region is a gravity calculation too. In it, ${rocky.bodies.length} Mars-sized protoplanets pull on one another, collide and merge. Several of them have already merged by now, during the previous two chapters. The calculation also includes the way Jupiter and Saturn, moving as in the previous chapter, stir the inner region. ${some(lost.filter(b => !b.end.sun), OUT)}${some(lost.filter(b => b.end.sun), SUN)}Here every collision ends in a merger, but depending on the study, 28 to 49% of large collisions are hit-and-run: the bodies graze each other and separate.`)],
    ['가설', L('원시 행성이 0.7~1 AU의 좁은 고리에 모여 있었다는 데서 출발한다. 작은 화성을 설명하려는 여러 가설 가운데 하나다(Hansen 2009).',
      'The starting point is that the protoplanets were gathered in a narrow ring at 0.7 to 1 AU. This is one of several hypotheses that try to explain why Mars is small (Hansen 2009).')],
    ['모형', L('화성은 일찍 다 자란 것으로 보인다. 화성에서 온 운석의 방사성 시계에 성장 모형을 맞추면 약 180만 년에 지금 무게의 절반 가까이 된 것으로 나온다.',
      'Mars appears to have finished growing early. Fitting a growth model to the radioactive clocks in meteorites from Mars suggests it had reached nearly half its present mass by about 1.8 million years.')],
    ['보기용', EN ? run === 1 ? `Of ${plural(made.tries.rocky[0], 'run')}, this is the one most like today’s Solar System. It meets ${made.rocky.close} of the six criteria for likeness. ${made.tries.rocky[1] ? `${made.tries.rocky[1]} of the runs met` : 'No run met'} all six.`
      : `This is result #${run} from ${plural(made.tries.rocky[0], 'run')}. It meets ${made.rocky.close || 'none'} of the six criteria for likeness to today’s Solar System. The giant planets move the same way in every result.`
      : run === 1 ? `${made.tries.rocky[0]}번 계산해 가장 닮은 하나를 골랐다. 닮음의 여섯 조건 가운데 ${made.rocky.close}개를 맞춘다. 모든 조건을 맞춘 것은 ${made.tries.rocky[1] ? `${made.tries.rocky[1]}번이다` : '없다'}.`
      : `${made.tries.rocky[0]}번 계산한 것 가운데 ${run}번 결과다. 지금의 태양계와 닮았는지 보는 여섯 조건${made.rocky.close ? ` 가운데 ${made.rocky.close}개를 맞춘다` : '을 하나도 맞추지 못한다'}. 거대 행성의 움직임은 모든 결과가 같다.`],
    ['보기용', L('부딪치기 직전에는 두 천체가 만나도록 자리를 조금 옮겨 그린다. 밝게 빛나는 것은 막 부딪친 천체다.',
      'Just before a collision, the two bodies are drawn slightly out of place so that they meet. A brightly glowing body is one that has just collided.')],
  ],
  moon: ({ moon }) => [
    ['가설', L('달은 다 자라 가던 지구에 큰 천체가 부딪쳐 생겼다는 설명이 가장 유력하다. 어떤 충돌이었는지는 아직 논쟁 중이다.',
      'The leading explanation is that the Moon formed when a large body struck the nearly full-grown Earth. What kind of impact it was is still debated.')],
    ['모형', L(`충돌의 때(${span(moon.t)})와 충돌체의 무게, 빠르기는 앞 장의 계산에서 지구에 해당하는 행성이 겪은 마지막 큰 충돌의 값이다. 끝까지 남은 안쪽 행성 가운데 가장 무거운 것을 지구에 해당한다고 보았다.`,
      `The time of the impact (${span(moon.t)}) and the mass and speed of the impactor come from the previous chapter’s calculation: they are the values for the last large collision of the planet that stands for Earth. We took the heaviest of the surviving inner planets to be that planet.`)],
    ['가설', L('실제 충돌의 때는 재는 방법에 따라 첫 고체보다 약 3000만 년에서 2억 년 뒤로 갈린다.',
      'Estimates of when the real impact happened range from about 30 million to 200 million years after the first solids, depending on the dating method.')],
    ['모형', L('부딪치는 몇 시간은 입자 6만 개로 따로 계산한 결과다. 앞 장의 무게와 빠르기가 아니라 표준 모형대로 전체의 13%인 천체가 탈출 속도로 45° 비스듬히 부딪친다. 이 계산에서는 달 무게의 약 1.4배가 지구 둘레에 남고, 그 가운데 약 80%가 부딪친 천체에서 온다. 철이 실제 달보다 훨씬 많이 섞여 나와, 실제의 충돌과 똑같지는 않다.',
      'The first few hours come from a separate calculation with 60,000 particles. It does not use the mass and speed from the previous chapter. It follows the standard model: a body with 13% of the total mass strikes at a 45° angle and at escape velocity. In this calculation, about 1.4 times the Moon’s mass stays around Earth, and about 80% of that comes from the impactor. It ends up with much more iron than the real Moon has, so it is not an exact match for the real impact.')],
    ['보기용', L('갈라진 겉과 잔 파편, 원반이 작은 위성들로, 다시 달로 뭉치는 모습과 걸리는 시간은 만들어 낸 것이다. 달이 원반에서 뭉쳤는지, 몇 시간 만에 바로 떨어져 나갔는지도 모른다. 달이 멀어지는 거리와 빠르기도 어림이다.',
      'The cracked surface, the fine debris, and how the disk gathers into small moons and then into the Moon and how long that takes are made up for display. It is not known whether the Moon came together from a disk or split off directly within hours. The distance and speed of the Moon’s retreat are also rough estimates.')],
    ['모형', L('지구는 약 1000년 동안 암석 증기에 싸여 빛나고, 그 뒤 두꺼운 수증기 아래에서 마그마 바다가 수백만 년에 걸쳐 굳는다.',
      'Earth glows for about 1,000 years, wrapped in rock vapor. Then, under a thick layer of steam, its magma ocean solidifies over millions of years.')],
  ],
  settle: ({ made, giants, moon, hits, rocky }, _, late = hits.filter(h => h[0] > moon.t), fallen = rocky.bodies.filter(b => b.end?.sun && b.end.t > moon.t)) => [
    ['모형', L(`${late.length + fallen.length ? `이 계산에서는 달을 만든 충돌 뒤에도 안쪽이 조용하지 않다. ${late.length ? `다른 천체끼리 ${late.length}번 더 부딪친다(${late.map(h => span(h[0])).join(', ')}). ` : ''}${some(fallen, SUN)}`
      : '이 계산에서 안쪽 행성은 달을 만든 충돌 뒤로 더 부딪치지 않고, 궤도만 달라진다. '}첫 고체가 굳은 뒤 거대 행성과 바깥 미행성은 ${span(giants.t.at(-1))}까지, 안쪽 행성은 ${span(made.end)}까지 계산했다. 그 뒤로는 마지막 궤도를 그대로 그린다.`,
      `${late.length + fallen.length ? `In this calculation the inner region is not quiet even after the Moon-forming impact. ${late.length ? `There ${late.length > 1 ? `are ${late.length} more collisions` : 'is one more collision'} between other bodies (at ${times(late.map(h => h[0]))}). ` : ''}${some(fallen, SUN)}`
      : 'In this calculation the inner planets have no more collisions after the Moon-forming impact; only their orbits change. '}The giant planets and outer planetesimals were calculated up to ${span(giants.t.at(-1))} after the first solids formed, and the inner planets up to ${span(made.end)}. After that, the final orbits are drawn unchanged.`)],
    ['측정', L('지구에서 가장 오래된 광물은 44억 년 전의 지르콘이다. 첫 고체보다 약 1억 6000만 년 뒤에는 이미 굳은 땅이 있었다는 뜻이다. 늦어도 43억 년 전에는 물이 있었다는 간접 증거도 있다.',
      'The oldest known minerals on Earth are zircons from 4.4 billion years ago. This means there was already solid ground about 160 million years after the first solids. There is also indirect evidence that water was present no later than 4.3 billion years ago.')],
    ['모형', L('바깥 미행성은 지금 거의 남지 않았다. 행성의 움직임으로 어림하면 카이퍼대를 모두 합쳐도 지구의 2~6%다.',
      'Hardly any of the outer planetesimals remain today. Estimates based on the motions of the planets put the whole Kuiper Belt at only 2 to 6% of Earth’s mass.')],
  ],
  now: head => [
    ['모형', L(`앞 장에서 계산은 끝났다. 여기서는 그 마지막 궤도를 그대로 그리고, <b class="real">하늘색 선</b>으로 지금의 실제 궤도를 겹친다. 끝을 실제에 맞추어 고치지 않았다.${compare(head)}<small>거리 · 무게(지구 = 1)</small>`,
      `The calculation ended in the previous chapter. Here its final orbits are drawn unchanged, with today’s real orbits overlaid as <b class="real">light blue lines</b>. The ending was not adjusted to match reality.${compare(head)}<small>Distance · mass (Earth = 1)</small>`)],
    ['모형', L('태양은 갓 태어났을 때는 지금보다 밝았다. 약 5000만 년 뒤 안정되었을 때는 지금보다 약 30% 어두웠고, 그 뒤 천천히 밝아졌다.',
      'The newborn Sun was brighter than it is today. When it settled down about 50 million years later, it was about 30% dimmer than now, and it has slowly brightened since.')],
    ['측정', L('달의 큰 충돌 분지 임브리움은 약 39억 2000만 년 전에 생겼다. 지구의 공기에 산소가 쌓이기 시작한 것은 약 24억 년 전이다.',
      'Imbrium, one of the Moon’s large impact basins, formed about 3.92 billion years ago. Oxygen began to build up in Earth’s air about 2.4 billion years ago.')],
    ['측정', L('달은 지금도 해마다 3.8 cm씩 지구에서 멀어진다.', 'The Moon is still moving away from Earth by 3.8 cm every year.')],
  ],
}

const arxiv = (id, text) => `<li><a href="https://arxiv.org/abs/${id}" target="_blank" rel="noreferrer">${text}</a></li>`, doi = (id, text) => `<li><a href="https://doi.org/${id}" target="_blank" rel="noreferrer">${text}</a></li>`
export const SOURCES = ({ disk, rocky, made }) => `
${L(`<p>확실한 정도가 저마다 다르므로 설명마다 종류를 붙였다. <b>측정</b>은 시료나 관측으로 잰 값, <b>모형</b>은 물리 모형으로 계산한 값, <b>가설</b>은 연구자마다 생각이 다른 것, <b>보기용</b>은 보기 쉽게 정하거나 만든 것이다.</p>`,
  `<p>Some statements are more certain than others, so each one is labeled by kind. <b>Measured</b> means a value measured from samples or observations, <b>Model</b> a value calculated with a physical model, <b>Hypothesis</b> something researchers disagree about, and <b>Illustrative</b> something chosen or made up to make things easy to see.</p>`)}
<h3>${L('미리 계산한 것', 'Calculated in advance')}</h3><ul>
${L(`<li>거대 행성: 다섯 행성(목성부터 3:2, 3:2, 2:1, 3:2 공명)과 미행성 ${disk.bodies.length}개의 중력 계산. 출발 조건은 Nesvorný와 Morbidelli(2012)를 따른다. 이 논문에서도 가장 좋은 출발 배치에서 네 가지 기준을 모두 맞춘 것은 약 5%였다. 여기서는 ${made.tries.giants[0]}번 가운데 ${made.tries.giants[1]}번이 거리와 주기의 조건을 통과했다. 고른 것은 논문의 네 기준 가운데 셋을 맞추는데, 목성과 토성의 주기비는 겨우 맞춘다. 못 맞춘 하나는 목성 궤도의 찌그러진 정도로, 실제보다 훨씬 둥글다.</li>`,
  `<li>Giant planets: a gravity calculation with five planets (in 3:2, 3:2, 2:1 and 3:2 resonances, from Jupiter outward) and ${disk.bodies.length} planetesimals. The starting conditions follow Nesvorný & Morbidelli (2012). Even in that paper, only about 5% of runs from the best starting arrangement met all four criteria. Here, ${made.tries.giants[1]} of ${plural(made.tries.giants[0], 'run')} met the conditions on distances and periods. The chosen run meets three of the paper’s four criteria, though it only just meets the one on the ratio of Jupiter’s and Saturn’s periods. The one it misses is the eccentricity of Jupiter’s orbit: the orbit is much rounder than in reality.</li>`)}
${L(`<li>지구형 행성: 같은 무게의 원시 행성 ${rocky.bodies.length}개. 출발 조건은 Hansen(2009)을 줄인 것이다. 작은 미행성은 계산 시간 때문에 뺐다. 그래서 궤도가 실제보다 찌그러지기 쉽다. 원시 행성의 처음 자리를 바꿔 ${made.tries.rocky[0]}번 돌렸고, 모두 장 목록 위의 ‘다른 결과 보기’로 볼 수 있다. 거대 행성의 움직임은 모두 같은 것을 넣었다.</li>`,
  `<li>Terrestrial planets: ${rocky.bodies.length} protoplanets of equal mass. The starting conditions are a reduced version of Hansen (2009). Small planetesimals were left out to save computing time, so orbits tend to become more eccentric than in reality. We ran the calculation ${plural(made.tries.rocky[0], 'time')} with different starting positions for the protoplanets, and you can see every run with “See another result” above the chapter list. The motion of the giant planets is the same in all of them.</li>`)}
${L(`<li>계산은 REBOUND 5.2.5의 TRACE 적분기로 했다. 아주 작은 차이도 크게 벌어지는 문제라 다른 컴퓨터에서 똑같이 나오지 않는다.`,
  `<li>The calculations used the TRACE integrator in REBOUND 5.2.5. In this problem tiny differences grow very large, so another computer will not give exactly the same result.`)}</li></ul>
<h3>${L('식으로 그린 것', 'Drawn from equations')}</h3><ul>
${L(`<li>구름의 붕괴, 원반의 퍼짐과 눈선, 안쪽 원시 행성과 거대 행성의 성장, 태양의 밝기와 크기. 떨어지는 기체의 길은 논문의 해를 이 프로젝트에서 어림한 식이다.</li>`,
  `<li>The collapse of the cloud, the spreading of the disk and the snow line, the growth of the inner protoplanets and the giant planets, and the brightness and size of the Sun. The paths of the falling gas use this project’s own approximation of the published solution.</li>`)}
${L(`<li>기체가 걷힌 때는 운석 자료에 맞췄고 걷히는 모양은 보기용이다.`,
  `<li>The time when the gas cleared is matched to meteorite data; the way it clears is illustrative.`)}</li></ul>
<h3>${L('만들어 낸 것', 'Made up')}</h3><ul>
${L(`<li>거리는 제곱근으로 줄였다. 그래서 안쪽이 넓어 보인다. 행성은 그 눈금에서 다시 6배로, 태양은 2.5배로 키웠다.</li>`,
  `<li>Distances are compressed with a square root, so the inner region looks wide. On that scale, planets are enlarged another 6 times and the Sun 2.5 times.</li>`)}
${L(`<li>궤도의 크기, 찌그러진 정도, 기울기는 계산을 따르지만 도는 빠르기와 궤도 위의 자리, 궤도가 놓인 방향은 보기용이다. 안쪽 천체와 튕겨 나가는 다섯째 행성은 움직임이 끊겨 보이지 않게 앞뒤 기록을 평균해 그린다.</li>`,
  `<li>The size, eccentricity and tilt of the orbits follow the calculation, but the orbital speeds, the positions along the orbits and the directions the orbits point are illustrative. For the inner bodies and the ejected fifth planet, neighboring records are averaged so that the motion does not look jerky.</li>`)}
${L(`<li>충돌 뒤의 원반이 달로 뭉치는 모습, 행성의 빛깔.`,
  `<li>How the disk left by the impact gathers into the Moon, and the colors of the planets.`)}</li></ul>
<h3>${L('출처', 'Sources')}</h3><ul>
${doi('10.1126/science.1226919', L('Connelly 외 2012: 첫 고체(CAI)의 나이', 'Connelly et al. 2012: age of the first solids (CAIs)'))}
${arxiv('2212.00390', L('Desch 외 2023: 첫 고체가 약 110만 년 더 오래되었다는 견해', 'Desch et al. 2023: the view that the first solids are about 1.1 million years older'))}
${arxiv('0901.1313', L('Visser 외 2009: 구름의 붕괴와 원반(Shu 1977, Terebey 외 1984의 식)', 'Visser et al. 2009: cloud collapse and the disk (equations of Shu 1977 and Terebey et al. 1984)'))}
${arxiv('1002.1864', L('Keto와 Zhang 2010: 돌며 떨어지는 기체의 길(Ulrich 1976의 식)', 'Keto & Zhang 2010: paths of rotating, infalling gas (equations of Ulrich 1976)'))}
${arxiv('1810.10827', L('Pignatale 외 2018: 붕괴와 첫 고체의 순서', 'Pignatale et al. 2018: the order of the collapse and the first solids'))}
${arxiv('1402.3553', L('Frank 외 2014: 어린 별의 분출류', 'Frank et al. 2014: outflows from young stars'))}
${arxiv('1503.04107', L('Baraffe 외 2015: 태양의 밝기와 크기', 'Baraffe et al. 2015: brightness and size of the Sun'))}
${arxiv('astro-ph/0701485', L('Armitage 2007: 원반의 퍼짐', 'Armitage 2007: spreading of the disk'))}
${arxiv('1505.03516', L('Mulders 외 2015: 눈선', 'Mulders et al. 2015: the snow line'))}
${doi('10.1126/science.aaf5043', L('Wang 외 2017: 안쪽 기체가 사라진 때', 'Wang et al. 2017: when the inner gas disappeared'))}
${arxiv('2103.02011', L('Weiss 외 2021: 바깥쪽 기체가 사라진 때', 'Weiss et al. 2021: when the outer gas disappeared'))}
${doi('10.1073/pnas.1704461114', L('Kruijer 외 2017: 목성의 나이', 'Kruijer et al. 2017: age of Jupiter'))}
${doi('10.1038/s41550-019-0959-9', L('Kruijer 외 2020: 목성의 핵을 더 이르게 본 값', 'Kruijer et al. 2020: an earlier date for Jupiter’s core'))}
${arxiv('2301.05505', L('Stammler 외 2023: 목성의 틈만으로는 막지 못한다는 반론', 'Stammler et al. 2023: the counterargument that Jupiter’s gap alone cannot block the flow'))}
${arxiv('1408.6094', L('Lambrechts와 Johansen 2014: 핵의 성장', 'Lambrechts & Johansen 2014: growth of the cores'))}
${arxiv('1609.02706', L('Kanagawa 외 2017: 원반의 틈', 'Kanagawa et al. 2017: gaps in the disk'))}
${arxiv('1208.2957', L('Nesvorný와 Morbidelli 2012: 거대 행성의 불안정', 'Nesvorný & Morbidelli 2012: instability of the giant planets'))}
${arxiv('1809.04007', L('Nesvorný 외 2018: 불안정은 1억 년 안', 'Nesvorný et al. 2018: instability within 100 million years'))}
${arxiv('2205.02026', L('Liu 외 2022: 기체가 걷히며 일어난 불안정', 'Liu et al. 2022: instability triggered as the gas cleared'))}
${arxiv('2404.19390', L('Avdellidou 외 2024의 재반론: 불안정은 6000만~1억 년', 'Avdellidou et al. 2024, the authors’ reply to criticism: instability at 60 to 100 million years'))}
${doi('10.1073/pnas.1611535113', L('Boehnke와 Harrison 2016: 후기 대폭격의 의문', 'Boehnke & Harrison 2016: doubts about the Late Heavy Bombardment'))}
${arxiv('0908.0743', L('Hansen 2009: 좁은 고리에서 자란 땅', 'Hansen 2009: rocky planets grown from a narrow ring'))}
${arxiv('2012.02323', L('Nesvorný 외 2021: 불안정과 지구형 행성, 닮음의 기준', 'Nesvorný et al. 2021: the instability and the terrestrial planets, criteria for likeness'))}
${arxiv('1212.1558', L('Kokubo와 Ida 2012: 원시 행성의 성장', 'Kokubo & Ida 2012: growth of protoplanets'))}
${arxiv('1301.6110', L('Morishima 외 2013: 화성의 성장(Dauphas와 Pourmand 2011의 값)', 'Morishima et al. 2013: growth of Mars (values from Dauphas & Pourmand 2011)'))}
${arxiv('1003.4384', L('Kokubo와 Genda 2010', 'Kokubo & Genda 2010'))}${arxiv('1109.4588', L('Stewart와 Leinhardt 2012: 스치고 달아나는 충돌', 'Stewart & Leinhardt 2012: hit-and-run collisions'))}
${arxiv('1506.04853', L('Nakajima와 Stevenson 2015: 달을 만든 충돌', 'Nakajima & Stevenson 2015: the Moon-forming impact'))}
${arxiv('1210.0932', L('Salmon과 Canup 2012: 원반에서 뭉치는 달', 'Salmon & Canup 2012: the Moon gathering from a disk'))}
${arxiv('2210.01814', L('Kegerreis 외 2022: 바로 떨어져 나간 달', 'Kegerreis et al. 2022: a Moon that split off directly'))}
${doi('10.1038/s41586-024-08231-0', L('Nimmo 외 2024: 달의 나이', 'Nimmo et al. 2024: age of the Moon'))}
${doi('10.1007/s11214-007-9225-z', L('Zahnle 외 2007: 충돌 뒤의 지구', 'Zahnle et al. 2007: Earth after the impact'))}
${doi('10.1038/35051550', L('Wilde 외 2001: 가장 오래된 지르콘', 'Wilde et al. 2001: the oldest zircon'))}${doi('10.1038/35051557', L('Mojzsis 외 2001: 오래된 물', 'Mojzsis et al. 2001: ancient water'))}
<li><a href="https://ntrs.nasa.gov/citations/20230000870" target="_blank" rel="noreferrer">${L('Norman 외 2023: 임브리움의 나이', 'Norman et al. 2023: age of Imbrium')}</a></li>
${doi('10.1038/s41586-021-03393-7', L('Poulton 외 2021: 산소', 'Poulton et al. 2021: oxygen'))}
${arxiv('2207.00438', L('Farhat 외 2022: 멀어지는 달', 'Farhat et al. 2022: the receding Moon'))}
${arxiv('1811.05191', L('Pitjeva와 Pitjev 2018', 'Pitjeva & Pitjev 2018'))}${doi('10.1051/0004-6361/202037920', L('Di Ruscio 외 2020: 카이퍼대의 무게', 'Di Ruscio et al. 2020: mass of the Kuiper Belt'))}</ul>
${L(`<p>여러 논문은 초록이나 다른 논문의 인용으로만 확인했다. 어느 것이 그런지는 <code>reference/README.md</code>에 적었다.</p>`,
  `<p>Several papers were checked only through their abstracts or through citations in other papers. <code>reference/README.md</code> notes which ones.</p>`)}`
