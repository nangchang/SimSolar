// 탄생 모드의 기체와 먼지. 모든 자리는 시각 uT(백만 년)와 보기용 회전각 uTurn(1 AU 에서 돈 라디안)만의 함수다.
// 화면의 거리는 실제 거리(AU)의 제곱근이다. 방향은 그대로 두고 길이만 줄이므로 원반의 두께 비율은 지켜진다.
import * as THREE from 'three'

const COMMON = /* glsl */`
#include <common>
uniform float uT, uTurn, uPx, uView, uPow; // uView: 화면 높이(화소) / (2 tan(시야각 / 2)), uPow: 거리의 지수. 탄생 모드는 늘 0.5 이고 본 화면은 보기 설정을 따른다
vec3 squash(vec3 p) { return p * pow(max(length(p), 1e-6), uPow - 1.0); }
vec3 along(float lon) { return vec3(cos(lon), 0.0, -sin(lon)); } // 북쪽(+y)에서 보아 반시계 방향이 공전 방향
vec3 ahead(float lon) { return vec3(-sin(lon), 0.0, -cos(lon)); }
// 흑체의 빛깔을 어림한 식(Tanner Helland 의 맞춤식)을 선형으로 바꾼 것. 밝기는 뺐다.
vec3 blackbody(float k) {
  float t = clamp(k, 1000.0, 40000.0) / 100.0;
  vec3 c = t <= 66.0 ? vec3(1.0, 0.3900816 * log(t) - 0.6318414, t <= 19.0 ? 0.0 : 0.5432068 * log(t - 10.0) - 1.1962540)
    : vec3(1.2929362 * pow(t - 60.0, -0.1332048), 1.1298909 * pow(t - 60.0, -0.0755148), 1.0);
  return pow(clamp(c, 0.0, 1.0), vec3(2.2));
}
`
const VERTEX = `${COMMON}\n#include <logdepthbuf_pars_vertex>\nvarying float vHeat, vAlpha;\n`, FRAGMENT = `${COMMON}\n#include <logdepthbuf_pars_fragment>\n`
const END = `
  #include <logdepthbuf_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
// 둥글고 부드러운 입자. 크기는 화면 거리 단위이고, 너무 작아지면 크기 대신 흐리게 한다. 본 화면은 이 장면을 통째로 키워 넣으므로 깊이를 그 배율로 나눈다.
const SPRITE = /* glsl */`
  gl_Position = projectionMatrix * mv;
  float depth = -mv.z / length(modelViewMatrix[0].xyz), px = size * uView / max(depth, 1e-3);
  vAlpha *= min(1.0, px * px / (uPx * uPx * 2.25)) * smoothstep(0.02, 0.3, depth);
  gl_PointSize = vAlpha < 0.002 ? 0.0 : clamp(px, 1.5 * uPx, 220.0 * uPx);
  #include <logdepthbuf_vertex>
}`
const DOT = `varying float vHeat, vAlpha;
void main() { float d = 2.0 * length(gl_PointCoord - 0.5); if (d > 1.0) discard; float soft = (1.0 - d * d) * (1.0 - d * d);`

// 꼭짓점 셰이더는 pos(AU), size(화면 거리), vHeat, vAlpha 를 정한다. 제곱근 눈금을 쓰지 않는 장면은 real 을 준다.
export function createDust(n, sizes, uniforms, vertexShader, fragmentShader, real = false) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3)) // 자리는 셰이더가 정한다. 개수를 알리는 데만 쓴다
  for (const [name, size, fill] of sizes) {
    const a = new Float32Array(n * size)
    for (let i = 0; i < n; i++) a.set(fill(i), i * size)
    g.setAttribute(name, new THREE.BufferAttribute(a, size))
  }
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${VERTEX}${vertexShader}\n  ${real ? '' : 'size *= pow(max(length(pos), 1e-6), uPow - 0.5);'} vec4 mv = modelViewMatrix * vec4(${real ? 'pos' : 'squash(pos)'}, 1.0);${SPRITE}`, fragmentShader: FRAGMENT + DOT + fragmentShader + END }))
  p.frustumCulled = false
  return p
}

// 무너지는 구름. 소리의 빠르기로 퍼지는 팽창파가 닿은 껍질부터 차례로 떨어지고(Shu 1977), 회전 때문에 포물선으로 휘어 원반에 닿는다(Ulrich 1976).
// 껍질의 거리는 Shu 해를 1.05 에서 0 이 되는 곡선으로 맞춘 근사식이다.
export const createCloud = (n, random, uniforms) => createDust(n,
  [['aSeed', 4, () => [random(), 2 * random() - 1, random() * 2 * Math.PI, random()]]], uniforms, /* glsl */`
  attribute vec4 aSeed; // 처음 거리(구름 반지름의 비, 껍질마다 질량이 같다), cos(처음 극각), 처음 경도, 난수
  uniform float uStart, uInflow, uRadius, uCentrifugal, uEnvelope, uCavity;
  void main() {
    float frac = 0.002 + 0.998 * aSeed.x, r0 = uRadius * frac, sin2 = 1.0 - aSeed.y * aSeed.y;
    float s = 2.0513 * max(uT - uStart, 0.0) / (uInflow * frac); // 팽창파가 닿으면 1, 중심에 닿으면 2.0513
    float fall = clamp((s - 1.0) / 1.0513, 0.0, 1.0), r = r0 * pow(1.0 - pow(fall, 2.15), 0.61);
    float p = max(uCentrifugal * frac * frac * frac * sin2, 1e-3); // 각운동량이 정하는, 원반에 닿는 거리
    float turned = s < 1.0 ? s * acos(1.0 - min(p / r0, 1.0)) : acos(clamp(1.0 - p / max(r, p), -1.0, 1.0));
    vec3 from = sqrt(sin2) * along(aSeed.z) + vec3(0.0, aSeed.y, 0.0);
    vec3 pos = max(r, p) * (cos(turned) * from + sin(turned) * ahead(aSeed.z));
    float open = smoothstep(cos(uCavity) - 0.02, cos(uCavity) + 0.02, abs(aSeed.y)) * smoothstep(uStart + 0.02, uStart + 0.05, uT); // 분출류가 뚫은 자리
    vHeat = 1.0 / sqrt(max(r, 0.05));
    vAlpha = uEnvelope * (0.3 + 0.7 * aSeed.w) * smoothstep(p, p * 1.15 + 0.3, r) * (1.0 - open);
    float size = 0.075 * sqrt(max(r, p)) * (0.5 + aSeed.w);`, /* glsl */`
    vec3 color = mix(vec3(0.16, 0.24, 0.52), vec3(1.0, 0.45, 0.18), smoothstep(0.015, 0.25, vHeat));
    gl_FragColor = vec4(color, soft * vAlpha * (0.05 + 0.25 * smoothstep(0.02, 0.5, vHeat)));`)

// 기체와 먼지 원반. 입자의 밝기를 면밀도에서 정한다: 화면용으로 0.3 제곱해 안쪽과 바깥, 처음과 끝이 함께 보이게 했다.
// 색은 온도(눈선에서 160 K, 거리의 -1/2 제곱)를 나타내는 보기용이다. 실제로 이 온도의 먼지는 적외선으로 빛난다.
export const createDisk = (n, random, uniforms) => createDust(n,
  [['aSeed', 4, () => [random(), random() * 2 * Math.PI, Math.sqrt(-2 * Math.log(1 - random() * .9999)) * Math.cos(2 * Math.PI * random()), random()]]], uniforms, /* glsl */`
  attribute vec4 aSeed; // 거리를 정하는 난수, 경도, 높이(규모 높이의 배수), 난수
  uniform float uSpread, uGas, uReach, uHole, uInner, uSnow, uJupiter;
  uniform vec3 uGaps[5]; // 행성의 거리, 바닥 깊이, 너비
  void main() {
    bool dust = aSeed.w < 0.35; // 먼지는 가운데 면으로 가라앉는다
    float reach = sqrt(uReach), rho = mix(0.18, reach, sqrt(aSeed.x)), r = rho * rho; // 화면에서 고르게 퍼지는 거리
    float sigma = pow(uSpread, -1.5) * exp(-r / (20.0 * uSpread)) / r, gap = 1.0;
    for (int i = 0; i < 5; i++) if (uGaps[i].x > 0.0)
      gap = min(gap, min(1.0, max(uGaps[i].y, 4.0 * abs(r - uGaps[i].x) / uGaps[i].x / uGaps[i].z - 0.32)));
    sigma *= gap * mix(uInner, 1.0, smoothstep(0.9, 1.1, r / uJupiter)) * smoothstep(uHole, uHole * 1.3 + 1e-3, r);
    float lon = aSeed.y + uTurn * pow(r, -1.5);
    float h = 0.0334 * pow(r, 1.25) * aSeed.z * (dust ? 0.15 : 1.0);
    vec3 pos = r * along(lon) + vec3(0.0, h, 0.0);
    vHeat = 160.0 * inversesqrt(r / uSnow);
    vAlpha = uGas * pow(sigma, 0.3) * smoothstep(1.0, 0.8, aSeed.x) * (dust ? 0.55 : 0.3) * (0.4 + 0.6 * fract(aSeed.w * 37.0));
    float size = (dust ? 0.12 : 0.34) * (0.45 + 0.55 * rho / 3.0) * (0.6 + 0.8 * fract(aSeed.w * 91.0));`, /* glsl */`
    vec3 ice = vec3(0.20, 0.34, 0.62), rock = vec3(0.80, 0.33, 0.12), hot = vec3(1.0, 0.78, 0.46);
    vec3 color = mix(ice, rock, smoothstep(135.0, 185.0, vHeat));
    gl_FragColor = vec4(mix(color, hot, smoothstep(280.0, 900.0, vHeat)), soft * vAlpha * 0.3);`)

// 원시별이 위아래로 내뿜는 분출류: 좁고 빠른 제트와, 구름에 뚫린 넓은 공동의 벽. 매듭이 흐르는 빠르기는 보기용이다.
export const createJet = (n, random, uniforms) => createDust(n,
  [['aSeed', 4, () => [random(), random() * 2 * Math.PI, random() < .5 ? -1 : 1, random()]]], uniforms, /* glsl */`
  attribute vec4 aSeed; // 길이 방향 자리, 둘레 방향, 위아래, 난수
  uniform float uJet, uCavity, uLength;
  void main() {
    bool narrow = aSeed.w < 0.45;
    float s = fract(aSeed.x + uTurn * (narrow ? 0.022 : 0.006)), z = uLength * s * s;
    float w = narrow ? z * 0.087 * fract(aSeed.w * 53.0) : z * tan(uCavity) * (0.9 + 0.1 * fract(aSeed.w * 53.0));
    vec3 pos = w * along(aSeed.y) + vec3(0.0, aSeed.z * z, 0.0);
    vHeat = narrow ? 1.0 : 0.0;
    vAlpha = uJet * smoothstep(0.0, 0.05, s) * (1.0 - s) * (narrow ? 0.6 + 0.4 * sin(s * 40.0 + aSeed.z) : 0.35);
    float size = 0.05 * sqrt(length(pos)) * (0.6 + aSeed.w);`, /* glsl */`
    gl_FragColor = vec4(mix(vec3(0.35, 0.30, 0.50), vec3(0.55, 0.75, 1.0), vHeat), soft * vAlpha * 0.22);`)
