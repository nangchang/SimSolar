import { Quaternion, Vector3 } from 'three'
import { BODY, MIN_MS, MAX_MS, PROBES, nameIn } from './bodies.js'
import { L } from './lang.js'
import { boostRate, createState, DEFAULTS, surfaceRate } from './state.js'
import { info, orientation, pace, positionKm } from './ephemeris.js'
import { nextEclipse, shadowSpot } from './eclipses.js'
import { latLonToVec } from './geo.js'
import { AHEAD, PAST, eraOf } from './era.js'
import { END, END_MS } from './future/clock.js'
import { eatenBy, goneAt } from './future/history.js'
import { EVENTS as futureEvents, goneText, whenText } from './future/text.js'
import { IMPACT, START_MS, line, myr } from './past/clock.js'
import { bornAt } from './past/history.js'
import { IMPACT_FROM } from './past/stage.js'
import { EVENTS as pastEvents, agoText } from './past/text.js'
import { scaledRadii } from './scale.js'
import { createScene } from './scene.js'
import { createFlow } from './flow.js'
import { loadProbes, probeNodes, probeSpan, probeState } from './probes.js'
import { loadFlares } from './flares.js'
import { createSun } from './sun.js'
import { createUI, eventRate, spanSide, spanText } from './ui.js'

const clamp = ms => Math.min(END_MS, Math.max(START_MS, ms))

// 주소 매개변수. 잘못된 값은 버리고 기본값을 쓴다.
const q = new URLSearchParams(location.search)
const num = (key, lo, hi) => { const v = q.get(key) ? Number(q.get(key)) : NaN; return v >= lo && v <= hi ? v : undefined }
const oneOf = (key, list) => list.includes(q.get(key)) ? q.get(key) : undefined
const asked = Date.parse((q.get('t') ?? '').replace(/(T\S*) /, '$1+')) // 주소의 +09:00 은 빈칸으로 풀려 들어온다
const pastAsked = num('past', -1, 4567.3), aheadAsked = num('future', 0, END) // 첫 고체가 굳은 뒤 백만 년(src/past/clock.js), 2100년에서 센 백만 년(src/future/clock.js)
const focusAsked = oneOf('focus', Object.keys(BODY)), isProbe = id => BODY[id]?.kind === 'probe', isComet = id => BODY[id]?.kind === 'comet'
const spanOf = id => isComet(id) ? { startMs: MIN_MS, endMs: MAX_MS } : probeSpan(id) // 탐사선과 혜성이 화면에 있는 기간
const rate = num('rate', -3.2e7, 3.2e7), viewAsked = oneOf('view', ['free', 'surface'])
const cam = (q.get('cam') ?? '').split(',').map(Number), [camLon, camLat, camFar] = cam // 보는 방향(경도, 위도)과 거리(반지름의 배수). view.shot() 이 적은 것
const camAsked = cam.length === 3 && Math.abs(camLon) <= 360 && Math.abs(camLat) <= 90 && camFar > 0 && camFar < Infinity && [latLonToVec(camLat, camLon), camFar, viewAsked === 'surface']
const given = {
  timeMs: pastAsked !== undefined ? clamp(PAST.toMs(pastAsked)) : aheadAsked !== undefined ? AHEAD.toMs(aheadAsked) : Math.max(MIN_MS, Math.min(MAX_MS, Number.isNaN(asked) ? Date.now() : asked)),
  focusId: isProbe(focusAsked) ? undefined : focusAsked, view: rate ? viewAsked : undefined,
  rate: rate || undefined, playing: rate !== 0 && q.get('play') !== '0', sizeScale: num('size', 1, 2000), distPower: num('dist', 0.35, 1),
  sunBand: oneOf('band', ['visible', '171', '193', '304']), ocean: ['currents', 'tides'].find(k => q.get(k) === '1'),
}
const state = createState({ ...DEFAULTS, sizeScale: 600, distPower: 0.5, ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) })

boostRate(state)
if (viewAsked) state.set({ view: viewAsked }) // 속도를 정해 주지 않은 주소는 여기서 구름이 흐르는 속도로 올라간다

let view
try { view = createScene({ canvas: document.getElementById('view'), state, onPick: id => actions.focus(id), early: () => Promise.all([sun.first, probesReady]) }) } catch (e) {
  document.getElementById('ui').innerHTML = '<p class="notice" role="alert">' + L('이 브라우저에서 WebGL을 켤 수 없어 화면을 그리지 못합니다.', 'This browser cannot start WebGL, so the view cannot be drawn.') + '</p>'
  throw e
}
const sunBody = view.bodies.get('sun')
if (!given.focusId) view.overview()
else if (camAsked) view.lookAt(given.focusId, ...camAsked)
if (q.has('event')) {
  const era = eraOf(state.timeMs), event = (era === PAST ? pastEvents : futureEvents).find(e => e.t === Number(q.get('event')) && e.focus === state.focusId)
  if (era && event) view.direct(event, era)
}
const sunFiles = import.meta.env.BASE_URL + 'sun/'
// 기록은 2MB 라 기다리지 않고 빈 목록으로 시작해, 다 받으면 그 자리를 채운다
const flares = { active: () => [], next: () => null }
let flareNote = L('기록을 받는 중입니다.', 'Loading the flare records.')
const flaresReady = loadFlares(sunFiles).then(f => { Object.assign(flares, f); flareNote = ''; return true },
  e => { console.error('플레어 기록', e); flareNote = L('플레어 기록을 읽지 못했습니다.', 'The flare records could not be loaded.'); return false })
const sun = createSun({ renderer: view.renderer, spin: sunBody.spin, mesh: sunBody.mesh, state, flares, baseUrl: sunFiles })
const flows = Object.fromEntries(['jupiter', 'saturn', 'earth'].map(id => [id, createFlow({ id, mesh: view.bodies.get(id).mesh, renderer: view.renderer, uniforms: id === 'earth' ? view.cloudFlow : undefined, after: !isProbe(focusAsked) && ![focusAsked, BODY[focusAsked]?.parent].includes(id) && view.ready })])) // 위성과 탐사선 뒤로도 행성의 구름이 보인다. 지구의 구름은 지구를 볼 때만 흘린다
const REAL_CLOUDS_END = Date.UTC(2025, 8, 26) // 여기부터 하루는 되풀이의 처음으로 이어지느라 다른 날의 구름이 섞인다(tools/prepare_clouds.py 의 SEAM)
const flowFailed = {}
for (const k in flows) flows[k].ready.then(ok => { flowFailed[k] = !ok })

// 탐사선은 궤적을 받아야 갈 수 있다. waiting: 받는 동안 고른 탐사선. 그 사이에 다른 것을 고르면 비운다.
let waiting = isProbe(focusAsked) ? focusAsked : null, probesFailed = false
const probesReady = loadProbes(import.meta.env.BASE_URL + 'probes/').then(() => {
  const prepare = () => { // 처음 고를 때 멈칫하지 않게 궤적선의 꼭짓점을 미리 조금씩 구해 둔다
    const until = performance.now() + 5
    if (!PROBES.every(({ id }) => probeNodes(id, until))) setTimeout(prepare, 16)
  }
  prepare()
  if (!waiting) return true
  const byUrl = waiting === focusAsked, ms = state.timeMs
  actions.focus(waiting)
  if (viewAsked && byUrl) state.set({ view: viewAsked }) // 기다리는 동안의 전체 보기가 주소의 시점을 지웠다
  if (camAsked && byUrl && state.timeMs === ms) view.lookAt(focusAsked, ...camAsked) // 자료가 없는 때여서 대표 장면으로 옮겼으면 그 구도를 둔다
  return true
}, e => { console.error('탐사선 궤적', e); stopWaiting(); probesFailed = true; return false })
function stopWaiting() {
  waiting = null
  ui?.notify('') // 앞의 장면에서 띄운 알림이 다음 장면에 남지 않게
}

// 시각을 옮기고 시간을 멈춘 장면을 연다. 날아가는 동안 장면이 지나가지 않게 멈춘다. change(지금 설정): 함께 바꿀 설정, go: 카메라를 보낸다
function openScene(id, ms, change, go) {
  leaveScene()
  actions.setTime(ms)
  go() // 되돌릴 설정을 적기 전에 옮긴다. 목성과 토성의 표면 시점이 올려 둔 속도(boostRate)는 떠나야 제 값으로 돌아온다
  const was = { rate: state.rate, sizeScale: state.sizeScale, playing: state.playing }, now = { ...change(was), playing: false }
  state.set(now)
  scene = { id, was, now }
}
// 사건으로 가며 바꾼 설정. 다른 천체로 떠날 때까지 손대지 않은 것은 되돌린다.
let scene = null
function leaveScene(to) {
  if (!scene || scene.id === to) return
  const { was, now } = scene, { view } = state
  scene = null
  if (view === 'surface' && Math.abs(state.rate) === surfaceRate(state)) state.set({ view: 'free' }) // 표면 시점이 올려 둔 속도(boostRate)를 내려놓고 견준다. 자유 비행으로 목성에 가면 사건을 떠나기 전에도 올라간다
  state.set({ ...Object.fromEntries(Object.keys(now).filter(k => state[k] === now[k]).map(k => [k, was[k]])), view })
}

function visit(id) {
  stopWaiting()
  leaveScene(id)
  view.lookAt(id).then(ok => { if (!ok && state.focusId === id) ui?.notify(L('탐사선 모형을 읽지 못해 점으로 보여 줍니다.', 'The spacecraft model could not be loaded, so it is shown as a dot.')) })
}
let viewBefore = 'free' // 해류나 조석을 켜기 전의 시점
let seen = NaN // 마지막으로 찾아간 플레어나 식의 최대 시각
// 지금 시각에 있는 천체인가(탐사선은 따로 본다)
const there = (id, ms) => { const era = eraOf(ms); return era ? era.exists(id, era.t(ms)) : BODY[id].kind !== 'gone' }
const MOON_FROM = line.parts.find(p => p.id === 'moon').from
function toImpact() { // 부딪치는 자리가 보이는 쪽에서 지구를 본다
  stopWaiting()
  leaveScene('earth')
  view.lookAt('earth', latLonToVec(35, 5), 9)
}
const actions = {
  focus: id => {
    if (!isProbe(id) && !isComet(id)) {
      if (!there(id, state.timeMs)) { // 옛 시대에 아직 없거나 이미 사라진 천체: 생긴 때로 간다. 먼 미래에 사라진 천체: 사라지기 전으로 간다
        const last = eraOf(state.timeMs) === AHEAD && BODY[id].kind !== 'gone', era = last ? AHEAD : PAST
        state.timeMs = era.toMs(era.line.timeAt((era.secondsAt(last ? goneAt(id) : bornAt(id)) + (last ? -8 : 1.5)) / era.line.total))
        visit(id)
        state.set({ rate: Math.abs(state.rate) }) // 거꾸로 흐르면 곧 다시 사라진다
        return ui?.notify(L(`${BODY[id].name}의 ${last ? '마지막' : '처음'} 모습을 볼 수 있는 때로 옮겼습니다.`, `Moved to when ${nameIn(BODY[id])} can be seen for the ${last ? 'last' : 'first'} time.`))
      }
      return visit(id)
    }
    const b = BODY[id], span = spanOf(id)
    if (!span) { waiting = id; return ui?.notify(L('탐사선의 궤적을 받는 중입니다. 다 받으면 옮겨 갑니다.', 'Loading the spacecraft trajectories. The view will move there when they are ready.')) }
    if (!spanSide(span, state.timeMs)) return visit(id)
    actions.probeEvent(id, b.show, `${spanText(b, span)} ${L(`${b.events[b.show].name} 장면으로 옮겼습니다.`, `Moved to this event: ${b.events[b.show].name}.`)}`)
  },
  // 탐사선이나 혜성의 k 번째 사건으로 간다. 기본 배율 600 에서는 토성과 목성 곁의 궤도가 고리 둘레의 한 원으로 눌려서 배율도 낮춘다.
  probeEvent: (id, k, why) => {
    const { ms, near } = BODY[id].events[k], { sizeScale, playing } = state
    if (isComet(id)) { // 꼬리가 돌아가는 것은 하루/초쯤에서 보인다
      openScene(id, ms, was => ({ rate: Math.sign(was.rate) * 86400 }), () => visit(id))
      return ui?.notify([why, playing && L('재생을 누르면 꼬리가 태양의 반대쪽으로 돌아갑니다.', 'Press play to watch the tail swing around, away from the Sun.')].filter(Boolean).join(' '))
    }
    openScene(id, ms, was => ({ rate: eventRate(was.rate, pace(id, near, ms)), sizeScale: Math.min(was.sizeScale, 100) }), () => visit(id))
    const entry = id === 'cassini' && ms === BODY.cassini.events.at(-1).ms
    ui?.notify([why, entry && L('재생하면 대기 진입과 분해 과정을 상상도로 보여 줍니다.', 'Press play for an illustration of atmospheric entry and breakup.'), sizeScale > 100 && L('천체 크기를 100배로 낮췄습니다.', 'Body size was lowered to 100×.'), !entry && playing && L('재생을 누르면 천천히 움직입니다.', 'Press play to watch it in slow motion.')].filter(Boolean).join(' '))
  },
  overview: () => { stopWaiting(); leaveScene('sun'); view.overview() },
  // 지금 장면을 여는 주소 매개변수. 자유 비행의 자세는 주소에 담지 않아서, 같은 자리에서 초점을 바라보는 장면이 된다.
  sceneQuery: () => {
    const { timeMs: ms, focusId: focus, rate, playing, sizeScale: size, distPower: dist } = state, [lon, lat, far] = view.shot()
    const era = eraOf(ms), p = new URLSearchParams({ ...era ? { [era === PAST ? 'past' : 'future']: era.t(ms) } : { t: new Date(ms).toISOString() }, focus, view: state.view === 'surface' ? 'surface' : 'free',
      ...view.event && { event: view.event.t }, cam: [lon.toFixed(2), lat.toFixed(2), +far.toPrecision(5)], rate, ...!playing && { play: 0 }, size, dist, band: state.sunBand, ...state.ocean && focus === 'earth' && { [state.ocean]: 1 } })
    return `${p}`.replaceAll('%2C', ',').replaceAll('%3A', ':')
  },
  copyLink: async () => {
    const url = `${location.origin}${location.pathname}?${actions.sceneQuery()}`
    try {
      await navigator.clipboard.writeText(url)
      ui?.notify(L(`이 장면의 주소를 복사했습니다.${state.view === 'roam' ? ` 열면 이 자리에서 ${BODY[state.focusId].name} 쪽을 봅니다.` : ''}`,
        `Copied the link to this scene.${state.view === 'roam' ? ` It opens at this spot, facing ${nameIn(BODY[state.focusId])}.` : ''}`))
    } catch { prompt(L('이 주소를 복사하세요.', 'Copy this link.'), url) } // https 가 아니거나 브라우저가 막으면 클립보드를 쓸 수 없다
  },
  roam: byPointer => { // 자유 비행을 켠다
    const canvas = view.renderer.domElement
    stopWaiting()
    state.set({ view: 'roam' })
    canvas.focus() // 화살표와 +/− 를 바로 쓰게
    canvas.classList.toggle('pressed', byPointer) // 초점 테두리는 키보드로 켰을 때만(keys.js)
    ui?.notify(L('자유 비행: W·A·S·D로 움직이고, 끌어서 둘러보고, 휠로 빠르기를 바꿉니다.', 'Free flight: move with W, A, S and D, drag to look around, and scroll to change speed.'))
  },
  eventSpeed: () => view.eventSpeed,
  ocean: kind => { // 'currents', 'tides', ''. 바다의 흐름은 빨리 흘려야 움직임이 보이고, 그때는 카메라가 지구와 함께 돌아야 한다
    if (kind === state.ocean) return
    if (kind && !state.ocean) viewBefore = state.view === 'surface' ? 'surface' : 'free'
    state.set({ ocean: kind, view: kind ? 'surface' : state.view === 'surface' ? viewBefore : state.view })
  },
  setTime: ms => { state.timeMs = clamp(ms); seen = NaN },
  scrub: ms => { // 시간 막대를 끈다. 사건 장면을 떠나며 재생을 되살리지 않게 한다.
    if (scene) delete scene.now.playing
    state.set({ playing: false })
    actions.setTime(ms)
  },
  // 옛 시대나 먼 미래의 한 장을 처음부터 본다. 달을 만든 충돌부터 바다가 마를 때까지는 볼 것이 지구에 있다.
  era: (part, era) => {
    leaveScene() // 지구나 달로 가도 식을 보며 바꾼 크기는 되돌린다
    if (part.id === 'moon') toImpact()
    else if (era === PAST ? part.from >= MOON_FROM : ['warm', 'dry'].includes(part.id)) visit('earth')
    else actions.overview()
    actions.setTime(era.toMs(era.line.timeAt(part.s0 + 2e-5)))
    state.set({ rate: Math.abs(state.rate), playing: true })
  },
  // 옛 시대나 먼 미래의 사건(text.js 의 EVENTS) 무렵으로 가서 앞으로 재생한다
  farEvent: (event, era) => {
    const { t, name, focus, lead = 1 } = event
    leaveScene()
    state.set({ view: 'free' })
    if (era === PAST && t === IMPACT) toImpact()
    else if (focus === 'sun') actions.overview()
    else visit(focus)
    actions.setTime(era.toMs(era.line.timeAt((era.secondsAt(t) - lead) / era.line.total)))
    state.set({ rate: Math.abs(state.rate), playing: true })
    view.direct(event, era)
    ui?.notify(`${(era === PAST ? agoText : whenText)(t)}: ${name}` + (event.note ?? ''))
  },
  // 이전·다음 일식('solar')이나 월식('lunar')이 최대인 때로 간다. 크게 그린 달은 지구 곁으로 당겨져 그림자와 한 줄로 보이지 않으므로 실제 크기로 바꾼다.
  nextEclipse: (kind, dir) => {
    const e = nextEclipse(kind, state.timeMs, dir, seen), { sizeScale, playing } = state
    if (!e) return ui?.notify(L('1900~2100년 안에는 더 없습니다.', 'There are no more between 1900 and 2100.'))
    actions.ocean('') // 바다를 볼 때는 달을 감춘다
    const id = kind === 'solar' ? 'earth' : 'moon', sun = positionKm(id, e.ms).map(x => -x), far = Math.hypot(...sun)
    const [x, y, z] = kind === 'solar' ? shadowSpot(e.ms).map((x, i) => x + 0.5 * sun[i] / far) : sun // 그림자가 가장자리에 걸려도 낮 쪽이 함께 보이게 해 쪽으로 조금 돌아서 본다
    stopWaiting()
    openScene(id, e.ms, was => ({ rate: Math.sign(was.rate) * 600, sizeScale: 1 }), () => view.lookAt(id, new Vector3(x, z, -y), 5))
    seen = e.ms
    ui?.notify([L(`${e.name}이 최대인 때입니다.`, `${e.name} at maximum.`), sizeScale > 1 && L('천체를 실제 크기로 바꿨습니다.', 'Bodies are now shown at actual size.'), playing && L('재생을 누르면 그림자가 움직입니다.', 'Press play to watch the shadow move.')].filter(Boolean).join(' '))
  },
  nextFlare: (dir, minFlux) => {
    const f = flares.next(state.timeMs, dir, minFlux, seen)
    if (f) actions.showFlare(f)
    else ui?.notify(L('더 찾을 플레어가 없습니다.', 'No more flares found.'))
  },
  pickFlare: i => actions.showFlare(flares.show(i)), // 나비 그림에서 고른 기록
  showFlare: f => {
    stopWaiting()
    leaveScene('sun')
    state.timeMs = seen = f.peakMs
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
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'input', 'resize', 'toggle']) addEventListener(type, wake, { capture: true, passive: true })
state.subscribe(wake)

let last = performance.now(), held = !!camAsked // 구도까지 적힌 주소는 보여 줄 때가 정해져 있다. 자료를 받는 동안 지나가지 않게 다 받은 뒤부터 흐른다
for (const type of ['click', 'keydown', 'input']) addEventListener(type, () => { held = false }, true) // 기다리지 않고 손대면 바로 흐른다
function frame(now) {
  const dt = Math.min(0.25, Math.max(0, now - last) / 1000) // 탭이 가려졌다 돌아와도 시각이 튀지 않게. 첫 프레임의 now 는 last 보다 이를 수 있다.
  last = now
  if (state.playing && !held) {
    const era = eraOf(state.timeMs)
    if (era === PAST || (state.timeMs === MIN_MS && state.rate < 0)) playPast(dt)
    else if (era || (state.timeMs === MAX_MS && state.rate > 0)) playAhead(dt)
    else playNow(dt)
  }
  if (state.playing || view.moving || view.currents.filling || now < awake || now - drawn > 250) draw(), drawn = now
  requestAnimationFrame(frame)
}
function playNow(dt) {
  const max = view.flying ? 120 : Infinity // 날아가는 동안 천체가 크게 움직이면 화면도 홱 돈다. 유로파 곁을 스치는 주노에게는 5분/초도 빨라서 2분/초까지만 흘린다.
  state.timeMs = Math.max(MIN_MS, Math.min(MAX_MS, state.timeMs + dt * Math.min(max, Math.max(-max, state.rate)) * 1000))
  if (state.timeMs === MAX_MS && state.rate > 0) ui?.notify(L('여기부터는 별의 진화 모형으로 내다본 먼 미래입니다. 시간이 훨씬 빠르게 흐릅니다.', 'From here on, this is the far future as forecast by stellar evolution models. Time runs much faster.'))
  else if (state.timeMs === MIN_MS && state.rate < 0) ui?.notify(L('여기부터는 이론과 가설로 재구성한 옛 시대입니다. 시간이 훨씬 빠르게 흐릅니다.', 'From here back, this is the deep past, reconstructed from theories and hypotheses. Time runs much faster.'))
}
function playAhead(dt) {
  state.timeMs = AHEAD.advance(state.timeMs, dt, Math.sign(state.rate) * state.pace * view.eventSpeed * (view.flying ? 0.25 : 1))
  if (state.timeMs === END_MS) {
    state.set({ playing: false })
    ui?.notify(L('약 1000조 년 뒤, 차갑게 식은 태양만 남았습니다. 더 뒤는 볼 수 없습니다.', 'About 1 quadrillion years from now, only the cold remains of the Sun are left. This is as far ahead as you can go.'))
  } else if (state.timeMs === MAX_MS) ui?.notify(L('2100년입니다. 여기부터는 계산한 실제 위치입니다.', 'The year 2100. From here, the positions shown are the real ones, as calculated.'))
}
let impactLate = 0 // 충돌의 자료를 기다린다고 마지막으로 알린 때. 0 이면 기다리지 않는다
function playPast(dt) {
  const before = myr(state.timeMs), was = state.timeMs
  state.timeMs = PAST.advance(state.timeMs, dt, Math.sign(state.rate) * state.pace * view.eventSpeed * (view.flying ? 0.25 : 1))
  if (before < IMPACT_FROM && myr(state.timeMs) >= IMPACT_FROM) { // 충돌의 계산을 다 받을 때까지 닿기 직전에서 기다린다
    if (view.impact === 'loading') {
      state.timeMs = was
      if (impactLate && performance.now() - impactLate < 5e3) return // 알림은 6초 뒤에 사라지므로 기다리는 동안 다시 띄운다
      ui?.notify(L('충돌을 계산한 자료를 받는 중입니다. 다 받으면 이어집니다.', 'Loading the impact simulation. Playback will continue when it is ready.'))
      return void (impactLate = performance.now())
    }
    if (view.impact === 'failed') ui?.notify(L('충돌을 계산한 자료를 읽지 못해 단순하게 보여 줍니다.', 'The impact simulation could not be loaded, so a simplified view is shown.'))
    else if (impactLate) ui?.notify('')
    impactLate = 0
  }
  if (state.timeMs === START_MS && state.rate < 0) {
    state.set({ playing: false })
    ui?.notify(L('태양이 생기기 전, 구름이 무너지기 직전입니다. 더 앞은 볼 수 없습니다.', 'Before the Sun, just as the cloud is about to collapse. This is as far back as you can go.'))
  } else if (!eraOf(state.timeMs)) ui?.notify(L('1900년입니다. 여기부터는 계산한 실제 위치입니다.', 'The year 1900. From here, the positions shown are the real ones, as calculated.'))
  else if (state.view !== 'roam' && ['sun', 'earth'].includes(state.focusId) && before < MOON_FROM && myr(state.timeMs) >= MOON_FROM) { // 태양계 전체에서는 이 뒤의 일이 보이지 않고, 지구 곁에서도 충돌이 뒤쪽에서 일어날 때가 있다
    const far = state.focusId === 'sun'
    toImpact()
    if (far) ui?.notify(L('달을 만든 충돌을 보러 지구로 옮겼습니다.', 'Moved to Earth to watch the Moon-forming impact.'))
  }
}
const WHOLE = L('태양계 전체를 보여 줍니다.', 'Showing the whole Solar System.'), movedTo = id => L(`${BODY[id].name} 쪽으로 옮겼습니다.`, `Moved to ${nameIn(BODY[id])}.`)
// 보던 천체가 지금 시각에 없으면 가까운 천체로 옮긴다. 시각이 어떻게 바뀌었든 그리기 전에 여기를 지난다.
function leaveMissing() {
  if (state.view === 'roam' && view.anchor) state.set({ focusId: view.anchor })
  const b = BODY[state.focusId], ms = state.timeMs
  if (isProbe(b.id) || isComet(b.id)) {
    const span = spanOf(b.id), side = span && spanSide(span, ms)
    if (!side) return
    const to = side < 0 ? b.before : b.after
    visit(to)
    ui?.notify(b.id === 'cassini' && side > 0 && ms - span.endMs < 60000
      ? L('카시니의 마지막 신호가 끊겼습니다. 토성 탐사를 마칩니다.', 'Cassini’s signal has been lost. Its mission at Saturn has ended.')
      : `${spanText(b, span)} ${movedTo(to)}`)
  }
  const id = state.focusId, { name, parent } = BODY[id]
  if (there(id, ms)) return
  if (state.view === 'roam') return state.set({ focusId: 'sun' }) // 카메라는 그 자리에 둔다
  if (parent !== 'sun' && there(parent, ms)) id === 'theia' && Math.abs(myr(ms) - MOON_FROM) < 1e-8 ? toImpact() : visit(parent) // 1e-8: 나흘. 테이아는 닿고 30분 뒤에 사라진다
  else actions.overview()
  ui?.notify(`${name}: ${eraOf(ms) === PAST && myr(ms) < bornAt(id) ? L('아직 생기지 않은 때입니다.', 'it has not formed yet.') : eraOf(ms) === AHEAD && BODY[id].kind !== 'gone' ? goneText(id) : L('이제 없습니다.', 'it no longer exists.')} ${state.focusId === 'sun' ? WHOLE : movedTo(parent)}`)
}
// 삼켜지는 행성을 따라가다 부푼 태양이 카메라까지 덮으면 물러난다
function leaveSwallowed(ms) {
  const { focusId: id } = state, star = view.bodies.get('sun')
  if (eraOf(ms) !== AHEAD || state.view === 'roam' || !eatenBy(id) || view.camera.position.distanceTo(star.group.position) > 1.1 * star.spin.scale.x) return
  actions.overview()
  ui?.notify(`${BODY[id].name}: ${L('부푼 태양이 삼키고 있습니다.', 'the swollen Sun is swallowing it.')} ${WHOLE}`)
}
let steadyAt = 0 // 보고 있는 구름의 그림이 마지막으로 다 갖춰져 있던 때
function draw() {
  leaveMissing()
  const ms = state.timeMs, era = eraOf(ms), rate = state.playing ? state.rate : 0, id = state.focusId, { reachM, radiusKm, parent } = BODY[id]
  const host = isProbe(id) ? probeState(id, ms)?.near?.id : parent
  let steady = true
  for (const k in flows) { // 보고 있지 않은 행성은 무한대 속도로 넘겨 멈춘 그림으로 둔다(프레임을 내려받지 않는다)
    const full = flows[k].update(Math.min(MAX_MS, Math.max(ms, MIN_MS)), !era && (id === k || host === k && k !== 'earth') ? rate : Infinity) // 옛 시대와 먼 미래에는 흐름이 보이지 않는다
    if (id === k) steady = full
  }
  if (steady) steadyAt = performance.now()
  sun.update(ms, view.event)
  view.update(ms)
  leaveSwallowed(ms)
  ui?.update(ms, () => ({ // 정보 창은 0.1초마다만 다시 쓰므로 그때만 구한다
    info: era ? {} : info(id, ms), span: isProbe(id) ? probeSpan(id) : null, probesFailed, probesHere: !!probeSpan('voyager1'), flares: id === 'sun' && !era ? flares.active(ms) : [], chart: flares.chart, flareNote, failedBands: sun.failed,
    // 구름이 흐르지 않는 까닭. src/flow.js 의 flowWeight: 1초에 프레임 6장부터 멈춘 그림
    flowStill: flowFailed[id] ? 'failed' : Math.abs(rate) >= 6 * 3600 * (flows[id]?.meta?.frameHours ?? 6) ? 'fast' : performance.now() - steadyAt > 1500 ? (flows[id]?.failing() ? 'retry' : 'late') : '',
    realClouds: flows.earth.meta && ms >= flows.earth.meta.epochMs && ms < REAL_CLOUDS_END,
    oceanStill: view.oceanStill,
    sizeTimes: scaledRadii(state, ms)[id] / (reachM ? reachM / 1000 : radiusKm[0] * (era ? era.sizeAt(id, era.t(ms)) : 1)),
  }))
}

window.__sim = { state, actions, view, flows, sun, flares, draw }
requestAnimationFrame(frame)
// 하나라도 못 받았으면 알린다. 못 받은 자료는 기본 색이나 멈춘 그림으로 남는다.
Promise.all([view.ready, sun.ready, flaresReady, probesReady, ...Object.values(flows).map(f => f.ready)])
  .then(all => { if (all.includes(false)) ui?.notify(L('일부 자료를 읽지 못했습니다. 새로고침해 보세요.', 'Some data could not be loaded. Try reloading the page.')) })
await Promise.all([view.ready, sun.ready, flaresReady, flows[state.focusId]?.ready, probesReady.then(() => view.loadModel(state.focusId))])
if (Math.abs(myr(state.timeMs) - IMPACT) < 1e-2) await view.impactReady // 충돌 무렵을 여는 주소
held = false
window.__ready = true
