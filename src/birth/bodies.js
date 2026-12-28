// 태양, 자라는 행성, 미행성, 궤도선. 크기도 거리와 같은 눈금(AU 의 제곱근)으로 그리되, 보이도록 태양은 2.5배, 나머지는 6배 키운다.
import * as THREE from 'three'
import { eccentric } from './orbits.js'

const KM = 149597870.7
export const sizeOf = earths => 6 * Math.sqrt(earths * 6371 / KM) // 지구반지름 → 화면 거리
export const sunSize = suns => 2.5 * Math.sqrt(suns * 695700 / KM)
// 흑체의 빛깔(6600 K 아래)
export function blackbody(k, out) {
  const x = k / 100, c = v => Math.min(1, Math.max(0, v))
  return out.setRGB(1, c(.3900816 * Math.log(x) - .6318414), c(.5432068 * Math.log(x - 10) - 1.196254), THREE.SRGBColorSpace)
}
export function squash(p) { // AU → 화면 거리
  const k = 1 / Math.sqrt(Math.max(Math.hypot(...p), 1e-9))
  p[0] *= k; p[1] *= k; p[2] *= k
  return p
}

const LOG = ['#include <logdepthbuf_pars_vertex>', '\n#include <logdepthbuf_vertex>', '#include <logdepthbuf_pars_fragment>', '\n#include <logdepthbuf_fragment>'] // #include 는 줄 첫머리에 있어야 풀린다
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>'

export function createSun(uniforms) {
  const group = new THREE.Group(), u = { uColor: { value: new THREE.Color() }, uPower: { value: 1 }, ...uniforms }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `#include <common>\n${LOG[0]}\nvarying float vMu; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vMu = dot(normalize(normalMatrix * normal), normalize(-mv.xyz)); gl_Position = projectionMatrix * mv; ${LOG[1]}\n}`,
    fragmentShader: `#include <common>\n${LOG[2]}\nvarying float vMu; uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor * (0.4 + 0.6 * max(vMu, 0.0)) * 1.6, 1.0); ${LOG[3]}\n${OUT}\n}` }))
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>\n${LOG[0]}\nvarying vec2 vP; void main() { vP = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; ${LOG[1]}\n}`,
    fragmentShader: `#include <common>\n${LOG[2]}\nvarying vec2 vP; uniform vec3 uColor; uniform float uPower; void main() { float d = length(vP); if (d > 1.0) discard;
      float g = pow(1.0 - d, 3.0) * 0.55 + 0.012 / (d * d + 0.012) * (1.0 - d); gl_FragColor = vec4(uColor, g * uPower); ${LOG[3]}\n${OUT}\n}` }))
  glow.renderOrder = 3
  group.add(ball, glow)
  return { group, ball, glow, u }
}

// 행성과 원시 행성. 태양(원점, 지구 곁 장면에서는 light 방향의 먼 곳)에서 빛을 받고, 막 부딪친 천체는 달아올라 빛난다.
export function createBalls(max, light = [0, 0, 0]) {
  const g = new THREE.SphereGeometry(1, 32, 16)
  const heat = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('aHeat', heat)
  const mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uLight: { value: new THREE.Vector3(...light) } },
    vertexShader: `#include <common>\n${LOG[0]}\nattribute float aHeat; uniform vec3 uLight; varying vec3 vN, vL, vC, vP; varying float vHeat, vMu;
      void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vN = normalize(mat3(modelMatrix) * normal); vL = normalize(uLight * 1e6 - o); vC = instanceColor; vHeat = aHeat; vP = position; vec4 mv = viewMatrix * w; vMu = dot(normalize(mat3(viewMatrix) * vN), normalize(-mv.xyz)); gl_Position = projectionMatrix * mv; ${LOG[1]}\n}`,
    fragmentShader: `#include <common>\n${LOG[2]}\nvarying vec3 vN, vL, vC, vP; varying float vHeat, vMu;
      void main() { float day = max(dot(normalize(vN), vL), 0.0), crust = 0.75 + 0.25 * sin(vP.x * 9.0 + sin(vP.y * 13.0) * 2.0) * sin(vP.z * 11.0 + sin(vP.x * 7.0));
        vec3 lava = mix(vec3(0.35, 0.02, 0.0), vec3(1.0, 0.38, 0.07), clamp((vHeat * 1.7 - 0.7) * crust, 0.0, 1.0)); // 2500 K 흑체의 빛깔까지
        gl_FragColor = vec4(vC * (0.08 + 1.15 * day) + lava * vHeat * (0.35 + 0.65 * max(vMu, 0.0)) * (0.6 + 0.5 * crust), 1.0); ${LOG[3]}\n${OUT}\n}`,
  }), max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, new THREE.Color())
  mesh.frustumCulled = false
  mesh.count = 0
  const m = new THREE.Matrix4()
  return {
    mesh,
    begin() { mesh.count = 0 },
    put(p, size, color, hot = 0) {
      if (mesh.count >= max) return
      mesh.setMatrixAt(mesh.count, m.makeScale(size, size, size).setPosition(p[0], p[1], p[2]))
      mesh.setColorAt(mesh.count, color)
      heat.array[mesh.count++] = hot
    },
    end() { mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = heat.needsUpdate = true },
  }
}

// 궤도선. 한 줄은 이심 근점각을 고르게 나눈 선분이고, 천체의 뒤쪽일수록 흐리다.
export function createOrbits(max, steps = 128) {
  const g = new THREE.InstancedBufferGeometry(), t = new Float32Array(steps * 6)
  for (let k = 0; k < steps; k++) t[6 * k] = k / steps, t[6 * k + 3] = (k + 1) / steps
  g.setAttribute('position', new THREE.BufferAttribute(t, 3))
  const attr = (name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a }
  const shape = attr('aShape', 4), turn = attr('aTurn', 2), color = attr('aColor', 4)
  const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>\n${LOG[0]}\nattribute vec4 aShape, aColor; attribute vec2 aTurn; varying vec4 vColor;
      void main() { float a = aShape.x, e = aShape.y, E = aTurn.y - position.x * 6.2831853; vec2 q = vec2(a * (cos(E) - e), a * sqrt(1.0 - e * e) * sin(E));
        float cw = cos(aTurn.x), sw = sin(aTurn.x), cn = cos(aShape.w), sn = sin(aShape.w), ci = cos(aShape.z), si = sin(aShape.z);
        float u = q.x * cw - q.y * sw, v = q.x * sw + q.y * cw; vec3 p = vec3(u * cn - v * ci * sn, v * si, -(u * sn + v * ci * cn));
        vColor = vec4(aColor.rgb, aColor.a * (0.3 + 0.7 * (1.0 - position.x))); gl_Position = projectionMatrix * modelViewMatrix * vec4(p / sqrt(max(length(p), 1e-6)), 1.0); ${LOG[1]}\n}`,
    fragmentShader: `#include <common>\n${LOG[2]}\nvarying vec4 vColor; void main() { gl_FragColor = vColor; ${LOG[3]}\n${OUT}\n}` }))
  lines.frustumCulled = false
  let n = 0
  return {
    lines,
    begin() { n = 0 },
    put(o, c, alpha) { // o: orbits.js 의 궤도 요소
      if (n >= max) return
      shape.setXYZW(n, o.a, o.e, o.inc, o.node); turn.setXY(n, o.peri, eccentric(o.mean, o.e)); color.setXYZW(n++, c.r, c.g, c.b, alpha)
    },
    end() { g.instanceCount = n; shape.needsUpdate = turn.needsUpdate = color.needsUpdate = true },
  }
}

// 눈선: 원반 가운데 면에 놓인 반지름 1의 옅은 점선 원. 천체의 궤도로 보이지 않게 끊어 그린다
export function createRing(dashes = 72, steps = 4) {
  const at = []
  for (let k = 0; k < dashes; k++) for (let j = 0; j < steps; j++) for (const q of [j, j + 1]) {
    const a = 2 * Math.PI * (k + .55 * q / steps) / dashes
    at.push(Math.cos(a), 0, Math.sin(a))
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#a8d4ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
}

// 미행성: 계산 입자 하나를 같은 궤도 위의 점 여러 개로 나누어 보인다
export function createSwarm(max, uniforms) {
  const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(3 * max), 3).setUsage(THREE.DynamicDrawUsage), tint = new THREE.BufferAttribute(new Float32Array(4 * max), 4).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position', at); g.setAttribute('aTint', tint)
  const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>\n${LOG[0]}\nattribute vec4 aTint; varying vec4 vTint; uniform float uPx; void main() { vTint = aTint; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * clamp(9.0 / max(-mv.z, 0.1), 1.6, 3.4); ${LOG[1]}\n}`,
    fragmentShader: `#include <common>\n${LOG[2]}\nvarying vec4 vTint; void main() { float d = 2.0 * length(gl_PointCoord - 0.5); if (d > 1.0) discard; gl_FragColor = vec4(vTint.rgb, vTint.a * (1.0 - d * d)); ${LOG[3]}\n${OUT}\n}` }))
  points.frustumCulled = false
  let n = 0
  const p = [0, 0, 0]
  return {
    points,
    begin() { n = 0 },
    put(seat, mean, c, alpha) { // seat: onOrbit() 이 준 함수
      if (n >= max) return
      squash(seat(mean, p))
      at.setXYZ(n, ...p); tint.setXYZW(n++, c.r, c.g, c.b, alpha)
    },
    end() { g.setDrawRange(0, n); at.needsUpdate = tint.needsUpdate = true },
  }
}
