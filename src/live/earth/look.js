// 실시간 지구의 겉모습: 땅, 계산한 바람에 실려 흐르는 구름, 태풍의 구름, 바다의 달라진 높이.
// 구름의 무늬는 위성이 찍은 그림이다(public/live/earth_clouds_N.webp). 그림을 옮기지 않고 흘러온 거리를 옮겨 읽으므로 번지지 않는다(목성의 ../clouds.js 와 같은 방법).
import * as THREE from 'three'
import { createBodyGeometry } from '../../geo.js'
import { addPatch } from '../../patch.js'
import { createAtmosphere, createShade, patchMatte } from '../../shading.js'
import { loadImage, STRIP, upload } from '../../upload.js'

const GENS = 3, DAY = 24 // 하루에 한 세대씩 태어나 사흘을 산다
const TX = 1024, TY = 512 // 흘러온 거리의 격자
export const MOST = 12 // 한꺼번에 그리는 태풍과 고기압
const mod = (a, n) => ((a % n) + n) % n
export const ageOf = (k, hours) => mod(hours / DAY - k, GENS) / GENS

const COMMON = /* glsl */`
#define TAU 6.283185307179586
vec2 cells(sampler2D t, vec2 at) { // 32비트 텍스처는 하드웨어 보간이 안 되는 기기가 있어 직접 섞는다
  ivec2 n = textureSize(t, 0); vec2 p = at * vec2(n) - .5; ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i);
  int x = (i.x + 8 * n.x) % n.x, r = (x + 1) % n.x, y = clamp(i.y, 0, n.y - 1), v = clamp(i.y + 1, 0, n.y - 1);
  return mix(mix(texelFetch(t, ivec2(x, y), 0).xy, texelFetch(t, ivec2(r, y), 0).xy, f.x), mix(texelFetch(t, ivec2(x, v), 0).xy, texelFetch(t, ivec2(r, v), 0).xy, f.x), f.y);
}
uniform sampler2D uWind; // 동쪽, 북쪽 m/s
vec2 shift(vec2 at, float hours) { // 그 시간에 가는 거리(uv)
  float lat = (at.y - .5) * TAU / 2.;
  return cells(uWind, at) * hours * 3600. / 6371000. / vec2(TAU * max(.04, cos(lat)), TAU / 2.);
}
`
const TRACE = /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
${COMMON}
uniform sampler2D uTrace; uniform bool uFresh; uniform float uHours; out vec4 o;
void main() {
  vec2 at = gl_FragCoord.xy / vec2(${TX}., ${TY}.), d = shift(at, uHours);
  d = shift(at - .5 * d, uHours);
  o = vec4(-d + (uFresh ? vec2(0.) : cells(uTrace, at - d)), 0., 0.);
}`

export async function createLook(renderer, head, { wet }) {
  const base = import.meta.env.BASE_URL, most = renderer.capabilities.getMaxAnisotropy(), float = renderer.extensions.has('EXT_color_buffer_float')
  const paint = (tex, color) => { tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = most; if (color) tex.colorSpace = THREE.SRGBColorSpace; return tex }
  const loader = new THREE.TextureLoader(), plain = async (name, color) => paint(await loader.loadAsync(base + name), color)
  async function cloudImage(n, tex = new THREE.Texture()) {
    const image = await loadImage(`${base}live/earth_clouds_${n}.webp`, STRIP)
    if (!tex.version) tex.format = THREE.RedFormat, paint(tex)
    await upload(renderer, tex, image)
    return tex
  }
  const [ground, water, bumps, storm, first] = await Promise.all([plain('textures/earth.jpg', true), plain('textures/earth_spec.jpg'), plain('textures/earth_normal.jpg'), loader.loadAsync(`${base}live/earth_storm.webp`), cloudImage(0)])
  storm.anisotropy = most

  // ---- 흘러온 거리 ----
  const { nx, ny } = head.air, sea = head.sea, windData = new Float32Array(2 * nx * ny), windTex = new THREE.DataTexture(windData, nx, ny, THREE.RGFormat, THREE.FloatType)
  const target = () => new THREE.WebGLRenderTarget(TX, TY, { format: THREE.RGBAFormat, type: float ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false })
  const traces = Array.from({ length: GENS }, () => [target(), target()])
  const full = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uTrace: { value: null }, uWind: { value: windTex }, uFresh: { value: false }, uHours: { value: 1 } },
    vertexShader: 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }', fragmentShader: TRACE })), camera = new THREE.Camera()
  full.geometry.setDrawRange(0, 3)
  full.frustumCulled = false
  const pass = new THREE.Scene().add(full)
  function trace(hours, fresh) {
    const was = renderer.getRenderTarget(), u = full.material.uniforms
    traces.forEach((t, k) => {
      u.uTrace.value = t[0].texture; u.uFresh.value = fresh === k; u.uHours.value = hours
      renderer.setRenderTarget(t[1])
      renderer.render(pass, camera)
      t.reverse()
    })
    renderer.setRenderTarget(was)
  }
  function blown(air) { // 바람을 올린다
    for (let k = 0; k < nx * ny; k++) windData[2 * k] = air.u[k], windData[2 * k + 1] = air.v[k]
    windTex.needsUpdate = true
  }

  // ---- 바다의 높이 ----
  const swellData = new Float32Array(2 * sea.nx * sea.ny), swellTex = new THREE.DataTexture(swellData, sea.nx, sea.ny, THREE.RGFormat, THREE.FloatType) // 달라진 두께 × 바다, 바다
  for (let k = 0; k < wet.length; k++) swellData[2 * k + 1] = wet[k]

  // ---- 그리기 ----
  const images = Array(GENS).fill(first), ages = new THREE.Vector3()
  const u = {
    uWind: { value: windTex }, uImage: { value: images }, uTrace: { value: [] }, uAge: { value: ages }, uPart: { value: 0 }, uWater: { value: water }, uStorm: { value: storm }, uSwell: { value: swellTex },
    uRange: { value: new THREE.Vector2((sea.south + 90) / 180, sea.ny * sea.step / 180) }, uSea: { value: 0 }, uDim: { value: 0 },
    uWhere: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, uWhat: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, uMany: { value: 0 },
  }
  const geometry = createBodyGeometry(6356.752 / 6378.137), material = new THREE.MeshStandardMaterial({ map: ground, normalMap: bumps, roughness: 1, metalness: 0 })
  patchMatte(material)
  addPatch(material, 'live-earth', shader => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLiveUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiveUv = uv;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
varying vec2 vLiveUv;
${COMMON}
uniform sampler2D uImage[${GENS}], uTrace[${GENS}], uWater, uStorm, uSwell;
uniform vec3 uAge; uniform vec2 uRange; uniform float uPart, uSea, uDim; uniform int uMany;
uniform vec4 uWhere[${MOST}], uWhat[${MOST}]; // 방향과 크기(라디안) / 1 태풍, -1 고기압 × 반구, 세기(0~1), 돈 시간, 눈이 메워진 정도
float liveHash(vec3 c) { uvec3 v = uvec3(ivec3(c) + 1000) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return float(v.x) / 4294967296.; }
float liveNoise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 e = vec2(0, 1);
  return mix(mix(mix(liveHash(i), liveHash(i + e.yxx), f.x), mix(liveHash(i + e.xyx), liveHash(i + e.yyx), f.x), f.y), mix(mix(liveHash(i + e.xxy), liveHash(i + e.yxy), f.x), mix(liveHash(i + e.xyy), liveHash(i + e.yyy), f.x), f.y), f.z);
}
vec3 facing(vec2 at) { float l = (at.x - .5) * TAU, p = (at.y - .5) * TAU / 2.; return vec3(cos(p) * cos(l), sin(p), -cos(p) * sin(l)); }
vec2 live(sampler2D image, sampler2D trace, vec2 back, float age, float seed) {
  vec2 at = back + cells(trace, back);
  float s = sin(TAU / 2. * age);
  return vec2(texture2D(image, at).r, 1.) * s * s * exp(7. * liveNoise(facing(at) * 7. + seed)); // 세대는 얼룩마다 다른 때에 바뀐다
}
// 태풍의 구름. 안쪽일수록 빨리 도는 것을 두 벌로 번갈아 감아 끝없이 감기지 않게 한다
float stamp(vec2 p, float r, float hours, float side) {
  float a = 0.;
  for (int k = 0; k < 2; k++) {
    float t = fract(hours / 8. + .5 * float(k)), turn = side * (.18 * hours + (t - .5) * 8. * (.42 / (1. + 30. * r * r))), c = cos(turn), s = sin(turn);
    vec2 q = vec2(c * p.x + s * p.y, c * p.y - s * p.x);
    a += (1. - abs(2. * t - 1.)) * texture2D(uStorm, .5 + .5 * vec2(side * q.x, q.y)).r;
  }
  return a;
}
float skyAt(vec2 at) {
  vec2 back = at - shift(at, uPart);
  vec2 sum = ${Array.from({ length: GENS }, (_, k) => `live(uImage[${k}], uTrace[${k}], back, uAge[${k}], ${k * 37}.)`).join(' + ')};
  float c = sum.x / max(sum.y, 1e-6);
  vec3 d = normalize(facing(at));
  for (int k = 0; k < uMany; k++) {
    vec3 s = uWhere[k].xyz; float size = uWhere[k].w, r = 2. * asin(min(1., .5 * distance(d, s))) / size; // acos(dot) 는 중심 가까이에서 어긋나 눈이 사라진다
    if (r > 1.05) continue;
    vec3 east = normalize(vec3(s.z, 0., -s.x)), north = cross(s, east); vec4 w = uWhat[k];
    vec2 p = vec2(dot(d, east), dot(d, north));
    p *= r / max(1e-6, length(p));
    if (w.x * w.x < .5) { c *= 1. - .9 * w.y * (1. - smoothstep(.25, 1., r)); continue; } // 고기압에서는 공기가 내려앉아 맑다
    float body = stamp(p, r, w.z, w.x), edge = .1 * (liveNoise(d * 40.) - .5);
    body *= 1. - (1. - w.w) * .75 * (1. - smoothstep(.012, .045, r)); // 눈. 실제로는 이 반쯤이다
    body = max(body, w.w * .93 * (1. - smoothstep(.05, .09, r))); // 약하면 눈이 메워진다
    c = mix(c, body, w.y * (1. - smoothstep(.55, 1., r + edge)));
  }
  return c;
}`).replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
  float wetness = smoothstep(.3, .6, texture2D(uWater, vLiveUv).r);
  diffuseColor.rgb *= 1. - .45 * uDim * (.6 + .4 * wetness);
  if (uSea > 0.) {
    vec2 sw = cells(uSwell, vec2(vLiveUv.x, (vLiveUv.y - uRange.x) / uRange.y));
    float h = sw.x / max(sw.y, .05) * smoothstep(.0, .3, sw.y), a = clamp(abs(h) / 30., 0., 1.);
    if (vLiveUv.y > uRange.x && vLiveUv.y < uRange.x + uRange.y) diffuseColor.rgb = mix(diffuseColor.rgb, h > 0. ? mix(vec3(.55, .13, .02), vec3(1., .5, .08), a) : mix(vec3(.02, .2, .5), vec3(.3, .8, 1.), a), uSea * wetness * .85 * smoothstep(.03, .6, a));
  }
  float veil = (1. - uSea) * (1. - .7 * uDim);
  if (veil > 0.) {
    float cloud = skyAt(vLiveUv);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.50, .58, .68), vec3(.90, .92, .94), pow(min(1., cloud), 4.)), veil * smoothstep(.04, .9, cloud)); // 얇은 구름은 어둡다
  }`)
  })
  const mesh = new THREE.Mesh(geometry, material), even = { value: 1 }, sun = { value: new THREE.Vector3(1, 0, 0) }
  const glow = createAtmosphere(geometry, { sun, even, air: { value: 1 } }, createShade(even))

  // 큰 화면이면 촘촘한 땅 그림으로 바꾼다
  if (renderer.capabilities.maxTextureSize >= 8192 && !matchMedia('(pointer: coarse)').matches) loadImage(`${base}textures/earth_hi.jpg`, STRIP).then(async image => { const t = paint(new THREE.Texture(), true); await upload(renderer, t, image); material.map = t; ground.dispose() }).catch(e => console.error('촘촘한 땅 그림', e))

  let hours = 0, moved = 0, spare = null, next = null, want = 1, loading = null
  const fetchNext = () => cloudImage(want % head.clouds, spare ?? undefined).then(t => { next = t; spare = null }, e => console.error(`구름 그림 ${want}`, e)) // 못 받으면 앞의 그림을 한 번 더 쓴다
  const look = {
    mesh, glow, blown,
    // 한 걸음(hours 시간)을 흐른 뒤. 바람은 그 걸음의 것
    step(air, span) {
      blown(air)
      moved += span; hours += span
      if (moved < 1) return
      const fresh = hours % DAY === 0 ? mod(hours / DAY, GENS) : -1 // 새로 태어나는 세대. 그때 그 자리는 보이지 않는다
      trace(moved, fresh)
      moved = 0
      if (fresh < 0) return
      if (next) {
        const old = images[fresh]
        images[fresh] = next; next = null; want++
        if (!images.includes(old)) spare = old
      }
      loading = (loading ?? Promise.resolve()).then(() => next || fetchNext())
    },
    reset(air) {
      hours = moved = 0
      blown(air)
      for (const t of traces) for (const r of t) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(r); renderer.setClearColor(0, 0); renderer.clear(); renderer.setRenderTarget(was) }
      renderer.setClearColor(0, 1)
      loading ??= fetchNext()
    },
    swell(h, usual) { for (let k = 0; k < wet.length; k++) swellData[2 * k] = wet[k] * (h[k] - usual[k]); swellTex.needsUpdate = true },
    // part: 마지막 걸음 뒤로 지난 시간
    update({ part, storms, view, dt }) {
      const glide = 1 - Math.exp(-dt / .15)
      u.uTrace.value = traces.map(t => t[0].texture)
      u.uPart.value = moved + part
      ages.set(...images.map((_, k) => ageOf(k, hours + part)))
      const to = (x, y) => x + (y - x) * glide
      u.uSea.value = to(u.uSea.value, view === 'sea' ? 1 : 0); u.uDim.value = to(u.uDim.value, view === 'clouds' ? 0 : 1)
      if (u.uSea.value < .002) u.uSea.value = 0; else if (u.uSea.value > .998) u.uSea.value = 1
      u.uMany.value = Math.min(MOST, storms.length)
      storms.slice(0, MOST).forEach((s, k) => {
        const p = s.lat * Math.PI / 180, l = s.lon * Math.PI / 180, low = s.kind === 'low', grown = Math.min(1, s.hours / 6 + (s.ready ? 1 : .25)) // 만들자마자 조금 보이다 여섯 시간에 걸쳐 자란다
        const size = low ? head.stampKm * (s.km / 300) ** .7 * (.72 + .28 * Math.min(1, s.v / 50)) : 2 * s.km
        u.uWhere.value[k].set(Math.cos(p) * Math.cos(l), Math.sin(p), -Math.cos(p) * Math.sin(l), size / 6371)
        u.uWhat.value[k].set(low ? Math.sign(s.lat) : 0, grown * Math.min(1, low ? Math.max(0, (s.v - 10) / 12) : s.v / 8), s.hours + part, low ? 1 - Math.min(1, Math.max(0, (s.v - 36) / 12)) : 0)
      })
    },
  }
  return look
}
