// 고리 가까이에서만 보이는 얼음. 먼 곳의 한 점은 입자 무리, 가까운 곳에서는 개별 조각을 나타낸다.
import * as THREE from 'three'
import { BODY, RING_KM } from './bodies.js'
import { NOISE } from './sunglsl.js'

const REQ = BODY.saturn.radiusKm[0], GM = 6.6743e4 * BODY.saturn.mass, TAU = 2 * Math.PI
const REACH = [16000, 2200, 300, 40, 5], COUNT = 16384

// 한 화소 안의 작은 입자들도 공전한다. 두 무늬를 엇갈려 되감아 차등 공전으로 한없이 늘어지지 않게 한다.
export const ICE_GLSL = NOISE + /* glsl */`
uniform vec3 uScDrift; // 자전각, 2400초로 되감은 시간, 배속
float scGrain(vec2 p, float r, float t, float scale, float blend) {
  float a = uScDrift.x - t * sqrt(${GM.toFixed(2)} / (r * r * r));
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / scale;
  return mix(noise(vec3(q, 0.0)), noise(vec3(q * 0.25, 0.0)), blend);
}
float scIce(vec2 p, float r) {
  // 비스듬히 보면 한 화소가 고리에서 긴 직사각형이 된다. 넓이로 입자의 눈금을 고른다.
  vec2 dx = dFdx(p), dy = dFdy(p);
  float px = max(sqrt(abs(dx.x * dy.y - dx.y * dy.x)), 0.04);
  if (px >= 18.0 || uScDrift.z >= 60.0) return 1.0;
  float level = log2(px * 1.4) * 0.5, scale = exp2(2.0 * floor(level));
  float t = uScDrift.y - 1200.0;
  float n = mix(scGrain(p, r, t, scale, fract(level)), scGrain(p, r, t - sign(t) * 1200.0, scale, fract(level)), abs(t) / 1200.0);
  float detail = (1.0 - smoothstep(0.5, 18.0, px)) * (1.0 - smoothstep(0.0, min(60.0, 8.0 * px), uScDrift.z));
  return 1.0 + detail * (0.78 * n - 0.5);
}
`

// 같은 궤도의 표본을 등간격으로 반복하고, 시선에 가장 가까운 것만 남긴다.
// 반복 간격은 지름보다 커서 표본이 바뀌는 순간에는 이미 투명하다. 긴 시간의 공전각은 배정도로 구한다.
export function iceAngle(r, seconds, phase, eye, reach) {
  const step = TAU / Math.floor(Math.PI * r / reach)
  const offset = (seconds * Math.sqrt(GM / (r ** 3)) - eye) / step + phase
  return (offset - Math.round(offset)) * step
}

function hash(i) {
  i = Math.imul(i ^ i >>> 16, 0x7feb352d)
  i = Math.imul(i ^ i >>> 15, 0x846ca68b)
  return ((i ^ i >>> 16) >>> 0) / 4294967296
}

export function createRingIce(ring, uniforms, common) {
  const eye = uniforms.uScEye.value, focal = { value: 0 }
  const geometry = new THREE.BufferGeometry()
  const ice = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uFocal: focal }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uScSun, uScEye;
uniform float uScEven, uFocal;
attribute vec3 grain;
varying vec4 vIce;
varying vec3 vLight;
varying vec2 vAxis;
${common}
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
  vec4 c = scRing(length(position.xz) * ${REQ.toFixed(1)}, 1.0);
  float size = uFocal * grain.x / distance(position, uScEye);
  gl_PointSize = clamp(size, 1.0, 48.0);
  float shade = mix(scShadow(position, 0.0001), 1.0, uScEven);
  vAxis = vec2(cos(grain.y * 83.0), sin(grain.y * 83.0));
  vLight = mix(normalize(mat3(modelViewMatrix) * uScSun), vec3(0.4, 0.3, 0.86), uScEven);
  vIce = vec4((0.25 + c.rgb) * (0.06 + shade) * grain.y, c.a * grain.z * min(size, 1.0));
}`,
    fragmentShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec4 vIce;
varying vec3 vLight;
varying vec2 vAxis;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
  // 방향과 장단축비가 다른 얼음 조각. 부서진 면마다 법선이 조금씩 다르다.
  mat2 turn = mat2(vAxis, vec2(-vAxis.y, vAxis.x));
  vec2 q = p * turn;
  q.y *= 1.35 + 0.27 * vAxis.x;
  vec2 facet = floor(3.0 * q + vAxis + 0.18 * sin(11.0 * q.yx)) / 3.0;
  float r2 = dot(q, q) + 0.12 * sin(dot(facet, vec2(15.3, 23.7))) + 0.17 * abs(q.x + q.y);
  if (r2 > 1.0) discard;
  vec3 n = normalize(vec3(turn * (0.6 * q + 0.4 * facet + 0.18 * sin(17.0 * facet.yx)), sqrt(1.0 - r2)));
  float light = 0.24 + 1.2 * max(0.0, dot(n, vLight));
  gl_FragColor = vec4(vIce.rgb * light, vIce.a * (1.0 - smoothstep(0.72, 1.0, r2)));
  #include <logdepthbuf_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  }))
  ice.renderOrder = 2
  ice.frustumCulled = false
  ring.add(ice)

  return (camera, seconds, height, rate, spin) => {
    ring.worldToLocal(eye.copy(camera.position))
    // 토성 고정 좌표에서 본 경도에 자전각을 더해 관성계에서의 공전각과 비교한다.
    const m = ring.matrixWorld.elements, lon = Math.atan2(-eye.z, eye.x)
    spin ??= Math.atan2(m[8], m[0])
    uniforms.uScDrift.value.set(spin % TAU, THREE.MathUtils.euclideanModulo(seconds, 2400), rate)
    const radius = Math.hypot(eye.x, eye.z) * REQ, y = eye.y * REQ
    const gap = Math.hypot(y, Math.max(0, RING_KM[0] - radius, radius - RING_KM[1]))
    ice.visible = gap < REACH[0] && uniforms.uScRings.value > 0 && rate < REACH[0] * 0.11
    if (!ice.visible) return
    if (!geometry.attributes.position) {
      for (const name of ['position', 'grain']) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(COUNT * REACH.length * 3), 3).setUsage(THREE.DynamicDrawUsage))
    }
    const { position, grain } = geometry.attributes
    focal.value = height * camera.projectionMatrix.elements[5] / 2
    let n = 0
    for (const reach of REACH) {
      if (gap >= reach) break
      const step = 2 * reach / COUNT, start = Math.floor(radius / step) - COUNT / 2
      const still = 1 - THREE.MathUtils.smoothstep(rate, reach * 0.01, reach * 0.11)
      if (!still) break
      for (let i = start; i < start + COUNT; i++) {
        const r = (i + hash(4 * i)) * step
        if (r < RING_KM[0] || r > RING_KM[1]) continue
        const a = iceAngle(r, seconds, hash(4 * i + 1), lon + spin, reach)
        const d = Math.sqrt((radius - r) ** 2 + y * y + radius * r * a * a) / reach
        if (d >= 1 || d < 0.035) continue
        const fade = THREE.MathUtils.smoothstep(d, 0.035, 0.22) * (1 - THREE.MathUtils.smoothstep(d, 0.5, 1))
        const size = hash(4 * i + 2), h = hash(4 * i + 3) - 0.5
        position.setXYZ(n, r * Math.cos(lon + a) / REQ, h * 0.01 / REQ, -r * Math.sin(lon + a) / REQ)
        grain.setXYZ(n++, (0.00065 + 0.0021 * size ** 4) * reach / REQ, 0.95 + h, fade * still)
      }
    }
    geometry.setDrawRange(0, n)
    for (const attr of [position, grain]) {
      attr.clearUpdateRanges()
      if (n) attr.addUpdateRange(0, n * 3)
      attr.needsUpdate = true
    }
  }
}
