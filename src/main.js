import { Quaternion } from 'three'
import { BODY, MIN_MS, MAX_MS } from './bodies.js'
import { boostRate, createState, DEFAULTS } from './state.js'
import { info, orientation } from './ephemeris.js'
import { latLonToVec } from './geo.js'
import { scaledRadii } from './scale.js'
import { createScene } from './scene.js'
import { createFlow } from './flow.js'
import { loadFlares } from './flares.js'
import { createSun } from './sun.js'
import { createUI } from './ui.js'

const clamp = ms => Math.min(MAX_MS, Math.max(MIN_MS, ms))

// 주소 매개변수. 잘못된 값은 버리고 기본값을 쓴다.
const q = new URLSearchParams(location.search)
const num = (key, lo, hi) => { const v = q.get(key) ? Number(q.get(key)) : NaN; return v >= lo && v <= hi ? v : undefined }
const oneOf = (key, list) => list.includes(q.get(key)) ? q.get(key) : undefined
const asked = Date.parse((q.get('t') ?? '').replace(/(T\S*) /, '$1+')) // 주소의 +09:00 은 빈칸으로 풀려 들어온다
const rate = num('rate', -3.2e7, 3.2e7), viewAsked = oneOf('view', ['free', 'surface'])
const given = {
  timeMs: clamp(Number.isNaN(asked) ? Date.now() : asked),
  focusId: oneOf('focus', Object.keys(BODY)), view: rate ? viewAsked : undefined,
  rate: rate || undefined, playing: rate !== 0, sizeScale: num('size', 1, 2000), distPower: num('dist', 0.35, 1),
  sunBand: oneOf('band', ['visible', '171', '193', '304']),
}
const state = createState({ ...DEFAULTS, sizeScale: 600, distPower: 0.5, ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) })

boostRate(state)
if (viewAsked) state.set({ view: viewAsked }) // 속도를 정해 주지 않은 주소는 여기서 구름이 흐르는 속도로 올라간다

let view
try { view = createScene({ canvas: document.getElementById('view'), state }) } catch (e) {
  document.getElementById('ui').innerHTML = '<p class="notice" role="alert">이 브라우저에서 WebGL을 켤 수 없어 화면을 그리지 못합니다.</p>'
  throw e
}
const sunBody = view.bodies.get('sun')
if (!given.focusId) view.overview()
const sunFiles = import.meta.env.BASE_URL + 'sun/'
// 기록은 2MB 라 기다리지 않고 빈 목록으로 시작해, 다 받으면 그 자리를 채운다
const flares = { active: () => [], next: () => null }
let flareNote = '기록을 받는 중입니다.'
const flaresReady = loadFlares(sunFiles).then(f => { Object.assign(flares, f); flareNote = ''; return true },
  e => { console.error('플레어 기록', e); flareNote = '플레어 기록을 읽지 못했습니다.'; return false })
const sun = createSun({ spin: sunBody.spin, mesh: sunBody.mesh, state, flares, baseUrl: sunFiles })
const flows = Object.fromEntries(['jupiter', 'saturn'].map(id => [id, createFlow({ id, mesh: view.bodies.get(id).mesh, renderer: view.renderer })]))
const flowFailed = {}
for (const k in flows) flows[k].ready.then(ok => { flowFailed[k] = !ok })

let seenFlare = NaN // 마지막으로 찾아간 플레어의 최대 시각
const actions = {
  focus: view.lookAt,
  overview: view.overview,
  setTime: ms => { state.timeMs = clamp(ms); seenFlare = NaN },
  nextFlare: (dir, minFlux) => {
    const f = flares.next(state.timeMs, dir, minFlux, seenFlare)
    if (!f) return ui?.notify('더 찾을 플레어가 없습니다.')
    state.timeMs = seenFlare = f.peakMs
    state.set({ // 가시광에서는 플레어가 거의 보이지 않고, 1분/초보다 빠르면 카메라가 도착하기 전에 어두워진다
      rate: Math.sign(state.rate) * Math.min(Math.abs(state.rate), 60),
      sunBand: state.sunBand === 'visible' ? ['171', '193', '304'].find(b => !sun.failed.has(b)) ?? 'visible' : state.sunBand,
    })
    // 고리가 입체로 보이도록 바로 위가 아니라 옆으로 35° 비켜서 본다
    view.lookAt('sun', latLonToVec(f.lat, f.lon + 35).applyQuaternion(new Quaternion(...orientation('sun', f.peakMs))), 3.4)
  },
}
const ui = q.get('ui') === '0' ? null : createUI({ root: document.getElementById('ui'), state, actions })

// 멈춰 둔 화면은 손대거나 상태가 바뀐 뒤 2초까지만 매번 그리고, 그 뒤에는 늦게 온 그림이 나타날 만큼만 그린다
let awake = 0, drawn = 0
const wake = () => { awake = performance.now() + 2000 }
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'input', 'resize']) addEventListener(type, wake, { capture: true, passive: true })
state.subscribe(wake)

let last = performance.now()
function frame(now) {
  const dt = Math.min(0.25, Math.max(0, now - last) / 1000) // 탭이 가려졌다 돌아와도 시각이 튀지 않게. 첫 프레임의 now 는 last 보다 이를 수 있다.
  last = now
  if (state.playing) {
    state.timeMs = clamp(state.timeMs + dt * state.rate * 1000)
    if (state.timeMs === (state.rate < 0 ? MIN_MS : MAX_MS)) {
      state.set({ playing: false })
      ui?.notify('1900년부터 2100년까지만 볼 수 있습니다.')
    }
  }
  if (state.playing || now < awake || now - drawn > 250) draw(), drawn = now
  requestAnimationFrame(frame)
}
let steadyAt = 0 // 보고 있는 구름의 그림이 마지막으로 다 갖춰져 있던 때
function draw() {
  const ms = state.timeMs, rate = state.playing ? state.rate : 0, id = state.focusId
  let steady = true
  for (const k in flows) { // 보고 있지 않은 행성은 무한대 속도로 넘겨 멈춘 그림으로 둔다(프레임을 내려받지 않는다)
    const full = flows[k].update(ms, id === k || BODY[id].parent === k ? rate : Infinity)
    if (id === k) steady = full
  }
  if (steady) steadyAt = performance.now()
  sun.update(ms)
  view.update(ms)
  ui?.update(ms, {
    info: info(id, ms), flares: id === 'sun' ? flares.active(ms) : [], flareNote, failedBands: sun.failed,
    // 구름이 흐르지 않는 까닭. src/flow.js 의 flowWeight: 1초에 6시간짜리 프레임 6장부터 멈춘 그림
    flowStill: flowFailed[id] ? 'failed' : Math.abs(rate) >= 6 * 6 * 3600 ? 'fast' : performance.now() - steadyAt > 1500 ? (flows[id]?.failing() ? 'retry' : 'late') : '',
    sizeTimes: scaledRadii(state)[id] / BODY[id].radiusKm[0],
  })
}

window.__sim = { state, actions, view, flows, sun, flares, draw }
requestAnimationFrame(frame)
// 하나라도 못 받았으면 알린다. 못 받은 자료는 기본 색이나 멈춘 그림으로 남는다.
Promise.all([view.ready, sun.ready, flaresReady, ...Object.values(flows).map(f => f.ready)])
  .then(all => { if (!all.every(Boolean)) ui?.notify('일부 자료를 읽지 못했습니다. 새로고침해 보세요.') })
await Promise.all([view.ready, sun.ready, flaresReady, flows[state.focusId]?.ready])
window.__ready = true
