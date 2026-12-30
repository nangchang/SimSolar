// 목성의 잔구름. 큰 흐름과 대적점 위치는 flow.js / live/clouds.js 가 정하고 여기서는 그 위에 얇은 구름층을 얹는다.
import * as THREE from 'three'
import { addPatch } from './patch.js'

// 구름 안 번개는 관측 기록이 없는 보기용이다. 흐름 좌표의 고위도에 드물게 나타나고, 고배속에서는 감춘다.
export function stormAt(hours, rate, out = new THREE.Vector4()) {
  const n = Math.floor(hours / 7), t = hours - n * 7
  // 짧은 섬광이 프레임 사이로 사라지지 않도록 배속에 따라 잔광을 늘린다.
  const span = 0.24 * Math.max(1, Math.abs(rate))
  const pulse = Math.max(0, 1 - Math.abs(t - 2.5 - 1.8 * Math.sin(n * 19.3)) * 3600 / span)
  const lat = (n % 2 ? -1 : 1) * (0.91 + 0.34 * Math.sin(n * 2.8))
  const lon = 2.47 * n + 2.85
  return out.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon),
    pulse * pulse * (1 - THREE.MathUtils.smoothstep(Math.abs(rate), 3600, 12000)))
}

// 두 채널의 서로 다른 무늬로 흐름 방향을 구부린다. 먼 곳에서 결이 떨리지 않게 밉맵을 쓴다.
function cloudNoise() {
  let seed = 725
  const bytes = Uint8Array.from({ length: 256 * 256 * 2 }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed >>> 24
  })
  const tex = new THREE.DataTexture(bytes, 256, 256, THREE.RGFormat)
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

const CLOUDS = /* glsl */`
uniform sampler2D uJpNoise;
uniform vec3 uJpClock; // 구름 지도 24일 주기(라디안), 잔무늬 두 장의 시각(6시간 단위), 빠를 때 결을 줄이는 몫
uniform vec4 uJpFlash;
mat2 jpTurn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
vec2 jpNoise(vec2 p, float px) {
  vec2 f = fract(p);
  p += (1.0 - smoothstep(0.3, 1.0, px)) * (f * f * (3.0 - 2.0 * f) - f);
  return textureLod(uJpNoise, (p + 0.5) / 256.0, max(0.0, log2(px))).rg - 0.5;
}
// 큰 와류에서 가는 필라멘트로. x는 구름 높이의 변화, y는 그 위로 뻗은 밝은 실구름.
vec2 jpWisps(vec2 p, float px) {
  vec2 a = jpNoise(p, px), b = jpNoise(p * 2.0 + 1.6 * a, px * 3.0);
  vec2 q = p + 0.61 * a + 0.29 * b;
  vec2 c = jpNoise(q * 5.0, px * 7.0);
  q += 0.085 * c;
  vec2 d = jpNoise(q * 14.0, px * 20.0), e = jpNoise(q * 44.0 + 1.4 * d, px * 66.0);
  float strand = 1.0 - smoothstep(0.0, 0.14, abs(b.y + 0.44 * c.y + 0.28 * d.y));
  return vec2(dot(vec4(b.x, c.x, d.x, e.x), vec4(0.45, 0.51, 0.38, 0.28)),
    strand * (0.55 + c.x) * (1.0 - smoothstep(0.04, 0.27, px)));
}
// 가느다란 구름 위에 솟은 밝은 구름 덩이. 같은 층을 햇빛 방향으로 한 번 더 읽어 아래층에 그림자를 드리운다.
float jpTops(vec2 p, float px) {
  vec2 q = p + 0.80 * jpNoise(p, px);
  vec2 ridge = jpNoise(q * 4.0, px * 6.0) + 0.56 * jpNoise(q * 13.0, px * 22.0);
  return smoothstep(0.24, 0.69, ridge.x + 0.22 * ridge.y);
}
// 대적점과 극지방의 타원. 바깥쪽으로 갈수록 구름을 길게 늘이고 가장자리는 주변 흐름에 풀어 놓는다.
vec3 jpVortex(vec2 p, float px, float phase, float twist, vec2 seed) {
  float r = length(p);
  vec2 q = jpTurn(-phase) * p;
  vec2 bend = jpNoise(q * 2.7 + seed, px * 2.7);
  vec2 eddy = jpNoise(q * 7.0 + 1.3 * bend + seed, px * 9.0);
  float edge = r + 0.11 * bend.x + 0.063 * eddy.y;
  vec2 folds = jpNoise(q * 19.0 + 1.7 * eddy + seed, px * 24.0);
  vec2 winding = jpTurn(twist * log(0.28 + r)) * (q + 0.13 * bend + 0.067 * eddy + 0.024 * folds);
  vec2 w = jpWisps(4.2 * winding + seed, px * 9.0);
  float curl = jpNoise(winding * 2.6 + seed, px * 6.0).y;
  return vec3(w.x + 0.46 * curl + 0.16 * folds.x, w.y, edge + 0.027 * folds.y);
}

void jpClouds(vec2 uv, vec2 velocity, float amount, inout vec3 color, inout vec3 normal, inout vec3 glow) {
  if (amount <= 0.0) return;
  vec2 ll = (uv - 0.5) * vec2(PI2, PI);
  vec3 sphere = vec3(cos(ll.y) * cos(ll.x), sin(ll.y), cos(ll.y) * sin(ll.x));
  float px = max(0.00001, length(fwidth(sphere)) * 0.65);
  vec3 eye = normalize(vViewPosition), sun = eye;
  bool natural = false;
  #if NUM_POINT_LIGHTS > 0
    natural = pointLights[0].color.r > 0.0;
    if (natural) sun = normalize(pointLights[0].position + vViewPosition);
  #endif
  float light = dot(normal, sun), limb = 1.0 - saturate(dot(normal, eye));
  vec3 dx = normalize(-dFdx(vViewPosition)), dy = normalize(-dFdy(vViewPosition));
  // 앞뒤의 바람을 번갈아 되감아 띠의 경계에서 결이 무한히 늘어나지 않게 한다.
  float t = uJpClock.y, phase = uJpClock.x;
  vec2 scale = vec2(256.0, 300.0);
  vec2 p0 = (uv - velocity * t) * scale, p1 = (uv - velocity * (t - sign(t))) * scale + 83.0;
  float blend = smoothstep(0.0, 1.0, abs(t));
  vec2 w = mix(jpWisps(p0, px * 74.0), jpWisps(p1, px * 74.0), blend);
  float pole = smoothstep(1.10, 1.37, abs(ll.y));
  float red = 0.0, rim = 0.0;
  // tools/flow/config.py 의 붉은 타원(7100 × 4825 km 반지름). 24일 동안 중심 5바퀴, 고속 띠 6바퀴.
  vec2 spot = vec2(fract(uv.x) - 0.5, uv.y - 0.375) * vec2(59.0, 42.0);
  if (dot(spot, spot) < 3.61) {
    vec3 outer = jpVortex(spot, px * 13.0, 6.0 * phase, 2.3, vec2(5.2, 13.5));
    vec3 inner = jpVortex(spot, px * 13.0, 5.0 * phase, 3.1, vec2(7.1, 28.6));
    vec3 v = mix(inner, outer, smoothstep(0.32, 0.78, length(spot)));
    red = 1.0 - smoothstep(0.87, 1.12, v.z);
    rim = exp(-55.0 * pow2(v.z - 1.09)) * (0.68 + v.x);
    w = mix(w, v.xy, 0.84 * (1.0 - smoothstep(0.9, 1.55, v.z)));
  }
  // 구면을 극에서 내려다본 평면으로 옮겨 경도 이음매와 바큇살을 피한다.
  if (pole > 0.0) {
    vec2 p = sphere.xz;
    float north = step(0.0, ll.y), stepAngle = PI2 / mix(5.0, 8.0, north);
    float a = floor(ll.x / stepAngle + 0.5) * stepAngle;
    vec2 center = vec2(cos(a), sin(a)) * (0.145 + 0.009 * sin(3.0 * a));
    if (length(p) < length(p - center)) center = vec2(0.0);
    float size = mix(0.061, 0.047, north) * (1.0 + 0.11 * sin(40.0 * center.x + 12.0 * center.y));
    vec3 v = jpVortex((p - center) / size, px / size, sign(ll.y) * 4.0 * phase + center.x * 16.0,
      sign(ll.y) * (2.1 + center.y * 3.0), center * 350.0 + sign(ll.y) * 23.8);
    vec2 cap = jpWisps(p * 49.0, px * 49.0);
    float cyclone = (1.0 - smoothstep(0.6, 1.02, v.z)) * (1.0 - smoothstep(0.8, 1.0, length(p - center) / size));
    cap = mix(cap, v.xy + vec2(0.12 - 0.37 * exp(-13.0 * v.z * v.z), 0.0), cyclone);
    w = mix(w, cap, pole);
  }

  float detail = amount * (1.0 - smoothstep(0.007, 0.04, px));
  w *= detail * uJpClock.z;
  float bright = dot(color, vec3(0.25, 0.62, 0.13));
  float rust = smoothstep(0.025, 0.22, color.r - color.b);
  vec3 tint = mix(vec3(0.96, 1.01, 1.08), vec3(1.09, 0.98, 0.88), rust);
  tint = mix(tint, vec3(1.12, 0.79, 0.72), red);
  tint = mix(tint, vec3(0.76, 0.94, 1.12), pole * 0.85);
  color *= mix(vec3(1.0), tint, amount);
  color *= 1.0 + w.x * (0.36 + 0.38 * red + 0.47 * pole) + 0.28 * rim * amount;
  color = mix(color, vec3(0.94, 0.87, 0.75), w.y * (0.14 + 0.24 * rim));
  vec2 toward = (dot(sun, dx) * dFdx(uv) + dot(sun, dy) * dFdy(uv)) * scale;
  float tops = 0.0;
  if (px < 0.004 && pole < 1.0) {
    vec2 offset = toward * (0.0012 / (px * max(light, 0.24)));
    float cover = detail * (1.0 - pole) * (1.0 - red) * (1.0 - smoothstep(0.001, 0.004, px)) * uJpClock.z;
    tops = cover * mix(jpTops(p0, px * 74.0), jpTops(p1, px * 74.0), blend);
    if (natural && light > 0.0) {
      float shade = cover * mix(jpTops(p0 + offset, px * 74.0), jpTops(p1 + offset, px * 74.0), blend);
      color *= 1.0 - 0.22 * max(0.0, shade - tops);
    }
    color = mix(color, vec3(0.98, 0.95, 0.88), 0.26 * tops);
  }
  // 밝은 구름의 윗면 기울기와 낮은 층의 가림. 기울기는 화면의 배율과 무관하게 구면 위의 길이로 잰다.
  float height = 0.65 * bright + w.x * 0.23 + w.y * 0.12 + 0.10 * rim + 0.24 * tops;
  vec2 slope = vec2(dFdx(height), dFdy(height)) / (px + 0.00052);
  vec3 grad = (dx * slope.x + dy * slope.y) * (0.00125 * detail);
  normal = normalize(normal - grad / (1.0 + 2.4 * length(grad)));
  if (natural) {
    float twilight = smoothstep(-0.17, 0.08, light) * (1.0 - smoothstep(0.05, 0.42, light));
    glow += amount * (vec3(0.095, 0.14, 0.21) * pow2(pow2(limb)) * smoothstep(-0.22, 0.28, light)
      + vec3(0.044, 0.029, 0.018) * twilight * (0.45 + bright));
    if (uJpFlash.w > 0.0 && light < 0.0) {
      float dist = length(sphere - uJpFlash.xyz) * (1.0 + 0.58 * w.x);
      float flash = (exp(-13000.0 * dist * dist) + 0.17 * exp(-1200.0 * dist * dist)) * uJpFlash.w;
      glow += vec3(0.52, 0.69, 1.0) * flash * (0.5 + height) * (1.0 - smoothstep(-0.28, 0.0, light)) * detail;
    }
  }
}
`

export function patchJupiter(material, stepHours) {
  const clock = new THREE.Vector3(), flash = new THREE.Vector4(0, 0, 0, 0), noise = cloudNoise()
  addPatch(material, 'jupiter', shader => {
    Object.assign(shader.uniforms, { uJpClock: { value: clock }, uJpFlash: { value: flash }, uJpNoise: { value: noise } })
    // 두 화면의 속도를 모두 6시간 동안의 uv 변위로 맞춘다.
    const inputs = stepHours ? `vLiveUv, v / uCells * ${(6 / stepHours).toFixed(4)}, 1.0`
      : 'flowPos, flowStep, flowOn * (1.0 - uOld.x)'
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + CLOUDS)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        jpClouds(${inputs}, diffuseColor.rgb, normal, totalEmissiveRadiance);`)
  })
  return (hours, rate) => {
    const wrap = THREE.MathUtils.euclideanModulo
    const still = THREE.MathUtils.smoothstep(Math.abs(rate), 21600, 129600)
    const h = still === 1 ? 0 : hours
    clock.set(wrap(h, 576) * Math.PI / 288, wrap(h, 12) / 6 - 1, 1 - 0.55 * still)
    if (!stepHours) stormAt(hours, rate, flash)
  }
}
