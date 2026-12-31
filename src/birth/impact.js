// 달을 만든 충돌: 미리 돌린 입자 유체 계산(tools/moon/)을 재생하고, 거기서 남은 원반이 작은 위성들로 뭉쳐 달이 되는 과정을 잇는다. 탄생 모드와 본 화면이 함께 쓴다.
// 길이의 단위는 지금 지구의 반지름이고, 모든 자리는 충돌 뒤 지난 시간 h(시간)만의 함수다. 화면 좌표는 +y 가 황도의 북쪽이다.
//  · 닿기 직전(FROM)까지는 두 천체의 원래 모습을 쓰고, 거기서 계산의 끝(end)까지는 입자로 그린다.
//  · 입자 하나가 약 300km 라 그대로 이으면 겉이 물처럼 매끈하다. 식은 껍질과 틈, 뜯긴 가장자리, 잔 파편과 증기는 보기용으로 더한 것이고 움직임은 계산 그대로다.
//  · 계산이 끝나면 원반에 남은 입자마다 그때의 궤도를 그대로 돌린다. 하나를 여러 알갱이로 나누어 흩는 것, 궤도가 둥글고 납작해지는 빠르기, 뭉치는 때와 작은 위성의 수는 보기용이다.
import * as THREE from 'three'
import { ROCK } from '../past/look.js'
import { MOONRISE, smooth } from './model.js'
import { createDust } from './shaders.js'

export const FROM = -.1 // 시간
const SPIN = 2.65 // 원반이 재생 1초에 나아가는 가장 긴 시간. 더 빨리 흐르는 동안에도 도는 것이 보이게 한다
const { abs, atan2, cos, exp, hypot, log10, max, min, sin } = Math
const number = value => ({ value })

export async function loadImpact(base) {
  const get = async name => { const r = await fetch(base + name); if (!r.ok) throw new Error(`${name} (${r.status})`); return r }
  const [head, bytes] = await Promise.all([get('moon/impact.json').then(r => r.json()), get('moon/impact.bin').then(r => new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())])
  return unpack(head, bytes)
}
// 파일의 모양은 tools/moon/pack.py 에 있다
export function unpack(head, buffer) {
  const { count: n, disk, t } = head, F = t.length, size = 4 * F * n, bytes = new Uint8Array(buffer), width = 256, rows = Math.ceil(n / width), layer = width * rows * 4
  const path = new Int16Array(layer * F)
  for (let c = 0; c < 4; c++) for (let f = 0; f < F; f++) for (let i = 0, k = (c * F + f) * n; i < n; i++, k++) {
    const at = f * layer + 4 * i + c, d = bytes[k] | bytes[size + k] << 8
    path[at] = d + (f === 0 ? 0 : f === 1 || c === 3 ? path[at - layer] : 2 * path[at - layer] - path[at - 2 * layer])
  }
  return { ...head, width, rows, path, start: new Int16Array(buffer.slice(2 * size, 2 * size + 8 * n)), orbit: new Float32Array(buffer.slice(2 * size + 8 * n, 2 * size + 8 * n + 24 * disk)) }
}

// ---- 입자의 자리: 계산한 시각 사이는 매끄러운 곡선으로 잇고, 계산이 끝난 뒤에는 궤도를 돈다 ----
const PLACE = /* glsl */`
precision highp float; precision highp int; precision highp isampler2DArray;
uniform isampler2DArray uPath;
uniform int uFrame;
uniform vec4 uKnots; // 앞뒤 네 프레임의 시각
uniform float uH, uDial, uMu, uStep, uEnd, uRound, uFlat, uPull, uNear;
attribute float aId;
attribute vec4 aStart; // 처음 자리(제 천체의 반지름이 1)와 어느 천체인지
attribute vec3 aOrbit, aTurn; // a, e, 기울기와 승교점, 근점 편각, 평균 근점각. 원반에 남지 않으면 a 가 0
ivec4 frame(int f) { int id = int(aId); return texelFetch(uPath, ivec3(id % 256, id / 256, f), 0); }
vec2 state(ivec4 p) { int w = p.w & 0xffff; return vec2(float(w >> 8) / 127.0, float(w >> 4 & 15) / 15.0); } // 달아오른 정도, 성긴 정도
vec3 toScene(vec3 p) { return vec3(p.x, p.z, -p.y); }
vec3 played(out vec2 how) {
  ivec4 b = frame(uFrame), c = frame(uFrame + 1);
  vec3 p0 = vec3(frame(max(uFrame - 1, 0)).xyz), p1 = vec3(b.xyz), p2 = vec3(c.xyz), p3 = vec3(frame(min(uFrame + 2, textureSize(uPath, 0).z - 1)).xyz);
  float dt = uKnots.z - uKnots.y, x = clamp((uH - uKnots.y) / dt, 0.0, 1.0), y = 1.0 - x;
  vec3 m1 = (p2 - p0) * dt / (uKnots.z - uKnots.x), m2 = (p3 - p1) * dt / (uKnots.w - uKnots.y);
  how = mix(state(b), state(c), x);
  return toScene(uStep * (y * y * (1.0 + 2.0 * x) * p1 + x * y * y * m1 + x * x * (3.0 - 2.0 * x) * p2 - x * x * y * m2));
}
// 원반의 물질은 서로 부딪치며 각운동량을 지킨 채 둥글고 납작한 궤도로 바뀐다
vec3 circling(vec3 shape, vec3 turn) {
  float e = shape.y * (1.0 - uRound), a = shape.x * (1.0 - shape.y * shape.y) / (1.0 - e * e), inc = shape.z * (1.0 - uFlat);
  float M = turn.z + sqrt(uMu / (shape.x * shape.x * shape.x)) * uDial, E = M + e * sin(M);
  for (int k = 0; k < 5; k++) E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
  vec2 q = a * vec2(cos(E) - e, sqrt(1.0 - e * e) * sin(E));
  float cw = cos(turn.y), sw = sin(turn.y), cn = cos(turn.x), sn = sin(turn.x), u = q.x * cw - q.y * sw, v = q.x * sw + q.y * cw;
  return toScene(vec3(u * cn - v * cos(inc) * sn, u * sn + v * cos(inc) * cn, v * sin(inc)));
}
vec3 near(vec3 p) { float r = max(length(p), 1.0); return p * (uNear + (1.0 - uNear) * pow(r, uPull - 1.0)); } // 본 화면은 위성의 거리를 줄여 그린다(src/scale.js)
`

// ---- 겉면: 입자를 공으로 그려 깊이를 얻고(1), 앞쪽 공들의 높이와 온기를 섞고(2), 그것을 화면에 한 번에 칠한다(3) ----
const BALL = /* glsl */`${PLACE}
uniform mat4 uEye, uLens;
uniform float uSize, uSink, uUnit, uHigh;
varying vec3 vAt, vStart; varying float vRadius, vHeat, vBody; varying vec2 vLot;
void main() {
  vec2 how; vec3 p = played(how); bool stays = aOrbit.x > 0.0;
  float r = uSize * mix(1.0, 0.7, how.y) * (1.0 - smoothstep(1.2, 3.0, uH) * smoothstep(0.08, 0.30, how.y) * smoothstep(0.80, 1.05, how.x)); // 튄 물질이 흩어진 뒤에 남은 뜨겁고 성긴 것은 증기다. 공이 아니라 안개로만 그린다
  vLot = fract(sin(vec2(aId * 0.137, aId * 0.271) + 1.7) * 4375.85); // 조각마다의 난수
  r *= 1.0 + (0.75 * vLot.x - 0.18) * smoothstep(0.3, 0.6, how.x) * smoothstep(0.0, 0.3, uH); // 부서진 암석은 크고 작은 조각이 섞인다
  if (stays) { if (uH > uEnd) p = circling(aOrbit, aTurn); r *= 1.0 - smoothstep(0.0, 1.0, (uH - uEnd) / 25.0); }
  else r *= 1.0 - uSink; // 지구의 일부가 된 것은 지구의 겉모습 아래로 숨는다
  vec4 at = uEye * vec4(near(p), 1.0);
  vAt = at.xyz; vRadius = r * uUnit; vStart = aStart.xyz; vBody = aStart.w; vHeat = how.x;
  gl_Position = uLens * at;
  gl_PointSize = r > 0.001 ? 2.0 * vRadius * uHigh / max(-at.z, 1e-6) : 0.0;
  if (r <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const DEPTH = /* glsl */`
uniform mat4 uLens; varying vec3 vAt; varying float vRadius;
out vec4 color;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; float d = dot(c, c);
  if (d > 0.33) discard; // 홀로 떨어진 입자가 (3)에서 칠해지는 크기와 같다. 더 크면 둘레에 검은 고리가 남는다
  float z = vAt.z + 0.6 * vRadius * (1.0 - d);
  gl_FragDepth = 0.5 + 0.5 * (uLens[2][2] * z + uLens[3][2]) / -z;
  color = vec4(1.0);
}`
const BLEND = /* glsl */`
precision highp sampler2D;
uniform mat4 uLens; uniform sampler2D uDepth; uniform vec2 uPixels; uniform float uMid, uUnit;
varying vec3 vAt, vStart; varying float vRadius, vHeat, vBody; varying vec2 vLot;
layout(location = 0) out vec4 oSlope; layout(location = 1) out vec4 oStart; layout(location = 2) out vec4 oRest; layout(location = 3) out vec4 oLot;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0; float d = dot(c, c), in1 = 1.0 - d;
  if (d > 1.0) discard;
  float z = vAt.z + 0.6 * vRadius * in1, front = texture(uDepth, gl_FragCoord.xy / uPixels).r;
  float seen = uLens[3][2] / (2.0 * front - 1.0 + uLens[2][2]); // 앞쪽 겉면의 깊이(카메라에서 잰 음수가 아닌 거리)
  if (-z > seen + 1.7 * vRadius || front < 1.0 && -z < seen - 0.5 * vRadius) discard;
  // 섞은 높이 Σwz/Σw 의 기울기를 바로 구할 수 있게 w 와 wz 의 기울기도 더해 둔다. 높이는 이 화소의 앞쪽 겉면에서 재어 자릿수를 아낀다. 길이의 단위는 지구 반지름
  c.y = -c.y;
  float w = in1 * in1 + 0.001, r = vRadius / uUnit, up = (z + seen) / uUnit; vec2 dw = -4.0 * in1 * c / r;
  oSlope = vec4(dw * up - 1.2 * c * w, up * w, w);
  oStart = vec4(vStart * w, vHeat * w);
  oRest = vec4(vBody * w, (-z - uMid) / uUnit * w, dw * r);
  float k = pow(in1, 10.0) * exp(clamp(5.0 * (z + seen) / vRadius, -8.0, 4.0)); // 가장 앞의 조각이 거의 다 차지하게 한다. Σk²/(Σk)² 가 1 이면 조각의 안, 작으면 조각들 사이의 틈이다
  oLot = vec4(vLot * k, k, k * k);
}`
const PAINT = /* glsl */`
precision highp sampler2D;
uniform sampler2D uSlope, uStart, uRest, uLot; uniform vec2 uPixels, uLens, uShift; // uShift: 패널을 피해 옮긴 화면의 가운데
 uniform float uBroken; uniform vec3 uSunward, uEarthA, uEarthB, uTheiaA, uTheiaB; uniform vec4 uTurn; uniform mat4 uBack; uniform vec2 uSwing; uniform float uTime, uMid, uUnit, uBase, uDim, uGrain, logDepthBufFC;
${ROCK}
vec3 turned(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec2 uv = gl_FragCoord.xy / uPixels; vec4 n4 = texture2D(uSlope, uv);
  if (n4.a < 0.3) discard;
  vec4 s4 = texture2D(uStart, uv) / n4.a, r4 = texture2D(uRest, uv) / n4.a;
  vec3 normal = normalize(vec3(r4.zw * (n4.z / n4.a) / uGrain - n4.xy / n4.a, 1.0)), s = s4.xyz; float body = clamp(r4.x, 0.0, 1.0), z = max(uMid + r4.y * uUnit, 1e-6);
  if (body < 0.5) s = turned(s, uTurn);
  // 지구와 함께 도는 자리. 뒤섞여 처음의 무늬가 남지 않은 곳에 새 무늬를 준다
  vec3 here = (uBack * vec4((uv * 2.0 - 1.0 + uShift) * uLens * z, -z, 1.0)).xyz; float far = length(here);
  vec3 cam = (uBack * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float miss = length(cross(cam, normalize(here - cam))); // 시선이 지구 가운데를 비켜 가는 거리
  here.xz = vec2(here.x * uSwing.x - here.z * uSwing.y, here.x * uSwing.y + here.z * uSwing.x);
  vec3 p = normalize(s + 1e-5) + max(0.0, 0.88 - length(s)) * 4.0; // 속에서 드러난 암석은 겉과 다른 무늬가 되게 한다
  float torn = length(fwidth(p)), mixed = smoothstep(0.05, 0.25, torn), mixedFine = smoothstep(0.02, 0.08, torn); // 뒤섞여 무늬가 화소보다 잘아지는 곳
  vec3 q = here * 1.4 + 11.0; float n = mix(oldFbm(p * 2.1 + 5.0), oldFbm(q * 1.5), mixed), fine = mix(oldFbm(p * 9.0 + 40.0), oldFbm(q * 6.0 + vec3(0.0, uTime * 0.05, 0.0)), mixedFine), mu = max(normal.z, 0.0);
  float broken = smoothstep(0.3, 0.6, s4.w) * uBroken, grit = oldFbm(q * 17.0 + 3.0);
  // 조각의 자리를 흔들어 읽어 둥근 공이 아니라 모난 조각이 되게 한다
  vec3 jag = q * 22.0; vec4 l4 = texture2D(uLot, uv + (vec2(oldNoise(jag) + 0.5 * oldNoise(jag * 2.3), oldNoise(jag + 31.0) + 0.5 * oldNoise(jag * 2.3 + 31.0)) - 0.75) * 0.55 * uGrain * uUnit / (z * uLens));
  // 부서진 암석: 조각마다 기울기와 식은 정도가 다르고, 틈으로 뜨거운 속이 보인다
  vec2 lot = l4.xy / max(l4.z, 1e-6); float gap = 1.0 - smoothstep(0.42, 0.62, l4.w / max(l4.z * l4.z, 1e-6) + 0.5 * (grit - 0.5));
  float away = broken * smoothstep(1.15, 1.45, far), bite = oldFbm(here * 7.0 + 60.0);
  if (miss > 1.0 && n4.a < 0.3 + broken * 0.9 * smoothstep(0.35, 0.65, grit) + away * 5.0 * smoothstep(0.46, 0.66, bite)) discard; // 가장자리가 깨진 모양이고, 지구를 떠난 덩어리는 더 성기게 뜯긴다. 지구의 앞에서는 뒤가 뚫려 보이므로 그대로 둔다
  normal = normalize(normal + broken * vec3((lot - 0.5) * 1.1 + (vec2(grit, fine) - 0.5) * 0.9, 0.0));
  vec3 face = mix(oldFace(uEarthA, uEarthB, n, fine), oldFace(uTheiaA, uTheiaB, n, fine), body);
  float heat = max(s4.w, uBase * (1.0 - body)), skin = broken * (1.0 - 0.6 * smoothstep(1.1, 1.8, s4.w)) * smoothstep(1.0, 2.2, n4.a); // 끓는 곳에는 껍질이 생기지 못한다. 홀로 날아가는 조각은 달아오른 채로 둔다
  gap *= smoothstep(0.42, 0.62, oldFbm(q * 3.0 + 20.0)); // 틈은 군데군데 벌어진다
  float crust = smoothstep(0.40, 0.58, 0.12 * lot.x + 1.0 * n + 0.6 * fine - 0.34 + 0.10 * away) * (1.0 - gap); // 식어서 굳은 껍질
  vec3 glow = oldLava(heat, n, fine, mu); glow = mix(glow, glow * (0.20 + 0.18 * lot.y) * vec3(1.0, 0.62, 0.45), skin * crust) + skin * gap * vec3(0.35, 0.13, 0.02) * min(heat, 1.3);
  gl_FragColor = vec4(face * (uDim + (1.0 - uDim) * max(dot(normal, uSunward), 0.0)) + glow * (1.0 - 0.35 * broken * (1.0 - mu)), miss < 1.0 ? 1.0 : smoothstep(0.3, 0.6, n4.a));
  gl_FragDepth = log2(1.0 + z) * logDepthBufFC * 0.5;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// ---- 겉면이 되지 못하고 흩어지는 것: 입자 하나를 여러 알갱이로 나누어 더해 그린다 ----
const flung = /* glsl */`${PLACE}
attribute vec4 aSeed; // 흩어지는 방향과 난수
uniform float uSize, uSink;
float left(vec3 p, vec2 how) { return smoothstep(1.12, 1.35, length(p)) * smoothstep(0.35, 0.6, how.x) * smoothstep(0.1, 0.5, uH); } // 지구를 떠난 부서진 암석인가
`
// 증기와 먼지. 더해 그린다
const MIST = 3
const mist = /* glsl */`${flung}
void main() {
  vec2 how; vec3 pos = played(how);
  float loose = how.y * how.y, off = left(pos, how) * (1.0 - loose);
  pos = near(pos + aSeed.xyz * uSize * mix(0.75 * (0.6 + 6.0 * loose), 2.6, off));
  vHeat = how.x;
  vAlpha = max(loose * (0.25 + 0.75 * aSeed.w) * smoothstep(0.35, 1.1, how.x) * smoothstep(0.0, 0.15, uH) * mix(0.25 + 0.75 * uNear, 0.38, smoothstep(1.2, 3.0, uH)), 0.04 * off) * (1.0 - uSink);
  float size = uSize * mix(0.75 * (0.5 + 2.2 * aSeed.w * aSeed.w), 2.4, off);`
const glowing = /* glsl */`
  vec3 color = mix(vec3(0.55, 0.09, 0.02), vec3(1.0, 0.42, 0.12), smoothstep(0.3, 1.1, vHeat)) + vec3(0.2, 0.4, 0.5) * smoothstep(1.1, 1.9, vHeat);
  gl_FragColor = vec4(color, soft * vAlpha * 0.38);`
// 잔 파편. 하나하나가 불투명한 조각이고, 작은 것일수록 많고 멀리 흩어지며 빨리 식는다
const CHIPS = 5
const chips = /* glsl */`${flung}
void main() {
  vec2 how; vec3 pos = played(how);
  float luck = aSeed.w * aSeed.w, off = left(pos, how);
  pos = near(pos + aSeed.xyz * uSize * (4.6 - 3.2 * luck) * (1.0 + 2.0 * how.y));
  vHeat = how.x * (0.25 + 0.85 * fract(aSeed.w * 57.3));
  vAlpha = off * (1.0 - uSink);
  float size = uSize * (0.10 + 0.34 * luck * luck) * smoothstep(0.0, 0.3, vAlpha);`
const shard = /* glsl */`
  if (d > 0.9) discard;
  vec3 color = mix(vec3(0.10, 0.075, 0.06) * (1.3 - d), mix(vec3(0.40, 0.05, 0.01), vec3(1.0, 0.44, 0.12), smoothstep(0.4, 1.0, vHeat)), smoothstep(0.25, 0.5, vHeat));
  gl_FragColor = vec4(color, vAlpha);`
// 원반: 계산이 끝난 자리에서 시작해 도는 빠르기의 차이로 저절로 고리로 펴진다
const disk = /* glsl */`${PLACE}
attribute vec4 aSeed; // 셋은 -1~1 의 정규 난수, 넷째는 0~1
uniform float uLate;
void main() {
  float apart = smoothstep(0.0, 1.0, (uH - uEnd) / 9.0);
  vec3 shape = aOrbit, turn = aTurn;
  shape.x *= 1.0 + aSeed.x * mix(0.02, 0.15, apart); shape.y *= 1.0 - 0.5 * apart * aSeed.w; shape.z += aSeed.y * mix(0.008, 0.03, apart);
  turn.z += aSeed.z * (mix(0.05, 0.6, apart) + 2.6 * smoothstep(6.0, 40.0, uH - uEnd)); // 고르게 섞여 감긴 줄무늬가 풀린다
  vec3 pos = circling(shape, turn);
  float a = shape.x * (1.0 - shape.y * shape.y), luck = fract(aSeed.w * 91.7), r = length(pos);
  // 로슈 한계(2.9) 밖의 물질은 몇 주에서 몇 달 사이에 뭉쳐 없어지고, 안쪽은 천천히 지구로 떨어지거나 밖으로 퍼져 달에 붙는다
  float left = a > 2.9 ? 1.0 - smoothstep(2.0 + 0.9 * luck, 2.5 + 1.1 * luck, uLate) : 1.0 - smoothstep(3.2 + 1.8 * luck, 4.2 + 1.8 * luck, uLate);
  vAlpha = smoothstep(-0.6, 3.0, uH - uEnd) * left * smoothstep(0.99, 1.06, r) * smoothstep(9.0, 6.0, a) * (0.35 + 0.65 * luck);
  vHeat = (1.0 - smoothstep(1.2, 3.6, uLate + 0.35 * luck + 0.12 * (a - 2.0))) * smoothstep(5.5, 1.5, a);
  pos = near(pos);
  float size = (0.035 + 0.10 * aSeed.w * aSeed.w) * (0.6 + 0.4 * uNear) * (1.0 + 0.7 * vHeat);
`
const dusty = /* glsl */`
  gl_FragColor = vec4(mix(vec3(0.34, 0.27, 0.22), mix(vec3(0.70, 0.13, 0.02), vec3(1.0, 0.46, 0.14), vHeat), smoothstep(0.0, 0.25, vHeat)), soft * vAlpha * (0.32 - 0.17 * vHeat));`
// 작은 위성의 둘레에서 그리로 모여드는 물질: 고리처럼 고르게 퍼져 있던 것이 활 모양으로, 다시 덩어리로 줄어든다
const SEEDS = 9
const stream = /* glsl */`${PLACE}
attribute vec4 aSeed; // 어느 위성인지, 경도의 차, 거리의 차, 난수
uniform vec4 uSeeds[${SEEDS}]; // 경도, 거리, 높이, 모인 정도
uniform float uLate;
void main() {
  vec4 to = uSeeds[int(aSeed.x)]; float open = pow(1.0 - to.w, 1.6), wide = aSeed.z * (0.03 + 0.75 * open);
  float lon = to.x + aSeed.y * 3.1416 * open - wide * 1.8 * (1.0 - open), r = to.y + wide;
  vec3 pos = near(vec3(r * cos(lon), to.z + 0.05 * open * sin(aSeed.w * 97.0), -r * sin(lon)));
  vAlpha = smoothstep(1.7, 2.3, uLate) * (1.0 - smoothstep(0.35, 0.9, to.w)) * (0.4 + 0.6 * aSeed.w);
  vHeat = 0.4 * (1.0 - smoothstep(2.2, 3.4, uLate));
  float size = (0.03 + 0.07 * aSeed.w * aSeed.w) * (0.6 + 0.4 * uNear);`

// 위성들: 처음 거리(지구 반지름), 모이기 시작하는 때와 다 모이는 때와 달에 합쳐지는 때(log10 시간), 달에 대한 질량
const MOONLETS = [[3.05, 2.05, 2.75, 3.62, .06], [3.4, 2.0, 2.65, 3.05, .10], [4.15, 2.0, 2.7, 3.22, .12], [4.5, 2.1, 2.8, 3.42, .09], [4.9, 2.1, 2.85, 3.56, .08], [5.35, 2.15, 2.95, 3.76, .07], [5.8, 2.2, 3.0, 3.9, .05], [2.95, 2.3, 3.1, 4.05, .05]]
const HEART = [2.0, 2.75] // 달의 씨앗이 모이는 때

// 해가 비추는 암석 공. 무늬와 녹은 빛깔은 본 화면의 옛 천체(src/past/look.js)와 같다
export function createRock(detail) {
  const u = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uHeat: number(0), uSun: { value: new THREE.Vector3() } }
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, detail, detail / 2), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vP, vN, vE; void main() { vP = position; vN = mat3(modelMatrix) * position; vec4 w = modelMatrix * vec4(position, 1.0); vE = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}',
    fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec3 vP, vN, vE; uniform vec3 uA, uB, uSun; uniform float uHeat;\n${ROCK}
      void main() { vec3 p = normalize(vP), n = normalize(vN); float big = oldFbm(p * 2.1 + 5.0), fine = oldFbm(p * 9.0 + 40.0);
        gl_FragColor = vec4(oldFace(uA, uB, big, fine) * (0.012 + 0.988 * max(dot(n, uSun), 0.0)) + oldLava(uHeat, big, fine, max(dot(n, normalize(vE)), 0.0)), 1.0);
        #include <logdepthbuf_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }))
  return { mesh, set({ a, b, heat, sun, size }) { u.uA.value.copy(a); u.uB.value.copy(b); u.uHeat.value = heat; u.uSun.value.copy(sun); mesh.scale.setScalar(size) } }
}

// clock(h): 그 시각까지 재생에 걸리는 초
export function createImpact({ renderer, parent, random, base, data, clock }) {
  const group = new THREE.Group(), { count: n, disk: nd, t: T, width, rows } = data, end = T.at(-1)
  parent.add(group)
  // 도는 시계: 화면의 시간이 SPIN 보다 빨라지면 그 빠르기에서 멈춘다
  const pace = h => .02 / (clock(h + .01) - clock(h - .01))
  let from = end
  while (pace(from) < SPIN) from *= 1.02
  const dial = h => (h < from ? h : from + SPIN * (clock(h) - clock(from))) - end

  const path = new THREE.DataArrayTexture(data.path, width, rows, T.length)
  Object.assign(path, { format: THREE.RGBAIntegerFormat, type: THREE.ShortType, internalFormat: 'RGBA16I', needsUpdate: true })
  const U = { uPath: { value: path }, uFrame: number(0), uKnots: { value: new THREE.Vector4() }, uH: number(0), uDial: number(0), uMu: number(data.mu), uStep: number(data.step), uEnd: number(end), uRound: number(0), uFlat: number(0), uPull: number(1), uNear: number(1), uSize: number(data.size * 1.7), uSink: number(0), uLate: number(0) }

  // 꼭짓점마다의 값. owner(k): k 번째 꼭짓점이 따르는 입자
  const turnOf = (i, k) => i < nd ? [0, 1, 2].map(j => data.orbit[6 * i + k + j]) : [0, 0, 0]
  const startOf = i => { const [x, y, z, body] = data.start.subarray(4 * i, 4 * i + 4); return [x / 16384, z / 16384, -y / 16384, body] } // 계산은 z 가, 화면은 y 가 북쪽이다
  const fields = (owner, seed) => [['aId', 1, k => [owner(k)]], ['aOrbit', 3, k => turnOf(owner(k), 0)], ['aTurn', 3, k => turnOf(owner(k), 3)], seed ? ['aSeed', 4, seed] : ['aStart', 4, k => startOf(owner(k))]]
  const bell = () => (random() + random() + random()) / 1.5 - 1
  const uniforms = { ...base, ...U }

  // (1), (2) 를 그리는 작은 장면
  const ball = { ...U, uEye: { value: new THREE.Matrix4() }, uLens: { value: new THREE.Matrix4() }, uUnit: number(1), uHigh: number(1), uMid: number(1), uPixels: { value: new THREE.Vector2(1, 1) }, uDepth: { value: null } }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3))
  for (const [name, size, fill] of fields(k => k)) {
    const a = new Float32Array(n * size)
    for (let k = 0; k < n; k++) a.set(fill(k), k * size)
    g.setAttribute(name, new THREE.BufferAttribute(a, size))
  }
  const points = fragmentShader => { const p = new THREE.Points(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: ball, vertexShader: BALL, fragmentShader })); p.frustumCulled = false; return p }
  const first = points(DEPTH), second = points(BLEND), blank = new THREE.Camera()
  Object.assign(second.material, { depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor })
  const front = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) })
  const blend = new THREE.WebGLRenderTarget(1, 1, { count: 4, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  ball.uDepth.value = front.depthTexture

  const paint = { uSlope: { value: blend.textures[0] }, uGrain: U.uSize, uStart: { value: blend.textures[1] }, uRest: { value: blend.textures[2] }, uLot: { value: blend.textures[3] }, uLens: { value: new THREE.Vector2() }, uShift: { value: new THREE.Vector2() }, uBack: { value: new THREE.Matrix4() }, uSwing: { value: new THREE.Vector2(1, 0) }, uTime: U.uH, uBroken: number(0), uPixels: ball.uPixels, uMid: ball.uMid, uUnit: ball.uUnit, uBase: number(0), uDim: number(.012), uSunward: { value: new THREE.Vector3() }, uTurn: { value: new THREE.Vector4(0, 0, 0, 1) },
    uEarthA: { value: new THREE.Color() }, uEarthB: { value: new THREE.Color() }, uTheiaA: { value: new THREE.Color() }, uTheiaB: { value: new THREE.Color() } }
  const skin = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)),
    new THREE.ShaderMaterial({ uniforms: paint, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: '#include <common>\n' + PAINT, transparent: true }))
  skin.frustumCulled = false
  skin.renderOrder = -.5

  // 지구의 겉이 도는 각. 적도 둘레 입자들의 각속도를 쌓는다. 겉의 새 무늬가 함께 돌게 한다
  const swing = [0], layer = 4 * width * rows
  for (let f = 1; f < T.length; f++) {
    let sum = 0, all = 0
    for (let i = nd; i < n; i += 3) {
      const a = (f - 1) * layer + 4 * i, b = f * layer + 4 * i, [x, y, z] = [0, 1, 2].map(k => data.path[a + k] * data.step), X = data.path[b] * data.step, Y = data.path[b + 1] * data.step, d = hypot(x, y)
      if (d > .8 && d < 1.1 && abs(z) < .4) { sum += atan2(x * Y - y * X, x * X + y * Y); all++ }
    }
    swing.push(swing[f - 1] + sum / max(all, 1))
  }
  const steam = createDust(n * MIST, fields(k => k % n, () => [bell(), bell(), bell(), random()]), uniforms, mist, glowing, true)
  const rubble = createDust(n * CHIPS, fields(k => k % n, () => [bell(), bell(), bell(), random()]), uniforms, chips, shard, true)
  Object.assign(rubble.material, { blending: THREE.NormalBlending, depthWrite: true })
  const copies = Math.ceil(36000 / nd), dust = createDust(nd * copies, fields(k => k % nd, k => k < nd ? [0, 0, 0, random()] : [bell(), bell(), bell(), random()]), uniforms, disk, dusty, true)
  const seeds = Array.from({ length: SEEDS }, () => new THREE.Vector4()), gather = createDust(SEEDS * 1400, [['aSeed', 4, k => [k % SEEDS, 2 * random() - 1, bell(), random()]]], { ...uniforms, uSeeds: { value: seeds } }, stream, dusty, true)
  const moonlets = MOONLETS.map(() => createRock(24)), grey = { a: new THREE.Color('#5f5a55'), b: new THREE.Color('#8f8983') }
  // 부딪친 자리의 섬광
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uPower: number(0) }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vP; void main() { vP = position.xy; float s = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xyz -= normalize(mv.xyz) * 0.45 * s; mv.xy += position.xy * s; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
    fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec2 vP; uniform float uPower; void main() { float d = length(vP); if (d > 1.0) discard; float g = pow(1.0 - d, 3.0) * 0.5 + 0.02 / (d * d + 0.02) * (1.0 - d); gl_FragColor = vec4(mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.92, 0.8), g), g * uPower);\n#include <logdepthbuf_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }))
  flash.renderOrder = 2
  group.add(skin, rubble, steam, dust, gather, ...moonlets.map(m => m.mesh), flash)

  const size = new THREE.Vector2(), lens = new THREE.Matrix4(), eye = new THREE.Vector3(), clear = new THREE.Color()
  const last = { h: NaN }
  return {
    group, end,
    // 두 천체의 원래 모습 대신 입자로 그리는 동안인가. 끝에서는 지구가 먼저 돌아오고 입자가 그 아래로 숨는다
    covers: h => h >= FROM && h < end - 1.5,
    // h: 충돌 뒤 시간, unit: 지구 반지름의 화면 길이, near, pull: 거리를 줄이는 정도(near 가 1 이면 그대로), sun: 태양 쪽 방향, moon: 달의 자리(unit 의 배수)와 실제 거리,
    // spin: FROM 때 지구의 자세(그때의 무늬를 이어받는다), heat0: 그때 지구가 달아오른 정도, earth, theia: { a, b, heat } 두 천체의 그때 모습
    update(h, { unit, near, pull, sun, moon, spin, heat0, earth, theia }) {
      group.visible = h >= FROM && h < 3e6
      if (!group.visible) return
      group.scale.setScalar(unit)
      const late = log10(max(h, 1)), playing = h < end + 25
      if (last.h !== h) {
        last.h = h
        U.uH.value = h; U.uDial.value = dial(h); U.uLate.value = late
        const f = U.uFrame.value = min(T.length - 2, max(0, T.findLastIndex(t => t <= h)))
        U.uKnots.value.set(T[max(0, f - 1)] - (f ? 0 : .05), T[f], T[f + 1], T[min(T.length - 1, f + 2)] + (f + 2 < T.length ? 0 : .3))
        U.uRound.value = smooth(1.05, 2, late); U.uFlat.value = .9 * smooth(1.05, 2.2, late)
        const turned = swing[f] + (swing[f + 1] - swing[f]) * min(1, max(0, (h - T[f]) / (T[f + 1] - T[f])))
        paint.uSwing.value.set(cos(turned), sin(turned)); paint.uBroken.value = smooth(0, .15, h)
        U.uSink.value = smooth(end - 1.5, end, h)
        U.uSize.value = data.size * (2.2 - .5 * smooth(0, .3, h)) // 부딪치기 전에는 더 크게 겹쳐 겉을 매끈하게 한다
      }
      U.uNear.value = near
      U.uPull.value = 1 + (pull - 1) * smooth(1.2, 2.2, late) // 충돌하는 동안은 실제 비율대로 그린다
      skin.visible = playing
      steam.visible = rubble.visible = h > 0 && h < end
      dust.visible = h > end - .6 && late < 6.1
      gather.visible = late > 1.7 && late < 4.2
      flash.visible = h > -.02 && h < 1.5
      if (flash.visible) {
        flash.position.set(.93, 0, -.35 * max(h, 0))
        flash.scale.setScalar(1.1 + 1.2 * smooth(0, .3, h))
        flash.material.uniforms.uPower.value = smooth(-.02, .03, h) * (.25 * exp(-h / .5) + .95 * exp(-h / .12))
      }
      paint.uSunward.value.copy(sun)
      paint.uTurn.value.set(-spin.x, -spin.y, -spin.z, spin.w)
      paint.uEarthA.value.copy(earth.a); paint.uEarthB.value.copy(earth.b); paint.uTheiaA.value.copy(theia.a); paint.uTheiaB.value.copy(theia.b)
      paint.uBase.value = heat0 + (earth.heat - heat0) * smooth(4, end - 1.5, h) // 부딪친 자리의 열은 입자가 나르고, 끝에서만 지구의 겉모습에 맞춘다

      // 작은 위성. 달에 합쳐지는 때에 달과 같은 쪽에 오도록 거꾸로 돌려 둔다
      for (const m of moonlets) m.mesh.visible = false
      if (gather.visible) {
        const now = clock(h), [mx, my, mz] = moon.at, lon = atan2(-mz, mx), far = hypot(mx, my, mz), squeeze = r => r * (near + (1 - near) * r ** (U.uPull.value - 1))
        seeds[SEEDS - 1].set(lon, moon.real, my / max(far, 1e-9) * moon.real, smooth(...HEART, late))
        MOONLETS.forEach(([r, start, stop, join, m], k) => {
          const left = now - clock(10 ** join), to = smooth(-1.1, 0, left), a = r + (moon.real - r) * to, angle = lon + MOONRISE * ((r / 3.8) ** -1.5 - 1) * left, tall = my / max(far, 1e-9) * a * to, got = smooth(start, stop, late)
          seeds[k].set(angle, a, tall, got)
          if (left >= 0 || got <= .02) return
          const d = squeeze(a) / a
          moonlets[k].mesh.visible = true
          moonlets[k].mesh.position.set(a * d * cos(angle), tall * d, -a * d * sin(angle))
          moonlets[k].mesh.rotation.set(k, 2 * k, 0) // 무늬가 서로 다르게
          moonlets[k].set({ ...grey, sun, size: .273 * Math.cbrt(m * got), heat: max(.3, .9 - .25 * (late - 2)) + .4 * smooth(-.35, 0, left) })
        })
      }
    },
    // 본 그림을 그리기 바로 앞에 부른다. 겉면의 깊이와 기울기를 작은 그림에 모은다
    prepare(camera) {
      if (!group.visible || !skin.visible) return
      renderer.getDrawingBufferSize(size)
      if (!ball.uPixels.value.equals(size)) front.setSize(size.x, size.y), blend.setSize(size.x, size.y), ball.uPixels.value.copy(size)
      group.updateWorldMatrix(true, false)
      ball.uEye.value.multiplyMatrices(camera.matrixWorldInverse, group.matrixWorld)
      const unit = group.matrixWorld.getMaxScaleOnAxis(), e = lens.copy(camera.projectionMatrix).elements, mid = -eye.setFromMatrixPosition(ball.uEye.value).z, zn = max(.02 * unit, mid - 16 * unit), zf = max(mid, 0) + 16 * unit
      e[10] = -(zf + zn) / (zf - zn); e[14] = -2 * zf * zn / (zf - zn)
      ball.uLens.value.copy(lens)
      paint.uBack.value.copy(ball.uEye.value).invert(); paint.uLens.value.set(1 / e[0], 1 / e[5]); paint.uShift.value.set(e[8], e[9])
      ball.uUnit.value = unit; ball.uMid.value = mid; ball.uHigh.value = size.y / 2 * e[5]
      // 겉면의 방향은 카메라에서 본 것이다
      paint.uSunward.value.transformDirection(camera.matrixWorldInverse)
      const alpha = renderer.getClearAlpha(); renderer.getClearColor(clear)
      renderer.setClearColor(0, 0)
      renderer.setRenderTarget(front); renderer.clear(); renderer.render(first, blank)
      renderer.setRenderTarget(blend); renderer.clear(); renderer.render(second, blank)
      renderer.setRenderTarget(null)
      renderer.setClearColor(clear, alpha)
    },
  }
}
// 겉면을 섞으려면 소수로 된 그림에 더해 그릴 수 있어야 한다
export const canDraw = renderer => renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
