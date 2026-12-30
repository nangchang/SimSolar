// 옛 모습: 지금의 표면 사진을 쓸 수 없는 때에 만들어 낸 표면을 덮는다. 재질은 그대로 두고 셰이더 조각 하나를 붙여, 덮는 정도가 0 이면 지금 화면과 똑같다.
import * as THREE from 'three'
import { blackbody } from '../birth/bodies.js'
import { sunAt } from '../birth/model.js'
import { addPatch } from '../patch.js'
import { IMPACT, line, secondsAt } from './clock.js'

// 잡음과 녹은 암석의 빛깔. 달을 만든 충돌의 입자(src/birth/impact.js)도 같은 것을 써서, 부딪치기 직전에 표면이 그대로 이어진다
export const ROCK = /* glsl */`
float oldHash(vec3 c) {
  uvec3 v = uvec3(ivec3(c)) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x) / 4294967296.0;
}
float oldNoise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0, 1);
  return mix(mix(mix(oldHash(i), oldHash(i + e.yxx), f.x), mix(oldHash(i + e.xyx), oldHash(i + e.yyx), f.x), f.y),
             mix(mix(oldHash(i + e.xxy), oldHash(i + e.yxy), f.x), mix(oldHash(i + e.xyy), oldHash(i + e.yyy), f.x), f.y), f.z);
}
float oldFbm(vec3 p) {
  const mat3 R = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * oldNoise(p); p = R * p * 2.03; a *= 0.5; }
  return s / 0.97;
}
vec3 oldFace(vec3 a, vec3 b, float n, float fine) { return mix(a, b, smoothstep(0.38, 0.62, n)) * (0.62 + 0.76 * fine); }
// heat: 0 이면 굳은 땅, 1 이면 모두 녹은 땅, 그 위로 2 까지는 암석이 끓어 증기에 싸인 것. n, fine: 큰 얼룩과 잔 무늬, mu: 시선과 겉면이 이루는 각의 코사인
vec3 oldLava(float heat, float n, float fine, float mu) {
  float crust = 0.35 * n + 0.65 * fine, h = min(heat, 1.0), boil = clamp(heat - 1.0, 0.0, 1.0);
  vec3 lava = mix(vec3(0.35, 0.02, 0.0), vec3(1.0, 0.38, 0.07), clamp((h * 1.7 - 0.7) * (0.6 + 0.8 * crust), 0.0, 1.0)); // 2500 K 흑체의 빛깔까지
  lava *= h * smoothstep(0.75 - 0.75 * h, 1.15 - 0.75 * h, crust + 0.3);
  if (boil <= 0.0) return lava;
  float cell = smoothstep(0.30, 0.68, fine), cloud = smoothstep(0.34, 0.66, n); // 끓어오르는 자리는 밝고 그 사이로 내려앉는 자리는 어둡다
  vec3 hot = mix(vec3(0.50, 0.07, 0.01), vec3(1.0, 0.40, 0.08), cell) + vec3(0.35, 0.30, 0.14) * cell * cloud * (0.4 + boil) + vec3(0.5, 0.55, 0.45) * smoothstep(0.55, 1.0, boil);
  return mix(lava, hot * (0.45 + 0.55 * mu), min(1.0, 6.0 * boil));
}
`
const GLSL = /* glsl */`
uniform vec4 uOld;    // 덮는 정도, 뜨거움(oldLava), 거대 행성이면 1, 얼음이 덮은 넓이
uniform vec4 uOldSea; // 바다의 색과 넓이
uniform vec3 uOldA, uOldB;
uniform vec4 uClimate; // 달의 용암 또는 원시 목성의 가스, 화성의 물, 수증기, 재생 초
vec3 oldGlow = vec3(0.0);
varying vec3 vOldPos;
${ROCK}
float oldSea = 0.0, oldBig = 0.5, oldFine = 0.5;
`
// 다른 조각(흐름, 지구, 토성)이 #include 줄을 바꾸므로 그 줄은 남기고 뒤에 잇는다
function patchOld(material, u) {
  addPatch(material, 'past', shader => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOldPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOldPos = position;')
    // 지금의 지형은 법선 지도와 함께 나타난다. 달이 생길 때에는 오늘날의 운석 구덩이가 없다.
    if (material.defines.USE_RELIEF) shader.vertexShader = 'attribute float relief;\nuniform vec4 uOld;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * relief * 1e-6 * (1.0 - uOld.x);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
if (uOld.x + uOld.y > 0.0) {
  vec3 p = normalize(vOldPos), face = vec3(0.0);
  float n = oldFbm(p * 2.1 + 5.0), fine = oldFbm(p * 9.0 + 40.0);
  oldBig = n; oldFine = fine;
  if (uOld.z > 0.5) { // 위도에 따른 띠만 남긴다: 같은 위도의 여덟 곳을 평균한다
    #ifdef USE_MAP
      for (int i = 0; i < 8; i++) face += 0.125 * textureLod(map, vec2(float(i) * 0.125 + 0.06, vMapUv.y), 1.0).rgb;
      face *= uOldA;
    #else // 다섯째 행성에는 사진이 없다
      face = uOldA * (0.8 + 0.4 * oldNoise(vec3(p.y * 9.0, 3.0, 7.0)));
    #endif
    if (uClimate.x > 0.0) {
      // 자라는 원시 목성의 불규칙한 기체 무늬가 서서히 띠로 정돈된다.
      float swirl = oldFbm(p * vec3(3.0, 10.0, 3.0) + n + uClimate.w * 0.08);
      face = mix(face, vec3(0.46, 0.22, 0.105) * (0.4 + 1.2 * swirl), uClimate.x);
      oldGlow = vec3(0.42, 0.105, 0.02) * uClimate.x * smoothstep(0.39, 0.84, swirl);
    }
  } else {
    face = oldFace(uOldA, uOldB, n, fine);
    if (uClimate.x > 0.0) {
      // 어두운 현무암 평원 쪽으로 흘러든다. 굳은 껍질 사이의 가는 균열이 마지막까지 빛난다.
      float basin = 1.0 - smoothstep(0.085, 0.19, diffuseColor.g);
      float flow = oldFbm(p * 5.0 + 1.6 * fine);
      float age = uClimate.x * 1.55 - (0.7 * flow + 0.3 * n + 0.25 * (1.0 - basin));
      float hot = smoothstep(0.0, 0.055, age) * (1.0 - smoothstep(0.1, 0.42, age));
      float fissure = 1.0 - smoothstep(0.004, 0.03, abs(fine + 0.25 * flow - 0.615));
      oldGlow = vec3(1.6, 0.19 + 0.32 * fissure, 0.014) * hot * (0.12 + 0.88 * basin)
        * (fissure + 1.0 - smoothstep(0.055, 0.23, age + 0.3 * (fine - 0.5)));
      face *= 1.0 - 0.6 * basin * smoothstep(0.0, 0.12, age);
    }
    if (uOldSea.a > 0.0 || uClimate.y > 0.0) {
      float h = mix(0.3, 0.72, uOldSea.a), floorH = n + 0.105 * (fine - 0.5);
      oldSea = (1.0 - smoothstep(h - 0.009, h + 0.009, floorH)) * min(1.0, uOldSea.a * 10.0);
      if (uClimate.y > 0.0) {
        float channel = (1.0 - smoothstep(0.0, 0.014, abs(oldFbm(p * 3.8 + fine * 0.4) - 0.45))) * (1.0 - smoothstep(0.43, 0.57, n));
        float bed = max(channel, 1.0 - smoothstep(0.43, 0.46, floorH));
        face = mix(face, vec3(0.38, 0.17, 0.067) * (fine + 0.55), uClimate.y);
        face *= 1.0 - 0.48 * bed * uClimate.y;
        oldSea = max(oldSea, channel * smoothstep(0.06, 0.32, uOldSea.a) * uClimate.y);
      }
      face = mix(face, uOldSea.rgb * (0.64 + 0.8 * fine) + vec3(0.014, 0.08, 0.11) * smoothstep(h - 0.045, h, floorH), oldSea);
    }
    if (uClimate.z > 0.0) {
      float storm = oldFbm(p * 5.0 + vec3(fine, 0.0, uClimate.w * 0.19));
      face = mix(face, vec3(0.96, 0.92, 0.83), uClimate.z * smoothstep(0.24, 0.78, storm));
    }
    float ice = smoothstep(1.02 - uOld.w * 1.26, 1.08 - uOld.w * 1.26, abs(p.y) + 0.23 * (fine - 0.5) + 0.11 * (n - 0.5));
    face = mix(face, vec3(0.78, 0.83, 0.88) * (0.8 + 0.4 * fine), uOld.w > 0.0 ? ice : 0.0);
    oldSea *= 1.0 - ice * step(1e-3, uOld.w);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, face, uOld.x);
}`)
      .replace('#include <lights_physical_fragment>', /* glsl */`
if (uOld.x + uOld.y > 0.0) {
  normal = normalize(mix(normal, nonPerturbedNormal, uOld.x));
  totalEmissiveRadiance = totalEmissiveRadiance * (1.0 - max(uOld.x, min(uOld.y, 1.0))) + oldGlow + oldLava(uOld.y, oldBig, oldFine, max(dot(normal, normalize(vViewPosition)), 0.0));
}
#include <lights_physical_fragment>`)
      .replace('roughnessFactor = 0.42;', 'roughnessFactor = 0.42; scOcean = mix(scOcean, oldSea * (1.0 - uScEven), uOld.x);') // 지구: 반사하는 바다도 그때의 것으로
  })
}

// ---- 언제 어떤 모습이었나. 근거는 reference/README.md 19번 ----
// 한 줄은 그때의 값이고 적지 않은 것은 앞줄과 같다. 줄 사이는 재생 시간으로 고르게 잇는다.
// cover: 지금 사진을 덮는 정도, heat: 녹아서 빛나는 정도(1 을 넘으면 암석이 끓는다), ice: 얼음이 덮은 넓이, sea: 바다의 넓이(1 이면 땅이 5%, 1.2 면 0.5%), a·b: 땅의 두 색
const HOUR = 1 / 8766e6, LATE = line.timeAt(1 - 1 / line.total) // 1900년까지 재생 1초가 남은 때
const START = { cover: 1, heat: 0, ice: 0, sea: 0, a: '#4a4038', b: '#7a6a5c', water: '#0a2238' }
export const rows = (first, ...rest) => {
  const out = [{ ...START, ...first }]
  for (const r of rest) out.push({ ...out.at(-1), ...r })
  for (const r of out) for (const k of ['a', 'b', 'water']) r[k] = new THREE.Color(r[k])
  return out
}
const LOOKS = {
  mercury: rows({ t: 0, heat: .8 }, { t: 40 }, { t: 90, heat: 0 }, { t: 867 }, { t: 1067, cover: 0 }),
  venus: rows({ t: 0, heat: .8, a: '#6b5640', b: '#a58a63' }, { t: 60 }, { t: 160, heat: 0, a: '#cdbf9f', b: '#e8ddc2' }, { t: 300 }, { t: 1000, cover: 0 }), // 지금 지도는 구름이다
  earth: rows({ t: 0, heat: .75 }, { t: 50, heat: .35 }, { t: IMPACT }, { t: IMPACT + 3 * HOUR, heat: 1.35 }, { t: IMPACT + 1e4 * HOUR }, { t: IMPACT + 3e-4, heat: 1.12 }, { t: IMPACT + .001 }, { t: IMPACT + .004, heat: 0, a: '#c9c0b0', b: '#e9e3d8' }, { t: IMPACT + 2 }, { t: IMPACT + 8, sea: 1.2, a: '#3f352d', b: '#66574a' }, // 수증기 구름이 녹은 땅을 가리다가 비로 내린다
    { t: 1267, a: '#5a4a3c', b: '#8b7560' }, { t: 2017, sea: .92 }, { t: 2117, sea: .7 }, { t: 3847 }, { t: 3850.3, ice: 1 }, { t: 3908.3 }, { t: 3911, ice: 0 }, { t: 3920 }, { t: 3922.3, ice: 1 }, { t: 3932.3 }, { t: 3935, ice: 0 },
    { t: 4090 }, { t: 4177, a: '#4d5a36', b: '#8b7a55' }, { t: 4507 }, { t: 4564, cover: 0 }),
  moon: rows({ t: IMPACT, heat: .85, a: '#6f6c68', b: '#9a9792' }, { t: IMPACT + 1e4 * HOUR, heat: .8 }, { t: IMPACT + 3e-4, heat: .7 }, { t: IMPACT + .01 }, { t: IMPACT + 1, heat: .25 }, { t: IMPACT + 6, heat: 0 }, { t: 767 }, { t: 1267, cover: 0 }),
  mars: rows({ t: 0, heat: .8, a: '#4c4039', b: '#77604f' }, { t: 8 }, { t: 25, heat: 0 }, { t: 350 }, { t: 480, sea: .35 }, { t: 800 }, { t: 1000, sea: 0 }, { t: 1567, cover: 0 }),
  jupiter: rows({ t: 0, a: '#ffffff' }, { t: LATE }, { t: 4567.3, cover: 0 }),
  saturn: rows({ t: 0, a: '#ffffff' }, { t: LATE }, { t: 4567.3, cover: 0 }),
  uranus: rows({ t: 0, cover: 0 }), neptune: rows({ t: 0, a: '#ffffff' }, { t: LATE }, { t: 4567.3, cover: 0 }),
  lost: rows({ t: 0, a: '#b9a3e0' }),
  io: rows({ t: 0, heat: .5, a: '#8a7440', b: '#cdb26a' }, { t: 100, heat: .12 }, { t: LATE }, { t: 4567.3, cover: 0, heat: 0 }),
  europa: rows({ t: 0, a: '#b9b2a4', b: '#d9d4c8' }, { t: 4387 }, { t: 4522, cover: 0 }),
  ganymede: rows({ t: 0, a: '#5f5750', b: '#857c71' }, { t: 1400 }, { t: 1800, cover: 0 }),
  callisto: rows({ t: 0, a: '#6a6259', b: '#8a8177' }, { t: 367 }, { t: 567, cover: 0 }),
  ceres: rows({ t: 0, a: '#4b4845', b: '#6c6864' }, { t: 3700 }, { t: 4000, cover: 0 }),
  pluto: rows({ t: 0, a: '#8a8078', b: '#b5aba0' }, { t: 400 }, { t: 700, cover: 0 }),
  charon: rows({ t: 0, a: '#77756f', b: '#9a9892' }, { t: 400 }, { t: 700, cover: 0 }),
  haumea: rows({ t: 0, cover: 0 }), makemake: rows({ t: 0, cover: 0 }), eris: rows({ t: 0, cover: 0 }), // 지금 지도도 상상도다
  theia: rows({ t: 0, a: '#6b5a4c', b: '#9a7c66' }, { t: IMPACT }, { t: IMPACT + HOUR, heat: 1 }),
}
const EXTRAS = [{ t: 0, clouds: 0, air: 0, rings: 0, lights: 0 }, { t: IMPACT + .001 }, { t: IMPACT + 1, clouds: .9, air: .9 }, { t: 2100 }, { t: 2200, clouds: 1, air: 1 }, { t: 4400 }, { t: 4410, rings: 1 }, { t: LATE }, { t: 4567.3, lights: 1 }]
  .reduce((out, r) => [...out, { ...out.at(-1), ...r }], [])
export function at(rows, t, clock = secondsAt) { // clock: 그 시대의 재생 초
  const k = rows.findIndex(r => t < r.t)
  if (k <= 0) return rows.at(k)
  const p = rows[k - 1], q = rows[k], u = THREE.MathUtils.smoothstep(clock(t), clock(p.t), clock(q.t)), out = {}
  for (const key in p) out[key] = p[key].isColor ? p[key].clone().lerp(q[key], u) : p[key] + (q[key] - p[key]) * u
  return out
}
export function faceAt(id, t) {
  const face = at(LOOKS[id], t)
  if (id === 'jupiter' && t < 4) return { ...face, gas: 1 - THREE.MathUtils.smoothstep(t, .7, 4), seconds: secondsAt(t) }
  if (id === 'moon' && t > 767 && t < 1267) return { ...face, lava: 1 - face.cover }
  if (id === 'mars' && t > 350 && t < 1567) return { ...face, dust: THREE.MathUtils.smoothstep(t, 350, 480) }
  if (id === 'earth' && t > IMPACT + 1 && t < IMPACT + 8)
    return { ...face, steam: THREE.MathUtils.smoothstep(t, IMPACT + 1, IMPACT + 2) * (1 - face.sea / 1.2), seconds: secondsAt(t) }
  return face
}
export const extrasAt = t => t === null ? EXTRAS.at(-1) : at(EXTRAS, t)
// 태양의 빛깔: 지금에 대한 비
const white = blackbody(5772, new THREE.Color())
export function tintOf(T) {
  const c = blackbody(T, new THREE.Color())
  return c.setRGB(c.r / white.r, c.g / white.g, c.b / white.b)
}
export const sunAtT = t => ({ tint: t === null ? new THREE.Color(1, 1, 1) : tintOf(sunAt(t).T) })
// 천체의 재질에 조각을 붙이고, 그때의 모습(표의 한 줄. 지금 그대로면 null)을 넣는 함수를 돌려준다
export function createLook(id, material) {
  const u = { uClimate: { value: new THREE.Vector4() }, uOld: { value: new THREE.Vector4() }, uOldSea: { value: new THREE.Vector4() }, uOldA: { value: new THREE.Color(1, 1, 1) }, uOldB: { value: new THREE.Color() } }
  const giant = ['jupiter', 'saturn', 'neptune', 'lost'].includes(id) ? 1 : 0
  patchOld(material, u)
  return face => {
    if (!face) return u.uOld.value.set(0, 0, 0, 0)
    const { cover, heat, ice, sea, a, b, water } = face
    u.uClimate.value.set(face.lava ?? face.gas ?? 0, face.dust ?? 0, face.steam ?? 0, face.seconds ?? 0)
    u.uOld.value.set(cover, heat, giant, ice)
    u.uOldA.value.copy(a); u.uOldB.value.copy(b)
    u.uOldSea.value.set(water.r, water.g, water.b, sea)
  }
}
