// 흐름에 실려 가는 줄기와 점. 본 화면의 해류(src/currents.js)는 날짜만의 함수라 길을 미리 구하지만, 여기서는 지금의 흐름에 한 걸음씩 얹는다.
import * as THREE from 'three'
import { latLonToVec } from '../../geo.js'

const LIFT = 1.006, RAD = Math.PI / 180, KM_DEG = 111.195
const VERTEX = /* glsl */`
uniform highp sampler2D uPath; // 가로: 점, 세로: 걸음(고리처럼 되풀이). 자리와 빠르기
uniform float uTick, uKeep, uWidth; uniform vec2 uView; uniform vec3 uColor[COLORS]; uniform float uSpeed[COLORS];
in vec2 aLife; // 난 걸음, 사라질 걸음
varying vec4 vColor; varying float vSide;
vec4 path(float tick) {
  float t = max(tick, aLife.x), j = floor(t); int n = int(uKeep);
  return mix(texelFetch(uPath, ivec2(gl_InstanceID, int(j) % n), 0), texelFetch(uPath, ivec2(gl_InstanceID, int(min(j + 1., floor(uTick) + 1.)) % n), 0), t - j);
}
void main() {
  float back = position.x, tick = uTick - back * (uKeep - 3.);
  vec4 p = path(tick), a = path(tick - .6), b = path(min(uTick, tick + .6));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.xyz, 1.);
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(a.xyz, 1.), cb = projectionMatrix * modelViewMatrix * vec4(b.xyz, 1.);
  vec2 along = (cb.xy / cb.w - ca.xy / ca.w) * uView;
  along = dot(along, along) > 1e-9 ? normalize(along) : vec2(1., 0.);
  gl_Position.xy += position.y * uWidth * (1. - .7 * back) * vec2(-along.y, along.x) / uView * gl_Position.w;
  vec3 c = uColor[0];
  for (int k = 1; k < COLORS; k++) c = mix(c, uColor[k], smoothstep(uSpeed[k - 1], uSpeed[k], p.w));
  float seen = smoothstep(0., 8., uTick - aLife.x) * (1. - smoothstep(aLife.y - 14., aLife.y - 1., uTick));
  vColor = vec4(c, seen * pow(1. - back, 1.3) * mix(.45, 1., smoothstep(0., uSpeed[2], p.w)));
  vSide = position.y;
}`
const FRAGMENT = /* glsl */`
uniform float uOpacity; varying vec4 vColor; varying float vSide;
void main() { gl_FragColor = vec4(vColor.rgb, vColor.a * uOpacity * (1. - smoothstep(.45, 1., abs(vSide))));
  #include <colorspace_fragment>
}`

// (경도, 위도)를 흐름 [동, 북] m/s 로 hours 시간 옮긴다
export function carry(at, flow, hours) {
  const d = hours * 3.6 / KM_DEG
  at[1] = Math.min(89, Math.max(-89, at[1] + flow[1] * d))
  at[0] = ((at[0] + flow[0] * d / Math.max(.05, Math.cos(at[1] * RAD)) + 540) % 360 + 360) % 360 - 180
  return at
}

// velocity(lon, lat, out): m/s. fits(lon, lat): 거기 있을 수 있는가. ramp: [빠르기, 빛깔]
export function createDrift({ count, ramp, velocity, fits = () => true, keep = 26, life = [70, 150], opacity = 1 }) {
  const at = new Float32Array(2 * count), ends = new Float32Array(2 * count), data = new Float32Array(4 * count * keep), v = [0, 0], here = [0, 0], p = new THREE.Vector3()
  const tex = new THREE.DataTexture(data, count, keep, THREE.RGBAFormat, THREE.FloatType)
  const u = { uPath: { value: tex }, uTick: { value: 0 }, uKeep: { value: keep }, uWidth: { value: 1 }, uView: { value: new THREE.Vector2(1, 1) }, uOpacity: { value: opacity }, uColor: { value: ramp.map(r => new THREE.Color(r[1])) }, uSpeed: { value: ramp.map(r => r[0]) } }
  const geometry = new THREE.InstancedBufferGeometry(), strip = [], index = [], cuts = 10, lives = new THREE.InstancedBufferAttribute(ends, 2)
  for (let i = 0; i <= cuts; i++) { strip.push(i / cuts, 1, 0, i / cuts, -1, 0); if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1) }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3)).setAttribute('aLife', lives).setIndex(index)
  geometry.instanceCount = count
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: u, defines: { COLORS: ramp.length }, vertexShader: VERTEX.replace('in vec2 aLife', 'attribute vec2 aLife'), fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  let tick = 0
  function born(k, age) {
    let lon, lat, n = 0
    do { lon = 360 * Math.random() - 180; lat = Math.asin(2 * Math.random() - 1) / RAD } while (!fits(lon, lat) && ++n < 20)
    at[2 * k] = lon; at[2 * k + 1] = lat
    const span = life[0] + (life[1] - life[0]) * Math.random()
    ends[2 * k] = tick; ends[2 * k + 1] = tick + span * (1 - age)
  }
  function write(k, row) {
    velocity(at[2 * k], at[2 * k + 1], v)
    latLonToVec(at[2 * k + 1], at[2 * k], LIFT, p)
    data.set([p.x, p.y, p.z, Math.hypot(v[0], v[1])], 4 * (row * count + k))
  }
  return {
    mesh,
    get tick() { return tick },
    // 흐름의 시간으로 hours 만큼 한 걸음
    step(hours) {
      const row = ++tick % keep
      for (let k = 0; k < count; k++) {
        if (tick >= ends[2 * k + 1]) born(k, 0)
        else {
          here[0] = at[2 * k]; here[1] = at[2 * k + 1]
          velocity(here[0], here[1], v)
          carry(here, v, hours)
          if (fits(here[0], here[1])) at[2 * k] = here[0], at[2 * k + 1] = here[1]
          else ends[2 * k + 1] = Math.min(ends[2 * k + 1], tick + 14)
        }
        write(k, row)
      }
      if (tex.version) tex.addUpdateRange(4 * row * count, 4 * count)
      tex.needsUpdate = lives.needsUpdate = true
    },
    fill(hours) { for (let k = 0; k < count; k++) born(k, Math.random()); for (let n = 0; n < keep; n++) this.step(hours) },
    // part: 다음 걸음까지 온 몫
    look(part, { width, height }, px) { u.uTick.value = tick - 1 + part; u.uView.value.set(width, height); u.uWidth.value = 2.8 * px },
  }
}

// 점 여럿. set([[경도, 위도, 빛깔 번호]…])
export function createDots({ most, size, colors, opacity = 1 }) {
  const places = new THREE.BufferAttribute(new Float32Array(3 * most), 3), tints = new THREE.BufferAttribute(new Float32Array(3 * most), 3), geometry = new THREE.BufferGeometry().setAttribute('position', places).setAttribute('color', tints), p = new THREE.Vector3(), palette = colors.map(c => new THREE.Color(c))
  const u = { uSize: { value: size }, uOpacity: { value: opacity } }
  const mesh = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'attribute vec3 color; varying vec3 vTint; uniform float uSize; void main() { vTint = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = uSize; }',
    fragmentShader: 'varying vec3 vTint; uniform float uOpacity; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vTint * (1. - .55 * smoothstep(.45, .75, r)), uOpacity * (1. - smoothstep(.8, 1., r)));\n#include <colorspace_fragment>\n}' }))
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  geometry.setDrawRange(0, 0)
  return {
    mesh,
    set(list) {
      const n = Math.min(most, list.length)
      for (let k = 0; k < n; k++) {
        latLonToVec(list[k][1], list[k][0], LIFT + .001, p)
        places.setXYZ(k, p.x, p.y, p.z)
        const c = palette[list[k][2] ?? 0]
        tints.setXYZ(k, c.r, c.g, c.b)
      }
      places.needsUpdate = tints.needsUpdate = true
      geometry.setDrawRange(0, n)
    },
    look(px) { u.uSize.value = size * px },
  }
}
