// 옛 시대에만 보이는 것: 무너지는 구름, 기체 원반, 분출류, 행성이 되고 남은 미행성, 달을 만든 충돌(src/birth/impact.js). 옛 시대에 처음 들어갈 때 만든다.
import * as THREE from 'three'
import { createBase, createGas, createRandom } from '../birth/gas.js'
import { FROM, canDraw, createImpact, loadImpact } from '../birth/impact.js'
import { createHalo, vaporGlow } from '../birth/moon.js'
import { createDust } from '../birth/shaders.js'
import { IMPACT, SHAKE, TURN, secondsAt, toMs } from './clock.js'
import { faceAt } from './look.js'

const AU_UNIT = 149597.8707, HOUR = 1 / 8766e6, toSun = new THREE.Vector3()

// 미행성: 안쪽 고리와 바깥 원반. 점마다 사라지는 때가 다르다(앞 고리는 행성에 합쳐지고, 바깥 원반은 불안정 뒤에 흩어진다). 수와 자리는 보기용이다.
const createRubble = (random, uniforms) => createDust(5200, [['aSeed', 4, () => [random(), random() * 2 * Math.PI, 2 * random() - 1, random()]]], uniforms, /* glsl */`
  attribute vec4 aSeed; // 거리, 경도, 높이, 난수
  uniform float uShake, uPlough;
  void main() {
    bool inner = aSeed.w < 0.35;
    float luck = fract(aSeed.w * 91.7), after = max(uT - uShake, 0.0);
    float a = inner ? mix(0.62, 1.15, aSeed.x) : mix(23.2, 30.0, aSeed.x), life = (inner ? 16.0 : 25.0) * -log(1.0 - 0.98 * luck);
    float age = inner ? uT : after, left = 1.0 - smoothstep(0.75 * life, life + 0.5, age);
    float kick = inner ? 0.03 : 0.02 + 0.45 * max(smoothstep(0.0, 0.9 * life + 1.0, after), 0.6 * smoothstep(a - 1.0, a + 1.5, uPlough)); // 해왕성이 뚫고 지나간 자리부터 흩어진다
    if (!inner) a *= 1.0 + 1.1 * kick * (aSeed.z > 0.0 ? 1.0 : -0.35);
    float M = aSeed.y + uTurn * pow(a, -1.5), r = a * (1.0 - kick * cos(M)), lon = M + 2.0 * kick * sin(M) + aSeed.z * 40.0;
    vec3 pos = r * along(lon) + vec3(0.0, r * kick * 0.6 * sin(lon + aSeed.z * 70.0), 0.0);
    vHeat = inner ? 1.0 : 0.0;
    vAlpha = left * smoothstep(0.1, 0.8, uT) * (inner ? 0.75 : 0.5);
    float size = (inner ? 0.011 : 0.03) * (0.6 + aSeed.x);`, /* glsl */`
    gl_FragColor = vec4(mix(vec3(0.42, 0.55, 0.85), vec3(0.85, 0.55, 0.34), vHeat), soft * vAlpha);`)

// 충돌의 계산은 약 6MB 라 옛 시대에 들어갈 때 받는다
export const IMPACT_FROM = IMPACT + FROM * HOUR
export function createStage(scene, earth, { renderer, spinAt }) { // earth: 지구의 group(자리만 있다), spinAt(ms): 지구의 자세
  const random = createRandom(), base = createBase(), gas = createGas(random, base), group = new THREE.Group()
  const rubble = createRubble(random, { ...base, uShake: { value: SHAKE }, uPlough: { value: 0 } })
  const halo = createHalo()
  group.add(...gas.parts, rubble)
  group.scale.setScalar(AU_UNIT) // 셰이더의 거리는 AU 의 지수라, 화면의 1 AU 만 곱하면 src/scale.js 의 식과 같다
  scene.add(group)
  earth.add(halo)
  let impact = null, state = 'loading', covers = false
  const spin = spinAt(toMs(IMPACT_FROM)), heat0 = faceAt('earth', IMPACT_FROM).heat
  if (!canDraw(renderer)) state = 'failed'
  const ready = state === 'failed' ? null : loadImpact(import.meta.env.BASE_URL).then(data => {
    impact = createImpact({ renderer, parent: earth, random, base, data, clock: h => secondsAt(IMPACT + h * HOUR) })
    impact.group.visible = false
    state = 'ready'
  }).catch(e => { console.error('충돌 계산', e); state = 'failed' })
  return {
    ready,
    get impact() { return state }, // 'loading', 'ready', 'failed'(두 천체의 원래 모습만 보인다)
    get covers() { return covers }, // 지구와 테이아를 입자로 그리는 동안인가
    hide() { group.visible = halo.visible = covers = false; if (impact) impact.group.visible = false },
    // sun: 태양의 화면 자리, giants: gas.js 와 같다, unit: 지금 지구 반지름이 화면에서 차지하는 길이, times: 지구의 크기 배수, px: 화소 비, view: 화면 높이(화소) / (2 tan(시야각 / 2)), moon: impact.js 와 같다, pull: 달의 거리를 줄이는 지수
    update(t, { sun, giants, distPower, unit, times, px, view, moon, pull }) {
      Object.entries({ uT: t, uTurn: TURN * secondsAt(t), uPx: px, uView: view, uPow: distPower }).forEach(([k, v]) => { base[k].value = v })
      group.visible = t < 400
      group.position.copy(sun)
      gas.update(t, giants, 1.8) // 먼 시점에서도 분출류의 매듭이 보이게 한다
      rubble.visible = t > .1
      rubble.material.uniforms.uPlough.value = giants.at(-1)[0]
      const h = (t - IMPACT) / HOUR
      covers = !!impact && impact.covers(h)
      impact?.update(h, { unit, near: 1 / times, pull, sun: toSun.copy(sun).sub(earth.position).normalize(), moon, spin, heat0, earth: faceAt('earth', t), theia: faceAt('theia', t) })
      halo.visible = h > 2 && t < IMPACT + 1.5
      halo.scale.setScalar(1.12 * unit)
      halo.material.uniforms.uGlow.value = vaporGlow(h)
    },
    prepare(camera) { impact?.prepare(camera) },
    get gassy() { return group.visible && gas.parts.some(p => p.visible) },
  }
}
