// 표면·고리·대기 셰이더 조각. 모든 좌표는 천체 고정 좌표(spin)라 월드 좌표의 정밀도와 무관하다.
import * as THREE from 'three'
import { BODY, RING_KM } from './bodies.js'
import { CLOUD_GLSL } from './clouds.js'
import { addPatch } from './patch.js'
import { createRingIce, ICE_GLSL } from './ringIce.js'

const [REQ, RPOL] = BODY.saturn.radiusKm
const f = x => x.toFixed(6)
export const CLOUD_SCALE = 1.004

// 별 위치와 은하수의 결은 지도 그대로 두고, 은하면 근처의 희미한 빛을 끌어올린다.
export function patchSky(material) {
  addPatch(material, 'scene-sky', shader => {
    shader.vertexShader = 'varying vec3 vSky;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSky = position;')
    shader.fragmentShader = 'varying vec3 vSky;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 dir = normalize(vSky), sky = texture2D(map, vMapUv).rgb;
      // prepare_textures.py 의 은하 북극과 은하 중심을 화면 좌표로 돌린 값
      float lat = dot(dir, vec3(-0.86767, 0.49715, 0.00035));
      float core = max(0.0, dot(dir, vec3(-0.05488, -0.09648, 0.99382)));
      float band = exp(-8.0 * lat * lat);
      vec3 dust = mix(vec3(0.023, 0.055, 0.13), vec3(0.11, 0.065, 0.12), core * core);
      vec3 faint = sky * inversesqrt(sky + 0.008) * (1.0 - smoothstep(0.02, 0.26, sky.g));
      diffuseColor.rgb *= sky * 1.12 + faint * (vec3(0.035, 0.065, 0.12) + dust * band)
        + vec3(0.0008, 0.0015, 0.004) + dust * (0.024 * band);
    `)
  })
}

const RING_GLSL = /* glsl */`
uniform sampler2D uScRing;
uniform float uScFormation; // 갓 생긴 고리는 B 고리 주변에서 양쪽으로 퍼진다
uniform float uScRings; // 고리가 있는 정도. 옛 시대에만 1보다 작다
// 화소가 띠보다 넓어지면 덮는 몫만 남긴다. 거리와 폭은 km (reference/README.md 2번).
float scBand(float r, float center, float width, float px) {
  return clamp((0.5 * (width + px) - abs(r - center)) / px, 0.0, min(1.0, width / px));
}
vec4 scRing(float r, float px) {
  // 지도에서 엔케 간극의 중심은 약 133,520 km. 그 둘레만 옮긴다.
  float at = r + 110.0 * (1.0 - smoothstep(250.0, 1800.0, abs(r - 133410.0)));
  float u = (at - ${f(RING_KM[0])}) / ${f(RING_KM[1] - RING_KM[0])};
  vec4 c = texture2D(uScRing, vec2(u, 0.5));
  float b = scBand(r, 104741.0, 25532.0, px), a = scBand(r, 129560.0, 14440.0, px);
  float division = scBand(r, 119923.5, 4833.0, px);
  // 지도에는 B 고리의 색조만 남아 있다. C와 카시니 간극은 옅게, B는 모래색과 상아색, A는 회백색으로.
  vec3 tint = mix(vec3(0.98, 0.98, 1.06), vec3(0.95, 1.06, 1.24), a);
  tint = mix(tint, mix(vec3(1.18, 0.98, 0.78), vec3(1.04, 1.07, 1.07), smoothstep(0.12, 0.31, c.r)), b);
  c.rgb *= 2.25 * tint;
  c.a *= 0.44 + 0.58 * b + 0.37 * a - 0.19 * division;
  c.a *= 1.0 - scBand(r, 133410.0, 325.0, px) - scBand(r, 136530.0, 35.0, px);
  // A 고리 바깥의 흐릿한 지도 대신 F 고리의 가는 중심과 양옆 먼지 띠를 따로 표본화한다.
  float dust = scBand(r, 139826.0, 90.0, px) * 0.45 + scBand(r, 139826.0, 550.0, px) * 0.036;
  c.a *= 1.0 - smoothstep(136780.0, 136780.0 + min(px, 500.0), r);
  c.rgb = mix(c.rgb, vec3(0.32, 0.31, 0.29), dust / max(c.a + dust, 1e-5));
  c.a = clamp(c.a + dust, 0.0, 0.98) * step(0.0, u) * step(u, 1.0) * uScRings;
  if (uScFormation < 1.0) {
    float spread = abs(r - 104500.0) / 41000.0;
    c.a *= smoothstep(0.48 * spread, 0.48 * spread + 0.45, uScFormation);
  }
  return c;
}
`

// uniforms 는 재컴파일 때마다 같은 객체를 다시 넣어야 값이 이어진다.
function patchLocal(material, key, uniforms, header, edit) {
  addPatch(material, key, shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = 'varying vec3 vScPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvScPos = position;')
    shader.fragmentShader = 'varying vec3 vScPos;\nuniform vec3 uScSun;\nuniform float uScEven;\n' + header + edit(shader.fragmentShader)
  })
}

// 위성과 모행성이 드리우는 그림자. 화면의 배율과 상관없이 실제 자리와 크기로 구한다(값은 scene.js 의 drawShade 가 넣는다). 길이의 단위는 그림자를 받는 천체의 적도 반지름이다.
export const createShade = even => ({
  uShEven: even, // 고른 조명(표면 시점)이면 1
  uShSun: { value: new THREE.Vector4() }, // 태양의 자리와 반지름
  uShBy: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, // 가리는 천체의 자리와 반지름. 반지름 0 은 없음(Vector4 의 기본값은 1 이다)
  uShFlat: { value: new THREE.Vector4() }, // 납작한 모행성이 가릴 때: 그 북극의 방향과, 구가 되게 늘일 몫
  uShGlow: { value: new THREE.Color(0) }, // 다 가려도 남는 빛의 색(월식)
})
// p 에 닿는 햇빛의 몫. 밤 쪽도 밝은 고른 조명에서는 낮 쪽만 어둡게 한다. 그림자가 천체를 뚫고 반대편에도 나오지 않게.
const SHADE_GLSL = /* glsl */`
uniform vec4 uShSun, uShBy[4], uShFlat;
uniform vec3 uShGlow;
uniform float uShEven;
vec3 shRound(vec3 v) { return v + uShFlat.w * dot(v, uShFlat.xyz) * uShFlat.xyz; }
// 반지름 w 인 해의 원반을, 중심이 q 떨어진 반지름 r 의 원이 가린 넓이의 몫
float shCover(float q, float r, float w) {
  if (q >= r + w) return 0.0;
  if (q <= abs(r - w)) return min(1.0, r * r / (w * w));
  float b = clamp(r > 8.0 * w ? (q - r) / w : (q * q + w * w - r * r) / (2.0 * q * w), -1.0, 1.0), seen = acos(b) - b * sqrt(1.0 - b * b);
  if (r > 8.0 * w) return seen / PI; // 해보다 훨씬 큰 가장자리는 곧은 선이다. 아래 식에 넣으면 acos 의 오차가 r²/w² 배로 커진다
  float a = clamp((q * q + r * r - w * w) / (2.0 * q * r), -1.0, 1.0);
  return (seen + r * r / (w * w) * (acos(a) - a * sqrt(1.0 - a * a))) / PI;
}
vec3 shLight(vec3 p) {
  vec3 sun = uShSun.xyz - p;
  float far = length(sun), light = 1.0, day = mix(1.0, smoothstep(0.0, 0.05, dot(normalize(p), sun / far)), uShEven);
  vec3 s = normalize(shRound(sun / far));
  for (int i = 0; i < 4; i++) {
    float r = uShBy[i].w;
    if (r == 0.0) break;
    vec3 m = shRound(uShBy[i].xyz - p);
    // along: 가리는 천체까지의 거리(해의 반대쪽이면 음수), q: 그 중심과 해의 중심이 어긋난 거리, w: 그 거리에서 해가 덮는 반지름. acos 으로 각을 구하면 본그림자가 뭉개진다.
    float along = dot(m, s), q = length(cross(m, s)), w = uShSun.w / far * along;
    if (along > 0.0) light -= shCover(q, r, w);
  }
  return mix(vec3(1.0), mix(uShGlow, vec3(1.0), max(light, 0.0)), day);
}
`
// 고른 조명은 빛이 해에서 오지 않으므로 그림자를 주변광에도 곱한다
export function patchShade(material, shade) {
  addPatch(material, 'scene-shade', shader => {
    Object.assign(shader.uniforms, shade)
    shader.vertexShader = 'varying vec3 vShPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShPos = position;')
    shader.fragmentShader = 'varying vec3 vShPos;\n' + shader.fragmentShader.replace('#include <common>', '#include <common>\n' + SHADE_GLSL).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 shade = shLight(vShPos);
      reflectedLight.directDiffuse *= shade; reflectedLight.directSpecular *= shade; reflectedLight.indirectDiffuse *= mix(vec3(1.0), shade, uShEven);`)
  })
}

// 먼지와 구름에는 광택이 없다. 거칠기 1이어도 남는 프레넬 반사가 초승달 모양일 때 가장자리를 하얗게 만들므로 지운다.
export function patchMatte(material) {
  addPatch(material, 'scene-matte', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);')
  })
}

// 대기를 비스듬히 보면 구름의 대비가 줄고 가장자리에 산란광이 남는다. 고리와 위성 그림자는 그 위에 드리운다.
export function patchHaze(material, color) {
  const haze = new THREE.Color(color).lerp(new THREE.Color('#e3f1ff'), 0.42)
  addPatch(material, 'scene-haze', shader => {
    shader.uniforms.uHaze = { value: haze }
    shader.fragmentShader = 'uniform vec3 uHaze;\n' + shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      float limb = 1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
      diffuseColor.rgb *= 1.06 - 0.42 * limb;
      diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, 0.64 * pow(limb, 4.0));
      #include <lights_physical_fragment>`)
  })
}

// 탐사선 모형. 안테나가 지구를 보면 햇빛도 거의 그쪽에서만 와서 옆면이 캄캄하므로 제 색으로 약하게 빛나게 한다.
// 로그 깊이를 화소 가운데에서 계산하면 삼각형 모서리에서 값이 삼각형 밖으로 벗어나 뒤쪽 면이 점점이 비친다. centroid 로 받으면 안쪽 값이 된다.
export function patchCraft(material) {
  material.emissive.copy(material.color).multiplyScalar(0.3)
  material.emissiveMap = material.map
  addPatch(material, 'scene-craft', shader => {
    for (const [stage, way] of [['vertex', 'out'], ['fragment', 'in']]) {
      const chunk = `logdepthbuf_pars_${stage}`
      shader[stage + 'Shader'] = shader[stage + 'Shader'].replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk].replace('varying float vFragDepth', `centroid ${way} float vFragDepth`))
    }
  })
}

// 궤적선이 모형(원점, 반지름 r)을 가로지르지 않게 그 둘레에서 흐려진다
export function patchTrail(material, r) {
  addPatch(material, 'scene-trail', shader => {
    shader.vertexShader = 'varying vec3 vScPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvScPos = position;')
    shader.fragmentShader = 'varying vec3 vScPos;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a *= smoothstep(${f(r)}, ${f(3 * r)}, length(vScPos));`)
  })
}

// 바다만 반사하고(반사 지도: 바다가 1), 도시 불빛은 밤에만. 고른 조명에서는 둘 다 끈다.
export function patchEarth(material, u) {
  patchLocal(material, 'scene-earth', { uScSun: u.sun, uScEven: u.even, uCloudMap: u.cloudMap, uCloudCover: u.cloudCover, ...u.flow },
    `uniform sampler2D uCloudMap;\nuniform float uCloudCover;\n${CLOUD_GLSL}`, fs => fs
    .replace('#include <roughnessmap_fragment>', 'float scOcean = texture2D(roughnessMap, vRoughnessMapUv).r * (1.0 - uScEven), roughnessFactor = 0.42;')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      // 비스듬히 볼 때의 반사는 두꺼운 대기를 지나며 약해지므로 밝기를 눌러 준다
      reflectedLight.directSpecular *= scOcean / (1.0 + 2.5 * reflectedLight.directSpecular);
      // 지표에서 해를 향한 광선이 구름층에 닿는 곳. 극축을 늘려 구에서 교점을 구한다.
      vec3 k = vec3(1.0, ${f(BODY.earth.radiusKm[0] / BODY.earth.radiusKm[1])}, 1.0);
      vec3 p = normalize(vScPos * k), s = normalize(uScSun * k);
      float mu = max(dot(p, s), 0.0);
      vec3 n = normalize((p + s * (sqrt(mu * mu + ${f(CLOUD_SCALE ** 2 - 1)}) - mu)) * k);
      vec2 at = vec2(atan(-n.z, n.x) / PI2, asin(clamp(n.y, -1.0, 1.0)) / PI) + 0.5;
      float through = 1.0 - 0.68 * min(1.0, cloudAt(uCloudMap, at) * uCloudCover) * (1.0 - uScEven);
      reflectedLight.directDiffuse *= through;
      reflectedLight.directSpecular *= through;`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= smoothstep(0.05, -0.15, dot(normalize(vScPos), uScSun)) * (1.0 - uScEven);`))
}

// 구름 지도는 한 채널만 올리므로 .g 대신 .r 을 읽는다.
export function patchClouds(material, flow) {
  addPatch(material, 'scene-clouds', shader => {
    Object.assign(shader.uniforms, flow)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${CLOUD_GLSL}`)
      .replace('#include <alphamap_fragment>', 'diffuseColor.a *= cloudAt(alphaMap, vAlphaMapUv);')
  })
}

// 고리가 본체에 드리우는 그림자. 직사광에만 곱한다.
export function patchSaturn(material, u) {
  patchLocal(material, 'scene-saturn', { uScSun: u.sun, uScEven: u.even, uScRing: u.ring, uScRings: u.rings, uScFormation: u.formation }, RING_GLSL, fs => fs
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // 태양이 고리면 가까이 있으면 그림자가 화소보다 가늘어지므로 화소 안에서 네 번 재어 평균한다
        float sy = abs(uScSun.y) < 1e-4 ? 1e-4 : uScSun.y, shade = 0.0;
        float w = fwidth(vScPos.y) + 0.00095 * abs(vScPos.y / sy);
        float px = max(fwidth(length(vScPos.xz - vScPos.y / sy * uScSun.xz)) * ${f(REQ)}, 1.0);
        for (int i = 0; i < 4; i++) {
          float t = -(vScPos.y + (float(i) - 1.5) * 0.25 * w) / sy;
          float r = length(vScPos.xz + t * uScSun.xz) * ${f(REQ)};
          float a = scRing(r, px).a;
          shade += t > 0.0 ? 0.25 * pow(1.0 - a, 1.0 / max(abs(sy), 0.01)) : 0.25;
        }
        reflectedLight.directDiffuse *= mix(shade, 1.0, uScEven);
      }`))
}

const VERTEX = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vScPos, vScView, vScNormal;
void main() {
  vScPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vScView = -mv.xyz;
  vScNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`
const FRAGMENT_HEAD = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vScPos, vScView, vScNormal;
uniform vec3 uScSun;
uniform float uScEven;
`
const FRAGMENT_TAIL = /* glsl */`
  #include <logdepthbuf_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function createRing(u) {
  const geometry = new THREE.RingGeometry(RING_KM[0] / REQ, RING_KM[1] / REQ, 512, 1).rotateX(-Math.PI / 2)
  const uniforms = {
    uScSun: u.sun, uScEven: u.even, uScRing: u.ring, uScRings: u.rings, uScFormation: u.formation ?? { value: 1 },
    uScEye: { value: new THREE.Vector3() }, uScDrift: { value: new THREE.Vector3() },
  }
  const shadow = /* glsl */`
// 본체 그림자: 극축을 늘려 타원체를 구로 만든다. 태양의 겉보기 반지름만큼 반그림자가 생긴다.
float scShadow(vec3 pos, float px) {
  vec3 k = vec3(1.0, ${f(REQ / RPOL)}, 1.0), p = pos * k, s = uScSun * k;
  float b = dot(p, s) / dot(s, s), d = length(p - s * b), w = px + 0.00048 * abs(b);
  return b < 0.0 ? smoothstep(1.0 - w, 1.0 + w, d) : 1.0;
}
`
  const ring = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT_HEAD + RING_GLSL + shadow + ICE_GLSL + /* glsl */`
uniform vec3 uScEye;
void main() {
  float r = length(vScPos.xz) * ${f(REQ)}, px = max(fwidth(r), 1.0);
  vec4 c = scRing(r, px);
  c.rgb *= scIce(vScPos.xz * ${f(REQ)}, r);
  float tau = -log(1.0 - c.a);
  vec3 view = normalize(uScEye - vScPos);
  float mu = view.y, mu0 = uScSun.y;
  bool lit = mu * mu0 > 0.0;
  mu = max(abs(mu), 0.01); mu0 = max(abs(mu0), 1e-3);
  float opacity = 1.0 - exp(-tau / mu);
  // 얇은 층의 단일 산란(찬드라세카르): 햇빛을 받는 면은 반사, 반대 면은 투과. 그래서 뒤에서 보면 짙은 B 고리가 가장 어둡다.
  float scatter = lit ? mu0 / (mu0 + mu) * (1.0 - exp(-tau * (1.0 / mu + 1.0 / mu0)))
    : abs(mu - mu0) < 1e-3 ? tau / mu * exp(-tau / mu)
    : mu0 / (mu0 - mu) * (exp(-tau / mu0) - exp(-tau / mu));
  // 큰 얼음은 태양 쪽으로, 가는 먼지는 역광에서 밝다. 특히 F 고리에 먼지가 많다.
  float phase = clamp(dot(view, uScSun), -1.0, 1.0), forward = pow(0.5 - 0.5 * phase, 6.0);
  float dust = smoothstep(137000.0, 139000.0, r);
  float gain = 0.78 + 0.34 * max(phase, 0.0) + forward * (0.35 + 1.2 * (1.0 - c.a) + 5.0 * dust);
  float shade = scShadow(vScPos, 0.6 * length(fwidth(vScPos)));
  float direct = min(2.0 * scatter / max(opacity, 1e-4), 1.45) * gain * shade;
  // 고리에서 보이는 토성의 낮 면이 반사한 빛. 본체가 차지하는 입체각에 비례하는 근사.
  float day = 0.5 + 0.5 * dot(normalize(vScPos), uScSun);
  vec3 bounce = vec3(1.0, 0.82, 0.58) * (0.012 + 0.29 * day * day / dot(vScPos, vScPos));
  gl_FragColor = vec4(c.rgb * mix(vec3(direct) + bounce, vec3(1.0), uScEven), opacity);
` + FRAGMENT_TAIL,
  }))
  ring.renderOrder = 1
  return { mesh: ring, update: createRingIce(ring, uniforms, RING_GLSL + shadow) }
}

const SHELL = 1.045
export function createAtmosphere(geometry, u, shade) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uScSun: u.sun, uScEven: u.even, uScAir: u.air, ...shade },
    transparent: true, depthWrite: false, vertexShader: VERTEX,
    fragmentShader: FRAGMENT_HEAD + SHADE_GLSL + /* glsl */`
uniform float uScAir; // 대기가 있는 정도. 옛 시대에만 1보다 작다
void main() {
  // 시선이 지구 중심에서 가장 가까워지는 거리(지구 반지름 단위). 1보다 크면 지평선 바깥이다.
  float mu = dot(normalize(vScNormal), normalize(vScView)), b = ${f(SHELL)} * sqrt(max(0.0, 1.0 - mu * mu));
  float haze = b < 1.0 ? 1.0 - exp(-0.075 / (sqrt(1.0 - b * b) + 0.03))
    : 0.92 * exp(-(b - 1.0) / 0.012) * (1.0 - smoothstep(1.015, ${f(SHELL)}, b));
  float sun = mix(dot(normalize(vScPos), uScSun), 1.0, uScEven);
  float day = smoothstep(-0.24, 0.28, sun);
  vec3 tint = mix(vec3(1.0, 0.32, 0.10), vec3(0.11, 0.46, 1.0), smoothstep(-0.14, 0.13, sun));
  gl_FragColor = vec4(tint, haze * day * uScAir * shLight(vScPos).g);
` + FRAGMENT_TAIL,
  }))
  mesh.scale.setScalar(SHELL)
  mesh.renderOrder = 2
  return mesh
}
