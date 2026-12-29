// 실시간 목성과 토성: 계산(fluid.js), 구름(clouds.js), 조작 화면(ui.js)을 잇는다. 본 화면과 달리 시각만의 함수가 아니라 앞 상태에서 이어 가는 계산이다.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { latLonToVec } from '../geo.js'
import { addKeys } from '../keys.js'
import { L } from '../lang.js'
import { createAim } from '../menu.js'
import { createRing } from '../shading.js'
import { createClouds } from './clouds.js'
import { createFluid } from './fluid.js'
import { createUI } from './ui.js'

const TAP_PX = 6
const AMP = 10 // 새 소용돌이의 와도(1e-5/s). 대적점(10.8)과 비슷하다
const planet = document.body.dataset.planet
const EYE = { jupiter: [-12, 3], saturn: [38, innerWidth < 1.3 * innerHeight ? 6 : 4.8] }[planet] // 처음 보는 위도와 거리. 토성은 육각형과 고리가 함께, 좁은 화면에서도 잘리지 않고 보이는 자리
const get = async (name, as) => { const r = await fetch(`${import.meta.env.BASE_URL}live/${name}`); if (!r.ok) throw new Error(`${name} (${r.status})`); return r[as]() }

async function start() {
  const canvas = document.getElementById('view')
  let renderer
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }) } catch (e) { throw Object.assign(e, { notice: L('이 브라우저에서 WebGL을 켤 수 없어 화면을 그리지 못합니다.', 'This browser cannot start WebGL, so the view cannot be drawn.') }) }
  // shortcut: 32비트 텍스처에 그리지 못하는 기기는 지원하지 않는다, 전화기에서 많이 막히면 16비트로 푸는 길을 만든다
  if (!renderer.extensions.has('EXT_color_buffer_float') || renderer.capabilities.maxTextureSize < 4096) throw Object.assign(new Error('EXT_color_buffer_float'), { notice: L('이 기기나 브라우저의 그래픽 기능으로는 실시간 계산을 할 수 없습니다.', 'The graphics features of this device or browser cannot run the live simulation.') })
  renderer.toneMapping = THREE.NeutralToneMapping
  const [head, buffer] = await Promise.all([get(`${planet}.json`, 'json'), get(`${planet}.bin`, 'arrayBuffer')])
  const fluid = createFluid(renderer, head, buffer), clouds = await createClouds(renderer, fluid, head, planet)

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, .01, 50), light = new THREE.DirectionalLight('#fff', .45 * Math.PI)
  scene.add(clouds.mesh, new THREE.AmbientLight('#fff', .6 * Math.PI), light) // 본 화면의 표면 시점과 같은 고른 조명
  if (planet === 'saturn') { // 고른 조명이라 고리와 본체가 서로 드리우는 그림자는 없다
    const ring = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/ring_hi.png`)
    ring.colorSpace = THREE.SRGBColorSpace
    ring.anisotropy = renderer.capabilities.getMaxAnisotropy()
    scene.add(createRing({ sun: { value: new THREE.Vector3(0, 1, 0) }, even: { value: 1 }, ring: { value: ring }, rings: { value: 1 } }))
  }
  camera.position.copy(latLonToVec(EYE[0], 0, EYE[1]))
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, { enablePan: false, enableDamping: true, minDistance: 1.15, maxDistance: 6 })
  addKeys(canvas, controls)

  const state = { playing: new URLSearchParams(location.search).get('play') !== '0', rate: 6, spin: 1, sizeKm: 12000 }
  let part = 0, since = 0 // part: 다음 걸음까지 온 몫, since: 처음부터 다시 한 때의 걸음 수
  const ui = createUI({ root: document.getElementById('ui'), planet, state, restart() { fluid.reset(); since = fluid.steps; part = 0 } })

  const ray = new THREE.Raycaster(), aim = createAim(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  let mid = [0, 0] // 행성의 가운데가 비치는 자리(px)
  function create(x, y) { // 화면 좌표(-1~1)에 보이는 구름 위에 소용돌이를 만든다
    ray.setFromCamera(new THREE.Vector2(x, y), camera)
    const [hit] = ray.intersectObject(clouds.mesh)
    if (!hit) return
    ui.made()
    fluid.add([{ lon: (hit.uv.x - .5) * 360, lat: (hit.uv.y - .5) * 180, radiusKm: state.sizeKm / 4, amp: AMP * state.spin, dye: 1 }]) // 가우스 덩어리라 반지름의 두 배 안에 거의 다 든다
  }
  let down = null
  canvas.addEventListener('pointerdown', e => { down = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null })
  canvas.addEventListener('pointerup', e => {
    if (down && e.isPrimary && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < TAP_PX) create(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)
    down = null
  })
  canvas.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.repeat) create(mid[0] / innerWidth * 2 - 1, 1 - mid[1] / innerHeight * 2) })

  function resize() {
    const w = innerWidth, h = innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.fov = w < h ? 2 * Math.atan(Math.tan(Math.PI / 8) * Math.min(h / w, 2.5)) * 180 / Math.PI : 45 // 세로 화면에서도 옆이 잘리지 않게
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()

  let last = performance.now(), drawn = 0, awake = 0
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'click', 'resize']) addEventListener(type, () => { awake = performance.now() + 2000 }, { capture: true, passive: true })
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000))
    last = now
    if (state.playing) {
      part += dt * state.rate / head.dtHours
      for (let n = 0; part >= 1 && n < 3; n++, part--) clouds.step()
      clouds.work(part) // 한 걸음을 여러 프레임에 나눠 만들어 화면이 끊기지 않게 한다
      part = Math.min(part, 1) // 기기가 못 따라가면 시간이 천천히 흐른다
    }
    if (state.playing || now < awake || now - drawn > 250) { // 멈춰 두면 거의 그리지 않는다
      drawn = now
      controls.rotateSpeed = Math.min(1, .7 * (camera.position.length() - 1))
      controls.update()
      light.position.copy(camera.position)
      clouds.update(part)
      mid = aim(camera, ui.room(), innerWidth, innerHeight)
      renderer.render(scene, camera)
    }
    ui.update((fluid.steps - since + part) * head.dtHours)
    window.__ready = true
    requestAnimationFrame(frame)
  }
  window.__live = { state, renderer, head, fluid, clouds, camera, controls, create }
  requestAnimationFrame(frame)
}

start().catch(e => {
  console.error(e)
  const p = document.createElement('p')
  p.className = 'notice'
  p.setAttribute('role', 'alert')
  p.textContent = e.notice ?? L('계산 자료를 읽지 못했습니다. 새로 고쳐 주세요.', 'The simulation data could not be loaded. Please reload the page.')
  document.getElementById('ui').replaceChildren(p)
})
