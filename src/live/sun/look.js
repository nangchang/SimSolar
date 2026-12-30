// 실시간 태양의 겉모습. 자기장(flux.js)에서 흑점과 밝은 무늬를 그린다. 색은 화면용(sRGB) 값으로 만든 뒤 마지막에 선형으로 바꿔 넘긴다.
import * as THREE from 'three'
import { createBodyGeometry } from '../../geo.js'
import { DRIFT, GRANULES, NOISE, OUT } from '../../sunglsl.js'

const TURNOVER = 12 // 흑점의 잔모양을 새로 고르는 주기(일)
const VERT = /* glsl */`
varying vec3 vP, vN, vV;
void main() { vP = position; vN = normalMatrix * position; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = v.xyz; gl_Position = projectionMatrix * v; }`
const FRAG = /* glsl */`
#include <common>
varying vec3 vP, vN, vV;
uniform sampler2D uField; // 앞 걸음과 다음 걸음의 자기장(가우스)
uniform float uPart; // 두 걸음 사이의 자리(0~1)
uniform bool uMagnetic;
uniform vec4 uAge; // 잔모양 두 벌의 나이(일)와 몇 번째 벌인지
uniform vec3 uPhase;
${NOISE}${DRIFT}${GRANULES}
vec4 weights(float t) { return vec4(-t * (t - 1.) * (t - 2.) / 6., (t + 1.) * (t - 1.) * (t - 2.) / 2., -(t + 1.) * t * (t - 2.) / 2., (t + 1.) * t * (t - 1.) / 6.); }
float gauss(vec3 p) { // 32비트 텍스처는 하드웨어 보간이 안 되는 기기가 많아 직접 섞는다
  ivec2 n = textureSize(uField, 0);
  vec2 at = vec2(atan(-p.z, p.x) / PI2 + .5, asin(clamp(p.y, -1., 1.)) / PI + .5) * vec2(n) - .5, f = fract(at);
  ivec2 c = ivec2(floor(at)); vec4 wx = weights(f.x), wy = weights(f.y); vec2 s = vec2(0.);
  for (int a = 0; a < 4; a++) for (int b = 0; b < 4; b++) {
    ivec2 i = c + ivec2(b, a) - 1;
    if (i.y < 0) i = ivec2(i.x + n.x / 2, -1 - i.y); else if (i.y >= n.y) i = ivec2(i.x + n.x / 2, 2 * n.y - 1 - i.y); // 극을 넘으면 반대편 경도다
    s += wx[b] * wy[a] * texelFetch(uField, ivec2((i.x + n.x) % n.x, i.y), 0).xy;
  }
  return mix(s.x, s.y, uPart);
}
vec3 back(vec3 p, float days) { float a = drift(p.y) * days, c = cos(a), s = sin(a); return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); } // days 전에 있던 자리
float clump(vec3 q) { return .6 * noise(q * 34.) + .4 * noise(q * 81. + 9.); }
float web(vec3 q) { // 초대형 쌀알무늬(약 3만 km)의 가장자리에서 1
  q += .012 * (vec3(noise(q * 60.), noise(q * 60. + 31.), noise(q * 60. + 67.)) - .5); q *= 26.;
  vec3 c = floor(q), f = q - c; float a = 9., b = 9.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 o = vec3(x, y, z), r = o + hash3(c + o + 50.) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else b = min(b, d); }
  return 1. - smoothstep(.0, .35, sqrt(b) - sqrt(a));
}
void main() {
  vec3 p = normalize(vP), col;
  float mu = max(dot(normalize(vN), normalize(-vV)), 0.), px = length(fwidth(vP)), B = gauss(p), size = abs(B);
  // 잔모양은 표면과 함께 돌고, 오래되어 늘어지기 전에 새것으로 서서히 바뀐다(보기용)
  vec3 q0 = back(p, uAge.x) + 7. * uAge.z, q1 = back(p, uAge.y) + 7. * uAge.w + 3.;
  float w = abs(2. * uAge.x / ${TURNOVER.toFixed(1)}), even = 1. / sqrt(w * w + (1. - w) * (1. - w)); // 나이가 0일 때 가장 진하다
  if (uMagnetic) {
    float net = mix(web(q0), web(q1), w), v = B * mix(.35 + 1.5 * net, 1., smoothstep(60., 300., size)), x = sqrt(min(abs(v) / 320., 1.));
    col = mix(vec3(.115, .12, .145), v > 0. ? vec3(1., .8, .42) : vec3(.36, .66, 1.), x) * (.55 + .45 * mu);
  } else {
    vec3 limb = 1. - vec3(.26, .55, .86) * (1. - mu); // sun.js 의 가시광과 같은 색
    float grain = 1. - smoothstep(.25, .7, px * 480.), cells = grain > 0. ? mix(1., granules(p * 480.), grain) : 1.;
    col = vec3(1., .92, .68) * limb * pow(vec3(.97 * cells), vec3(.6, 1., 1.5));
    float n = .5 + even * ((1. - w) * (clump(q0) - .5) + w * (clump(q1) - .5)), s = size * max(0., 4.2 * (n - .28)) + 45. * (noise(p * 260.) - .5) * smoothstep(100., 300., size);
    float edge = 40. + 9000. * px, shade = smoothstep(430. - edge, 430. + edge, s), core = smoothstep(1000. - 2. * edge, 1000. + 2. * edge, s);
    float net = size > 12. ? mix(web(q0), web(q1), w) : 0.;
    col *= 1. + .55 * pow(1. - mu, 1.5) * smoothstep(12., 160., size) * (.35 + .65 * net) * (1. - shade); // 자기장이 모인 곳은 가장자리에서 밝게 보인다
    col *= mix(vec3(1.), vec3(.78, .66, .5), shade) * mix(vec3(1.), vec3(.3, .2, .16), core);
  }
  gl_FragColor = vec4(col, 1.);
  ${OUT}
}`
const GLOW_FRAG = /* glsl */`
#include <common>
varying vec3 vP; flat varying vec3 vCam;
void main() {
  vec3 d = normalize(vP - vCam); float h = max(length(cross(vCam, d)) - 1., 0.);
  gl_FragColor = vec4(vec3(1., .62, .28) * (.3 * exp(-h / .03) + .12 * exp(-h / .18)) * (1. - smoothstep(.3, .58, h)), 1.);
  ${OUT}
}`

export function createLook({ nx, ny }) {
  const data = new Float32Array(2 * nx * ny), texture = new THREE.DataTexture(data, nx, ny, THREE.RGFormat, THREE.FloatType)
  const u = { uField: { value: texture }, uPart: { value: 0 }, uMagnetic: { value: false }, uAge: { value: new THREE.Vector4() }, uPhase: { value: new THREE.Vector3() } }
  const mesh = new THREE.Mesh(createBodyGeometry(), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, toneMapped: false }))
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 96, 48), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fragmentShader: GLOW_FRAG,
    vertexShader: 'varying vec3 vP; flat varying vec3 vCam; void main() { vP = position; vCam = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }' }))
  return {
    mesh, glow,
    set(k, field) { for (let i = 0; i < field.length; i++) data[2 * i + k] = field[i]; texture.needsUpdate = true }, // k: 0 앞 걸음, 1 다음 걸음
    shift() { for (let i = 0; i < data.length; i += 2) data[i] = data[i + 1] },
    add(k, now, was) { for (let i = 0; i < now.length; i++) data[2 * i + k] += now[i] - was[i] },
    update(part, days, magnetic) {
      const turn = x => [(x - Math.floor(x) - .5) * TURNOVER, Math.floor(x) % 97], [a, i] = turn(days / TURNOVER + .5), [b, j] = turn(days / TURNOVER)
      u.uAge.value.set(a, b, i, j)
      u.uPart.value = part; u.uMagnetic.value = magnetic; glow.visible = !magnetic
    },
  }
}
