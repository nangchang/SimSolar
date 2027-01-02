// 실시간 지구: 하늘(air.js)과 바다(sea.js)의 계산, 겉모습(look.js, drift.js), 조작 화면(../ui.js)을 잇는다. 앞 상태에서 이어 가는 계산이라 날짜와 이어지지 않는다.
// 하늘과 바다는 빠르기가 수십 배 달라 따로 흐른다. 보고 있는 쪽만 돈다.
import * as THREE from 'three'
import { RAMP } from '../../currents.js'
import { latLonToVec } from '../../geo.js'
import { L } from '../../lang.js'
import { createStage, get, launch, openRenderer } from '../stage.js'
import { createUI } from '../ui.js'
import { STEP_HOURS as AIR_STEP, createAir, limitOf } from './air.js'
import { createBirths } from './births.js'
import { readFields } from './data.js'
import { carry, createDots, createDrift } from './drift.js'
import { MOST, createLook } from './look.js'
import { STEP_HOURS as SEA_STEP, createSea } from './sea.js'
import { SAY, chartHtml, nameOf, newName, seaRows, skyRows, takenText, wildName } from './words.js'

const WIND = [[0, '#8fa9c8'], [10, '#bfe6f0'], [20, '#a4f5a6'], [35, '#ffe26a'], [50, '#ff7440']] // 바람의 빠르기(m/s)와 빛깔
const TICK = { air: .3, sea: 12 } // 줄기를 옮기는 간격(시간). 빠르기를 바꿔도 줄기의 길이는 같다
const BUOYS = 80, MOST_BUOYS = 2400, SPREAD = 2000 // 한 번에 뿌리는 부표, 모두 합한 수, 잔 소용돌이가 부표를 흩는 정도(m²/s, 고른 값)
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())

launch(async () => {
  const canvas = document.getElementById('view'), renderer = openRenderer(canvas), query = new URLSearchParams(location.search)
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) throw Object.assign(new Error('EXT_color_buffer_float'), { notice: L('이 기기나 브라우저의 그래픽 기능으로는 실시간 계산을 할 수 없습니다.', 'The graphics features of this device or browser cannot run the live simulation.') })
  renderer.toneMapping = THREE.NeutralToneMapping
  const [head, buffer] = await Promise.all([get('earth.json', 'json'), get('earth.bin', 'arrayBuffer')]), fields = readFields(head, buffer)
  const air = createAir(head.air, fields, { coarse: head.nino }), births = createBirths(head.nino, fields.births), sea = createSea(head.sea, { ...fields, start: fields }), look = await createLook(renderer, head, fields)

  const coarse = matchMedia('(pointer: coarse)').matches, flow = [0, 0]
  const wind = createDrift({ count: coarse ? 2500 : 5000, keep: 40, ramp: WIND, velocity(lon, lat, out) { out[0] = air.at(air.u, lon, lat); out[1] = air.at(air.v, lon, lat) } })
  const current = createDrift({ count: coarse ? 3500 : 8000, keep: 48, ramp: RAMP, life: [90, 220], velocity: sea.velocity, fits: sea.isSea })
  const tracks = createDots({ most: 1500, size: 4.5, colors: ['#ffffff', '#ffd27a', '#ff7a5c'], opacity: .9 }), buoys = createDots({ most: MOST_BUOYS, size: 6, colors: ['#fff06a', '#c98a5a'] })
  const scene = new THREE.Scene(), light = new THREE.DirectionalLight('#fff', .45 * Math.PI), fill = new THREE.AmbientLight('#fff', .6 * Math.PI)
  scene.add(look.mesh, look.glow, fill, light, wind.mesh, current.mesh, tracks.mesh, buoys.mesh) // 본 화면의 표면 시점과 같은 고른 조명

  const view = query.get('view')
  const state = { playing: query.get('play') !== '0', view: ['wind', 'sea'].includes(view) ? view : 'clouds', rate: 6, spin: 1, galeKm: 600, trade: 1, westerly: 1, warm: 0, whole: 0, nino: 0, wild: 1, cradle: 0, day: 0, coupled: 0 }
  const inSea = () => state.view === 'sea', clock = { air: 0, sea: 0, tick: 0 } // 다음 걸음까지 온 몫
  let drawn = 0, slow = .016, made = 0, floats = [], marks = [], east0 = 0
  const PACIFIC = [-150, -90, -5, 5]

  function restart() { // 보고 있는 쪽만 처음으로
    if (inSea()) { sea.reset(); sea.blow(state.trade, state.westerly); clock.sea = 0; floats = []; buoys.set(floats); look.swell(sea.h, fields.h); current.fill(12) }
    else { births.reset(); air.reset(head.storms.map(s => ({ kind: 'low', ready: true, ...s }))); clock.air = made = 0; marks = []; tracks.set(marks); look.reset(air); wind.fill(.3) }
  }
  const ui = createUI({ root: document.getElementById('ui'), planet: 'earth', state, restart, change })

  function change(key) {
    air.warm = state.warm; air.whole = !!state.whole; sea.coupled = !!state.coupled
    sea.blow(state.trade, state.westerly)
    if (key === 'view' && !inSea() && sea.coupled) { // 해류 보기에서 저절로 생긴 엘니뇨를 하늘로 잇는다
      const now = Math.max(-2, Math.min(2, Math.round(2 * sea.warm) / 2))
      if (now !== state.nino) ui.slide('nino', now)
      if (now) ui.say(takenText(now))
    }
    if (air.nino !== state.nino) { air.nino = state.nino; births.set(state.nino); look.cradle(births.map) }
    if (key === 'day' && state.day && state.rate > 1) ui.pace(1) // 빨리 돌리면 낮과 밤이 깜박인다
    if (key === 'coupled' && state.coupled) ui.pace(960) // 몇 년을 기다려야 보인다
  }
  // 그 시각에 해가 머리 위에 있는 곳(출발한 날의 적위와 균시차)
  const sun = new THREE.Vector3(), start = head.startMs / 36e5 % 24, across = new THREE.Vector3()
  function shine(camera, hours) {
    if (state.day && !inSea()) latLonToVec(.6, 180 - 15 * ((start + hours + .12) % 24), 1, sun)
    else sun.copy(camera.position).normalize().multiplyScalar(1.1).addScaledVector(across.setFromMatrixColumn(camera.matrixWorld, 0), -.7).addScaledVector(across.setFromMatrixColumn(camera.matrixWorld, 1), .7).normalize() // 왼쪽 위에서 비춰 구름이 도드라지게
    light.position.copy(sun)
    const to = look.night.value
    light.intensity = (.45 + 1.05 * to) * Math.PI; fill.intensity = (.6 - .56 * to) * Math.PI
  }

  // 태풍의 이름표
  const names = document.createElement('div'), tags = Array.from({ length: MOST }, () => names.appendChild(document.createElement('div'))), spot = new THREE.Vector3()
  names.className = 'names'
  canvas.after(names)
  function label(camera) {
    tags.forEach((tag, k) => {
      const s = state.view === 'sea' ? null : air.storms[k], text = s ? s.kind === 'high' ? nameOf(s) : `${nameOf(s)} ${Math.round(s.v)} m/s` : ''
      if (s) latLonToVec(s.lat, s.lon, 1.01, spot)
      const seen = s && spot.dot(camera.position) > 1.06
      tag.style.visibility = seen ? 'visible' : 'hidden'
      if (!seen) return
      if (tag.textContent !== text) tag.textContent = text
      spot.project(camera)
      tag.style.transform = `translate(${((spot.x + 1) / 2 * innerWidth + 10).toFixed(1)}px,${((1 - spot.y) / 2 * innerHeight + 8).toFixed(1)}px)`
    })
  }

  function skyStep() {
    air.step()
    look.step(air, AIR_STEP)
    const born = state.wild && births.step(AIR_STEP, air.storms, s => air.landAt(s) < .5)
    if (born) air.add({ ...born, name: wildName(born) }), look.blown(air)
    if (air.hours % 3) return
    for (const s of air.storms) if (s.kind === 'low') marks.push([s.lon, s.lat, s.v < 33 ? 0 : s.v < 50 ? 1 : 2]) // 세 시간마다 지나온 자리
    if (marks.length > 1500) marks = marks.slice(-1200)
    tracks.set(marks)
  }
  function floatOn(hours) {
    const jitter = Math.sqrt(2 * SPREAD / (hours * 3600)) // m/s
    for (const f of floats) {
      if (f[2]) continue
      sea.velocity(f[0], f[1], flow)
      const was = [f[0], f[1]]
      flow[0] += jitter * gauss(); flow[1] += jitter * gauss()
      carry(f, flow, hours)
      if (!sea.isSea(f[0], f[1])) f[0] = was[0], f[1] = was[1], f[2] = Math.random() < .15 ? 1 : 0 // 해안을 스치다 더러 얹힌다
    }
    if (floats.length) buoys.set(floats)
  }
  const stage = createStage({
    renderer, canvas, scene, mesh: look.mesh, eye: [18, 3, 135], state, room: ui.room,
    tap({ lon, lat }) {
      if (inSea()) {
        if (!sea.isSea(lon, lat)) return ui.say(SAY.land)
        for (let k = 0; k < BUOYS; k++) { const f = carry([lon, lat, 0], [gauss(), gauss()], 30); if (sea.isSea(f[0], f[1])) floats.push(f) } // 반지름 100km 쯤에 뿌린다
        floats = floats.slice(-MOST_BUOYS)
        buoys.set(floats)
        return ui.made()
      }
      const low = state.spin > 0
      if (low && Math.abs(lat) < 5) return ui.say(SAY.equator)
      if (Math.abs(lat) > 70) return ui.say(SAY.pole)
      if (air.storms.length >= MOST) return ui.say(SAY.many)
      const s = air.add(low ? { kind: 'low', name: newName(++made), lon, lat, v: 35, km: state.galeKm / 2 } : { kind: 'high', lon, lat, v: 14, km: 1.6 * state.galeKm })
      look.blown(air)
      if (low && (air.sstAt(s) < 24 || air.landAt(s) > .6)) ui.say(SAY.cold); else ui.made()
    },
    advance(dt) {
      const at = inSea() ? 'sea' : 'air', until = performance.now() + 14 // 기기가 못 따라가면 시간이 천천히 흐른다
      clock[at] += dt * state.rate / (inSea() ? SEA_STEP : AIR_STEP)
      if (inSea()) {
        for (; clock.sea >= 1 && performance.now() < until; clock.sea--) sea.step()
        look.swell(sea.h, fields.h)
      } else {
        for (let n = 0; clock.air >= 1 && n < 2; n++, clock.air--) skyStep()
        air.work(clock.air)
      }
      clock[at] = Math.min(clock[at], 1)
      if (state.view === 'clouds') return
      clock.tick += dt * state.rate / TICK[at]
      for (let n = 0; clock.tick >= 1 && n < 3; n++, clock.tick--) { (inSea() ? current : wind).step(TICK[at]); if (inSea()) floatOn(TICK[at]) }
      clock.tick = Math.min(clock.tick, 1)
    },
    draw(camera) {
      const now = performance.now(), lag = (now - drawn) / 1e3
      drawn = now
      if (state.playing && lag < .2) { // 기기가 1초에 스무 장 남짓도 못 그리면 화소를 줄인다. 저전력 모드의 서른 장은 그대로 둔다
        slow += (lag - slow) * .03
        if (slow > .045 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(Math.max(1, .8 * renderer.getPixelRatio())); slow = .016 }
      }
      shine(camera, air.hours + clock.air * AIR_STEP)
      const px = renderer.getPixelRatio(), size = { width: canvas.width, height: canvas.height }
      wind.mesh.visible = state.view === 'wind'; current.mesh.visible = buoys.mesh.visible = inSea(); tracks.mesh.visible = !inSea()
      wind.look(clock.tick, size, px); current.look(clock.tick, size, px); tracks.look(px); buoys.look(px)
      look.update({ part: clock.air * AIR_STEP, storms: air.storms, view: state.view, dt: lag, day: !!state.day && !inSea(), sun, cradle: !!state.cradle && !inSea() })
    },
    after() {
      label(stage.camera)
      const ashore = floats.reduce((n, f) => n + f[2], 0)
      if (inSea()) ui.update(24 * sea.days + clock.sea * SEA_STEP, seaRows({ warm: sea.warm, east: sea.mean(...PACIFIC) - east0, afloat: floats.length - ashore, ashore }), chartHtml(sea.log))
      else ui.update(air.hours + clock.air * AIR_STEP, skyRows(air.storms, limitOf(29, air.warm, air.whole), births.all))
    },
  })
  east0 = sea.mean(...PACIFIC)
  air.reset(head.storms.map(s => ({ kind: 'low', ready: true, ...s })))
  look.reset(air)
  look.swell(sea.h, fields.h)
  look.cradle(births.map)
  wind.fill(.3); current.fill(12)
  window.__live = { state, renderer, head, fields, air, births, sea, look, wind, current, skyStep, get floats() { return floats }, ...stage }
})
