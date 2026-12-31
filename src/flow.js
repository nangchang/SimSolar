// 미리 계산한 대기 흐름 프레임을 표면 재질 위에 재생한다. 파일 형식과 식은 DESIGN.md "흐름 자료 규약".
import * as THREE from 'three'
import { readMoves } from './clouds.js'
import { patchJupiter } from './jupiter.js'
import { addPatch } from './patch.js'
import { STRIP, loadImage, upload } from './upload.js'

const SLOTS = 7 // 0번(멈춘 그림) 말고 GPU에 두는 프레임 수. framesToLoad 의 길이(5) + LOADS 이상이어야 한다.
const LOADS = 2, FADE_MS = 300
const mod = (a, n) => ((a % n) + n) % n
const sleep = ms => new Promise(r => setTimeout(r, ms))

export function frameAt(ms, { epochMs, frameHours, frames }) {
  const x = (ms - epochMs) / (frameHours * 3600000), k = Math.floor(x)
  return { i: mod(k, frames), j: mod(k + 1, frames), f: x - k }
}
// 표면 지도의 u 에서 이 값을 빼면 흐름 지도의 u 가 된다.
export const lonShift = (ms, { epochMs, lon0Deg, driftDegPerDay }) =>
  mod((lon0Deg + driftDegPerDay * (ms - epochMs) / 86400000) / 360, 1)
// 1 = 흐름, 0 = 멈춘 그림. 실제 1초에 프레임 3장까지는 흐름이고 6장부터는 멈춘 그림이다.
export const flowWeight = (rate, { frameHours }) =>
  1 - THREE.MathUtils.smoothstep(Math.abs(rate) / (frameHours * 3600), 3, 6)
// 급한 순서: 지금 섞는 두 장, 그다음 시간이 흐르는 쪽으로 세 장
export const framesToLoad = (i, rate, frames) =>
  [...new Set((rate < 0 ? [0, 1, -1, -2, -3] : [0, 1, 2, 3, 4]).map(k => mod(i + k, frames)))]

// uniforms: 지구의 구름(clouds.js)처럼 셰이더를 스스로 갖춘 재질의 것. 그때는 한 채널 그림이고, 멈춘 그림은 그 재질에 이미 있어 0번을 붙들어 두지 않는다.
// after: 이것이 끝난 뒤에 받는다. 보고 있지 않은 행성의 구름이 첫 화면의 자료를 늦추지 않게 한다.
export function createFlow({ id, mesh, renderer, after, uniforms, baseUrl = `${import.meta.env.BASE_URL}flow/${id}/` }) {
  const own = !uniforms, held = n => own && n === 0, u = uniforms ?? {
    flowStill: { value: null }, flowA: { value: null }, flowB: { value: null }, flowVel: { value: null },
    flowMix: { value: new THREE.Vector3() }, // 멈춘 그림, 앞 프레임, 뒤 프레임의 몫(합 1)
    flowF: { value: 0 }, flowShift: { value: 0 }, flowOn: { value: 0 }, // flowOn 0 = 원래 텍스처
  }
  // 자료를 받은 뒤에 붙이면 그때 셰이더를 다시 컴파일하느라 화면이 멈추므로 처음부터 붙인다.
  if (own) addPatch(mesh.material, 'flow', shader => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFlowUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFlowUv = uv;')
    // 경도는 fract 없이 넘기고 RepeatWrapping 에 맡긴다. 미분이 이어져서 ±180°에 밉맵 줄이 생기지 않는다.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vFlowUv;
uniform sampler2D flowStill, flowA, flowB, flowVel;
uniform vec3 flowMix;
uniform float flowF, flowShift, flowOn;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec2 flowPos = vFlowUv - vec2(flowShift, 0.), flowStep = vec2(0.);
if (flowOn > 0.) {
  flowStep = texture2D(flowVel, flowPos).xy;
  vec3 c = vec3(0.);
  if (flowMix.x > 0.) c += flowMix.x * texture2D(flowStill, flowPos).rgb;
  if (flowMix.y > 0.) c += flowMix.y * texture2D(flowA, flowPos - flowF * flowStep).rgb;
  if (flowMix.z > 0.) c += flowMix.z * texture2D(flowB, flowPos + (1. - flowF) * flowStep).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * c, flowOn);
}`)
  })

  const clouds = id === 'jupiter' ? patchJupiter(mesh.material) : null
  const cache = new Map(), pending = new Map(), failed = new Set() // 프레임 번호 → { tex, at(다 올린 시각) } / Promise, 지난번에 받지 못한 번호
  let meta = null, last = null, wanted = [], shownAt = Infinity
  const faded = at => THREE.MathUtils.clamp((performance.now() - at) / FADE_MS, 0, 1)
  const seen = n => cache.has(n) ? faded(cache.get(n).at) : 0

  async function fetchFrame(n) {
    const hurry = meta && Math.abs(last[1]) > meta.frameHours * 3600 // 1초에 한 장 넘게 써야 하면 조금 끊기더라도 큰 띠로 올린다
    const image = await loadImage(`${baseUrl}frame_${String(n).padStart(3, '0')}.webp`, hurry ? 2 * STRIP : STRIP)
    if (!held(n) && !wanted.includes(n)) return image.close()
    let tex
    if (cache.size > SLOTS) { // 가장 먼저 받은 것을 재사용한다
      const old = [...cache.keys()].find(k => !held(k) && !wanted.includes(k) && !pending.has(k))
      tex = cache.get(old).tex
      cache.delete(old)
    } else {
      tex = new THREE.Texture()
      if (own) tex.colorSpace = THREE.SRGBColorSpace; else tex.format = THREE.RedFormat
      tex.wrapS = THREE.RepeatWrapping
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
    }
    const entry = { tex, at: Infinity }
    cache.set(n, entry)
    await upload(renderer, tex, image).catch(e => { tex.dispose(); cache.delete(n); throw e }) // 빈 그림을 남기면 다시 받지 못한다
    entry.at = performance.now()
  }
  // 실패하면 5초 뒤에 다시 시도할 수 있다. 그동안은 멈춘 그림이 보인다.
  const load = n => {
    if (!cache.has(n) && !pending.has(n)) {
      pending.set(n, fetchFrame(n).then(() => { failed.delete(n) }, e => { console.error(`${id} 흐름 프레임 ${n}`, e); failed.add(n); return sleep(5000) }).finally(() => pending.delete(n)))
    }
    return pending.get(n)
  }

  // 돌려주는 값: 이 시각의 그림이 다 갖춰졌으면(받는 중이거나 나타나는 중이 아니면) true
  function update(ms, rate) {
    last = [ms, rate]
    // 보고 있지 않은 행성(main.js 가 무한대로 부른다): 한 장에 43MB 인 프레임을 멈춘 그림만 남기고 놓는다
    if (rate === Infinity) for (const [n, { tex, at }] of cache) if (!held(n) && at < Infinity) tex.dispose(), cache.delete(n)
    if (!meta) return false
    const { i, j, f } = frameAt(ms, meta), w = flowWeight(rate, meta)
    wanted = w > 0 ? framesToLoad(i, rate, meta.frames) : []
    for (const n of wanted) if (pending.size < LOADS) load(n)
    // 없는 프레임의 몫은 멈춘 그림이 받는다. 프레임이 바뀌는 순간 새 프레임의 몫은 0이라 늦게 받아도 튀지 않는다.
    const a = w * (1 - f) * seen(i), b = w * f * seen(j)
    u.flowMix.value.set(1 - a - b, a, b)
    u.flowA.value = cache.get(i)?.tex ?? null
    u.flowB.value = cache.get(j)?.tex ?? null
    u.flowF.value = f
    if (own) u.flowShift.value = lonShift(ms, meta); else u.flowPair.value = i
    u.flowOn.value = faded(shownAt)
    clouds?.((ms - meta.epochMs) / 3600000, rate)
    return u.flowOn.value === 1 && a + b > w - 1e-6
  }

  const ready = (async () => {
    await Promise.race([after, sleep(20000)]) // 멈춘 요청 하나 때문에 영영 기다리지 않게
    const m = await fetch(baseUrl + 'meta.json').then(r => r.ok ? r.json() : null).catch(() => null)
    if (!m) return false
    if (m.width > renderer.capabilities.maxTextureSize) return null // 파이어폭스의 지문 추적 방지는 2048까지만 허락한다. 못 받은 것이 아니라서 새로고침을 권하지 않게 구별한다.
    const r = await fetch(baseUrl + m.velocity.file)
    if (!r.ok) throw new Error(`${m.velocity.file} (${r.status})`)
    if (own) {
      const v = new THREE.DataTexture(new Uint16Array(await r.arrayBuffer()),
        m.velocity.width, m.velocity.height, THREE.RGFormat, THREE.HalfFloatType)
      v.wrapS = THREE.RepeatWrapping
      v.minFilter = v.magFilter = THREE.LinearFilter
      v.needsUpdate = true
      u.flowVel.value = v
      await load(0)
      if (!cache.has(0)) return false
      u.flowStill.value = cache.get(0).tex
    } else u.flowVel.value = readMoves(m.velocity, m.frames, await r.arrayBuffer())
    meta = m
    if (last) {
      update(...last)
      await Promise.all(wanted.slice(0, 2).map(load))
    }
    shownAt = performance.now()
    await sleep(FADE_MS)
    return true
  })().catch(e => { console.error(`${id} 흐름 자료`, e); return false }) // 원래 텍스처로 둔다

  return { ready, update, get meta() { return meta }, failing: () => wanted.slice(0, 2).some(n => failed.has(n)) } // failing: 지금 그릴 프레임을 받지 못해 다시 받는 중인가
}
