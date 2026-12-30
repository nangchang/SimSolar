// 혜성의 핵, 코마, 꼬리. 모두 시각만의 함수다. 모양은 계산하고, 길이와 밝기는 보기용이다(reference/README.md 22번).
//  · 먼지 꼬리: 핵을 떠난 먼지가 햇빛의 압력에 밀리며 저마다 태양을 돌아 지금 있는 자리를 잇는다. 같은 날 떠난 먼지끼리 한 줄이고, 줄의 끝으로 갈수록 β(햇빛이 미는 힘/태양의 중력)가 크다. 날마다의 줄이 모여 부채꼴이 된다.
//  · 이온 꼬리: 태양풍을 타고 곧게 뻗는다. 혜성이 움직이는 만큼 태양 반대쪽에서 몇 도 기운다.
import * as THREE from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { COMET_TRACKS } from './comets.js'
import { time } from './ephemeris.js'
import { createBodyGeometry } from './geo.js'
import { addPatch } from './patch.js'
import { scaleRelative } from './scale.js'
import { NOISE } from './sunglsl.js'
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

// 긴 축이 +x 인 핵. 큰 절벽과 움푹 팬 곳은 윤곽에도 보이게 꼭짓점을 옮긴다.
const WIDE = 192
export function createNucleus(ratio) {
  const g = createBodyGeometry(ratio, WIDE, WIDE / 2), p = g.attributes.position, v = new THREE.Vector3()
  const rock = new ImprovedNoise()
  for (let i = 0; i < p.count; i++) {
    const { x, y, z } = v.fromBufferAttribute(p, i)
    const noise = k => rock.noise(k * x + 2.4, k * y, k * z * ratio)
    const waist = 1 - 0.28 * Math.exp(-(((x - 0.12 + y * 0.2) / 0.25) ** 2))
    const pit = THREE.MathUtils.smoothstep(noise(4) + 0.23 * noise(12), 0.19, 0.4)
    const lump = 0.18 * noise(2) + 0.065 * noise(7) + 0.033 * noise(17) + 0.016 * noise(34) - 0.086 * pit
    p.setXYZ(i, x * (0.96 + lump * 0.55), y * waist * (1 + lump) + 0.065 * x * x, z * waist * (1 + lump))
  }
  g.computeVertexNormals()
  const n = g.attributes.normal, w = new THREE.Vector3()
  for (let i = 0; i < n.count; i += WIDE + 1) { // 처음과 끝이 만나는 이음매가 보이지 않게
    v.fromBufferAttribute(n, i).add(w.fromBufferAttribute(n, i + WIDE)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    n.setXYZ(i + WIDE, v.x, v.y, v.z)
  }
  g.computeBoundingSphere()
  return g
}

// 핵에 고정된 바위 결. 갈라진 틈을 따라 색과 높이를 함께 낮추고, 화소보다 작은 요철은 줄인다.
export function patchNucleus(material) {
  material.color.set('#746e66') // 실제 반사율은 4% 남짓이다. 어두운 표면이 보이게 노출을 올린다.
  addPatch(material, 'comet-rock', shader => {
    shader.vertexShader = 'varying vec3 vRock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRock = position;
      vRock.z *= length(modelMatrix[2].xyz) / length(modelMatrix[0].xyz);`)
    shader.fragmentShader = 'varying vec3 vRock;\n' + NOISE + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec3 p = vRock;
      float px = max(length(dFdx(p)), length(dFdy(p)));
      float coarse = noise(p * 8.0), stone = noise(p * 29.0);
      float grit = (noise(p * 82.0) - 0.5) * (1.0 - smoothstep(0.006, 0.02, px));
      float sand = (noise(p * 270.0) - 0.5) * (1.0 - smoothstep(0.002, 0.006, px));
      float split = abs(noise(p * 5.0 + 0.33 * stone + 0.12 * grit) - 0.5);
      float crack = (1.0 - smoothstep(0.0, 0.035 + px, split)) * smoothstep(0.25, 0.7, coarse);
      float relief = 0.016 * stone + 0.006 * grit + 0.0024 * sand - 0.006 * crack;
      diffuseColor.rgb *= max(0.14, 0.4 + 0.75 * coarse + 0.55 * stone + 0.6 * grit + 0.48 * sand - 0.73 * crack);
      vec3 dx = normalize(dFdx(-vViewPosition)), dy = normalize(dFdy(-vViewPosition));
      vec3 slope = dx * dFdx(relief) + dy * dFdy(relief);
      normal = normalize(normal - (slope - normal * dot(slope, normal)) / max(px, 0.0001));`)
  })
}

// 표면의 분출구(경도, 위도). 햇빛을 받는 곳에서만 뿜고, 자전하면 분출 방향도 따라 돈다.
function createJets(mesh, sun, power, phase) {
  const geometry = new THREE.BufferGeometry(), origins = [], uv = []
  for (const [lon, lat] of [[-165, 26], [-116, -35], [-84, 42], [-52, 0], [8, -32], [52, 21], [87, -16], [128, 34], [154, -47]]) {
    const i = Math.round((90 - lat) * WIDE / 360) * (WIDE + 1) + Math.round((lon + 180) * WIDE / 360)
    const p = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).multiply(mesh.scale)
    for (let j = 0; j < 3; j++) origins.push(p.x, p.y, p.z)
    uv.push(0, 0, -1, 1, 1, 1)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const jets = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uSun: sun, uPower: power, uPhase: phase, uLength: { value: 1 }, uRange: { value: 1 }, uOuter: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uSun;
uniform float uLength, uPhase, uPower;
varying vec2 vJet;
varying float vLight, vSeed;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 dir = normalize(position), axis = normalize(mat3(modelViewMatrix) * dir);
  vec3 side = cross(axis, normalize(mvPosition.xyz));
  vJet = uv;
  vSeed = dot(position, vec3(42.0, 15.0, 8.0));
  float pulse = 0.7 + 0.3 * sin(vSeed + 3.0 * uPhase);
  vLight = uPower * pulse * smoothstep(0.0, 0.65, dot(dir, uSun)) * smoothstep(0.0, 0.5, length(side));
  float lengthInView = uLength * length(modelViewMatrix[0].xyz);
  mvPosition.xyz += (axis * uv.y + side * uv.x * 0.36) * lengthInView * (0.55 + 0.45 * pulse);
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uPhase, uLength, uRange, uOuter;
varying vec2 vJet;
varying float vLight, vSeed;
void main() {
  #include <logdepthbuf_fragment>
  float d = vJet.y * uLength, t = d / uRange, x = vJet.x / max(vJet.y, 1e-8);
  float wave = 6.0 * uPhase - 14.0 * t - 3.0 * log(1.0 + d) + vSeed;
  float curl = sin(wave + 4.0 * x) + 0.55 * cos(3.0 * wave + 9.0 * x);
  float plume = (exp(-4.2 * x * x) - 0.015) * (0.65 + 0.19 * sin(16.0 * x + curl) + 0.17 * curl);
  // 핵 근처의 조밀한 분출과 코마 속으로 퍼져 나가는 옅은 가스
  float density = (0.67 * exp(-1.2 * d) + 0.28 / (1.0 + 0.45 * d) + uOuter) * (1.0 - t) * (1.0 - t);
  gl_FragColor = vec4(0.48, 0.94, 0.84, plume * vLight * density * (1.0 - smoothstep(0.65, 1.0, vJet.y)));
  #include <colorspace_fragment>
}`,
  }))
  jets.frustumCulled = false
  jets.renderOrder = 2
  return jets
}

const LINES = [['#76bdff', 0.55], ...AGES.map(() => ['#ffe1b5', 0.37])] // [빛깔, 밝기]
const HEAD = 0.02 // 머리(밝고 둥근 코마)의 반지름. 꼬리 길이에 대한 몫
// 핵에 붙인 group 에 코마와 꼬리를 단다. glow: 가운데가 밝은 둥근 그림, toScene: 황도 km → 화면 좌표
export function createTail({ id, group, spin, sun }, mesh, glow, toScene) {
  const rows = STEPS + 2, count = 2 * rows * LINES.length, geometry = new THREE.BufferGeometry()
  const put = (name, size) => { const a = new THREE.BufferAttribute(new Float32Array(size * count), size); geometry.setAttribute(name, a); return a }
  const position = put('position', 3), along = put('along', 3), shape = put('shape', 4), color = put('color', 4), index = [] // shape: 옆으로 나갈 너비(부호가 쪽), 핵에서 끝까지의 몫, 줄 번호(0은 이온), 핵보다 태양 쪽이면 1
  LINES.forEach(([tint, light], l) => {
    const c = new THREE.Color(tint)
    for (let k = 0; k < rows; k++) for (const side of [0, 1]) {
      const i = 2 * (l * rows + k) + side
      color.setXYZW(i, c.r, c.g, c.b, light)
      if (k < rows - 1 && !side) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    }
  })
  geometry.setIndex(index)
  const power = { value: 0 }, size = { value: 1 }, phase = { value: 0 }
  // 줄마다 카메라를 보는 띠로 그린다. 어느 쪽에서 보아도 얇아지지 않는다
  const tail = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uPower: power, uHead: size, uPhase: phase }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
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
uniform float uPower, uPhase;
varying vec4 vColor, vShape;
varying float vWide;
void main() {
  #include <logdepthbuf_fragment>
  float x = vShape.x / vWide, u = vShape.y, cap = vShape.w; // 너비를 따로 넘겨 나눈다. 너비가 변하는 띠에서 -1~1 을 바로 이으면 마디마다 꺾인다
  float soft = max(0.0, exp(-3.2 * (x * x + cap * cap)) - 0.041);
  float light, age = vShape.z, spread = smoothstep(0.0, 0.18, u);
  float pixel = fwidth(x);
  if (age < 0.5) {
    // 태양풍의 변화가 머리에서 끝으로 흘러간다. 가닥이 화소보다 가늘면 폭 대신 밝기를 줄인다.
    float wind = 11.0 * u - 2.0 * uPhase;
    float bend = spread * (0.14 * sin(wind) + 0.055 * sin(30.0 * u - 5.0 * uPhase));
    float rays = 0.0;
    for (int j = -3; j <= 3; j++) {
      float k = float(j), seed = k * 4.32;
      float at = bend + k * 0.152 + 0.115 * sin(17.6 * u - 3.0 * uPhase + seed);
      float w = 0.06 + 0.025 * cos(seed + wind), width = max(w, pixel * 0.6);
      float d = (x - at) / width;
      rays += exp(-d * d) * w / width * (0.88 + 0.52 * cos(2.0 * wind + seed));
    }
    light = (0.67 * exp(-2.5 * (x - bend) * (x - bend)) + 0.98 * rays * spread) * pow(1.0 - u, 1.1);
  } else {
    // 각 줄은 다른 날 떠난 먼지다. 좁은 먼지 흐름과 넓게 퍼진 먼지가 함께 보인다.
    float shift = 3.71 * age + uPhase - 4.0 * u;
    float lane = x + 0.16 * sin(shift) + 0.08 * sin(shift * 2.0);
    float stream = exp(-48.0 * lane * lane) * (1.0 + 0.38 * cos(38.0 * lane) * (1.0 - smoothstep(0.04, 0.16, pixel)));
    float density = 0.86 + 0.25 * sin(shift + 0.65 * cos(shift * 3.0)) + 0.87 * stream;
    light = density * exp(-0.9 * u) * pow(1.0 - u, 1.15) * (0.09 + 0.91 * spread);
  }
  gl_FragColor = vec4(vColor.rgb, vColor.a * uPower * soft * light);
  #include <colorspace_fragment>
  gl_FragColor.a += (fract(sin(dot(gl_FragCoord.xy + 91.0 * vColor.a, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // 옅은 띠를 여러 장 겹치면 생기는 계단 무늬를 흩는다
}`,
  }))
  tail.frustumCulled = false
  tail.renderOrder = 2
  const jets = createJets(mesh, sun, power, phase)
  const coma = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#58e6bd', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }))
  addPatch(coma.material, 'comet-coma', shader => {
    shader.uniforms.uPhase = phase
    shader.fragmentShader = 'uniform float uPhase;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 p = vMapUv * 2.0 - 1.0;
      float r = length(p);
      diffuseColor.rgb = mix(vec3(1.0, 0.97, 0.86), diffuseColor.rgb, smoothstep(0.0, 0.24, r));
      diffuseColor.a *= exp(-2.5 * r) * (1.0 + 0.17 * cos(21.0 * r - uPhase * 3.0 + sin(p.y * 11.0))) + 1.3 * exp(-18.0 * r);`)
  })
  coma.renderOrder = 2
  group.add(tail, coma, jets)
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
      tail.visible = coma.visible = jets.visible = !!now
      if (!now) return
      power.value = act
      phase.value = (ms / (DAY * 1000 * 6.6) % 1) * Math.PI * 2 // 자전 세 바퀴마다 반복한다. 셰이더에서는 정수배만 쓴다.
      const scaled = p => scaleRelative(id, p, opts), head = scaled(now.lines[0][0])
      const paths = now.lines.map(points => points.map(p => toScene(scaled(p).map((x, i) => x - head[i]))))
      paths.forEach((at, l) => { reach = Math.max(reach, ends[l].set(...at[STEPS]).length()) })
      size.value = HEAD * reach
      paths.forEach((at, l) => {
        const far = ends[l].length(), r = size.value
        for (let k = 0; k < rows; k++) {
          const u = k ? part(k - 1) : 0, s = u * far, w = l ? Math.sqrt(r * r + 0.75 * r * s) + 0.16 * s : 0.8 * r + 0.11 * s
          const p = k ? at[k - 1] : at[STEPS].map(x => -x / far * w)
          for (const side of [0, 1]) {
            const i = 2 * (l * rows + k) + side
            position.setXYZ(i, ...p)
            along.setXYZ(i, ...at[STEPS]) // 마디마다의 방향을 쓰면 휜 꼬리를 비스듬히 볼 때 띠가 꼬인다
            shape.setXYZW(i, side ? w : -w, u, l, k ? 0 : 1)
          }
        }
      })
      position.needsUpdate = along.needsUpdate = shape.needsUpdate = true
    },
    // 코마의 크기. 멀리서도 보이게 화면에서 COMA_PX 는 넘긴다. away: 카메라까지의 거리, px: 그 거리에서 화면 1px 의 길이
    face(away, px) {
      if (!act) return
      const wide = 9 * size.value
      jets.quaternion.copy(spin.quaternion)
      jets.scale.copy(spin.scale)
      // 실제 비율로 핵에 붙으면 한 삼각형이 수십만 배 멀리까지 뻗어 보간 정밀도를 잃는다.
      // 코마 안에서는 이미 흐려진 끝만 잘라 내고 밀도와 흐름은 원래 길이로 계산한다.
      const jet = jets.material.uniforms
      jet.uRange.value = 0.45 * wide / spin.scale.x
      jet.uLength.value = Math.min(jet.uRange.value, Math.max(8, 2 * away / spin.scale.x))
      jet.uOuter.value = 0.7 * THREE.MathUtils.smoothstep(away, 0.23 * wide, wide)
      // 코마 안으로 들어가면 핵 주변의 밝은 부분만 남기고, 표면에 닿을 때는 분출구를 가리지 않게 한다.
      coma.scale.setScalar(Math.max(Math.min(wide, 0.5 * away), COMA_PX * act * px))
      coma.material.opacity = act * (0.03 + 0.39 * THREE.MathUtils.smoothstep(away / spin.scale.x, 6, 100)
        + 0.54 * THREE.MathUtils.smoothstep(away, 0.1 * wide, 2 * wide))
    },
  }
}
