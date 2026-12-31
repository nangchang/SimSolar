// 지구의 표층 해류. 물에 띄운 점이 부이로 잰 평균 유속을 따라 흘러간 자취를 그린다. 자료는 tools/prepare_currents.py, 형식은 DESIGN.md "해류 자료 규약".
// 점마다 DAYS 일을 흐르고 새 자리에서 다시 난다. 나는 때와 자리와 지나는 길이 날짜만으로 정해져서, 날짜를 건너뛰거나 거꾸로 돌려도 같은 그림이 된다.
import * as THREE from 'three'
import { BODY } from './bodies.js'

export const DAYS = 80, TRAIL = 32 // 점이 흐르는 날수, 꼬리에 담는 날수
const POINTS = DAYS + 1, STEP = .5, SEASONS = 24 // 길은 하루에 한 점씩 적는다. 셈은 반나절씩. 유속은 한 해를 24로 나눠 바꾼다
const NEVER = -(2 ** 31)
const ROW = 16 // 텍스처 한 줄에 담는 점의 수
const LIFT = 1.0015 // 땅에서 띄운 높이(지구 반지름의 배수)
const DAY = 86400000, RAD = Math.PI / 180, KM_DEG = 111.195, LAND = -128
const [FADE_FROM, FADE_TO] = [90, 180] // 실제 1초에 이 날수가 흐르면 옅어지기 시작해 사라진다. 한 프레임에 며칠씩 뛰면 깜박이기만 한다
// 속력(m/s)과 빛깔. 화면의 범례도 이것을 쓴다
export const RAMP = [[0, '#7fa9d8'], [.1, '#8fe0ee'], [.3, '#a4f5a6'], [.6, '#ffe26a'], [1, '#ff7440']]

// 유속 자료. 평균은 0.25°, 계절 성분(1년과 반년 주기의 cos·sin)은 0.5° 격자다. 정수 q 는 sign(q)·(q/127)²·full m/s
export function readField({ nx, ny, full, yearDays }, buffer) {
  const mean = new Int8Array(buffer, 0, 2 * nx * ny), season = new Int8Array(buffer, 2 * nx * ny, 2 * nx * ny), half = nx / 2
  const speed = Float32Array.from({ length: 256 }, (_, i) => { const q = i - 128; return Math.sign(q) * (q / 127) ** 2 * full })
  const steps = new Map()
  // k 번째 철의 한가운데에서 평균과 다른 만큼
  function change(k) {
    let a = steps.get(k)
    if (a) return a
    const y = (k + .5) / SEASONS * 2 * Math.PI, w = [Math.cos(y), Math.sin(y), Math.cos(2 * y), Math.sin(2 * y)]
    a = new Float32Array(half * ny) // 0.5° 칸마다 동쪽, 북쪽
    for (let i = 0, j = 0; i < a.length; i++, j += 4) a[i] = speed[season[j] + 128] * w[0] + speed[season[j + 1] + 128] * w[1] + speed[season[j + 2] + 128] * w[2] + speed[season[j + 3] + 128] * w[3]
    steps.set(k, a)
    return a
  }
  const cell = (lon, lat) => Math.min(ny - 1, Math.max(0, Math.floor((lat + 90) / 180 * ny))) * nx + (Math.floor((lon + 180) / 360 * nx) % nx + nx) % nx
  const sea = (lon, lat) => mean[2 * cell(lon, lat)] !== LAND
  // day: 1970년부터의 날수. 어느 철인가
  const seasonAt = day => Math.floor((day / yearDays - Math.floor(day / yearDays)) * SEASONS)
  // [동쪽, 북쪽] m/s 를 out 에 적는다. 땅인 칸은 빼고 섞어서 물가에서 느려지지 않게 한다
  function velocity(lon, lat, k, out) {
    const x = (lon + 180) / 360 * nx - .5, y = (lat + 90) / 180 * ny - .5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, more = change(k)
    let u = 0, v = 0, total = 0
    for (let c = 0; c < 4; c++) {
      const dx = c & 1, dy = c >> 1, row = Math.min(ny - 1, Math.max(0, j + dy)), col = ((i + dx) % nx + nx) % nx, a = 2 * (row * nx + col)
      if (mean[a] === LAND) continue
      const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy), b = 2 * ((row >> 1) * half + (col >> 1))
      u += w * (speed[mean[a] + 128] + more[b])
      v += w * (speed[mean[a + 1] + 128] + more[b + 1])
      total += w
    }
    out[0] = total ? u / total : 0
    out[1] = total ? v / total : 0
    return out
  }
  return { sea, seasonAt, velocity }
}

// 정수 둘에서 0~1 의 고른 수
function random(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15 | 0, 0xc2b2ae35)
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d)
  h = Math.imul(h ^ h >>> 12, 0x297a2d39)
  return ((h ^ h >>> 15) >>> 0) / 2 ** 32
}
// k 번째 점이 day 일에 몇 번째 삶을 사는가. 번호 순서로 나므로 새로 나는 점은 늘 이웃해 있다
export const lifeOf = (k, count, day) => Math.floor(day / DAYS - k / count)
// 그 삶의 길을 out[at] 부터 하루에 한 점씩 (경도, 위도, 속력 m/s) 적는다. 바다에서 나지 못했으면 false. 땅이나 자료가 없는 곳에 닿으면 거기서 멈춘다
const v1 = [0, 0], v2 = [0, 0]
export function drift(field, k, life, count, out, at = 0) {
  let lon, lat, tries = 0
  do {
    lon = 360 * random(3 * k + 1, 31 * life + tries) - 180
    lat = Math.asin(2 * random(3 * k + 2, 31 * life + tries) - 1) / RAD
  } while (!field.sea(lon, lat) && ++tries < 12)
  if (tries === 12) return false
  const born = (life + k / count) * DAYS, days = STEP * 86.4 / KM_DEG // days: 1m/s 로 한 걸음에 가는 위도
  let stuck = false
  for (let p = 0; p < POINTS; p++) {
    const s = field.seasonAt(born + p)
    field.velocity(lon, lat, s, v1)
    out[at++] = lon
    out[at++] = lat
    out[at++] = Math.hypot(v1[0], v1[1])
    for (let n = 0; n < 1 / STEP && !stuck; n++) {
      if (n) field.velocity(lon, lat, s, v1)
      const cos = Math.max(.05, Math.cos(lat * RAD))
      field.velocity(lon + v1[0] * days / 2 / cos, lat + v1[1] * days / 2, s, v2)
      const x = lon + v2[0] * days / cos, y = lat + v2[1] * days
      if (field.sea(x, y)) lon = x, lat = y; else stuck = true
    }
  }
  return true
}

const VERTEX = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform highp sampler2D uPath; // 점마다 POINTS 화소: 자리(천체 고정 좌표), 속력. 아직 구하지 못한 점은 속력이 음수다
uniform float uDay, uCount, uWidth;
uniform vec2 uView; // 화면의 크기(px)
uniform vec3 uColor[${RAMP.length}];
varying vec4 vColor;
varying float vSide;
vec4 path(float day) {
  float d = clamp(day, 0., ${DAYS}. - .001), j = floor(d);
  ivec2 i = ivec2((gl_InstanceID % ${ROW}) * ${POINTS} + int(j), gl_InstanceID / ${ROW});
  return mix(texelFetch(uPath, i, 0), texelFetch(uPath, i + ivec2(1, 0), 0), d - j);
}
void main() {
  float age = mod(uDay - float(gl_InstanceID) / uCount * ${DAYS}., ${DAYS}.), back = position.x, day = max(0., age - back * ${TRAIL}.);
  vec4 p = path(day), a = path(day - .6), b = path(day + .6);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.xyz, 1.);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(a.xyz, 1.), cb = projectionMatrix * modelViewMatrix * vec4(b.xyz, 1.);
  vec2 along = (cb.xy / cb.w - ca.xy / ca.w) * uView;
  along = dot(along, along) > 1e-12 ? normalize(along) : vec2(1., 0.);
  gl_Position.xy += position.y * uWidth * (1. - .7 * back) * vec2(-along.y, along.x) / uView * gl_Position.w;
  vec3 c = uColor[0];
  ${RAMP.slice(1).map(([v], i) => `c = mix(c, uColor[${i + 1}], smoothstep(${RAMP[i][0].toFixed(2)}, ${v.toFixed(2)}, p.w));`).join('\n  ')}
  float near = smoothstep(0., 4., age) * (1. - smoothstep(${DAYS - 12}., ${DAYS}., age));
  vColor = vec4(c, near * pow(1. - back, 1.4) * mix(.5, 1., smoothstep(0., .3, p.w)));
  vSide = position.y;
  if (path(0.).w < 0.) gl_Position = vec4(2., 2., 2., 1.); // 화면 밖
  #include <logdepthbuf_vertex>
}`
const FRAGMENT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uOpacity;
varying vec4 vColor;
varying float vSide;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(vColor.rgb, vColor.a * uOpacity * (1. - smoothstep(.45, 1., abs(vSide))));
  #include <colorspace_fragment>
}`

// update(ms, rate, on, px): on 이 처음 참일 때 자료를 받는다. 돌려주는 것은 흐름이 보이지 않는 까닭: 'late' 받는 중, 'failed' 못 받음, 'fast' 너무 빠름, '' 보임
export function createCurrents({ parent, count = 14000, baseUrl = `${import.meta.env.BASE_URL}currents/` }) {
  const rows = Math.ceil(count / ROW), data = new Float32Array(4 * ROW * POINTS * rows), lives = new Int32Array(count).fill(NEVER)
  const tex = new THREE.DataTexture(data, ROW * POINTS, rows, THREE.RGBAFormat, THREE.FloatType)
  const u = { uPath: { value: tex }, uDay: { value: 0 }, uCount: { value: count }, uWidth: { value: 1 }, uView: { value: new THREE.Vector2(1, 1) }, uOpacity: { value: 1 }, uColor: { value: RAMP.map(([, c]) => new THREE.Color(c)) } }
  const geometry = new THREE.InstancedBufferGeometry(), cuts = 12, strip = [], index = []
  for (let i = 0; i <= cuts; i++) {
    strip.push(i / cuts, 1, 0, i / cuts, -1, 0)
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1)
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3))
  geometry.setIndex(index)
  geometry.instanceCount = count
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
  mesh.frustumCulled = mesh.visible = false
  mesh.renderOrder = 2
  parent.add(mesh)

  const ratio = BODY.earth.radiusKm[1] / BODY.earth.radiusKm[0], line = new Float32Array(3 * POINTS)
  let field = null, failed = false, asked = false, first = true, filling = false, filledAt = 0 // first: 텍스처를 아직 올린 적이 없다, filling: 구하지 못한 길이 남았다
  async function load() {
    const get = async name => { const r = await fetch(baseUrl + name); if (!r.ok) throw new Error(`${r.url} (${r.status})`); return r }
    const [head, body] = await Promise.all([get('earth.json').then(r => r.json()), get('earth.bin').then(r => r.arrayBuffer())])
    field = readField(head, body)
  }
  function place(k, life) { // k 번째 점의 길을 텍스처에 적는다
    const at = 4 * POINTS * k
    if (!drift(field, k, life, count, line)) data[at + 3] = -1
    else for (let p = 0; p < POINTS; p++) { // geo.js 의 createBodyGeometry 와 같은 타원체. 위도는 행성표면위도다
      const l = line[3 * p] * RAD, b = line[3 * p + 1] * RAD, c = Math.cos(b), s = Math.sin(b), r = LIFT / Math.hypot(c, ratio * s), a = at + 4 * p
      data[a] = c * r * Math.cos(l)
      data[a + 1] = ratio * ratio * s * r
      data[a + 2] = -c * r * Math.sin(l)
      data[a + 3] = line[3 * p + 2]
    }
    lives[k] = life
    return [at, 4 * POINTS]
  }
  function refill(day) { // 새로 난 점의 길을 구한다. 날짜를 건너뛰면 모두 새로 나므로, 화면이 멈칫하지 않게 나눠 구하고 그동안은 감춘다
    const now = performance.now(), until = now + Math.min(60, Math.max(8, (now - filledAt) / 3)), dirty = [] // 프레임이 느린 기기에서는 그만큼 많이 구한다
    filledAt = now
    filling = false
    for (let k = 0; k < count; k++) {
      const life = lifeOf(k, count, day)
      if (lives[k] === life) continue
      if (performance.now() < until) dirty.push(place(k, life))
      else {
        filling = true
        const at = 4 * POINTS * k
        if (data[at + 3] < 0) continue
        data[at + 3] = -1
        lives[k] = NEVER
        dirty.push([at, 4])
      }
    }
    if (!dirty.length) return
    if (dirty.length < count / 4 && !first) for (const [start, n] of dirty) tex.addUpdateRange(start, n)
    else tex.clearUpdateRanges()
    tex.needsUpdate = true
    first = false
  }
  return {
    get ready() { return !!field && !first && !filling },
    get filling() { return filling },
    update(ms, rate, on, { width, height, ratio: px }) {
      if (on && !asked) {
        asked = true
        load().catch(e => { failed = true; console.error('해류 자료', e) })
      }
      const speed = Math.abs(rate) / 86400, seen = 1 - THREE.MathUtils.smoothstep(speed, FADE_FROM, FADE_TO)
      mesh.visible = on && !!field && seen > 0
      if (!mesh.visible) filling = false
      if (mesh.visible) {
        const day = ms / DAY
        refill(day)
        u.uDay.value = (day % DAYS + DAYS) % DAYS
        u.uView.value.set(width * px, height * px)
        u.uWidth.value = 2.6 * px // 폭의 절반의 두 배: 클립 좌표는 화면을 2로 잰다
        u.uOpacity.value = seen
      }
      return !on || mesh.visible ? '' : failed ? 'failed' : !field ? 'late' : 'fast'
    },
  }
}
