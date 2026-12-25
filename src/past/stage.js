// 옛 시대에만 보이는 것: 무너지는 구름, 기체 원반, 분출류, 행성이 되고 남은 미행성, 달을 만든 충돌의 파편. 옛 시대에 처음 들어갈 때 만든다.
import * as THREE from 'three'
import { createBase, createGas, createRandom } from '../birth/gas.js'
import { approach } from '../birth/model.js'
import { createDebris, createHalo } from '../birth/moon.js'
import { createDust } from '../birth/shaders.js'
import { BODY } from '../bodies.js'
import { IMPACT, SHAKE, TURN, secondsAt } from './clock.js'
import { TOUCH } from './history.js'

const AU_UNIT = 149597.8707, HOUR = 1 / 8766e6, smooth = THREE.MathUtils.smoothstep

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

export function createStage(scene, earth) { // earth: 지구의 group(자리만 있다)
  const random = createRandom(), base = createBase(), gas = createGas(random, base), group = new THREE.Group()
  const rubble = createRubble(random, { ...base, uShake: { value: SHAKE }, uPlough: { value: 0 } })
  const hitU = { ...base, uH: { value: 0 }, uTouch: { value: new THREE.Vector2(...approach(0, TOUCH / BODY.earth.radiusKm[0])) }, uNear: { value: 1 } }
  const hit = new THREE.Group().add(createDebris(random, hitU), createHalo()), halo = hit.children[1]
  group.add(...gas.parts, rubble)
  group.scale.setScalar(AU_UNIT) // 셰이더의 거리는 AU 의 지수라, 화면의 1 AU 만 곱하면 src/scale.js 의 식과 같다
  scene.add(group)
  earth.add(hit)
  return {
    hide() { group.visible = hit.visible = false },
    // sun: 태양의 화면 자리, giants: gas.js 와 같다, unit: 지금 지구 반지름이 화면에서 차지하는 길이, times: 지구의 크기 배수, px: 화소 비, view: 화면 높이(화소) / (2 tan(시야각 / 2))
    update(t, { sun, giants, distPower, unit, times, px, view }) {
      Object.entries({ uT: t, uTurn: TURN * secondsAt(t), uPx: px, uView: view, uPow: distPower }).forEach(([k, v]) => { base[k].value = v })
      group.visible = t < 400
      group.position.copy(sun)
      gas.update(t, giants)
      rubble.visible = t > .1
      rubble.material.uniforms.uPlough.value = giants.at(-1)[0]
      const h = (t - IMPACT) / HOUR
      hit.visible = h > 0 && t < IMPACT + 1.5
      hit.scale.setScalar(unit)
      hitU.uH.value = h
      hitU.uNear.value = 1 / times
      halo.scale.setScalar(1.12)
      halo.material.uniforms.uGlow.value = .9 * smooth(h, 0, 1) * (1 - smooth(Math.log10(1 + Math.max(h, 0)), 6.2, 7.2)) // 암석 증기의 빛은 약 1000년 간다
    },
    get gassy() { return group.visible && gas.parts.some(p => p.visible) },
  }
}
