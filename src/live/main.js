// 실시간 목성과 토성: 계산(fluid.js), 구름(clouds.js), 조작 화면(ui.js)을 잇는다. 본 화면과 달리 시각만의 함수가 아니라 앞 상태에서 이어 가는 계산이다.
import * as THREE from 'three'
import { BODY } from '../bodies.js'
import { L } from '../lang.js'
import { createRing } from '../shading.js'
import { createClouds } from './clouds.js'
import { createFluid } from './fluid.js'
import { createStage, get, launch, openRenderer } from './stage.js'
import { createUI } from './ui.js'

const AMP = 10 // 새 소용돌이의 와도(1e-5/s). 대적점(10.8)과 비슷하다
const planet = document.body.dataset.planet
const EYE = { jupiter: [-12, 3], saturn: [38, innerWidth < 1.3 * innerHeight ? 6 : 4.8] }[planet] // 처음 보는 위도와 거리. 토성은 육각형과 고리가 함께, 좁은 화면에서도 잘리지 않고 보이는 자리

launch(async () => {
  const canvas = document.getElementById('view'), renderer = openRenderer(canvas)
  // shortcut: 32비트 텍스처에 그리지 못하는 기기는 지원하지 않는다, 전화기에서 많이 막히면 16비트로 푸는 길을 만든다
  if (!renderer.extensions.has('EXT_color_buffer_float') || renderer.capabilities.maxTextureSize < 4096) throw Object.assign(new Error('EXT_color_buffer_float'), { notice: L('이 기기나 브라우저의 그래픽 기능으로는 실시간 계산을 할 수 없습니다.', 'The graphics features of this device or browser cannot run the live simulation.') })
  renderer.toneMapping = THREE.NeutralToneMapping
  const [head, buffer] = await Promise.all([get(`${planet}.json`, 'json'), get(`${planet}.bin`, 'arrayBuffer')])
  const fluid = createFluid(renderer, head, buffer), clouds = await createClouds(renderer, fluid, head, planet)

  const scene = new THREE.Scene(), light = new THREE.DirectionalLight('#fff', .45 * Math.PI)
  scene.add(clouds.mesh, new THREE.AmbientLight('#fff', .6 * Math.PI), light) // 본 화면의 표면 시점과 같은 고른 조명
  let rings
  if (planet === 'saturn') { // 고른 조명이라 고리와 본체가 서로 드리우는 그림자는 없다
    const ring = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/ring_hi.png`)
    ring.colorSpace = THREE.SRGBColorSpace
    ring.anisotropy = renderer.capabilities.getMaxAnisotropy()
    rings = createRing({ sun: { value: new THREE.Vector3(0, 1, 0) }, even: { value: 1 }, ring: { value: ring }, rings: { value: 1 } })
    scene.add(rings.mesh)
  }

  const state = { playing: new URLSearchParams(location.search).get('play') !== '0', rate: 6, spin: 1, sizeKm: 12000 }
  let part = 0, since = 0 // part: 다음 걸음까지 온 몫, since: 처음부터 다시 한 때의 걸음 수
  const ui = createUI({ root: document.getElementById('ui'), planet, state, restart() { fluid.reset(); since = fluid.steps; part = 0 } })
  const stage = createStage({
    renderer, canvas, scene, mesh: clouds.mesh, eye: EYE, state, room: ui.room,
    tap({ lon, lat }) { // 보이는 구름 위에 소용돌이를 만든다
      ui.made()
      fluid.add([{ lon, lat, radiusKm: state.sizeKm / 4, amp: AMP * state.spin, dye: 1 }]) // 가우스 덩어리라 반지름의 두 배 안에 거의 다 든다
    },
    advance(dt) {
      part += dt * state.rate / head.dtHours
      for (let n = 0; part >= 1 && n < 3; n++, part--) clouds.step()
      clouds.work(part) // 한 걸음을 여러 프레임에 나눠 만들어 화면이 끊기지 않게 한다
      part = Math.min(part, 1) // 기기가 못 따라가면 시간이 천천히 흐른다
    },
    draw(camera) {
      light.position.copy(camera.position)
      clouds.update(part)
      if (rings) {
        const hours = (fluid.steps - since + part) * head.dtHours
        rings.update(camera, hours * 3600, canvas.height, state.playing ? state.rate * 3600 : 0, 2 * Math.PI * hours / (24 * BODY.saturn.rotationDays))
      }
    },
    after() { ui.update((fluid.steps - since + part) * head.dtHours) },
  })
  window.__live = { state, renderer, head, fluid, clouds, ...stage }
})
