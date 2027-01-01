// 실시간 화면(지구, 목성, 토성, 태양)이 함께 쓰는 무대: 그리기 준비, 카메라, 누르기, 프레임 돌리기
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { latLonToVec } from '../geo.js'
import { addKeys } from '../keys.js'
import { L } from '../lang.js'
import { createAim } from '../menu.js'

const TAP_PX = 6
export const get = async (name, as) => { const r = await fetch(`${import.meta.env.BASE_URL}live/${name}`); if (!r.ok) throw new Error(`${name} (${r.status})`); return r[as]() }
export function openRenderer(canvas) {
  try { return new THREE.WebGLRenderer({ canvas, antialias: true }) } catch (e) { throw Object.assign(e, { notice: L('이 브라우저에서 WebGL을 켤 수 없어 화면을 그리지 못합니다.', 'This browser cannot start WebGL, so the view cannot be drawn.') }) }
}
export const launch = start => start().catch(e => {
  console.error(e)
  const p = document.createElement('p')
  p.className = 'notice'
  p.setAttribute('role', 'alert')
  p.textContent = e.notice ?? L('계산 자료를 읽지 못했습니다. 새로 고쳐 주세요.', 'The simulation data could not be loaded. Please reload the page.')
  document.getElementById('ui').replaceChildren(p)
})

// eye: 처음 보는 위도, 거리, 경도. tap({ lon, lat }): 표면을 눌렀다. advance(dt): 재생하는 동안 계산을 잇는다(초). draw(camera): 그리기 직전. after(): 프레임마다
export function createStage({ renderer, canvas, scene, mesh, eye: [lat, far, lon = 0], state, room, tap, advance, draw, after }) {
  const camera = new THREE.PerspectiveCamera(45, 1, .01, 50), controls = new OrbitControls(camera, canvas)
  camera.position.copy(latLonToVec(lat, lon, far))
  Object.assign(controls, { enablePan: false, enableDamping: true, minDistance: 1.15, maxDistance: 6 })
  addKeys(canvas, controls)

  const ray = new THREE.Raycaster(), aim = createAim(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  let mid = [0, 0] // 천체의 가운데가 비치는 자리(px)
  function create(x, y) { // 화면 좌표(-1~1)에 보이는 표면을 누른다
    ray.setFromCamera(new THREE.Vector2(x, y), camera)
    const [hit] = ray.intersectObject(mesh)
    if (hit) tap({ lon: (hit.uv.x - .5) * 360, lat: (hit.uv.y - .5) * 180 })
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
    if (state.playing) advance(dt)
    if (state.playing || now < awake || now - drawn > 250) { // 멈춰 두면 거의 그리지 않는다
      drawn = now
      controls.rotateSpeed = Math.min(1, .7 * (camera.position.length() - 1))
      controls.update()
      draw(camera)
      mid = aim(camera, room(), innerWidth, innerHeight)
      renderer.render(scene, camera)
    }
    after()
    window.__ready = true
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  return { camera, controls, create }
}
