// 탄생 모드의 달을 만든 충돌: 지구 곁의 따로 만든 장면이다. 길이의 단위는 지구 반지름이고, 모든 자리는 충돌 뒤 지난 시간 h(시간)만의 함수다.
// 부딪치고 달이 뭉치는 동안은 impact.js 가 맡고, 여기서는 그 앞뒤의 지구, 충돌체, 달을 그린다. 충돌은 지구 무게의 0.13배인 천체가 부딪치는 표준 계산 하나이고, 크기만 앞 장의 결과에 맞춘다.
import * as THREE from 'three'
import { FROM, canDraw, createImpact, createRock, loadImpact } from './impact.js'
import { MOONRISE, TARGET, THEIA, approach, radiusOf, smooth } from './model.js'

const YEAR = 24 * 365.25

export const moonDistance = h => h < YEAR ? 3.8 : 3.8 + (12 - 3.8) * smooth(0, 1, Math.log(h / YEAR) / Math.log(1e6)) // 지구 반지름. 지구가 식는 빠르기로 어림하면 100만 년에 12~15배가 한계다(Zahnle 외 2015). 그 사이의 모양은 어림이다
export const vaporGlow = h => .7 * smooth(2, 9, h) * (1 - smooth(6.2, 7.2, Math.log10(1 + Math.max(h, 0)))) // 암석 증기의 빛은 약 1000년 간다

// 지구를 둘러싼 암석 증기의 빛
export const createHalo = () => new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
  uniforms: { uGlow: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
  vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying float vMu; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vMu = dot(normalize(normalMatrix * normal), normalize(mv.xyz)); gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}',
  fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying float vMu; uniform float uGlow; void main() { gl_FragColor = vec4(1.0, 0.45, 0.15, uGlow * pow(max(vMu, 0.0), 2.5));\n#include <logdepthbuf_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
}))

// clock(h): 그 시각까지 재생에 걸리는 초
export function createMoonScene({ renderer, random, base, clock }) {
  const group = new THREE.Group(), earth = createRock(64), theia = createRock(64), moon = createRock(48), halo = createHalo(), sun = new THREE.Vector3(.75, .3, .6).normalize(), spin = new THREE.Quaternion()
  group.rotation.y = -1.5 // 부딪치는 쪽이 처음의 카메라를 본다
  group.add(earth.mesh, theia.mesh, moon.mesh, halo)
  const rock = { a: new THREE.Color('#4a4038'), b: new THREE.Color('#7a6a5c') }, steam = { a: new THREE.Color('#c9c0b0'), b: new THREE.Color('#e9e3d8') }, other = { a: new THREE.Color('#6b5a4c'), b: new THREE.Color('#9a7c66') }, grey = { a: new THREE.Color('#6f6c68'), b: new THREE.Color('#9a9792') }
  let impact = null
  const ready = canDraw(renderer) ? loadImpact(import.meta.env.BASE_URL).then(data => { impact = createImpact({ renderer, parent: group, random, base, data, clock }) }).catch(e => { console.error('충돌 계산', e) }) : Promise.resolve()
  return {
    group, ready,
    // hit: 충돌체와 원시 지구의 질량(지구질량)
    update(h, hit) {
      group.scale.setScalar(radiusOf(hit.target) / TARGET)
      const after = Math.max(h, 0), late = Math.log10(1 + after), covers = !!impact && impact.covers(h), sink = 1 - smooth(0, .5, h), [x, y] = approach(h, TARGET + THEIA)
      const cooled = smooth(6.2, 7.2, late), heat = h < 0 ? .35 : (.35 + smooth(0, 3, h) - .2 * smooth(4, 6.2, late)) * (1 - smooth(6.2, 7, late))
      const face = { a: rock.a.clone().lerp(steam.a, cooled), b: rock.b.clone().lerp(steam.b, cooled), heat }
      earth.set({ ...face, sun, size: TARGET + (1 - TARGET) * smooth(0, 6, h) })
      theia.set({ ...other, heat: smooth(0, .5, h), sun, size: THEIA })
      theia.mesh.position.set(x * sink, 0, -y * sink)
      earth.mesh.visible = !covers
      theia.mesh.visible = !covers && h < .5
      const d = moonDistance(h), turn = clock(Math.max(h, FROM)) * MOONRISE, at = [d * Math.cos(turn), 0, -d * Math.sin(turn)], formed = smooth(2.2, 4.6, late) // 몇 주에서 몇 년 사이에 자란다
      moon.mesh.visible = late > 2.4
      moon.mesh.position.set(...at)
      moon.set({ ...grey, heat: .85 - .15 * smooth(4, 6.4, late) - .45 * smooth(6.4, 9, late), sun, size: .273 * Math.cbrt(Math.max(formed, 1e-5)) })
      impact?.update(h, { unit: 1, near: 1, pull: 1, sun, moon: { at, real: d }, spin, heat0: .35, earth: face, theia: other })
      halo.scale.setScalar(1.12)
      halo.material.uniforms.uGlow.value = vaporGlow(h)
    },
    prepare(camera) { if (group.visible) impact?.prepare(camera) },
  }
}
