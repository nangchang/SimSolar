// 흐름이 나른 자리(fluid.js 의 traces)로 구름 그림을 읽어 목성에 입힌다.
// 그림은 public/flow/jupiter 의 프레임이다. 하루에 한 세대씩 태어나 사흘을 살고, 세대마다 하루 뒤의 프레임을 쓴다. 평균류가 같아 세대가 바뀌어도 큰 구름은 이어진다.
import * as THREE from 'three'
import { createBodyGeometry } from '../geo.js'
import { addPatch } from '../patch.js'
import { patchMatte } from '../shading.js'
import { STRIP, loadImage, upload } from '../upload.js'
import { GENS } from './fluid.js'

const DAY = 24, FRAMES = 96, FRAME_HOURS = 6
const mod = (a, n) => ((a % n) + n) % n
// 태어난 지 hours 가 지난 때 k 번째 자리의 나이(0~1). 0과 1에서는 보이지 않아 그때 그림을 바꾼다
export const ageOf = (k, hours) => mod(hours / DAY - k, GENS) / GENS
// 이 시각에 태어나는 세대. 없으면 null
export const birthAt = hours => hours % DAY ? null : { slot: mod(hours / DAY, GENS), frame: mod(hours / FRAME_HOURS, FRAMES) }

export async function createClouds(renderer, fluid, head) {
  const load = async (frame, tex = new THREE.Texture()) => {
    const image = await loadImage(`${import.meta.env.BASE_URL}flow/jupiter/frame_${String(frame).padStart(3, '0')}.webp`, STRIP)
    if (!tex.version) tex.colorSpace = THREE.SRGBColorSpace, tex.wrapS = THREE.RepeatWrapping, tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
    await upload(renderer, tex, image)
    return tex
  }
  const first = await load(0), images = Array(GENS).fill(first)
  let next = null, spare = null // 다음 세대의 그림(다 받은 것), 다시 쓸 텍스처
  const fetchNext = frame => load(frame, spare ?? undefined).then(t => { next = t; spare = null }, e => console.error(`구름 그림 ${frame}`, e)) // 못 받으면 그 자리의 앞 그림을 한 번 더 쓴다
  let loading = fetchNext(birthAt(DAY).frame)

  const u = { uCells: { value: new THREE.Vector2(head.nx, head.ny) }, uImage: { value: images }, uTrace: { value: [] }, uAge: { value: new THREE.Vector3() }, uVel: { value: fluid.vel.texture }, uState: { value: null }, uPart: { value: 0 } }
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 })
  patchMatte(material)
  addPatch(material, 'live', shader => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLiveUv; varying vec3 vLivePos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiveUv = uv; vLivePos = position;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying vec2 vLiveUv; varying vec3 vLivePos;
uniform sampler2D uImage[${GENS}], uTrace[${GENS}], uVel, uState;
uniform vec2 uCells; uniform vec3 uAge; uniform float uPart;
vec2 cell(sampler2D t, vec2 p) { // 32비트 텍스처는 하드웨어 보간이 안 되는 기기가 있다
  ivec2 n = ivec2(uCells), i = ivec2(floor(p)); vec2 f = p - vec2(i);
  int x = (i.x + 4 * n.x) % n.x, r = (x + 1) % n.x, y = clamp(i.y, 0, n.y - 1), v = clamp(i.y + 1, 0, n.y - 1);
  return mix(mix(texelFetch(t, ivec2(x, y), 0).xy, texelFetch(t, ivec2(r, y), 0).xy, f.x), mix(texelFetch(t, ivec2(x, v), 0).xy, texelFetch(t, ivec2(r, v), 0).xy, f.x), f.y);
}
float liveHash(vec3 c) { uvec3 v = uvec3(ivec3(c) + 1000) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return float(v.x) / 4294967296.0; }
float liveNoise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0, 1);
  return mix(mix(mix(liveHash(i), liveHash(i + e.yxx), f.x), mix(liveHash(i + e.xyx), liveHash(i + e.yyx), f.x), f.y), mix(mix(liveHash(i + e.xxy), liveHash(i + e.yxy), f.x), mix(liveHash(i + e.xyy), liveHash(i + e.yyy), f.x), f.y), f.z);
}
vec4 live(sampler2D image, sampler2D trace, vec2 p, vec2 back, float age, float seed) {
  vec2 at = (back + cell(trace, back) + .5) / uCells;
  float lon = at.x * 2. * PI, c = cos((at.y - .5) * PI), s = sin(PI * age);
  // 세대는 얼룩마다 다른 때에 바뀐다. 얼룩도 구름과 함께 흐른다
  return vec4(texture2D(image, at).rgb, 1.) * s * s * exp(5. * liveNoise(vec3(c * cos(lon), c * sin(lon), at.y * PI) * 9. + seed));
}`).replace('#include <map_fragment>', /* glsl */`
  // 걸음 사이에서는 지금의 속도로 uPart 걸음만큼 더 흘려 매끄럽게 잇는다
  vec2 p = vLiveUv * uCells - .5, back = p - uPart * texture2D(uVel, vLiveUv).xy;
  vec4 sum = ${Array.from({ length: GENS }, (_, k) => `live(uImage[${k}], uTrace[${k}], p, back, uAge[${k}], ${k * 37}.)`).join(' + ')};
  diffuseColor.rgb = sum.rgb / max(sum.a, 1e-6);
  float white = smoothstep(.05, .7, cell(uState, back).y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .86, .78) * (.35 + 1.15 * diffuseColor.g), .7 * white);`)
  })
  const mesh = new THREE.Mesh(createBodyGeometry(head.radiiKm[1] / head.radiiKm[0]), material)

  let hours = 0
  return {
    mesh, get loading() { return loading },
    step() {
      const born = birthAt(hours)
      if (born && next && hours) { // 처음 세대는 이미 0번 그림을 쓰고 있다
        const old = images[born.slot]
        images[born.slot] = next
        next = null
        if (!images.includes(old)) spare = old
      }
      if (born) loading = loading.then(() => next || fetchNext(birthAt(hours + DAY - hours % DAY).frame))
      fluid.step(born ? [born.slot] : [])
      hours += head.dtHours
    },
    // part: 마지막 걸음에서 다음 걸음까지 온 몫(0~1)
    update(part) {
      u.uTrace.value = fluid.traces.map(t => t[0].texture)
      u.uState.value = fluid.state[0].texture
      u.uPart.value = part
      u.uAge.value.set(...images.map((_, k) => ageOf(k, hours + part * head.dtHours)))
    },
  }
}
