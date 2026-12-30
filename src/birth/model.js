// 탄생 모드의 모형식. 모두 t(백만 년, 가장 오래된 고체 CAI 가 굳은 때 = 0)만의 함수다. 근거는 reference/README.md 18번에 있다.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const ease = x => { const u = clamp(x); return u * u * (3 - 2 * u) }
export const smooth = (a, b, x) => ease((x - a) / (b - a))
export const NOW = 4567.3, GAS_GONE = 5 // CAI 의 나이. 기체가 다 걷히고 중력 계산이 시작되는 때(tools/birth/pack.py 의 마지막 인자와 같다)

// ── 붕괴: 안쪽부터 무너지는 등온 구름(Shu 1977)과 회전(Ulrich 1976) ──
export const CLOUD = { start: -.15, inflow: .2454, radius: 6562, spread: .0548e6, fade: .35 } // 붕괴 시작, 유입 기간(백만 년), 반지름(AU), 팽창파(AU/백만 년), 옅은 외피가 사라지는 때
export const starMass = t => clamp((t - CLOUD.start) / CLOUD.inflow) // 별과 원반에 떨어진 질량(태양질량)
export const waveRadius = t => clamp((t - CLOUD.start) * CLOUD.spread, 0, CLOUD.radius)
export const envelope = t => 1 - smooth(CLOUD.start + CLOUD.inflow, CLOUD.fade, t)
export const jet = t => smooth(-.13, -.11, t) * (1 - smooth(.095, .35, t))
export const cavity = t => (25 + 12 * clamp((t - CLOUD.start) / .15)) * Math.PI / 180

// ── 태양: BHAC15 의 1 태양질량 진화 경로를 지금이 1 이 되게 나눈 것(나이 백만 년, 광도, 반지름) ──
export const SUN_BORN = CLOUD.start + CLOUD.inflow // 주된 유입이 끝나 별이 드러나는 때. 그 전에는 1 태양질량의 표를 쓸 수 없다
const SUN = [[.5, 3.25, 3.046], [.7, 2.547, 2.706], [1, 1.971, 2.392], [1.5, 1.478, 2.088], [2, 1.208, 1.897], [3, .909, 1.661], [4, .748, 1.517], [5, .65, 1.418], [7, .54, 1.289], [10, .469, 1.176],
  [13, .451, 1.11], [15, .459, 1.082], [17.5, .489, 1.059], [20, .54, 1.045], [22.5, .614, 1.042], [25, .712, 1.044], [28, .857, 1.046], [30, .943, 1.041], [31.6, .967, 1.024], [34, .905, .975],
  [36, .824, .934], [40, .721, .892], [48, .689, .884], [60, .693, .887], [80, .697, .89], [100, .702, .892], [200, .723, .897], [300, .729, .899], [500, .74, .903], [700, .749, .907],
  [1000, .764, .913], [1500, .789, .923], [2000, .818, .933], [2500, .846, .943], [3000, .879, .955], [3500, .914, .968], [4000, .953, .982], [NOW - SUN_BORN + .12, 1, 1]]
export function sunAt(t) {
  const age = Math.max(t, SUN_BORN) - SUN_BORN + .12 // 드러날 때의 크기(약 4.9배)를 정하는 가정
  let L, R
  if (age < .5) R = 3.046 * (age / .5) ** (-1 / 3), L = R * R * (4440 / 5772) ** 4
  else {
    const k = Math.max(1, SUN.findIndex(s => s[0] >= age)), i = SUN.at(-1)[0] <= age ? SUN.length - 1 : k
    const [a0, l0, r0] = SUN[i - 1], [a1, l1, r1] = SUN[i], f = clamp(Math.log(age / a0) / Math.log(a1 / a0))
    L = l0 * (l1 / l0) ** f; R = r0 * (r1 / r0) ** f
  }
  return { L, R, T: 5772 * (L / (R * R)) ** .25 }
}
export const sunRadius = t => sunAt(t).R * Math.cbrt(Math.max(starMass(t), .05)) // 화면에 그리는 반지름. 유입이 끝나기 전의 크기는 근거가 없어 만들어 낸 것이다

// ── 기체 원반: 점성으로 퍼지는 닮은꼴 해(Lynden-Bell & Pringle 1974; Hartmann 1998)와 걷히는 때 ──
export const DISK = { mass: .05, r1: 20, ts: .4, sigma: 3535, alpha: 2.4e-3, inner: 3.5, outer: 4.6 }
const HOLE = Math.sqrt(5.6) // 구멍은 목성 자리에서 벌어지기 시작한다
export const spread = t => 1 + Math.max(t, 0) / DISK.ts
export const accretion = t => 6.25e-8 * spread(t) ** -1.5 // 태양질량/년
export const snowLine = t => Math.max(1, 2.1 * (accretion(t) / 1e-8) ** (4 / 9)) // AU
export const thickness = r => .0334 * r ** .25 // H/r
export const holeRadius = t => t < DISK.outer ? 0 : (HOLE + (10 - HOLE) * clamp((t - DISK.outer) / .3)) ** 2
export const diskMass = t => t >= DISK.outer + .3 ? 0 : DISK.mass * spread(t) ** -.5 * starMass(t) * (1 - smooth(DISK.outer, DISK.outer + .3, t)) // 태양질량

// ── 거대 행성의 질량(지구질량): 조약돌 강착과 폭주하는 기체 유입 ──
const P = 13 / 18, core = (t, from, to, m) => t <= from ? 0 : m * ((t ** P - from ** P) / (to ** P - from ** P)) ** 3 // Lambrechts & Johansen 2014
const run = (t, from, to, tau, m0, m1) => m0 + (m1 - m0) * (1 - Math.exp(-(Math.min(t, to) - from) / tau)) / (1 - Math.exp(-(to - from) / tau))
export const giantMass = (k, t) => [
  t => t < .9 ? core(t, 0, .9, 20) : t < 3 ? 20 * 2.5 ** ((t - .9) / 2.1) : run(t, 3, 4, .4, 50, 317.83),
  t => t < 3.6 ? core(t, 1, 3.6, 20) : run(t, 3.6, 4.5, .35, 20, 95.16),
  t => core(Math.min(t, 4.6), 1, 4.6, 16),
  t => core(Math.min(t, 4.6), 1, 4.6, 14.54),
  t => core(Math.min(t, 4.6), 1.2, 4.6, 17.15),
][k](t)
export function gapOf(mass, a) { // 행성이 원반에 낸 틈: 바닥 깊이와 너비(Kanagawa 2015·2016)
  const q = mass / 332946, h = thickness(a)
  return { depth: 1 / (1 + .04 * q * q * h ** -5 / DISK.alpha), width: (q * q * h ** -3 / DISK.alpha) ** .25 }
}
// 지구형 원시 행성이 과점 성장으로 자란 정도(0~1, Kokubo & Ida 2002)
export const embryoGrowth = (a, t) => Math.tanh(Math.max(t, 0) / (.53 * a ** 2.95)) ** 3
export const radiusOf = m => m < 2 ? m ** .279 : m < 60 ? .808 * m ** .589 : 9.45 * (m / 95.16) ** .141 // 지구반지름. 앞의 둘은 Chen & Kipping 2017, 끝은 토성과 목성을 잇는 선

// ── 달을 만든 충돌 ──
export const TARGET = Math.cbrt(.87), THEIA = .54 // 부딪치기 전 지구와 테이아의 반지름(지금의 지구가 1). 입자 계산(tools/moon/)의 두 천체와 맞춘다
export const MOONRISE = 1.6 // 갓 생긴 달이 재생 1초에 도는 보기용 각(라디안)
// 두 천체의 중심 사이: 탈출 속도로 스치듯(45°) 다가오는 포물선. 닿은 뒤에는 지구 안으로 가라앉는다.
// 포물선(근점 q)에서 거리 r 에 이르는 데 걸리는 시간은 Barker 의 식으로 바로 나온다.
export function approach(h, touch, mu = 19.9) { // touch: 두 반지름의 합(지구 반지름), mu: GM(지구 반지름³/시간²)
  const q = touch / 2, D0 = Math.sqrt(touch / q - 1), k = Math.sqrt(2 * q ** 3 / mu)
  const t = k * (D0 + D0 ** 3 / 3) - Math.min(h, 0) // 근점에서 거꾸로 잰 시간
  const w = 1.5 * t / k, s = Math.cbrt(w + Math.sqrt(w * w + 1)), D = s - 1 / s // tan(참근점각/2)
  const nu = 2 * Math.atan(D), r = q * (1 + D * D)
  return [r * Math.sin(nu), r * Math.cos(nu)] // 북쪽에서 보아 반시계 방향으로 스친다. 닿는 순간은 [touch, 0]
}
