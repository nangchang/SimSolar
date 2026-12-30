// 태양의 겉모습: 가시광 표면, 극자외선 지도와 코로나, 자기 고리, 플레어. 모두 시각(ms)만의 함수다.
// 색은 화면용(sRGB) 값으로 만든 뒤 마지막에 선형으로 바꿔 넘긴다. 카메라에 따른 계산은 셰이더의 시점 좌표에서 한다.
import * as THREE from 'three'
import { latLonToVec } from './geo.js'
import { mapAges } from './flares.js'
import { orientation, relativeKm } from './ephemeris.js'
import { SPENT } from './future/clock.js'
import { AHEAD, eraOf } from './era.js'
import { sunFace } from './future/look.js'
import { sunAtT } from './past/look.js'
import { DRIFT, GRANULES, NOISE, OUT } from './sunglsl.js'
import { loadImage } from './upload.js'

const R_KM = 695700, MINUTE = 60000
// 기록의 최대 시각마다 세어 보면 동시에 보이는 플레어는 많아야 7개다. 넘치면 어두운 것부터 버린다.
const MAX_FLARES = 7, STRANDS = 4, ARCADE = 130, ARC_POINTS = 32
// 밝기 곡선(지수, 배율)과 고리의 밝기
const BANDS = {
  visible: { id: 0, file: 'visible.jpg', tone: [1, 1], loops: 0 },
  171: { id: 171, file: 'aia_171.jpg', tone: [1.35, 0.92], loops: 0.3 },
  193: { id: 193, file: 'aia_193.jpg', tone: [1.5, 0.9], loops: 0.2 },
  304: { id: 304, file: 'aia_304.jpg', tone: [1.4, 1.0], loops: 0.16 },
}

const COMMON = /* glsl */`
#include <common>
uniform sampler2D uMap;
uniform int uBand;
uniform vec2 uTone;
uniform vec3 uAges;  // 앞 지도의 나이(일), 뒤 지도의 나이(일), 뒤 지도의 비중
uniform vec3 uPhase; // 0~1 로 되감은 시각: 40분, 30분, 1일 주기
uniform vec3 uTint;  // 옛 시대와 먼 미래의 빛깔(지금에 대한 비)
uniform vec4 uWake; // 접촉 지점(태양 고정 좌표)과 열기
uniform float uCore;
uniform vec3 uAged;  // 먼 미래: 큰 대류 무늬, 무늬가 사라진 정도, 대류가 끓는 자리
uniform vec3 uCalm;  // 시간이 너무 빨리 흐르면 0 으로 줄어 깜빡임을 막는다: 쌀알무늬, 고리의 흐름, 고리의 밝기 변화
struct Flare { vec3 c, t; vec4 shape; vec4 glow; }; // 중심, 중성선 방향 / 반길이, 띠 반간격, 고리 높이, 띠 폭 / 띠, 고리, 섬광 밝기, 자란 정도
uniform Flare uFlares[${MAX_FLARES}];

${NOISE}// SDO/AIA 표준 색표(aia_lct)
vec3 palette(float x) {
  x = clamp(x, 0.0, 1.0);
  vec3 red = clamp(vec3(x * 1.449, (x - 0.471) * 1.889, (x - 0.745) * 3.92), 0.0, 1.0);
  return uBand == 171 ? vec3(red.r, x, red.b) : uBand == 193 ? vec3(sqrt(x), x, x * x) : red;
}
${DRIFT}float blurredMap(vec2 uv, float turn, float lod) {
  return mix(textureLod(uMap, uv - vec2(turn * uAges.x, 0), lod).r, textureLod(uMap, uv - vec2(turn * uAges.y, 0), lod).r, uAges.z);
}
// 중성선에서 띠까지의 거리(side 는 ±1). 표면의 띠와 고리의 발이 같은 식을 써서 맞물린다.
float ribbonAt(Flare F, float x, float side) {
  float bend = F.shape.x * 0.17 * sin(x / F.shape.x * 2.4 + F.c.y * 90.0);
  return bend + side * F.shape.y + F.shape.w * (sin(x * 95.0 + side * 2.3) * 0.6 + sin(x * 243.0 + side * 5.1) * 0.35);
}
`
const SURFACE_VERT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP, vN, vV;
varying vec2 vMap;
void main() {
  vP = position; vMap = uv; vN = normalMatrix * position;
  vec4 v = modelViewMatrix * vec4(position, 1.0);
  vV = v.xyz; gl_Position = projectionMatrix * v;
  #include <logdepthbuf_vertex>
}`
const SURFACE_FRAG = COMMON + /* glsl */`
#include <logdepthbuf_pars_fragment>
varying vec3 vP, vN, vV;
varying vec2 vMap;
float sharpMap(vec2 uv, float turn) {
  return mix(texture2D(uMap, uv - vec2(turn * uAges.x, 0)).r, texture2D(uMap, uv - vec2(turn * uAges.y, 0)).r, uAges.z);
}
${GRANULES}void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vP), col;
  float mu = max(dot(normalize(vN), normalize(-vV)), 0.0), px = length(fwidth(vP)); // px: 화소 하나의 폭(태양 반지름)
  float turn = drift(sin((vMap.y - 0.5) * PI)) / PI2;
  float map = sharpMap(vMap, turn);

  float ribbons = 0.0, warm = 0.0;
  for (int i = 0; i < ${MAX_FLARES}; i++) {
    Flare F = uFlares[i];
    vec3 d = p - F.c; float reach = F.shape.x * 3.0;
    if (F.glow.x <= 0.0 || dot(d, d) > reach * reach) continue;
    float x = dot(d, F.t), y = dot(d, cross(F.c, F.t)), w = F.shape.w;
    for (float s = -1.0; s < 2.0; s += 2.0) {
      float q = (y - ribbonAt(F, x, s)) / w, bead = noise(vec3(x * 900.0, s * 9.0, F.glow.w * 6.0));
      ribbons += F.glow.x * exp(-q * q * 1.6) * (0.55 + 0.9 * bead) * (1.0 - smoothstep(0.55, 1.0, abs(x) / F.shape.x));
    }
    warm += F.glow.x * exp(-dot(d, d) / (F.shape.x * F.shape.x));
  }

  if (uBand == 0) {
    // 가장자리 어두워짐: 파장이 짧을수록 심하다. 태양 사진의 관례대로 세기를 화면용 값에 그대로 쓴다.
    vec3 limb = 1.0 - vec3(0.26, 0.55, 0.86) * (1.0 - mu);
    // 이 지도의 큰 얼룩은 자외선 사진에서 온 것이라 가시광에는 없다. 주변보다 밝고 어두운 잔무늬만 쓰고,
    // 하얗게 잘려 무늬가 없는 곳은 옆 동네의 잔무늬로 채운다.
    vec2 aside = vMap - vec2(0.13, 0);
    float around = blurredMap(vMap, turn, 6.0);
    float g = mix(map - around, sharpMap(aside, turn) - blurredMap(aside, turn, 6.0), smoothstep(0.65, 0.85, around));
    float grain = uCalm.x * (1.0 - smoothstep(0.25, 0.7, px * 480.0));
    float cells = grain > 0.0 ? mix(1.0, granules(p * 480.0), grain) : 1.0;
    if (uAged.x + uAged.y > 0.0) {
      // 적색거성의 대류는 덩이 몇 개가 표면을 다 덮을 만큼 크다(가까운 적색거성의 사진). 모양은 만들어 낸 것이다
      vec3 b = vec3(0, uAged.z, 0), q = p * 2.6 + 0.9 * (vec3(noise(p * 3.1 + b), noise(p * 3.1 + b.yxz + 17.0), noise(p * 3.1 - b + 41.0)) - 0.5);
      float big = 0.6 * noise(q + 0.6 * b.yxz) + 0.28 * noise(q * 2.3 - b) + 0.12 * noise(q * 5.1 + b);
      g *= (1.0 - 0.75 * uAged.x) * (1.0 - uAged.y);
      // 가장자리를 따라 행성까지 다가갔을 때 큰 대류 덩이 사이에 작은 결이 보인다.
      float fine = noise(q * 21.0 - b) * 0.65 + noise(q * 57.0 + b) * 0.35;
      big += 0.15 * (fine - 0.5) * (1.0 - smoothstep(0.002, 0.009, px));
      cells = mix(cells, 0.52 + 0.92 * smoothstep(0.22, 0.74, big), uAged.x);
    }
    // 어두운 곳은 온도가 낮아 더 붉다.
    col = vec3(1.0, 0.92, 0.68) * mix(limb, vec3(limb.g), uAged.y) * pow(vec3((0.97 + 0.24 * g) * cells), vec3(0.6, 1.0, 1.5));
    col += vec3(1.0, 0.97, 0.92) * min(ribbons, 1.2) * 0.13; // 가시광 플레어는 가장 강한 것도 희미하다
    if (uWake.w > 0.0) {
      vec3 d = (p - uWake.xyz) * 16.0;
      float eddy = noise(d * 3.5 + uAged.z);
      float hot = exp(-dot(d,d) * (0.8 + eddy));
      col += vec3(1.2, 1.1, 0.55) * uWake.w * hot * (0.28 + eddy);
    }
    if (uCore > -2.0 && uCore < 7.0) {
      // 중심의 수소 소진을 설명하는 단면. 얇은 수소 연소층은 보이게 넓혔다.
      vec2 xy = normalize(vN).xy;
      float r = length(xy), spent = smoothstep(-1.4, 2.8, uCore);
      float open = smoothstep(-2.0, -0.4, uCore) * (1.0 - smoothstep(4.2, 7.0, uCore));
      float grain = noise(vec3(xy * 19.0, uCore * 0.22));
      float shell = exp(-pow(abs(r - 0.23 + 0.10 * spent) * 27.0, 2.0));
      vec3 section = mix(vec3(0.96,0.31,0.04),vec3(0.42,0.035,0.01), r) * (0.84 + grain * 0.28);
      section += vec3(1.0,0.81,0.45) * mix(1.0 - smoothstep(0.0,0.42,r), shell, spent);
      section += vec3(0.8,0.4,0.08) * (1.0 - smoothstep(0.0,0.12,r));
      col = mix(col, section, open * smoothstep(-0.015,0.015, xy.x + 0.42 * xy.y + 0.16));
    }
    gl_FragColor = vec4(col * uTint, 1.0);
  } else {
    // 가장자리에서는 시선이 대기를 길게 지나 무늬가 뭉개진다. 바깥 코로나와도 밝기가 이어진다.
    float v = mix(map, blurredMap(vMap, turn, 3.5), 0.8 * (1.0 - smoothstep(0.0, 0.3, mu)));
    // 지도 화소(1,500km)보다 가까이 가면 잔무늬를 더한다. 관측이 아니라 만들어 낸 무늬다.
    float f1 = 1.0 - smoothstep(0.2, 0.6, px * 420.0), f2 = 1.0 - smoothstep(0.2, 0.6, px * 1100.0);
    if (f1 > 0.0) {
      const mat3 A = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64); // 격자가 표면과 나란해 네모나게 보이지 않게 돌린다
      vec3 a = A * p, b = A * a;
      v *= 1.0 + (1.0 - 0.7 * v) * (f1 * 0.34 * (noise(a * 420.0) + noise(b * 640.0) - 1.0) + f2 * 0.3 * (noise(b * 1300.0) + noise(a * 1900.0) - 1.0));
    }
    float e = pow(v, uTone.x) * uTone.y * (1.0 + 0.9 * pow(1.0 - mu, 3.0)); // 얇은 대기라 가장자리가 밝다
    col = palette(e + warm * 0.45 + ribbons) + max(ribbons - 0.4, 0.0);
    gl_FragColor = vec4(col, 1.0);
  }
  ${OUT}
}`

// 태양을 감싼 껍질의 안쪽 면. 시선이 태양 중심에 가장 가까이 지나는 점의 지도 밝기로 가장자리 밖의 빛을 만든다.
const CORONA_VERT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP;
flat varying vec3 vCam;
void main() {
  vP = position; vCam = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`
const CORONA_FRAG = COMMON + /* glsl */`
#include <logdepthbuf_pars_fragment>
varying vec3 vP;
flat varying vec3 vCam;
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vP - vCam), q = dot(vCam, d) < 0.0 ? vP - dot(vP, d) * d : vCam;
  float b = length(q), h = max(b - 1.0, 0.0), edge = 1.0 - smoothstep(0.5, 0.98, h);
  vec3 n = q / b, col;
  if (uBand == 0) {
    // 태양에 고정된 방향을 따라 길게 뻗는 코로나. 멀리서 한 화소보다 가는 결은 지운다.
    float px = length(fwidth(n)), detail = 1.0 - smoothstep(0.006, 0.03, px);
    float plume = noise(n * 9.0 + h * 0.6);
    float rays = 0.24 + 1.6 * plume * plume + 0.42 * noise(n * 36.0 + h);
    rays *= 1.0 + detail * (noise(n * 145.0 + h * 3.0) - 0.5);
    float rim = 0.46 * exp(-h / 0.025), halo = (0.22 + 0.29 * h) * exp(-h / 0.26);
    col = uTint * (vec3(1.0, 0.73, 0.37) * rim + vec3(1.0, 0.50, 0.18) * halo * rays) * edge;
  } else {
    vec2 uv = vec2(atan(-n.z, n.x) / PI2 + 0.5, asin(clamp(n.y, -1.0, 1.0)) / PI + 0.5);
    float m = blurredMap(uv, drift(n.y) / PI2, 3.5 + 5.0 * h);
    float rays = 0.85 + 0.3 * noise(n * 30.0 + h * 4.0);
    float e = pow(m, uTone.x) * uTone.y * 1.6 * (0.85 * exp(-h / (uBand == 304 ? 0.018 : 0.06)) + 0.15 * exp(-h / (uBand == 304 ? 0.07 : 0.2))) * mix(1.0, rays, smoothstep(0.0, 0.05, h));
    col = palette(e * edge) * edge;
  }
  gl_FragColor = vec4(col, 1.0);
  ${OUT}
}`

// 빛나는 가는 선. 화면에서 1화소보다 가늘어지면 폭 대신 밝기를 줄여 깜빡임과 뭉침을 막는다.
const RIBBON = /* glsl */`
#include <logdepthbuf_pars_vertex>
uniform float uHeight;
varying float vSide, vGlow;
void ribbon(vec3 P, vec3 T, float halfWidth) {
  vec4 v = modelViewMatrix * vec4(P, 1.0);
  vec3 n = cross(normalize(v.xyz), normalize((modelViewMatrix * vec4(T, 0.0)).xyz)); float across = length(n);
  n /= max(across, 1e-6); vGlow *= smoothstep(0.06, 0.35, across); // 시선과 나란한 곳은 옆 방향이 정해지지 않아 감춘다
  float w = halfWidth * length(modelViewMatrix[0].xyz), pixel = -v.z * 2.0 / (projectionMatrix[1][1] * uHeight), wide = max(w, pixel);
  v.xyz += n * position.y * wide; vSide = position.y; vGlow *= w / wide;
  gl_Position = projectionMatrix * v;
  #include <logdepthbuf_vertex>
}`
const RIBBON_FRAG = COMMON + /* glsl */`
#include <logdepthbuf_pars_fragment>
varying float vSide, vGlow;
uniform float uHot; // 1: 플레어 고리(흰빛에 가깝다)
void main() {
  #include <logdepthbuf_fragment>
  float e = vGlow * (exp(-vSide * vSide * 3.5) - 0.03);
  gl_FragColor = vec4(mix(palette(0.62), vec3(1.0), (uBand == 304 ? 0.1 : 0.45) + uHot * 0.3 * min(e, 1.0)) * e, 1.0);
  ${OUT}
}`
const LOOPS_VERT = COMMON + RIBBON + /* glsl */`
uniform sampler2D uLoops;
uniform float uLoopGlow, uLayer; // uLayer 0: 앞 지도, 1: 뒤 지도
void main() {
  int loop = gl_InstanceID / ${STRANDS}, last = textureSize(uLoops, 0).x - 1, i = int(position.x);
  vec4 a = texelFetch(uLoops, ivec2(max(i - 1, 0), loop), 0), b = texelFetch(uLoops, ivec2(min(i + 1, last), loop), 0), c = texelFetch(uLoops, ivec2(i, loop), 0);
  vec3 h = hash3(vec3(gl_InstanceID, 3, 5)), P = c.xyz, T = b.xyz - a.xyz;
  float s = float(i) / float(last), up = length(P) - 1.0;
  P += (h - 0.5) * (0.003 + up * 0.25); // 자기력선 하나를 나란한 가닥 여럿으로 그린다
  float turn = drift(P.y / length(P)) * mix(uAges.x, uAges.y, uLayer), C = cos(turn), S = sin(turn);
  mat3 spin = mat3(C, 0, -S, 0, 1, 0, S, 0, C);
  // 밝기: 발자국 자기장이 셀수록, 낮을수록(플라스마의 척도 높이) 밝다. 하루에 몇 번 밝아졌다 어두워지고 밝은 덩이가 흐른다.
  float field = smoothstep(0.7, 2.3, log(c.w) / log(10.0));
  float life = mix(0.6, pow(0.5 + 0.5 * sin(PI2 * (h.x + uPhase.z * floor(1.0 + 4.0 * h.y))), 1.5) * 1.2, uCalm.z);
  float flow = 1.0 + 0.45 * uCalm.y * sin(PI2 * (s * 3.0 - uPhase.y * floor(1.0 + 2.0 * h.z) + h.x)) * sin(PI2 * (s * 5.0 - uPhase.y * 2.0 + h.y));
  vGlow = uLoopGlow * (uLayer > 0.5 ? uAges.z : 1.0 - uAges.z) * field * field * (0.4 + h.z) * life * flow * exp(-up / 0.11)
    * smoothstep(0.0, 0.05, min(s, 1.0 - s));
  ribbon(spin * P, spin * T, mix(0.0006, 0.0022, h.y * h.y));
}`
const ARCADE_VERT = COMMON + RIBBON + /* glsl */`
vec3 arch(Flare F, vec3 h, float u, float a) {
  float x = (u + (a / PI - 0.5) * 0.25 * h.z) * F.shape.x, s = -cos(a), lift = F.shape.z * (0.5 + 0.5 * h.x) * (1.0 - 0.6 * u * u);
  float y = mix(ribbonAt(F, x, -1.0), ribbonAt(F, x, 1.0), 0.5 + 0.5 * s);
  return normalize(F.c + F.t * x + cross(F.c, F.t) * y) * (1.0 + sin(a) * lift);
}
void main() {
  Flare F = uFlares[gl_InstanceID / ${ARCADE}];
  int j = gl_InstanceID % ${ARCADE};
  vec3 h = hash3(vec3(j, floor(F.c.xy * 4096.0))); // 칸 번호를 쓰면 밝기 순서가 바뀔 때 모양이 튄다
  float u = (float(j) + h.z) / ${ARCADE}.0 * 2.0 - 1.0, a = position.x / ${ARC_POINTS - 1}.0 * PI;
  // 가운데 고리부터 켜진다. 꼭대기와 발이 밝다.
  vGlow = F.glow.y * smoothstep(0.0, 0.35, F.glow.w * 2.4 - abs(u)) * (0.15 + 0.85 * h.y * h.y) * (0.3 + 1.3 * noise(vec3(u * 5.0, F.c.y * 90.0, 0.0))) * (0.5 + 0.8 * pow(sin(a), 4.0)) * smoothstep(0.0, 0.25, sin(a)) * (1.0 - smoothstep(0.6, 1.0, abs(u)));
  if (vGlow <= 0.0) { gl_Position = vec4(0, 0, 2, 1); return; }
  ribbon(arch(F, h, u, a), arch(F, h, u, a + 0.02) - arch(F, h, u, a - 0.02), mix(0.0004, 0.0013, h.z * h.z));
}`

// 섬광. 태양 표면에 잘리지 않게 깊이는 태양의 가장 가까운 점으로 두고, 가장자리를 넘어가면 직접 어둡게 한다.
const FLASH_VERT = COMMON + /* glsl */`
#include <logdepthbuf_pars_vertex>
varying vec2 vQ;
flat varying float vFlash;
void main() {
  Flare F = uFlares[gl_InstanceID];
  vec4 sun = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0), v = modelViewMatrix * vec4(F.c * (1.0 + 0.5 * F.shape.z), 1.0);
  float R = length(modelViewMatrix[0].xyz);
  vFlash = F.glow.z * smoothstep(-0.35, 0.05, dot(normalize(v.xyz - sun.xyz), normalize(-v.xyz)));
  vQ = position.xy;
  v.xy += position.xy * min(R * F.shape.x * 5.0, 0.13 * -v.z); // 망원경에서 번지는 빛이라 다가가도 화면에서 더 커지지 않는다
  gl_Position = vFlash > 0.0 ? projectionMatrix * v : vec4(0, 0, 2, 1);
  #include <logdepthbuf_vertex>
  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    vFragDepth = 1.0 + max(length(sun.xyz) - 1.05 * R, 0.0);
  #endif
}`
const FLASH_FRAG = COMMON + /* glsl */`
#include <logdepthbuf_pars_fragment>
varying vec2 vQ;
flat varying float vFlash;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vQ), fade = 1.0 - smoothstep(0.55, 1.0, r);
  float core = 1.1 * exp(-r * r * 220.0) + 0.8 * exp(-r * 9.0) + 0.12 * exp(-r * 3.0);
  // 망원경 앞 그물이 만드는 X자 회절 무늬. SDO/AIA 의 강한 플레어 사진에서 보인다.
  vec2 x = abs(mat2(0.766, 0.643, -0.643, 0.766) * vQ);
  float spikes = (exp(-x.x * 70.0 - x.y * 3.5) + exp(-x.y * 70.0 - x.x * 3.5)) * 0.6 * smoothstep(0.35, 1.0, vFlash) * float(uBand != 0);
  float e = vFlash * (core + spikes) * fade;
  gl_FragColor = vec4(uBand == 0 ? vec3(1.0, 0.95, 0.85) * e * 0.12 : mix(palette(0.75), vec3(1.0), clamp(e, 0.0, 1.0)) * e, 1.0);
  ${OUT}
}`

// 띠 하나: position = (점 번호, 옆 방향 ±1, 0)
function stripGeometry(points, instances) {
  const g = new THREE.InstancedBufferGeometry(), p = [], index = []
  for (let i = 0; i < points; i++) p.push(i, -1, 0, i, 1, 0)
  for (let i = 0; i < 2 * points - 2; i += 2) index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index)
  g.instanceCount = instances
  return g
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const wrap = (ms, minutes) => { const x = ms / (minutes * MINUTE); return x - Math.floor(x) }

export function createSun({ renderer, spin, mesh, state, flares, baseUrl }) {
  const off = () => ({ c: new THREE.Vector3(1, 0, 0), t: new THREE.Vector3(0, 0, -1), shape: new THREE.Vector4(1, 1, 1, 1), glow: new THREE.Vector4() })
  const slots = Array.from({ length: MAX_FLARES }, off)
  const shared = {
    uMap: { value: null }, uBand: { value: 0 }, uTone: { value: new THREE.Vector2() }, uAges: { value: new THREE.Vector3() },
    uWake: { value: new THREE.Vector4() }, uCore: { value: -2 },
    uPhase: { value: new THREE.Vector3() }, uCalm: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uAged: { value: new THREE.Vector3() }, uFlares: { value: slots }, uHeight: { value: 1 }, uLoopGlow: { value: 0 },
  }
  const viewport = new THREE.Vector4()
  const glowing = (geometry, vertexShader, fragmentShader, uniforms = {}) => {
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    }))
    m.frustumCulled = false
    m.onBeforeRender = r => { shared.uHeight.value = r.getCurrentViewport(viewport).w }
    return m
  }

  const plain = mesh.material, surface = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: SURFACE_VERT, fragmentShader: SURFACE_FRAG, toneMapped: false })
  const arcade = glowing(stripGeometry(ARC_POINTS, MAX_FLARES * ARCADE), ARCADE_VERT, RIBBON_FRAG, { uHot: { value: 1 } })
  const quad = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2)); quad.instanceCount = MAX_FLARES
  const flash = glowing(quad, FLASH_VERT, FLASH_FRAG)
  const corona = glowing(new THREE.SphereGeometry(2, 96, 48), CORONA_VERT, CORONA_FRAG)
  corona.material.side = THREE.BackSide
  const around = new THREE.Group().add(corona, arcade, flash)
  spin.add(around)

  // 자료마다 따로 받아 붙인다. 하나가 없거나 늦어도 나머지는 보인다.
  const maps = {}, failed = new Set(), waiting = []
  let loops = [], epochMs = 0, shown = null // shown: 지금 그리는 파장. 고른 파장을 아직 받는 중이면 앞의 것을 그대로 보여 준다.
  // 풀어 둔 그림은 한 장에 33MB 라 화면마다 한 장씩 올리고 버린다(흑백은 약 5ms 라 나누지 않는다). 그동안은 태양이 화면 밖이어도 그린다.
  mesh.onBeforeRender = r => { if (waiting.length) r.initTexture(waiting.pop()); mesh.frustumCulled = !waiting.length }
  const get = async name => { const r = await fetch(baseUrl + name); if (!r.ok) throw new Error(`${name}을 읽지 못했습니다 (${r.status})`); return r }
  const loopInfo = get('loops.json').then(r => r.json()).then(info => { epochMs = info.epochMs; return info })
  loopInfo.catch(() => {}) // 기다리는 쪽이 생기기 전에 실패해도 '처리하지 않은 오류'가 되지 않게. 알리는 일은 ready 가 한다.
  async function loadMap(band) {
    const bitmap = await loadImage(baseUrl + BANDS[band].file), t = new THREE.Texture(bitmap)
    t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8
    t.format = THREE.RedFormat
    // shortcut: 올린 뒤 원본을 버려 WebGL 컨텍스트를 잃으면 되살리지 못한다, 컨텍스트 복구를 지원할 때 다시 받는다
    t.onUpdate = () => { t.onUpdate = null; bitmap.close() }
    t.needsUpdate = true
    await loopInfo.catch(() => {}) // 지도의 기준 시각을 나중에 알면 무늬가 튄다
    maps[band] = t
    waiting.push(t)
    mesh.frustumCulled = false
  }
  async function loadLoops() {
    const info = await loopInfo
    const count = Math.min(info.count, renderer.capabilities.maxTextureSize) // 파이어폭스의 지문 추적 방지는 2048줄까지만 허락한다
    const lines = new THREE.DataTexture(new Float32Array(await get('loops.bin').then(r => r.arrayBuffer()), 0, 4 * info.points * count), info.points, count, THREE.RGBAFormat, THREE.FloatType)
    lines.needsUpdate = true
    const strips = stripGeometry(info.points, count * STRANDS)
    loops = [0, 1].map(k => glowing(strips, LOOPS_VERT, RIBBON_FRAG, { uLoops: { value: lines }, uLayer: { value: k }, uHot: { value: 0 } }))
    around.add(...loops)
  }
  const tryMap = band => loadMap(band).catch(e => {
    failed.add(band)
    if (state.sunBand === band) state.set({ sunBand: 'visible' })
    throw e
  })
  // 지금 보는 파장을 먼저 받고 나머지는 그 뒤에 받는다. 모두 받았으면 true
  const first = tryMap(state.sunBand), rest = Object.keys(BANDS).filter(band => band !== state.sunBand)
  const after = f => first.then(f, f)
  const ready = Promise.all([first, after(loadLoops), ...rest.map(band => after(() => tryMap(band)))].map(p => p.then(() => true, e => { console.error('태양 자료', e); return false }))).then(all => all.every(Boolean))

  function placeFlare(slot, f, ms, calm) {
    const strength = Math.min(1, Math.max(0, (Math.log10(f.flux) + 6) / 3)), size = 0.4 + 0.6 * strength // C1 0, M1 ⅓, X1 ⅔, X10 1
    const grown = 1 - Math.exp(-(ms - f.startMs) / (f.peakMs - f.startMs + 2 * (f.endMs - f.peakMs)))
    const lon = f.lon * Math.PI / 180, tilt = (wrap(f.peakMs, 1.618) - 0.5) * 0.7
    latLonToVec(f.lat, f.lon, 1, slot.c)
    slot.t.set(-Math.sin(lon), 0, -Math.cos(lon)).applyAxisAngle(slot.c, tilt) // 동쪽에서 조금 기울인 중성선
    slot.shape.set(48000 * size, 2500 + 12500 * size * grown, 6000 + 19000 * size * grown, 900 + 1300 * size).divideScalar(R_KM)
    // X선이 식은 뒤에도 고리는 한동안 빛난다.
    slot.glow.set(f.level ** 0.7 * (0.35 + 0.9 * strength), f.level ** 0.3 * (0.3 + 0.7 * strength), f.level * (0.3 + 0.9 * strength), grown)
    slot.glow.multiply({ x: calm, y: calm, z: calm, w: 1 })
  }

  function update(ms, event) {
    const era = eraOf(ms), wanted = era ? 'visible' : state.sunBand // 옛 시대와 먼 미래에는 가시광뿐이다. 그때의 자외선 지도와 자기장은 아무도 모른다
    if (maps[wanted]) shown = wanted
    const map = maps[shown]
    mesh.material = map ? surface : plain
    around.visible = !!map
    if (!map) return
    const band = BANDS[shown], euv = band.id !== 0, rate = state.playing ? Math.abs(state.rate) : 0
    shared.uMap.value = map; shared.uBand.value = band.id; shared.uTone.value.fromArray(band.tone)
    shared.uLoopGlow.value = band.loops
    const face = era?.id === 'ahead' ? sunFace(era.t(ms)) : null, { tint } = face ?? sunAtT(era ? era.t(ms) : null)
    shared.uAged.value.set(...face ? [face.giant, face.bare, face.boil] : [0, 0, 0])
    shared.uTint.value.set(...tint.toArray().map(c => c ** (1 / 2.2))) // 이 셰이더의 색은 화면용 값이다
    shared.uCore.value = era === AHEAD && event?.t === SPENT ? era.secondsAt(era.t(ms)) - era.secondsAt(SPENT) : -2
    const wake = shared.uWake.value
    wake.w = 0
    if (era === AHEAD && face.giant > 0) {
      const s = era.secondsAt(era.t(ms))
      for (const id of ['mercury', 'venus', 'earth']) {
        const contact = era.secondsAt(era.goneAt(id)) - 1, age = s - contact
        if (age < -.32 || age > 1.65) continue
        const at = era.toMs(era.line.timeAt(Math.min(s, contact) / era.line.total))
        const [x, y, z] = relativeKm(id, at)
        const p = new THREE.Vector3(x, z, -y).normalize().applyQuaternion(new THREE.Quaternion(...orientation('sun', ms)).invert())
        wake.set(p.x, p.y, p.z, smooth(-.32, .05, age) * (1 - smooth(.05, 1.65, age)))
      }
    }
    if (era) { // 시각에 따라 움직이는 무늬와 플레어는 모두 멈춘다
      for (const u of [shared.uPhase, shared.uCalm, shared.uAges]) u.value.set(0, 0, 0)
      for (const slot of slots) slot.glow.set(0, 0, 0, 0)
      for (const l of loops) l.visible = false
      arcade.visible = flash.visible = false
      return
    }
    shared.uPhase.value.set(wrap(ms, 40), wrap(ms, 30), wrap(ms, 1440))
    shared.uCalm.value.set(1 - smooth(300, 1500, rate), 1 - smooth(300, 1500, rate), 1 - smooth(1e4, 5e4, rate))
    const [front, back, mix] = mapAges(ms, epochMs), hold = 1 - smooth(1e5, 1e6, rate) // 되감기가 깜빡임으로 보이는 속도에서는 지도를 세워 둔다
    shared.uAges.value.set(front * hold, back * hold, hold && mix)
    const list = flares.active(ms).filter(f => euv || f.flux >= 1e-4).slice(0, MAX_FLARES)
    slots.forEach((slot, i) => { if (list[i]) placeFlare(slot, list[i], ms, shared.uCalm.value.z); else slot.glow.set(0, 0, 0, 0) })
    loops.forEach((l, k) => { l.visible = euv && (!k || shared.uAges.value.z > 0) })
    arcade.visible = euv && list.length > 0; flash.visible = list.length > 0
  }
  return { ready, first: first.catch(() => {}), update, failed } // first: 지금 보는 파장을 받았거나 못 받았으면 끝난다
}
