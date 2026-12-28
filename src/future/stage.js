// 먼 미래에만 보이는 것: 부푼 태양에서 불어 나가는 바람과, 벗겨진 겉껍질이 빛나는 행성상성운. 처음 들어갈 때 만든다.
// 입자의 수, 무늬, 색의 경계는 보기용이고, 퍼지는 빠르기와 빛나는 때에만 근거가 있다(reference/README.md 21번).
import * as THREE from 'three'
import { createBase, createRandom } from '../birth/gas.js'
import { createDust } from '../birth/shaders.js'
import { BARE, secondsAt } from './clock.js'
import { sunAhead } from './sun.js'

const AU_UNIT = 149597.8707, SUN_AU = 695700 / 149597870.7, SPEED = 4.2e6, smooth = THREE.MathUtils.smoothstep // SPEED: 20 km/s 를 AU/백만 년으로

const ball = random => () => { const y = 2 * random() - 1, a = 2 * Math.PI * random(), r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a), random()] }
const createWind = (random, uniforms) => createDust(9000, [['aSeed', 4, ball(random)]], uniforms, /* glsl */`
  attribute vec4 aSeed; // 방향, 난수
  uniform float uStar, uWind; // 태양의 반지름(AU), 바람의 세기
  void main() {
    float f = fract(aSeed.w + uTurn * (0.05 + 0.03 * fract(aSeed.w * 57.0))), puff = sin(aSeed.x * 5.0 + aSeed.w * 6.0) * sin(aSeed.y * 6.0 + 1.0) * sin(aSeed.z * 5.0 + 2.0);
    vec3 pos = aSeed.xyz * uStar * (1.0 + 9.0 * f * f + 0.6 * f);
    vHeat = 1.0 - f;
    vAlpha = uWind * smoothstep(0.0, 0.08, f) * pow(1.0 - f, 1.5) * (0.55 + 0.9 * puff);
    float size = 0.10 * (0.5 + fract(aSeed.w * 91.0)) * sqrt(length(pos));`, /* glsl */`
    gl_FragColor = vec4(mix(vec3(0.45, 0.10, 0.04), vec3(1.0, 0.42, 0.14), vHeat), soft * vAlpha * 0.2);`)

// 껍질: 위아래로 조금 길고 허리가 두꺼운 달걀 모양. 안쪽은 산소의 청록, 바깥은 수소와 질소의 붉은빛, 가장 바깥에는 먼저 불려 나간 옅은 무리가 있다.
const createNebula = (random, uniforms) => createDust(52000, [['aSeed', 4, ball(random)], ['aPick', 2, () => [random(), random()]]], uniforms, /* glsl */`
  attribute vec4 aSeed;
  attribute vec2 aPick; // 껍질의 두께 안의 자리, 무리에 드는가
  uniform float uShell, uLit; // 껍질의 반지름(AU), 빛나는 정도
  void main() {
    vec3 d = aSeed.xyz;
    float w1 = sin(d.x * 7.0 + 2.0 * sin(d.y * 5.0)) * sin(d.y * 8.0 + 2.0 * sin(d.z * 6.0)) * sin(d.z * 7.0 + 2.0 * sin(d.x * 5.0));
    float w2 = sin(d.x * 19.0 + 3.0 * sin(d.z * 11.0)) * sin(d.y * 23.0 + 3.0 * sin(d.x * 9.0)) * sin(d.z * 21.0 + 3.0 * sin(d.y * 13.0));
    bool halo = aPick.y > 0.8;
    float thick = halo ? mix(1.05, 1.75, sqrt(aPick.x)) : mix(0.62, 1.0, 1.0 - pow(aPick.x, 1.6)) + 0.07 * w1 + 0.04 * w2;
    vec3 pos = d * vec3(0.86, 1.12, 0.86) * thick * uShell;
    float waist = 1.0 - d.y * d.y;
    vHeat = thick;
    vAlpha = uLit * (halo ? 0.22 + 0.12 * w1 : (0.35 + 0.65 * waist * waist) * clamp(0.75 + 0.8 * w1 + 0.7 * w2, 0.05, 2.2));
    float size = (halo ? 0.13 : 0.062) * (0.6 + 0.8 * fract(aSeed.w * 91.0)) * sqrt(length(pos));`, /* glsl */`
    vec3 inner = vec3(0.10, 0.62, 0.72), mid = vec3(0.30, 0.72, 0.42), outer = vec3(0.95, 0.20, 0.13);
    vec3 color = mix(mix(inner, mid, smoothstep(0.68, 0.84, vHeat)), outer, smoothstep(0.82, 0.98, vHeat));
    gl_FragColor = vec4(color, soft * vAlpha * 0.055);`)

export function createStage(scene) {
  const random = createRandom(11), base = createBase(), group = new THREE.Group()
  const windU = { ...base, uStar: { value: 1 }, uWind: { value: 0 } }, nebulaU = { ...base, uShell: { value: 1 }, uLit: { value: 0 } }
  const wind = createWind(random, windU), nebula = createNebula(random, nebulaU)
  group.add(wind, nebula)
  group.scale.setScalar(AU_UNIT) // 셰이더의 거리는 AU 의 지수라, 화면의 1 AU 만 곱하면 src/scale.js 의 식과 같다
  scene.add(group)
  return {
    hide() { group.visible = false },
    // sun: 태양의 화면 자리, px: 화소 비, view: 화면 높이(화소) / (2 tan(시야각 / 2))
    update(t, { sun, distPower, px, view }) {
      Object.entries({ uT: t, uTurn: secondsAt(t), uPx: px, uView: view, uPow: distPower }).forEach(([k, v]) => { base[k].value = v })
      const { R } = sunAhead(t), age = t - BARE
      group.visible = true
      group.position.copy(sun)
      windU.uStar.value = R * SUN_AU
      windU.uWind.value = smooth(R, 60, 200)
      wind.visible = R > 60
      // 벗긴 껍질은 드러난 핵이 3만 도를 넘어야 빛나기 시작한다. 그 전에는 먼지에 비친 붉은빛만 어렴풋하다
      nebulaU.uShell.value = Math.max(age, 0) * SPEED + 3
      nebulaU.uLit.value = (.45 * smooth(age, 0, .0008) + .55 * smooth(age, .003, .009)) * (1 - smooth(age, .03, .12))
      nebula.visible = age > 0 && age < .12
    },
    get gassy() { return group.visible && (wind.visible || nebula.visible) },
  }
}
