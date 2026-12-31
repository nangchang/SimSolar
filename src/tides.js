// 지구의 조석(수위)과 조류. 분조마다의 진폭과 지각에 그 때의 달과 태양의 위상을 곱해 더한다. 때만의 함수라서 시간을 건너뛰어도 된다.
// 자료는 tools/prepare_tides.py, 형식은 DESIGN.md "조석 자료 규약".
import * as THREE from 'three'
import { BODY } from './bodies.js'

const RAD = Math.PI / 180, DAY = 86400000, J2000 = Date.UTC(2000, 0, 1, 12)
const [FADE_FROM, FADE_TO] = [12, 24] // 실제 1초에 이 시간(h)이 흐르면 옅어지기 시작해 사라진다. 한 프레임에 밀물이 썰물로 뛰면 깜박이기만 한다
// 수위(m)와 빛깔. 범례와 셰이더의 자리는 sign(h)·(|h|/3)^0.75 로 고르게 편 것이다. 큰바다의 0.3m 와 물가의 몇 m 를 함께 보인다
export const LEVELS = [[-3, '#2b4fe0'], [-.5, '#4fb0f5'], [0, '#0b2233'], [.5, '#f5a94f'], [3, '#e8321f']]
export const levelAt = h => (Math.sign(h) * Math.min(1, Math.abs(h) / 3) ** .75 + 1) / 2
// 조류의 속력(m/s)과 빛깔
export const PACE = [[0, '#9fb6c9'], [.1, '#d9f6ff'], [.4, '#fff3a8'], [1, '#ffffff']]

// 분조의 위상: n·360°·(UTC 하루의 몫) + a·s + b·h + c·p + 더함. s, h, p, N 은 달과 태양의 평균 황경, 달의 근지점, 달의 승교점(Meeus)
const WAVES = { M2: [2, -2, 2, 0, 0], S2: [2, 0, 0, 0, 0], N2: [2, -3, 2, 1, 0], K2: [2, 0, 2, 0, 0], K1: [1, 0, 1, 0, 90], O1: [1, -2, 1, 0, 270], P1: [1, 0, -1, 0, 270], Q1: [1, -3, 1, 1, 270] }
// 달 궤도가 18.6년에 한 번 기울기를 바꾸는 몫: [크기, 위상(도)]. Schureman 의 식
const NODAL = {
  M2: n => [1 - .0373 * Math.cos(n), -2.14 * Math.sin(n)],
  K1: n => [1.006 + .115 * Math.cos(n) - .0088 * Math.cos(2 * n), -8.86 * Math.sin(n) + .68 * Math.sin(2 * n)],
  O1: n => [1.0089 + .1871 * Math.cos(n) - .0147 * Math.cos(2 * n), 10.8 * Math.sin(n) - 1.34 * Math.sin(2 * n)],
  K2: n => [1.0241 + .2863 * Math.cos(n) + .0083 * Math.cos(2 * n), -17.74 * Math.sin(n) + .68 * Math.sin(2 * n)],
}
NODAL.N2 = NODAL.M2
NODAL.Q1 = NODAL.O1
const turn = x => (x % 360 + 360) % 360

// 그 때의 분조의 크기와 위상을 복소수 [실수, 허수]로. 수위 = Σ 진폭의 실수부·실수 + 허수부·허수
export function wave(name, ms) {
  const d = (ms - J2000) / DAY, [n, a, b, c, add] = WAVES[name], node = (125.04452 - .05295377 * d) * RAD
  const s = 218.3164477 + 13.17639648 * d, h = 280.46646 + .98564736 * d, p = 83.3532465 + .11140353 * d
  const [f, u] = NODAL[name]?.(node) ?? [1, 0], v = turn(n * 360 * (((ms / DAY) % 1 + 1) % 1) + turn(a * s) + turn(b * h) + c * p + add + u) * RAD
  return [f * Math.cos(v), f * Math.sin(v)]
}
// 담긴 분조마다의 몫. 담지 않은 분조(infer)는 주기가 가까운 분조에 비와 지각의 차이를 곱해 얹는다
export function weights({ constituents, infer }, ms) {
  const out = constituents.map(k => wave(k, ms))
  for (const [k, [from, size, lag]] of Object.entries(infer)) {
    const [re, im] = wave(k, ms), c = size * Math.cos(lag * RAD), s = size * Math.sin(lag * RAD), w = out[constituents.indexOf(from)]
    // Re(conj(r·z)·e) = Re(conj(z)·conj(r)·e)
    w[0] += c * re + s * im
    w[1] += c * im - s * re
  }
  return out
}
// 달과 태양이 당기는 줄이 얼마나 나란한가: 1 이면 삭망(사리), -1 이면 상현·하현(조금)
export const alignment = ms => { const d = (ms - J2000) / DAY; return Math.cos(2 * RAD * turn(297.8501921 + 12.19074912 * d)) }

// 자료를 푼다. level: 분조마다 [실수, 허수], flow: 분조마다 [동쪽 실수, 동쪽 허수, 북쪽 실수, 북쪽 허수]. 격자의 땅은 NaN
export function readTides(head, buffer) {
  const { nx, ny, cells, constituents, full } = head, size = nx * ny, bits = new Uint8Array(buffer, 0, size / 8), sea = Uint8Array.from({ length: size }, (_, i) => bits[i >> 3] >> (i & 7) & 1)
  const spots = new Uint32Array(cells)
  for (let i = 0, n = 0; i < size; i++) if (sea[i]) spots[n++] = i
  let from = size / 8
  const field = top => {
    const table = Float32Array.from({ length: 256 }, (_, i) => { const q = i - 128; return Math.sign(q) * (q / 127) ** 2 * top })
    return [0, 1].map(() => {
      const q = new Int8Array(buffer, from, cells), out = new Float32Array(size).fill(NaN)
      from += cells
      for (let n = 0; n < cells; n++) out[spots[n]] = table[q[n] + 128]
      return out
    })
  }
  const level = [], flow = []
  constituents.forEach((_, k) => { level.push(field(full[k][0])); flow.push([...field(full[k][1]), ...field(full[k][2])]) })
  const cell = (lon, lat) => Math.min(ny - 1, Math.max(0, Math.floor((lat + 90) / 180 * ny))) * nx + (Math.floor((lon + 180) / 360 * nx) % nx + nx) % nx
  // 그 칸의 수위(m)와 조류(동쪽, 북쪽 m/s). 땅이면 null
  function at(lon, lat, ms) {
    const i = cell(lon, lat), out = [0, 0, 0]
    if (!sea[i]) return null
    weights(head, ms).forEach(([re, im], k) => {
      out[0] += level[k][0][i] * re + level[k][1][i] * im
      for (const v of [0, 1]) out[1 + v] += flow[k][2 * v][i] * re + flow[k][2 * v + 1][i] * im
    })
    return out
  }
  return { sea, spots, level, flow, at }
}

// 땅의 칸을 이웃한 바다의 평균으로 몇 칸 메운다. 물가에서 0 과 섞이지 않게 하고, 물과 땅은 반사 지도로 가른다
export function spread(fields, sea, nx, ny, times = 2) {
  let known = Uint8Array.from(sea)
  for (let t = 0; t < times; t++) {
    const next = Uint8Array.from(known)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * nx + i
      if (known[a]) continue
      const near = [j * nx + (i + 1) % nx, j * nx + (i + nx - 1) % nx, ...j ? [a - nx] : [], ...j < ny - 1 ? [a + nx] : []].filter(b => known[b])
      if (!near.length) continue
      for (const f of fields) f[a] = near.reduce((x, b) => x + f[b], 0) / near.length
      next[a] = 1
    }
    known = next
  }
  for (const f of fields) for (let a = 0; a < f.length; a++) if (!known[a]) f[a] = 0
  return known
}

// 화살을 놓을 칸. 성긴 것부터 늘어놓아서 앞의 몇 개만 그리면 고르게 성기다. levels[k]: 간격이 2^k 칸보다 촘촘하지 않은 화살의 수
export function lattice({ sea, spots }, nx, ny, top = 4) {
  const groups = Array.from({ length: top + 1 }, () => [])
  for (const a of spots) {
    const j = Math.floor(a / nx), i = a % nx, thin = Math.max(1, 2 ** Math.round(-Math.log2(Math.max(.02, Math.cos(((j + .5) / ny - .5) * Math.PI)))))
    let k = top
    while (k && (j % 2 ** k || i % (thin * 2 ** k))) k--
    if (k || !(i % thin)) groups[k].push(a)
  }
  const order = [], levels = []
  for (let k = top; k >= 0; k--) order.push(...groups[k]), levels[k] = order.length
  return { order: Uint32Array.from(order), levels }
}

const LEVEL_VERTEX = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vAt;
void main() {
  vAt = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  #include <logdepthbuf_vertex>
}`
const ramp = (list, at) => list.slice(1).map(([v], i) => `c = mix(c, uColor[${i + 1}], clamp((x - ${at(list[i][0]).toFixed(4)}) / ${(at(v) - at(list[i][0])).toFixed(4)}, 0., 1.));`).join('\n  ')
const LEVEL_FRAGMENT = n => /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
precision highp sampler2DArray;
uniform sampler2DArray uLevel;
uniform sampler2D uWater;
uniform vec2 uWave[${n}];
uniform vec3 uColor[${LEVELS.length}];
uniform float uOpacity;
varying vec2 vAt;
void main() {
  #include <logdepthbuf_fragment>
  float h = 0., known = texture(uLevel, vec3(vAt, ${n >> 1}.)).b;
  ${Array.from({ length: n }, (_, k) => `h += dot(texture(uLevel, vec3(vAt, ${k >> 1}.)).${k & 1 ? 'ba' : 'rg'}, uWave[${k}]);`).join('\n  ')}
  float x = .5 + .5 * sign(h) * pow(min(1., abs(h) / 3.), .75);
  vec3 c = uColor[0];
  ${ramp(LEVELS, levelAt)}
  gl_FragColor = vec4(c, uOpacity * smoothstep(.4, .6, known) * smoothstep(.3, .6, texture2D(uWater, vAt).r));
  #include <colorspace_fragment>
}`
const FLOW_VERTEX = n => /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
precision highp sampler2DArray;
uniform sampler2DArray uFlow;
uniform vec2 uWave[${n}], uView;
uniform vec3 uColor[${PACE.length}];
uniform float uSpan, uFine, uRatio, uLift, uWidth;
uniform float uEnds[5]; // 촘촘한 것부터의 화살의 수
in uint cell;
varying vec4 vColor;
varying vec2 vShape;
void main() {
  ivec2 size = textureSize(uFlow, 0).xy, i = ivec2(int(cell) % size.x, int(cell) / size.x);
  vec2 v = vec2(0.);
  ${Array.from({ length: n }, (_, k) => `{ vec4 t = texelFetch(uFlow, ivec3(i, ${k}), 0); v += vec2(dot(t.xy, uWave[${k}]), dot(t.zw, uWave[${k}])); }`).join('\n  ')}
  float x = length(v), l = ((float(i.x) + .5) / float(size.x) - .5) * PI2, b = ((float(i.y) + .5) / float(size.y) - .5) * PI, r = uLift / length(vec2(cos(b), uRatio * sin(b)));
  vec3 p = vec3(cos(b) * r * cos(l), uRatio * uRatio * sin(b) * r, -cos(b) * r * sin(l));
  vec2 way = x > 1e-5 ? v / x : vec2(1., 0.);
  vec3 along = way.x * vec3(-sin(l), 0., -cos(l)) + way.y * vec3(-sin(b) * cos(l), cos(b), sin(b) * sin(l));
  // 화살의 길이는 속력의 제곱근을 따라 간격의 1.4배까지
  float reach = uSpan * 1.4 * min(1., sqrt(x / .8));
  vec4 tail = projectionMatrix * modelViewMatrix * vec4(p - along * reach * .5, 1.), head = projectionMatrix * modelViewMatrix * vec4(p + along * reach * .5, 1.);
  vec2 line = (head.xy / head.w - tail.xy / tail.w) * uView;
  float px = length(line);
  line = px > 1e-6 ? line / px : vec2(1., 0.);
  gl_Position = position.x > 0. ? head : tail;
  gl_Position.xy += position.y * uWidth * vec2(-line.y, line.x) / uView * gl_Position.w;
  vec3 c = uColor[0];
  ${ramp(PACE, v => v)}
  float level = 4.;
  for (int k = 3; k >= 0; k--) if (float(gl_InstanceID) >= uEnds[k + 1]) level = float(k);
  vColor = vec4(c, clamp(1. + level - uFine, 0., 1.) * smoothstep(.015, .06, x) * smoothstep(4., 9., px) * mix(.55, 1., smoothstep(0., .4, x)));
  vShape = vec2(position.x * .5 + .5, position.y);
  #include <logdepthbuf_vertex>
}`
const FLOW_FRAGMENT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uOpacity;
varying vec4 vColor;
varying vec2 vShape;
void main() {
  #include <logdepthbuf_fragment>
  // 꼬리에서 가늘고 촉에서 넓은 화살
  float half_ = vShape.x < .62 ? mix(.12, .3, vShape.x / .62) : mix(1., 0., (vShape.x - .62) / .38), soft = fwidth(vShape.y) * .8;
  gl_FragColor = vec4(vColor.rgb, vColor.a * uOpacity * (1. - smoothstep(half_ - soft, half_ + soft, abs(vShape.y))) * mix(.35, 1., vShape.x));
  if (gl_FragColor.a < .01) discard;
  #include <colorspace_fragment>
}`

// update(ms, rate, on, {width, height, ratio, far}): far 는 카메라에서 지구 중심까지의 거리(반지름의 배수). 돌려주는 것은 createCurrents 와 같다. water: { value: 물이 밝은 지도 }
export function createTides({ parent, geometry, water, most = 40000, baseUrl = `${import.meta.env.BASE_URL}tides/` }) {
  const colors = list => ({ value: list.map(([, c]) => new THREE.Color(c)) }), uWave = { value: [] }, uOpacity = { value: 1 }
  const group = new THREE.Group()
  group.visible = false
  parent.add(group)
  let head = null, data = null, failed = false, asked = false, arrows = null, u = null, levels
  const layers = (nx, ny, list) => { // 네 칸씩 한 장. 반정밀도라야 휴대기기에서도 이웃한 칸을 섞어 읽는다
    const n = Math.ceil(list.length / 4), size = nx * ny, out = new Uint16Array(4 * size * n)
    list.forEach((f, k) => { for (let a = 0, at = 4 * size * (k >> 2) + (k & 3); a < size; a++, at += 4) out[at] = THREE.DataUtils.toHalfFloat(f[a]) })
    const t = new THREE.DataArrayTexture(out, nx, ny, n)
    t.type = THREE.HalfFloatType
    t.format = THREE.RGBAFormat
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.wrapS = THREE.RepeatWrapping
    t.needsUpdate = true
    return t
  }
  async function load() {
    const get = async name => { const r = await fetch(baseUrl + name); if (!r.ok) throw new Error(`${r.url} (${r.status})`); return r }
    const [h, body] = await Promise.all([get('earth.json').then(r => r.json()), get('earth.bin').then(r => r.arrayBuffer())])
    const { nx, ny, constituents: { length: n } } = h, d = readTides(h, body), net = lattice(d, nx, ny)
    levels = net.levels
    const level = d.level.flat().map(f => f.slice()), known = spread(level, d.sea, nx, ny), flow = d.flow.flat().map(f => f.map(x => x || 0))
    const colour = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { uLevel: { value: layers(nx, ny, [...level, Float32Array.from(known)]) }, uWater: water, uWave, uColor: colors(LEVELS), uOpacity },
      vertexShader: LEVEL_VERTEX, fragmentShader: LEVEL_FRAGMENT(n), transparent: true, depthWrite: false, toneMapped: false,
    }))
    colour.scale.setScalar(1.0008)
    const g = new THREE.InstancedBufferGeometry(), cell = new THREE.InstancedBufferAttribute(net.order, 1)
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 1, 0, -1, -1, 0, 1, 1, 0, 1, -1, 0], 3))
    g.setIndex([0, 1, 2, 2, 1, 3])
    cell.gpuType = THREE.IntType
    g.setAttribute('cell', cell)
    u = { uFlow: { value: layers(nx, ny, flow) }, uWave, uOpacity, uColor: colors(PACE), uView: { value: new THREE.Vector2(1, 1) }, uSpan: { value: 1 }, uFine: { value: 0 }, uWidth: { value: 1 },
      uRatio: { value: BODY.earth.radiusKm[1] / BODY.earth.radiusKm[0] }, uLift: { value: 1.0015 }, uEnds: { value: levels } }
    arrows = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: FLOW_VERTEX(n), fragmentShader: FLOW_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
    arrows.frustumCulled = false
    colour.renderOrder = 2
    arrows.renderOrder = 3
    group.add(colour, arrows)
    head = h
    data = d
  }
  return {
    get ready() { return !!data },
    at: (lon, lat, ms) => data?.at(lon, lat, ms) ?? null,
    update(ms, rate, on, { width, height, ratio: px, far, half }) { // half: 화면 절반의 시야각의 탄젠트
      if (on && !asked) {
        asked = true
        load().catch(e => { failed = true; console.error('조석 자료', e) })
      }
      const seen = 1 - THREE.MathUtils.smoothstep(Math.abs(rate) / 3600, FADE_FROM, FADE_TO)
      group.visible = on && !!data && seen > 0
      if (group.visible) {
        uWave.value = weights(head, ms).map(w => new THREE.Vector2(...w))
        uOpacity.value = seen
        // 화살 사이가 화면에서 30px 안팎이 되게 간격을 고른다
        const pixel = Math.max(.02, far - 1) * half * 2 / height, cell = 2 * Math.PI / head.nx, fine = Math.log2(Math.max(1, 30 * pixel / cell)), k = Math.min(4, Math.floor(fine))
        u.uFine.value = Math.min(4, fine)
        u.uSpan.value = cell * 2 ** Math.min(4, fine)
        arrows.geometry.instanceCount = Math.min(most, levels[k])
        u.uView.value.set(width * px, height * px)
        u.uWidth.value = 9 * px
      }
      return !on || group.visible ? '' : failed ? 'failed' : !data ? 'late' : 'fast'
    },
  }
}
