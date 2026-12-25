// 표면·고리·대기 셰이더 조각. 모든 좌표는 천체 고정 좌표(spin)라 월드 좌표의 정밀도와 무관하다.
import * as THREE from 'three'
import { BODY, RING_KM } from './bodies.js'
import { addPatch } from './patch.js'

const [REQ, RPOL] = BODY.saturn.radiusKm
const f = x => x.toFixed(6)

const RING_GLSL = /* glsl */`
uniform sampler2D uScRing;
uniform float uScRings; // 고리가 있는 정도. 옛 시대에만 1보다 작다
// r 은 토성 적도 반지름 단위. a 는 수직으로 본 불투명도(0.98 에서 자름: 광학 깊이가 무한대가 되지 않게).
vec4 scRing(float r) {
  float u = (r - ${f(RING_KM[0] / REQ)}) / ${f((RING_KM[1] - RING_KM[0]) / REQ)};
  vec4 c = texture2D(uScRing, vec2(u, 0.5));
  c.a = min(c.a, 0.98) * step(0.0, u) * step(u, 1.0) * uScRings;
  c.rgb *= 2.2; // 지도의 색은 검은 바탕에 겹쳐 그리는 용도라 어둡다. B 고리가 본체와 비슷한 밝기가 되게 한다.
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

// 먼지와 구름에는 광택이 없다. 거칠기 1이어도 남는 프레넬 반사가 초승달 모양일 때 가장자리를 하얗게 만들므로 지운다.
export function patchMatte(material) {
  addPatch(material, 'scene-matte', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);')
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
  patchLocal(material, 'scene-earth', { uScSun: u.sun, uScEven: u.even }, '', fs => fs
    .replace('#include <roughnessmap_fragment>', 'float scOcean = texture2D(roughnessMap, vRoughnessMapUv).r * (1.0 - uScEven), roughnessFactor = 0.42;')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      // 비스듬히 볼 때의 반사는 두꺼운 대기를 지나며 약해지므로 밝기를 눌러 준다
      reflectedLight.directSpecular *= scOcean / (1.0 + 2.5 * reflectedLight.directSpecular);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= smoothstep(0.05, -0.15, dot(normalize(vScPos), uScSun)) * (1.0 - uScEven);`))
}

// 구름 지도는 한 채널만 올리므로 .g 대신 .r 을 읽는다.
export function patchClouds(material) {
  addPatch(material, 'scene-clouds', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).r;')
  })
}

// 고리가 본체에 드리우는 그림자. 직사광에만 곱한다.
export function patchSaturn(material, u) {
  patchLocal(material, 'scene-saturn', { uScSun: u.sun, uScEven: u.even, uScRing: u.ring, uScRings: u.rings }, RING_GLSL, fs => fs
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // 태양이 고리면 가까이 있으면 그림자가 화소보다 가늘어지므로 화소 안에서 네 번 재어 평균한다
        float sy = abs(uScSun.y) < 1e-4 ? 1e-4 : uScSun.y, w = fwidth(vScPos.y), shade = 0.0;
        for (int i = 0; i < 4; i++) {
          float t = -(vScPos.y + (float(i) - 1.5) * 0.25 * w) / sy, a = scRing(length(vScPos.xz + t * uScSun.xz)).a;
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
  const geometry = new THREE.RingGeometry(RING_KM[0] / REQ, RING_KM[1] / REQ, 256, 1).rotateX(-Math.PI / 2)
  const ring = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uScSun: u.sun, uScEven: u.even, uScRing: u.ring, uScRings: u.rings },
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT_HEAD + RING_GLSL + /* glsl */`
void main() {
  vec4 c = scRing(length(vScPos.xz));
  float tau = -log(1.0 - c.a);
  float mu = dot(normalize(vScNormal), normalize(vScView)), mu0 = uScSun.y;
  bool lit = mu * mu0 > 0.0;
  mu = max(abs(mu), 0.01); mu0 = max(abs(mu0), 1e-3);
  float opacity = 1.0 - exp(-tau / mu);
  // 얇은 층의 단일 산란(찬드라세카르): 햇빛을 받는 면은 반사, 반대 면은 투과. 그래서 뒤에서 보면 짙은 B 고리가 가장 어둡다.
  float scatter = lit ? mu0 / (mu0 + mu) * (1.0 - exp(-tau * (1.0 / mu + 1.0 / mu0)))
    : abs(mu - mu0) < 1e-3 ? tau / mu * exp(-tau / mu)
    : mu0 / (mu0 - mu) * (exp(-tau / mu0) - exp(-tau / mu));
  // 본체 그림자: y 를 극 반지름 비로 나누면 타원체가 단위 구가 된다.
  vec3 k = vec3(1.0, ${f(REQ / RPOL)}, 1.0), p = vScPos * k, s = uScSun * k;
  float b = dot(p, s) / dot(s, s), d = length(p - s * b), w = max(fwidth(d), 1e-3);
  float shade = b < 0.0 ? smoothstep(1.0 - w, 1.0 + w, d) : 1.0;
  float light = mix(min(2.0 * scatter / max(opacity, 1e-4), 1.4) * shade + 0.01, 1.0, uScEven);
  gl_FragColor = vec4(c.rgb * light, opacity);
` + FRAGMENT_TAIL,
  }))
  ring.renderOrder = 1
  return ring
}

const SHELL = 1.025
export function createAtmosphere(geometry, u) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uScSun: u.sun, uScEven: u.even, uScAir: u.air },
    transparent: true, depthWrite: false, vertexShader: VERTEX,
    fragmentShader: FRAGMENT_HEAD + /* glsl */`
uniform float uScAir; // 대기가 있는 정도. 옛 시대에만 1보다 작다
void main() {
  // 시선이 지구 중심에서 가장 가까워지는 거리(지구 반지름 단위). 1보다 크면 지평선 바깥이다.
  float mu = dot(normalize(vScNormal), normalize(vScView)), b = ${f(SHELL)} * sqrt(max(0.0, 1.0 - mu * mu));
  float haze = b < 1.0 ? 1.0 - exp(-0.05 / (sqrt(1.0 - b * b) + 0.03)) : 0.81 * exp(-(b - 1.0) / 0.006) * smoothstep(${f(SHELL)}, 1.01, b);
  float day = mix(smoothstep(-0.15, 0.3, dot(normalize(vScPos), uScSun)), 1.0, uScEven);
  gl_FragColor = vec4(0.22, 0.5, 1.0, haze * day * uScAir);
` + FRAGMENT_TAIL,
  }))
  mesh.scale.setScalar(SHELL)
  mesh.renderOrder = 2
  return mesh
}
