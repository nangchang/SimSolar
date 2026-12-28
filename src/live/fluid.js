// 목성과 토성의 구름층을 실시간으로 푼다. tools/flow/dynamics.py 의 계산(1.5층 준지균 와도)을 그대로 셰이더로 옮긴 것이고, 상수와 출발 상태는 tools/flow/live.py 가 만든다.
// 격자는 남쪽 행부터, 가운데가 경도 0°. 와도의 단위는 1e-5/s, 속도는 한 걸음에 가는 칸 수다.
import * as THREE from 'three'

export const GENS = 3 // 구름 그림의 세대 수
const MAX_PATCHES = 512
const RAD = Math.PI / 180

const HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
const float PI = 3.141592653589793;
uniform ivec2 uN; // 격자
uniform vec2 uRadii; // 적도와 극 반지름(km)
uniform sampler2D uRows; // 0열: 평균류, 배경 와도, 속도 계수, 극의 감쇠 / 1열: 삼중대각의 아래, 위, F, 1/r²
vec4 row(int j, int k) { return texelFetch(uRows, ivec2(k, j), 0); }
// 멈춰 있는 배경: 토성 육각형의 유선함수, 그리고 배경 와도. 육각형이 없으면 배경 와도는 위도만의 함수다
#ifdef HEXAGON
uniform sampler2D uStill;
float still(ivec2 i) { return texelFetch(uStill, i, 0).x; }
float backdrop(vec2 p) {
  float y = clamp(p.y, 0., float(uN.y) - 1.001); ivec2 i = ivec2(floor(vec2(p.x, y))); vec2 f = vec2(p.x, y) - vec2(i);
  int a = (i.x + 2 * uN.x) % uN.x, b = (a + 1) % uN.x;
  return mix(mix(texelFetch(uStill, ivec2(a, i.y), 0).y, texelFetch(uStill, ivec2(b, i.y), 0).y, f.x), mix(texelFetch(uStill, ivec2(a, i.y + 1), 0).y, texelFetch(uStill, ivec2(b, i.y + 1), 0).y, f.x), f.y);
}
#else
float still(ivec2 i) { return 0.; }
float backdrop(vec2 p) { float y = clamp(p.y, 0., float(uN.y) - 1.001); int j = int(y); return mix(row(j, 0).y, row(j + 1, 0).y, y - float(j)); }
#endif
vec2 metric(float lat) { // 자전축까지의 거리, 자오선 곡률 반지름(km). lat 은 행성표면위도
  float a = uRadii.x, b = uRadii.y, den = length(vec2(a * cos(lat), b * sin(lat)));
  return vec2(a * a / den * cos(lat), a * a * b * b / (den * den * den));
}
`
// 32비트 텍스처는 하드웨어 보간이 안 되는 기기가 많아 직접 섞는다. p 는 화소 가운데가 정수인 좌표
const CUBIC = /* glsl */`
vec4 weights(float t) { return vec4(-t * (t - 1.) * (t - 2.) / 6., (t + 1.) * (t - 1.) * (t - 2.) / 2., -(t + 1.) * t * (t - 2.) / 2., (t + 1.) * t * (t - 1.) / 6.); }
ivec2 wrap(ivec2 i) { // 극을 넘으면 반대편 경도로 이어진다
  if (i.y < 0) i = ivec2(i.x + uN.x / 2, -1 - i.y); else if (i.y >= uN.y) i = ivec2(i.x + uN.x / 2, 2 * uN.y - 1 - i.y);
  return ivec2((i.x + 2 * uN.x) % uN.x, i.y);
}
`
const DEPART = /* glsl */`
uniform sampler2D uVel; uniform float uReach; // 한 번에 옮기는 걸음 수
vec2 vel(vec2 p) { return uReach * texture(uVel, (p + .5) / vec2(uN)).xy; }
vec2 depart(vec2 at) { // uReach 걸음 앞에 있던 자리. 중간 시각의 속도로 되짚는다
  vec2 d = vel(at);
  d = vel(at - .5 * d);
  return at - vel(at - .5 * d);
}
`
const PASSES = {
  start: { uniforms: { uSeed: null }, glsl: 'out vec2 o; uniform sampler2D uSeed; void main() { o = vec2(texelFetch(uSeed, ivec2(gl_FragCoord.xy), 0).r, 0.); }' },
  // 이름 있는 소용돌이를 붙드는 힘: q → q·x + y
  hold: { count: true, uniforms: { uSpot: [], uPull: [] }, glsl: /* glsl */`out vec2 o; uniform vec4 uSpot[COUNT]; uniform vec2 uPull[COUNT];
void main() {
  vec2 at = (gl_FragCoord.xy / vec2(uN) - .5) * vec2(2. * PI, PI), m = metric(at.y);
  o = vec2(1., 0.);
  for (int k = 0; k < COUNT; k++) {
    vec4 s = uSpot[k]; // 경도, 위도, 반지름 둘
    float rho = length(vec2((mod(at.x - s.x + PI, 2. * PI) - PI) * m.x, (at.y - s.y) * m.y) / s.zw), w = exp(-pow(rho / 1.35, 6.)) * uPull[k].y;
    o = vec2(o.x * (1. - w), o.y * (1. - w) + w * uPull[k].x * .5 * (1. - tanh((rho - 1.) / .18)));
  }
}` },
  add: { uniforms: { uState: null, uSplat: null }, glsl: /* glsl */`out vec2 o; uniform sampler2D uState, uSplat;
void main() { ivec2 i = ivec2(gl_FragCoord.xy); o = texelFetch(uState, i, 0).xy + texelFetch(uSplat, i, 0).xy; o.y = min(o.y, 1.); }` },
  keep: { uniforms: { uState: null, uHold: null }, glsl: /* glsl */`out vec2 o; uniform sampler2D uState, uHold;
void main() { ivec2 i = ivec2(gl_FragCoord.xy); vec2 s = texelFetch(uState, i, 0).xy, h = texelFetch(uHold, i, 0).xy; o = vec2(s.x * h.x + h.y, s.y); }` },
  // 경도 방향 푸리에 변환의 한 단(Stockham). uRadix 개씩 합친다. uSpan: 이미 합친 길이, uSign: -1 정변환, 1 역변환
  // 와도와 유선함수가 실수라 이웃한 두 위도를 복소수의 실수부와 허수부로 묶어 한 번에 변환한다. 음의 파수는 양의 파수의 켤레라 삼중대각은 절반(0~nx/2)만 푼다
  fft: { uniforms: { uIn: null, uRadix: 8, uSpan: 1, uSign: -1, uFirst: false, uGain: 1 }, glsl: /* glsl */`out vec2 o; uniform sampler2D uIn; uniform int uRadix, uSpan; uniform float uSign, uGain; uniform bool uFirst;
vec2 get(int x, int y) {
  if (!uFirst) return texelFetch(uIn, ivec2(x, y), 0).xy;
  if (uSign < 0.) return vec2(texelFetch(uIn, ivec2(x, 2 * y), 0).x, texelFetch(uIn, ivec2(x, 2 * y + 1), 0).x);
  bool far = 2 * x > uN.x;
  int m = far ? uN.x - x : x;
  vec2 mirror = vec2(1., far ? -1. : 1.), a = texelFetch(uIn, ivec2(m, 2 * y), 0).zw * mirror, b = texelFetch(uIn, ivec2(m, 2 * y + 1), 0).zw * mirror;
  return a + vec2(-b.y, b.x);
}
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  int size = uRadix * uSpan, from = i.x / size * uSpan + i.x % uSpan;
  float turn = uSign * 2. * PI * float(i.x % size) / float(size);
  vec2 w = vec2(1., 0.), one = vec2(cos(turn), sin(turn));
  o = vec2(0.);
  for (int r = 0; r < uRadix; r++) {
    vec2 a = get(from + r * (uN.x / uRadix), i.y);
    o += vec2(w.x * a.x - w.y * a.y, w.x * a.y + w.y * a.x);
    w = vec2(w.x * one.x - w.y * one.y, w.x * one.y + w.y * one.x);
  }
  o *= uGain;
}` },
  mean: { uniforms: { uIn: null }, glsl: 'out float o; uniform sampler2D uIn; void main() { int j = int(gl_FragCoord.y); o = texelFetch(uIn, ivec2(0, j / 2), 0)[j % 2] / float(uN.x); }' },
  // 위도 방향 삼중대각을 순환 축약으로 푼다. x_j + A x_(j-s) + C x_(j+s) = D 를 (A, C, D) 로 들고 다니며 s 를 두 배씩 늘리면 이웃과 남남이 된다. ny/4 칸 밖의 영향은 목성에서 1e-5, 토성에서 5e-4 라 거기서 멈춘다(더 풀어도 compare_live.mjs 의 오차가 같다)
  tri0: { uniforms: { uIn: null }, glsl: /* glsl */`out vec4 o; uniform sampler2D uIn;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  vec4 t = row(i.y, 1);
  float m = float(i.x), di = -(t.x + t.y + t.z) - m * m * t.w;
  vec2 a = texelFetch(uIn, ivec2(i.x, i.y / 2), 0).xy, b = texelFetch(uIn, ivec2((uN.x - i.x) % uN.x, i.y / 2), 0).xy * vec2(1., -1.);
  vec2 q = .5 * (i.y % 2 == 0 ? a + b : vec2(a.y - b.y, b.x - a.x)); // 묶은 두 위도를 가른다
  o = vec4(t.xy, m > 0. ? q : vec2(0.)) / di; // 동서 평균은 관측한 바람이 맡는다
}` },
  tri: { uniforms: { uIn: null, uSpan: 1 }, glsl: /* glsl */`out vec4 o; uniform sampler2D uIn; uniform int uSpan;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uIn, i, 0), a = i.y >= uSpan ? texelFetch(uIn, i - ivec2(0, uSpan), 0) : vec4(0.), b = i.y + uSpan < uN.y ? texelFetch(uIn, i + ivec2(0, uSpan), 0) : vec4(0.);
  o = vec4(-c.x * a.x, -c.y * b.y, c.zw - c.x * a.zw - c.y * b.zw) / (1. - c.x * a.y - c.y * b.x);
}` },
  // 반 걸음 뒤의 속도(평균류 포함)를 지금과 앞의 유선함수에서 내다본다
  vel: { uniforms: { uPsi: null, uOld: null, uStep: 1 }, glsl: /* glsl */`out vec2 o; uniform sampler2D uPsi, uOld; uniform float uStep;
float psi(int x, int y) { y = clamp(y, 0, uN.y - 1); x = (x + uN.x) % uN.x; ivec2 i = ivec2(x, y / 2); return (1.5 * texelFetch(uPsi, i, 0)[y % 2] - .5 * texelFetch(uOld, i, 0)[y % 2] + still(ivec2(x, y))) * row(y, 0).w; }
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy); vec4 t = row(i.y, 0);
  o = uStep * (vec2(t.x, 0.) + t.z * vec2(psi(i.x, i.y - 1) - psi(i.x, i.y + 1), psi(i.x + 1, i.y) - psi(i.x - 1, i.y)));
}` },
  // 와도와 배경 와도의 합, 그리고 흰 구름의 양을 흐름을 따라 옮긴다
  move: { uniforms: { uState: null, uMean: null, uVel: null, uReach: 1, uDamp: new THREE.Vector2() }, glsl: CUBIC + DEPART + /* glsl */`out vec2 o; uniform sampler2D uState, uMean; uniform vec2 uDamp;
void main() {
  vec2 p = depart(gl_FragCoord.xy - .5), f = fract(p), s = vec2(0.);
  ivec2 c = ivec2(floor(p));
  vec4 wx = weights(f.x), wy = weights(f.y);
  for (int a = 0; a < 4; a++) for (int b = 0; b < 4; b++) {
    ivec2 i = wrap(c + ivec2(b, a) - 1);
    s += wx[b] * wy[a] * (texelFetch(uState, i, 0).xy - vec2(texelFetch(uMean, ivec2(0, i.y), 0).x, 0.));
  }
  s.x += backdrop(p) - backdrop(gl_FragCoord.xy - .5);
  o = vec2(s.x, clamp(s.y, 0., 1.)) * uDamp;
}` },
  // 세대마다: 그 세대가 태어난 뒤로 흘러온 거리(칸). 색 대신 이것을 옮기면 몇 번을 옮겨도 그림이 번지지 않는다
  trace: { uniforms: { uTrace: null, uVel: null, uReach: 1, uFresh: false }, glsl: CUBIC + DEPART + /* glsl */`out vec2 o; uniform sampler2D uTrace; uniform bool uFresh;
void main() {
  vec2 at = gl_FragCoord.xy - .5, p = depart(at), f = fract(p);
  ivec2 c = ivec2(floor(p));
  vec4 wx = weights(f.x), wy = weights(f.y);
  o = p - at;
  if (!uFresh) for (int a = 0; a < 4; a++) for (int b = 0; b < 4; b++) o += wx[b] * wy[a] * texelFetch(uTrace, wrap(c + ivec2(b, a) - 1), 0).xy;
}` },
}
const FULL = 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }'
// 가우스 덩어리. 날짜변경선에 걸친 것이 양쪽에 나오게 둘씩 그린다
const PATCH_VERT = /* glsl */`in vec4 aPatch; in float aDye; // 경도, 위도(라디안), 반지름(km), 세기 / 흰 구름의 양
flat out vec4 vPatch; flat out float vDye; out vec2 vAt;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  float up = 3. * aPatch.z / metric(aPatch.y).y, r = metric(min(abs(aPatch.y) + up, 1.5)).x;
  vPatch = aPatch; vDye = aDye;
  vPatch.x += gl_InstanceID % 2 == 0 ? 0. : aPatch.x > 0. ? -2. * PI : 2. * PI;
  vAt = vPatch.xy + q * vec2(min(3. * aPatch.z / r, PI), up);
  gl_Position = vec4(vAt / vec2(PI, PI / 2.), 0., 1.);
}`
const PATCH_FRAG = /* glsl */`flat in vec4 vPatch; flat in float vDye; in vec2 vAt; out vec4 o;
void main() { vec2 d = (vAt - vPatch.xy) * metric(vAt.y) / vPatch.z; o = vec4(vec2(vPatch.w, vDye) * exp(-.5 * dot(d, d)), 0., 0.); }`

// 새로 생기는 작은 소용돌이의 목록. random 은 0~1 의 난수
export function randomPatches({ count, radiusKm, amp, lat, regions }, random = Math.random) {
  const between = ([a, b]) => a + (b - a) * random(), normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  const latAt = u => { const x = u * (lat.length - 1), k = Math.min(Math.floor(x), lat.length - 2); return lat[k] + (lat[k + 1] - lat[k]) * (x - k) }
  const some = (n, make) => Array.from({ length: Math.round(n) }, make)
  return [
    ...some(count, () => ({ lon: between([-180, 180]), lat: latAt(random()), radiusKm: Math.exp(between(radiusKm.map(Math.log))), amp: amp * normal() })),
    ...regions.flatMap(g => some(g.count, () => ({ lon: between(g.lon), lat: between(g.lat), radiusKm: between(g.radiusKm), amp: g.amp * normal() }))),
  ]
}

// 칸마다 육각형의 유선함수(동서 평균을 뺀 것)와 배경 와도. dynamics.py 의 hexagon_lat 처럼 위도를 남북으로 민 자리의 표를 읽는다
export function hexagonField({ nx, ny }, buffer) {
  const rows = new Float32Array(buffer, 0, 8 * ny), all = new Float32Array(buffer, 32 * ny + 2 * nx * ny), [table, mean, shift] = [0, 1, 2].map(k => all.subarray(k * ny, k * ny + ny)), side = all.subarray(3 * ny), out = new Float32Array(2 * nx * ny)
  for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const y = Math.min(Math.max(j + shift[j] * side[i], 0), ny - 1.001), k = Math.floor(y), f = y - k
    out[n++] = table[k] + f * (table[k + 1] - table[k]) - mean[j]
    out[n++] = rows[8 * k + 1] + f * (rows[8 * k + 9] - rows[8 * k + 1])
  }
  return out
}

export function createFluid(renderer, head, buffer) {
  const { nx, ny, dtHours } = head, dt = dtHours * 3600
  const data = (array, w, h, format, type) => { const t = new THREE.DataTexture(array, w, h, format, type); t.needsUpdate = true; return t }
  const half = nx / 2 + 1, twin = ny / 2 // 삼중대각을 푸는 파수의 수, 두 위도를 묶은 줄의 수
  const target = (format, type = THREE.FloatType, w = nx, filter = THREE.NearestFilter, h = ny) => new THREE.WebGLRenderTarget(w, h, { format, type, minFilter: filter, magFilter: filter, wrapS: filter === THREE.LinearFilter ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, depthBuffer: false, generateMipmaps: false })
  const pair = (format, h) => [0, 1].map(() => target(format, THREE.FloatType, nx, THREE.NearestFilter, h))
  const rows = data(new Float32Array(buffer, 0, 8 * ny), 2, ny, THREE.RGBAFormat, THREE.FloatType)
  const seed = data(new Uint16Array(buffer, 32 * ny, nx * ny), nx, ny, THREE.RedFormat, THREE.HalfFloatType)
  const { RGFormat: RG, RGBAFormat: RGBA, RedFormat: R, HalfFloatType: HALF } = THREE
  const state = [...pair(RG), target(RG)], work = pair(RG, twin), tri = [0, 1].map(() => target(RGBA, THREE.FloatType, half)), psi = pair(RG, twin), traces = Array.from({ length: GENS }, () => pair(RG))
  const splat = target(RGBA, HALF), hold = target(RG), mean = [0, 1].map(() => target(R, THREE.FloatType, 1)), vel = [0, 1].map(() => target(RG, HALF, nx, THREE.LinearFilter))

  const common = { uN: { value: new THREE.Vector2(nx, ny) }, uRadii: { value: new THREE.Vector2(...head.radiiKm) }, uRows: { value: rows }, ...head.hexagon && { uStill: { value: data(hexagonField(head, buffer), nx, ny, RG, THREE.FloatType) } } }
  const camera = new THREE.Camera(), scene = new THREE.Scene(), full = new THREE.Mesh(new THREE.BufferGeometry())
  full.geometry.setDrawRange(0, 3)
  full.frustumCulled = false
  scene.add(full)
  const shader = (vertexShader, fragmentShader, uniforms, { defines, ...more } = {}) => new THREE.RawShaderMaterial({ defines: { ...head.hexagon && { HEXAGON: '' }, ...defines }, glslVersion: THREE.GLSL3, vertexShader: HEAD + vertexShader, fragmentShader: HEAD + fragmentShader, uniforms: { ...common, ...uniforms }, depthTest: false, depthWrite: false, ...more })
  const materials = Object.fromEntries(Object.entries(PASSES).map(([name, { glsl, uniforms, count }]) =>
    [name, shader(FULL, glsl, Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), count && { defines: { COUNT: head.vortices.length } })]))
  function draw(scene, to) {
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(to)
    renderer.render(scene, camera)
    renderer.setRenderTarget(was)
  }
  function pass(name, to, values) {
    const m = full.material = materials[name]
    for (const k in values) m.uniforms[k].value = values[k]?.texture ?? values[k]
    draw(scene, to)
  }

  const geometry = new THREE.InstancedBufferGeometry(), patchData = new THREE.InstancedBufferAttribute(new Float32Array(4 * MAX_PATCHES), 4, false, 2), dyeData = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PATCHES), 1, false, 2)
  geometry.setAttribute('aPatch', patchData).setAttribute('aDye', dyeData).setIndex([0, 1, 2, 2, 1, 3])
  const patches = new THREE.Mesh(geometry, shader(PATCH_VERT, PATCH_FRAG, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })), patchScene = new THREE.Scene().add(patches)
  patches.frustumCulled = false
  // 소용돌이 덩어리를 k 번째 상태에 더한다
  function put(list, k) {
    list.slice(0, MAX_PATCHES).forEach((p, n) => { patchData.setXYZW(n, p.lon * RAD, p.lat * RAD, p.radiusKm, p.amp); dyeData.setX(n, p.dye ?? 0) })
    patchData.needsUpdate = dyeData.needsUpdate = true
    geometry.instanceCount = 2 * Math.min(list.length, MAX_PATCHES)
    draw(patchScene, splat)
    pass('add', state[2], { uState: state[k], uSplat: splat })
    swap(state, k, 2)
  }
  const swap = (list, a, b) => { [list[a], list[b]] = [list[b], list[a]] }

  function* fft(from, sign, last) {
    for (let span = 1, left = nx; left > 1;) {
      const radix = Math.min(8, left), end = left === radix, to = end && last ? last : work[1]
      pass('fft', to, { uIn: from, uRadix: radix, uSpan: span, uSign: sign, uFirst: span === 1, uGain: end && sign > 0 ? 1 / nx : 1 })
      if (to === work[1]) work.reverse()
      from = to
      span *= radix; left /= radix
      yield
    }
  }
  // k 번째 상태의 와도에서 그다음 걸음에 쓸 속도를 구해 vel[k] 에 둔다
  function* solve(k, first) {
    pass('keep', state[2], { uState: state[k], uHold: hold })
    swap(state, k, 2)
    yield
    yield* fft(state[k], -1)
    pass('mean', mean[k], { uIn: work[0] })
    pass('tri0', tri[0], { uIn: work[0] })
    yield
    for (let span = 1; span < ny / 4; span *= 2) { pass('tri', tri[1], { uIn: tri[0], uSpan: span }); tri.reverse(); yield }
    psi.reverse()
    yield* fft(tri[0], 1, psi[0])
    pass('vel', vel[k], { uPsi: psi[0], uOld: psi[first ? 0 : 1], uStep: dt })
    yield
  }
  // 한 걸음. 0번은 화면에 보이는 지금, 1번은 만드는 중인 다음 것이다. 여러 프레임에 나눠 돌릴 수 있게 그릴 때마다 쉰다
  function* advance(fresh, calm) {
    if (fluid.steps % hour === hour - 1) for (const [k, t] of traces.entries()) { pass('trace', t[1], { uTrace: t[0], uVel: vel[0], uReach: hour, uFresh: fresh.includes(k) }); yield }
    pass('move', state[1], { uState: state[0], uMean: mean[0], uVel: vel[0], uDamp: damp })
    yield
    if ((fluid.steps + 1) % every === 0 && !calm) put(randomPatches(head.forcing), 1)
    yield* solve(1)
  }

  const damp = new THREE.Vector2(Math.exp(-dtHours / 24 / head.dragDays), Math.exp(-dtHours / 24 / 20)) // 흰 구름은 20일에 걸쳐 옅어진다(보기용)
  const every = Math.round(head.forcing.everyHours / dtHours), hour = Math.round(1 / dtHours) // 흘러온 거리는 한 시간에 한 번만 옮긴다
  const drain = todo => { while (!todo.next().done); }
  let todo = null, done = 0, total = 1 // 만드는 중인 걸음, 그 가운데 마친 단의 수, 한 걸음의 단 수
  const fluid = {
    steps: 0, hour, state, psi, vel, traces,
    // 다음 걸음을 share(0~1)만큼 만들어 둔다. fresh: 새로 태어나는 세대의 번호, calm: 새 소용돌이를 넣지 않는다(검증용)
    work(share, fresh = [], calm = false) {
      todo ??= (done = 0, advance(fresh, calm))
      while (done < share * total && !todo.next().done) done++
    },
    // 만들던 걸음을 마저 만들어 지금으로 삼는다
    step(fresh, calm) {
      fluid.work(Infinity, fresh, calm)
      total = done; todo = null
      if (fluid.steps++ % hour === hour - 1) for (const t of traces) t.reverse()
      for (const list of [state, vel, mean]) swap(list, 0, 1)
    },
    // 소용돌이 덩어리를 더한다. lon, lat: 도, amp: 와도(양수면 위에서 볼 때 시계 반대 방향), dye: 흰 구름의 양(0~1)
    add(list) {
      if (todo) fluid.work(Infinity), put(list, 1) // 만들던 다음 걸음에도 넣는다
      put(list, 0)
    },
    reset() {
      if (todo) fluid.work(Infinity), todo = null
      pass('start', state[0], { uSeed: seed })
      drain(solve(0, true))
    },
  }
  pass('hold', hold, { uSpot: head.vortices.map(v => new THREE.Vector4(v.lon * RAD, v.lat * RAD, v.aKm, v.bKm)), uPull: head.vortices.map(v => new THREE.Vector2(v.q, 1 - Math.exp(-dtHours / v.tauHours))) })
  fluid.reset()
  return fluid
}
