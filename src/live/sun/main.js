// 실시간 태양: 계산(flux.js), 겉모습(look.js), 조작 화면(../ui.js)을 잇는다. 목성과 토성처럼 앞 상태에서 이어 가는 계산이다.
import * as THREE from 'three'
import { createStage, get, launch, openRenderer } from '../stage.js'
import { createUI } from '../ui.js'
import { CYCLE, KM_PER_DEG, createFlux, emerge } from './flux.js'
import { createLook } from './look.js'

const STEPS = 20 // 1초에 푸는 걸음 수. 그 사이는 셰이더가 잇는다. shortcut: 화면과 같은 줄기에서 푼다, 전화기에서 끊기면 Worker 로 옮긴다
const START = Date.UTC(2019, 11, 1) // 25주기가 시작한 때

launch(async () => {
  const canvas = document.getElementById('view'), renderer = openRenderer(canvas)
  const [head, buffer] = await Promise.all([get('sun.json', 'json'), get('sun.bin', 'arrayBuffer')])
  const flux = createFlux(head, Float32Array.from(new Int16Array(buffer), v => v * head.step)), look = createLook(head)
  const scene = new THREE.Scene().add(look.mesh, look.glow), born = (head.epochMs - START) / 864e5

  const state = { playing: new URLSearchParams(location.search).get('play') !== '0', rate: 48, spin: 1, sizeKm: 1e5, view: 'visible' }
  let part = 0, days = 0, wide = 0 // days: 앞 걸음의 시각, wide: 앞 걸음에서 다음 걸음까지(일)
  function restart() { flux.reset(); look.set(0, flux.field()); look.set(1, flux.field()); part = days = wide = 0 }
  function step() {
    days += wide
    wide = state.rate / 24 / STEPS
    look.shift()
    flux.advance(wide)
    flux.add(emerge(born + days, wide))
    look.set(1, flux.field())
  }
  const ui = createUI({ root: document.getElementById('ui'), planet: 'sun', state, restart })
  restart()
  const now = () => days + part * wide, stage = createStage({
    renderer, canvas, scene, mesh: look.mesh, eye: [4, 3, 180], state, room: ui.room,
    tap({ lon, lat }) { // 누른 자리에 흑점 무리를 만든다
      if (Math.abs(lat) > 80) return // 극에서는 동서로 벌릴 자리가 없다
      ui.made()
      const was = flux.field().slice(), usual = (lat < 0 ? -1 : 1) * (Math.floor((born + now()) / CYCLE) % 2 ? -1 : 1) // 그 주기에 그 반구에서 앞서는 극성
      flux.add([{ lat, lon, span: state.sizeKm / KM_PER_DEG, lead: usual * state.spin }])
      look.add(0, flux.field(), was); look.set(1, flux.field()) // 두 걸음에 다 넣어 바로 보이게 한다
    },
    advance(dt) {
      part += dt * STEPS
      for (let n = 0; part >= 1 && n < 2; n++, part--) step()
      part = Math.min(part, 1) // 기기가 못 따라가면 시간이 천천히 흐른다
    },
    draw() { look.update(part, now(), state.view === 'magnetic') },
    after() { ui.update(24 * now(), { cycle: (born + now()) / CYCLE, north: flux.mean(70, 90), south: flux.mean(-90, -70) }) },
  })
  window.__live = { state, renderer, head, flux, look, step, ...stage }
})
