// 혜성의 핵, 코마, 꼬리. 모두 시각만의 함수다. 모양은 계산하고, 길이와 밝기는 보기용이다(reference/README.md 22번).
//  · 먼지 꼬리: 핵을 떠난 먼지가 햇빛의 압력에 밀리며 저마다 태양을 돌아 지금 있는 자리를 잇는다. 같은 날 떠난 먼지끼리 한 줄이고, 줄의 끝으로 갈수록 β(햇빛이 미는 힘/태양의 중력)가 크다. 날마다의 줄이 모여 부채꼴이 된다.
//  · 이온 꼬리: 태양풍을 타고 곧게 뻗는다. 혜성이 움직이는 만큼 태양 반대쪽에서 몇 도 기운다.
import * as THREE from 'three'
import { COMET_TRACKS } from './comets.js'
import { time } from './ephemeris.js'
import { createBodyGeometry } from './geo.js'
import { scaleRelative } from './scale.js'
import { trackAt } from './track.js'

const AU = 149597870.7, MU = 132712440041.94, DAY = 86400 // km, km³/s², 초
const WIND = 400, ION_KM = 0.35 * AU, STEPS = 12 // km/s, km, 한 줄의 마디 수
const COMA_PX = 22
export const AGES = Array.from({ length: 14 }, (_, k) => 2.5 * (k + 1)) // 먼지가 떠난 지 며칠인가. 태양에서 멀면 그만큼 줄인다
const betaOf = age => Math.min(2.2, 0.6 * (35 / age) ** 2) // 줄의 끝에 있는 먼지의 β. 오래된 고운 먼지는 이미 흩어져 보이지 않는다고 본다
const stateAt = (id, tt) => { const { times, states } = COMET_TRACKS[id]; return trackAt(times, states, 0, times.length, tt) }
const len = v => Math.hypot(v[0], v[1], v[2])
const part = k => (k / STEPS) ** 2 // k 번째 마디가 핵에서 끝까지의 얼마에 있는가. 핵 가까이가 촘촘하다

// 태양에서 r AU 일 때 기체와 먼지를 뿜는 정도(0~1). 물 얼음이 활발히 날아가는 약 3 AU 안에서만 꼬리를 그린다
export const activity = r => THREE.MathUtils.smoothstep(3 - r, 0, 2.3)

// tt - days 일에 핵을 떠난 먼지가 지금 있는 자리(태양 중심 km)
export function grainAt(id, tt, days, beta) {
  const s = stateAt(id, tt - days), n = Math.ceil(days), h = days * DAY / n
  const kick = dt => { const r = len(s), g = -MU * (1 - beta) / r ** 3 * dt; for (let i = 0; i < 3; i++) s[3 + i] += g * s[i] }
  for (let k = 0; k < n; k++) { // 한 걸음은 하루를 넘지 않는다
    kick(h / 2)
    for (let i = 0; i < 3; i++) s[i] += h * s[3 + i]
    kick(h / 2)
  }
  return s.slice(0, 3)
}

// 꼬리의 줄마다 핵에서 끝까지의 자리(태양 중심 km). 첫 줄이 이온 꼬리다. 꼬리가 없으면 null
export function tailAt(id, ms) {
  const { tt } = time(ms), s = stateAt(id, tt), pos = s.slice(0, 3), r = len(pos), act = activity(r / AU)
  if (!act) return null
  const way = pos.map((x, i) => WIND * x / r - s[3 + i]), far = ION_KM * act / len(way)
  const line = at => Array.from({ length: STEPS + 1 }, (_, k) => k ? at(part(k)) : pos)
  return { act, lines: [line(u => pos.map((x, i) => x + far * u * way[i])), ...AGES.map(age => line(u => grainAt(id, tt, age * Math.sqrt(act), betaOf(age) * u)))] }
}

// 긴 축이 +x 인 울퉁불퉁한 핵. 무늬는 만든 것이다
export function createNucleus(ratio) {
  const wide = 96, g = createBodyGeometry(ratio, wide, 48), p = g.attributes.position, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    const { x, y, z } = v.fromBufferAttribute(p, i)
    const waist = 1 - 0.2 * Math.exp(-(((x - 0.1) / 0.3) ** 2)) // 땅콩처럼 잘록하다
    const lump = 0.05 * Math.sin(5 * x + 3 * z + 1) + 0.04 * Math.sin(9 * y - 4 * x) * Math.cos(7 * z) + 0.02 * Math.sin(17 * x + 13 * y) * Math.sin(15 * z + 2)
    p.setXYZ(i, x * (0.93 + lump), y * waist * (1 + 2 * lump), z * waist * (1 + 2 * lump))
  }
  g.computeVertexNormals()
  const n = g.attributes.normal, w = new THREE.Vector3()
  for (let i = 0; i < n.count; i += wide + 1) { // 처음과 끝이 만나는 이음매가 보이지 않게
    v.fromBufferAttribute(n, i).add(w.fromBufferAttribute(n, i + wide)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    n.setXYZ(i + wide, v.x, v.y, v.z)
  }
  g.computeBoundingSphere()
  return g
}

const LINES = [['#5c97ff', 0.45], ...AGES.map(() => ['#ffe6c4', 0.4])] // [빛깔, 밝기]
const HEAD = 0.02 // 머리(밝고 둥근 코마)의 반지름. 꼬리 길이에 대한 몫
// 핵에 붙인 group 에 코마와 꼬리를 단다. glow: 가운데가 밝은 둥근 그림, toScene: 황도 km → 화면 좌표
export function createTail(id, group, glow, toScene) {
  const rows = STEPS + 2, count = 2 * rows * LINES.length, geometry = new THREE.BufferGeometry()
  const put = (name, size) => { const a = new THREE.BufferAttribute(new Float32Array(size * count), size); geometry.setAttribute(name, a); return a }
  const position = put('position', 3), along = put('along', 3), shape = put('shape', 4), color = put('color', 4), index = [] // shape: 옆으로 나갈 너비(부호가 쪽), 핵에서 끝까지의 몫, 이온 꼬리면 1, 핵보다 태양 쪽이면 1
  LINES.forEach(([tint, light], l) => {
    const c = new THREE.Color(tint)
    for (let k = 0; k < rows; k++) for (const side of [0, 1]) {
      const i = 2 * (l * rows + k) + side
      color.setXYZW(i, c.r, c.g, c.b, light)
      if (k < rows - 1 && !side) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    }
  })
  geometry.setIndex(index)
  const power = { value: 0 }, size = { value: 1 }
  // 줄마다 카메라를 보는 띠로 그린다. 어느 쪽에서 보아도 얇아지지 않는다
  const tail = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uPower: power, uHead: size }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uHead;
attribute vec3 along;
attribute vec4 shape, color;
varying vec4 vColor, vShape;
varying float vWide;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 way = normalize((modelViewMatrix * vec4(along, 0.0)).xyz), side = cross(way, normalize(mvPosition.xyz));
  float slant = length(side);
  mvPosition.xyz += side / max(slant, 1e-4) * shape.x;
  // 꼬리를 따라 내려다보면 옆이 없고, 꼬리 속에서는 띠가 화면을 덮는다. 둘 다 흐리게 해 코마만 남긴다
  vColor = vec4(color.rgb, color.a * smoothstep(0.0, 0.15, slant) * smoothstep(1.0, 12.0, length(mvPosition.xyz) / abs(shape.x)) * pow(uHead / max(uHead, abs(shape.x)), 0.8)); // 퍼진 만큼 옅다
  vShape = shape;
  vWide = abs(shape.x);
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uPower;
varying vec4 vColor, vShape;
varying float vWide;
float strand(float x, float u, float at, float wide, float far, float turn) { // 이온 꼬리의 가는 가닥
  float d = (x - at - 0.07 * sin(9.0 * u + turn)) / wide;
  return exp(-d * d) * smoothstep(far, 0.3 * far, u);
}
void main() {
  #include <logdepthbuf_fragment>
  float x = vShape.x / vWide, u = vShape.y, cap = vShape.w; // 너비를 따로 넘겨 나눈다. 너비가 변하는 띠에서 -1~1 을 바로 이으면 마디마다 꺾인다
  float soft = max(0.0, exp(-4.0 * (x * x + cap * cap)) - 0.0183); // 핵보다 태양 쪽은 반원으로 둥글게 닫는다
  float dust = soft * exp(-1.4 * u) * pow(1.0 - u, 1.3) * (0.22 + 0.78 * smoothstep(0.0, 0.15, u)); // 모든 줄이 겹치는 머리가 하얗게 타지 않게
  float rays = strand(x, u, 0.05, 0.10, 1.0, 0.0) + 0.7 * strand(x, u, -0.22, 0.07, 0.8, 2.0) + 0.6 * strand(x, u, 0.30, 0.06, 0.7, 4.0) + 0.4 * strand(x, u, -0.48, 0.06, 0.5, 1.0) + 0.4 * strand(x, u, 0.56, 0.05, 0.45, 3.0);
  float ion = soft * (0.45 + 0.9 * rays * smoothstep(0.0, 0.1, u)) * pow(1.0 - u, 1.2) * 2.0;
  gl_FragColor = vec4(vColor.rgb, vColor.a * uPower * mix(dust, ion, vShape.z));
  #include <colorspace_fragment>
  gl_FragColor.a += (fract(sin(dot(gl_FragCoord.xy + 91.0 * vColor.a, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // 옅은 띠를 여러 장 겹치면 생기는 계단 무늬를 흩는다
}`,
  }))
  tail.frustumCulled = false
  tail.renderOrder = 2
  const coma = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#bff5e2', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }))
  coma.renderOrder = 2
  group.add(tail, coma)
  const ends = LINES.map(() => new THREE.Vector3())
  let drawn = '', act = 0, reach = 0
  return {
    // 꼬리의 길이(화면 좌표). 카메라가 이만큼을 담는다. 없으면 0
    get reach() { return reach },
    get act() { return act },
    // 두 꼬리가 가장 넓게 펼쳐져 보이는 쪽. 황도의 북쪽에서 본다
    get side() { const n = new THREE.Vector3().crossVectors(ends[0], ends.at(-1)).normalize(); return n.y < 0 ? n.negate() : n },
    // here: 지금 있는가
    update(ms, opts, here) {
      const key = `${here && ms},${opts.distPower}`
      if (key === drawn) return
      drawn = key
      const now = here ? tailAt(id, ms) : null
      act = now?.act ?? 0; reach = 0
      tail.visible = coma.visible = !!now
      if (!now) return
      power.value = act
      const scaled = p => scaleRelative(id, p, opts), head = scaled(now.lines[0][0])
      const paths = now.lines.map(points => points.map(p => toScene(scaled(p).map((x, i) => x - head[i]))))
      paths.forEach((at, l) => { reach = Math.max(reach, ends[l].set(...at[STEPS]).length()) })
      size.value = HEAD * reach
      paths.forEach((at, l) => {
        const far = ends[l].length(), r = size.value
        for (let k = 0; k < rows; k++) {
          const u = k ? part(k - 1) : 0, s = u * far, w = l ? Math.sqrt(r * r + 0.6 * r * s) + 0.13 * s : 0.7 * r + 0.06 * s // 머리를 감싸고 포물선으로 벌어진다
          const p = k ? at[k - 1] : at[STEPS].map(x => -x / far * w)
          for (const side of [0, 1]) {
            const i = 2 * (l * rows + k) + side
            position.setXYZ(i, ...p)
            along.setXYZ(i, ...at[STEPS]) // 마디마다의 방향을 쓰면 휜 꼬리를 비스듬히 볼 때 띠가 꼬인다
            shape.setXYZW(i, side ? w : -w, u, l ? 0 : 1, k ? 0 : 1)
          }
        }
      })
      position.needsUpdate = along.needsUpdate = shape.needsUpdate = true
    },
    // 코마의 크기. 멀리서도 보이게 화면에서 COMA_PX 는 넘긴다. away: 카메라까지의 거리, px: 그 거리에서 화면 1px 의 길이
    face(away, px) {
      const wide = 5 * size.value
      coma.scale.setScalar(Math.max(wide, COMA_PX * act * px))
      coma.material.opacity = act * (0.03 + 0.5 * THREE.MathUtils.smoothstep(away, 0.1 * wide, 3 * wide)) // 코마 속에서 핵을 볼 때 화면이 하얗게 덮이지 않게
    },
  }
}
