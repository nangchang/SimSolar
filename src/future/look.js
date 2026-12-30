// 먼 미래의 겉모습. 옛 표면을 덮는 셰이더 조각(src/past/look.js)을 그대로 쓰고, 여기에는 언제 어떤 모습인지만 적는다. 근거는 reference/README.md 21번.
import * as THREE from 'three'
import { at, rows, tintOf } from '../past/look.js'
import { BARE, DRY, END, SPENT, TIP, secondsAt } from './clock.js'
import { sunAhead } from './sun.js'

// 줄의 뜻은 src/past/look.js 의 LOOKS 와 같다. 표에 없는 천체는 끝까지 지금 모습이다.
const BARED = (a, b, from) => rows({ t: 0, cover: 0, a, b }, { t: from }, { t: TIP - 1, cover: 1 }) // 얼음이 날아가고 남은 땅
const LOOKS = {
  mercury: rows({ t: 0, cover: 0, a: '#5a4c44', b: '#8a7565' }, { t: 7540 }, { t: TIP - 10, cover: .8, heat: .35 }, { t: TIP - 4.6, cover: 1, heat: .6 }),
  venus: rows({ t: 0, cover: 0, a: '#5e4a3a', b: '#94785c' }, { t: 7540 }, { t: TIP - 8, cover: .8, heat: .3 }, { t: TIP - 1.8, cover: 1, heat: .62 }),
  earth: rows({ t: 0, cover: 0, sea: .7, a: '#6b5a41', b: '#a58a62' }, { t: DRY }, { t: DRY + 250, cover: 1, a: '#8a7250', b: '#b99a6c' }, { t: DRY + 900, sea: .25, b: '#cfb68c' }, { t: DRY + 1300, sea: 0 }, // 소금과 모래만 남는다
    { t: SPENT, a: '#7d6248', b: '#b3926a' }, { t: 7540, a: '#5a4638', b: '#8d6f55' }, { t: TIP - 5, heat: .3 }, { t: TIP - .8, heat: .58 }),
  moon: rows({ t: 0, cover: 0, a: '#5d5a56', b: '#8b8780' }, { t: 7560 }, { t: TIP - .8, cover: 1, heat: .55 }),
  mars: rows({ t: 0, cover: 0, a: '#4d3226', b: '#7c5038' }, { t: 7560 }, { t: TIP - .5, cover: .9, heat: .25 }, { t: TIP }, { t: TIP + 1, heat: 0 }),
  europa: BARED('#7a6a58', '#a8977f', TIP - 14), ganymede: BARED('#4c443d', '#716659', TIP - 14), callisto: BARED('#3b352f', '#5a5148', TIP - 14),
  ceres: BARED('#3a3633', '#55504b', TIP - 14), pluto: BARED('#4a3a30', '#7a6350', TIP - 3), charon: BARED('#45413c', '#67615a', TIP - 3),
  haumea: BARED('#4a4540', '#6e675f', TIP - 3), makemake: BARED('#4d372c', '#76584a', TIP - 3), eris: BARED('#4a4744', '#6d6964', TIP - 1.5),
}
export function faceAt(id, t) {
  if (!LOOKS[id]) return null
  const face = at(LOOKS[id], t, secondsAt)
  if (id === 'earth' && t > DRY && t < DRY + 1500)
    return { ...face, steam: smooth(t, DRY, DRY + 400) * (1 - smooth(t, DRY + 500, DRY + 1500)), seconds: secondsAt(t) }
  return face
}
// clouds, air: 지구의 구름과 대기, rings: 토성의 고리, lights: 지구의 불빛. 불빛은 앞날을 알 수 없어 곧 지운다
const EXTRAS = [{ t: 0, clouds: 1, air: 1, rings: 1, lights: 1 }, { t: 15, lights: 0 }, { t: 60 }, { t: 290, rings: 0 }, { t: DRY + 100 }, { t: DRY + 500, clouds: 1.6 }, { t: DRY + 1500, clouds: .25 }, { t: SPENT }, { t: 7540, clouds: 0 }, { t: TIP - 5, air: 0 }]
  .reduce((out, r) => [...out, { ...out.at(-1), ...r }], [])
export const extrasAt = t => at(EXTRAS, t, secondsAt)
const smooth = THREE.MathUtils.smoothstep
// 태양: tint 빛깔에 밝기를 곱한 것(3000 K 부터 눈에 띄게 어두워지고 600 K 아래에서는 보이는 빛이 없다), giant 큰 대류 무늬의 정도, bare 흑점과 쌀알무늬가 사라진 정도, boil 대류가 끓는 자리
export function sunFace(t) {
  const { R, T } = sunAhead(t), shine = .0002 + .0118 * smooth(T, 5, 600) + .988 * smooth(T, 600, 3000 - 900 * smooth(R, 1, 20))
  const tint = tintOf(Math.max(T, 1100)).multiplyScalar(shine), bare = 1 - smooth(R, .05, .8)
  tint.g *= 1 + .2 * bare; tint.b *= 1 + 1.35 * bare // src/sun.js 의 바탕색은 노랗게 그린 태양이다. 드러난 핵은 그 노란빛을 걷어 온도의 색대로 보인다
  return { tint, giant: smooth(Math.log(Math.max(R, 1)), Math.log(3), Math.log(40)), bare, boil: .35 * secondsAt(t), shine }
}
// 행성을 비추는 빛. 실제 밝기의 변화(2730배에서 1조분의 1까지)는 화면에 담을 수 없어 빛깔을 따르게 하고, 별이 식는 동안 어두워지는 것만 남긴다
export const lightAt = t => { const { T, R } = sunAhead(t); return { tint: tintOf(Math.max(T, 1100)), dim: t < BARE ? 1 : Math.max(.12, smooth(Math.log(T), Math.log(900), Math.log(9000))) * (1 - .4 * smooth(-R, -.5, -.05)) } }
export const starsAt = t => 1 - .93 * smooth(Math.log10(Math.max(t, 1)), 6.5, Math.log10(END) - .8) // 새 별이 더 생기지 않고 있던 별이 차례로 꺼진다
