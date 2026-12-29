// 혜성의 핵, 코마, 꼬리. 모두 시각만의 함수다. 모양은 계산하고, 길이와 밝기는 보기용이다(reference/README.md 22번).
//  · 먼지 꼬리: 지난 DAYS 일 동안 핵을 떠난 먼지가 햇빛의 압력에 밀리며 저마다 태양을 돌아 지금 있는 자리를 잇는다. β(햇빛이 미는 힘/태양의 중력)가 같은 먼지끼리 한 줄이다.
//  · 이온 꼬리: 태양풍을 타고 곧게 뻗는다. 혜성이 움직이는 만큼 태양 반대쪽에서 몇 도 기운다.
import * as THREE from 'three'
import { COMET_TRACKS } from './comets.js'
import { time } from './ephemeris.js'
import { createBodyGeometry } from './geo.js'
import { scaleRelative } from './scale.js'
import { trackAt } from './track.js'

const AU = 149597870.7, MU = 132712440041.94, DAY = 86400 // km, km³/s², 초
const WIND = 400, ION_KM = 0.35 * AU, DAYS = 40, STEPS = 32 // km/s, km, 일, 한 줄의 마디 수
const COMA_KM = 1e5, COMA_PX = 22
const BETA = [0.08, 0.16, 0.27, 0.42, 0.6]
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
  return { act, lines: [line(u => pos.map((x, i) => x + far * u * way[i])), ...BETA.map(beta => line(u => grainAt(id, tt, DAYS * act * u, beta)))] }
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

const LINES = [ // [빛깔, 밝기, 끝의 너비(길이에 대한 몫)]
  ['#6aa5ff', 1.3, 0.06],
  ...BETA.map((_, k) => ['#ffdca8', 0.5 - 0.05 * k, 0.2]),
]
// 핵에 붙인 group 에 코마와 꼬리를 단다. glow: 가운데가 밝은 둥근 그림, toScene: 황도 km → 화면 좌표
export function createTail(id, group, glow, toScene) {
  const rows = STEPS + 1, count = 2 * rows * LINES.length, geometry = new THREE.BufferGeometry()
  const put = (name, size) => { const a = new THREE.BufferAttribute(new Float32Array(size * count), size); geometry.setAttribute(name, a); return a }
  const position = put('position', 3), along = put('along', 3), shape = put('shape', 3), color = put('color', 4), index = [] // shape: 옆으로 나갈 너비(부호가 쪽), 핵에서 끝까지의 몫, 이온 꼬리면 1
  LINES.forEach(([tint, light], l) => {
    const c = new THREE.Color(tint)
    for (let k = 0; k < rows; k++) for (const side of [0, 1]) {
      const i = 2 * (l * rows + k) + side
      color.setXYZW(i, c.r, c.g, c.b, light)
      if (k < STEPS && !side) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    }
  })
  geometry.setIndex(index)
  const power = { value: 0 }
  // 줄마다 카메라를 보는 띠로 그린다. 어느 쪽에서 보아도 얇아지지 않는다
  const tail = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uPower: power }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 along, shape;
attribute vec4 color;
varying vec4 vColor;
varying vec4 vShape;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 way = normalize((modelViewMatrix * vec4(along, 0.0)).xyz), side = cross(way, normalize(mvPosition.xyz));
  float slant = length(side);
  mvPosition.xyz += side / max(slant, 1e-4) * shape.x;
  // 꼬리를 따라 내려다보면 옆이 없고, 꼬리 속에서는 띠가 화면을 덮는다. 둘 다 흐리게 해 코마만 남긴다
  vColor = vec4(color.rgb, color.a * smoothstep(0.0, 0.25, slant) * smoothstep(1.0, 12.0, length(mvPosition.xyz) / abs(shape.x)));
  vShape = vec4(shape, abs(shape.x));
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uPower;
varying vec4 vColor;
varying vec4 vShape;
void main() {
  #include <logdepthbuf_fragment>
  float x = vShape.x / vShape.w, u = vShape.y; // 너비를 따로 넘겨 나눈다. 너비가 변하는 띠에서 -1~1 을 바로 이으면 마디마다 꺾인다
  float rays = mix(1.0, 0.85 + 0.15 * sin(11.0 * x + 5.0 * u) * sin(17.0 * x - 3.0 * u), vShape.z); // 이온 꼬리의 가는 결
  gl_FragColor = vec4(vColor.rgb, vColor.a * uPower * rays * (exp(-4.0 * x * x) - 0.0183) * pow(1.0 - u, 1.3) * smoothstep(0.0, 0.01, u));
  #include <colorspace_fragment>
}`,
  }))
  tail.frustumCulled = false
  tail.renderOrder = 2
  const coma = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#bff5e2', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }))
  coma.renderOrder = 2
  group.add(tail, coma)
  const ends = LINES.map(() => new THREE.Vector3())
  let drawn = '', act = 0, shrink = 1, reach = 0
  return {
    // 꼬리의 길이(화면 좌표). 카메라가 이만큼을 담는다. 없으면 0
    get reach() { return reach },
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
      shrink = len(head) / len(now.lines[0][0])
      now.lines.forEach((points, l) => {
        const at = points.map(p => toScene(scaled(p).map((x, i) => x - head[i]))), wide = LINES[l][2] * ends[l].set(...at[STEPS]).length()
        at.forEach((p, k) => {
          const u = part(k), w = wide * (0.05 + 0.95 * Math.sqrt(u) * (0.4 + 0.6 * u))
          for (const side of [0, 1]) {
            const i = 2 * (l * rows + k) + side
            position.setXYZ(i, ...p)
            along.setXYZ(i, ...at[STEPS]) // 마디마다의 방향을 쓰면 휜 꼬리를 비스듬히 볼 때 띠가 꼬인다
            shape.setXYZ(i, side ? w : -w, u, l ? 0 : 1)
          }
        })
        reach = Math.max(reach, ends[l].length())
      })
      position.needsUpdate = along.needsUpdate = shape.needsUpdate = true
    },
    // 코마의 크기. 멀리서도 보이게 화면에서 COMA_PX 는 넘긴다. away: 카메라까지의 거리, px: 그 거리에서 화면 1px 의 길이
    face(away, px) {
      const wide = toScene([2 * COMA_KM * act * shrink, 0, 0])[0]
      coma.scale.setScalar(Math.max(wide, COMA_PX * act * px))
      coma.material.opacity = act * (0.06 + 0.94 * THREE.MathUtils.smoothstep(away, 0.1 * wide, wide)) // 코마 속에서 핵을 볼 때 화면이 하얗게 덮이지 않게
    },
  }
}
