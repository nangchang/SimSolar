// 달을 만든 충돌: 지구 곁의 따로 만든 장면이다. 길이의 단위는 지구 반지름이고, 모든 자리는 충돌 뒤 지난 시간 h(시간)만의 함수다.
// 충돌체의 질량은 앞 장의 계산에서 가져오지만, 파편과 달의 움직임은 계산이 아니라 알려진 줄거리(Canup 2004 등)를 따라 만든 것이다.
import * as THREE from 'three'
import { createDust } from './shaders.js'
import { createBalls } from './bodies.js'

const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u) }
const YEAR = 24 * 365.25

// 두 천체의 중심 사이: 탈출 속도로 스치듯(45°) 다가오는 포물선. 닿은 뒤에는 지구 안으로 가라앉는다.
// 포물선(근점 q)에서 거리 r 에 이르는 데 걸리는 시간은 Barker 의 식으로 바로 나온다.
export function approach(h, touch, mu = 19.9) { // touch: 두 반지름의 합(지구 반지름), mu: GM(지구 반지름³/시간²)
  const q = touch / 2, D0 = Math.sqrt(touch / q - 1), k = Math.sqrt(2 * q ** 3 / mu)
  const t = k * (D0 + D0 ** 3 / 3) - Math.min(h, 0) // 근점에서 거꾸로 잰 시간
  const w = 1.5 * t / k, s = Math.cbrt(w + Math.sqrt(w * w + 1)), D = s - 1 / s // tan(참근점각/2)
  const nu = 2 * Math.atan(D), r = q * (1 + D * D)
  return [r * Math.sin(nu), r * Math.cos(nu)] // 북쪽에서 보아 반시계 방향으로 스친다. 닿는 순간은 [touch, 0]
}
export const moonDistance = h => h < YEAR ? 3.8 : 3.8 + (12 - 3.8) * smooth(0, 1, Math.log(h / YEAR) / Math.log(1e6)) // 지구 반지름. 지구가 식는 빠르기로 어림하면 100만 년에 12~15배가 한계다(Zahnle 외 2015). 그 사이의 모양은 어림이다

export function createMoonScene(random, uniforms) {
  const group = new THREE.Group(), balls = createBalls(4, [-.75, .3, .6]), u = { ...uniforms, uH: { value: 0 }, uTouch: { value: new THREE.Vector2(1.5, 0) } }
  const debris = createDust(16000, [['aSeed', 4, () => [random(), random() * 2 * Math.PI, 2 * random() - 1, random()]]], u, /* glsl */`
    attribute vec4 aSeed;
    uniform float uH;
    uniform vec2 uTouch;
    void main() {
      float ring = 1.3 + 3.6 * aSeed.x * aSeed.x, spin = 4.46 * pow(ring, -1.5); // 1시간에 도는 각(라디안)
      float grown = smoothstep(0.0, 7.0 + 6.0 * aSeed.w, uH), late = log(max(uH, 1.0)) / log(10.0);
      // 처음에는 부딪친 곳에서 부채꼴로 튀어 나가고, 하루쯤 지나면 원반으로 퍼진다
      float lon = atan(uTouch.y, uTouch.x) + 0.5 * (aSeed.w - 0.3) + mix(0.8 * uH / (1.0 + uH) * (0.4 + aSeed.w), aSeed.y + spin * (min(uH, 18.0) + 1.4 * log(1.0 + max(uH - 18.0, 0.0) / 18.0)), smoothstep(3.0, 16.0, uH));
      // 18시간 뒤에는 화면의 시간이 급히 빨라지므로(story.js) 도는 빠르기가 그대로 보이게 줄인다
      float r = mix(length(uTouch) * 0.7, ring, pow(grown, 0.6));
      vec3 pos = r * along(lon) + vec3(0.0, aSeed.z * r * mix(0.45 * grown * (1.0 - grown) + 0.10, 0.02, smoothstep(10.0, 200.0, uH)), 0.0);
      // 로슈 한계(2.9) 밖의 물질이 뭉쳐 달이 되고, 안쪽은 지구로 돌아가거나 밖으로 퍼져 달에 붙는다
      vAlpha = smoothstep(0.3, 2.0, uH) * mix(0.03, 1.0, smoothstep(0.5, 6.0, uH)) * // 막 튀어 나갈 때는 한데 몰려 있어 하얗게 타지 않게 줄인다
        (1.0 - smoothstep(2.4, 5.6, late + aSeed.w * 0.6));
      vHeat = mix(1.0, 0.0, smoothstep(0.6, 5.0, late + 0.4 * aSeed.w));
      float size = 0.05 + 0.12 * aSeed.w * aSeed.w;`, /* glsl */`
      gl_FragColor = vec4(mix(vec3(0.62, 0.10, 0.02), vec3(1.0, 0.45, 0.12), vHeat), soft * vAlpha * (0.05 + 0.11 * vHeat));`, true)
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying float vMu; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vMu = dot(normalize(normalMatrix * normal), normalize(mv.xyz)); gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
    fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying float vMu; uniform float uGlow; void main() { gl_FragColor = vec4(1.0, 0.45, 0.15, uGlow * pow(max(vMu, 0.0), 2.5));\n#include <logdepthbuf_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }))
  group.rotation.y = -1.9 // 충돌체가 왼쪽에서 들어온다
  group.add(balls.mesh, debris, halo)
  const rock = new THREE.Color(.34, .29, .25), steam = new THREE.Color(.78, .75, .72), grey = new THREE.Color(.5, .49, .47), p = [0, 0, 0]
  return {
    group,
    // hit: 충돌체와 원시 지구의 질량(지구질량)
    update(h, hit) {
      const r1 = hit.target ** .279, r2 = hit.impactor ** .279, after = Math.max(h, 0), late = Math.log10(1 + after)
      const [x, y] = approach(h, r1 + r2)
      u.uH.value = h
      u.uTouch.value.set(...approach(0, r1 + r2))
      balls.begin()
      const grow = (hit.target + hit.impactor * .9) ** .279, glow = .12 + .88 * smooth(0, .4, h) - .15 * smooth(0, 4, late) - .85 * smooth(6.2, 7, late) // 암석 증기의 빛은 약 1000년 간다
      balls.put([0, 0, 0], r1 + (grow - r1) * smooth(0, 6, h), rock.clone().lerp(steam, smooth(6.2, 7.2, late)), Math.max(0, glow))
      if (h < 2.5) { // 충돌체: 닿은 뒤 납작해지며 묻힌다
        const sink = 1 - smooth(0, 2.5, h)
        p[0] = x * sink; p[1] = 0; p[2] = -y * sink
        balls.put(p, r2 * (.35 + .65 * sink), rock, .12 + .88 * smooth(0, .4, h))
      }
      const formed = smooth(2.2, 4.6, late) // 몇 주에서 몇 년 사이에 자란다
      if (formed > .001) {
        const d = moonDistance(h), a = 4.46 * 3.8 ** -1.5 * Math.min(h, 60) + 9 * late
        balls.put([d * Math.cos(a), 0, -d * Math.sin(a)], .273 * Math.cbrt(formed), grey, 1 - smooth(5.6, 6.8, late))
      }
      balls.end()
      halo.scale.setScalar(grow * 1.12)
      halo.material.uniforms.uGlow.value = .9 * Math.max(0, glow) * smooth(0, 1, h)
    },
  }
}
