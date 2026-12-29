import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CLOUD, DISK, GAS_GONE, SUN_BORN, accretion, clamp, diskMass, embryoGrowth, giantMass, radiusOf, smooth, snowLine, starMass, sunAt, sunRadius } from './model.js'
import { blackbody, createBalls, createOrbits, createRing, createSun, createSwarm, sizeOf, squash, sunSize } from './bodies.js'
import { createBase, createGas, createRandom } from './gas.js'
import { createMoonScene } from './moon.js'
import { createTimeline } from './timeline.js'
import { chaptersOf } from './story.js'
import { createUI } from './ui.js'
import { combine, decode, giantRoles, onOrbit, place } from './orbits.js'
import { addKeys } from '../keys.js'
import { L } from '../lang.js'
import { createAim } from '../menu.js'

const TURN = 1.3 // 1 AU 의 천체가 재생 1초에 도는 보기용 각(라디안)
const GIANTS = [[L('목성', 'Jupiter'), '#dcb48a'], [L('토성', 'Saturn'), '#e6cf98'], [L('다섯째 거대 행성', 'Fifth giant planet'), '#c9a7e8'], [L('천왕성', 'Uranus'), '#9ed8dc'], [L('해왕성', 'Neptune'), '#6f93f0']].map(([name, c]) => ({ name, color: new THREE.Color(c) }))
// 지금의 궤도(JPL, J2000 황도 기준): a, e, 기울기, 승교점, 근일점 경도(도)
const REAL = [['수성', .387, .2056, 7, 48.33, 77.46], ['금성', .7233, .0068, 3.39, 76.68, 131.6], ['지구', 1, .0167, 0, 0, 102.94], ['화성', 1.5237, .0934, 1.85, 49.56, 336.06],
  ['목성', 5.2029, .0484, 1.3, 100.47, 14.73], ['토성', 9.5367, .0539, 2.49, 113.66, 92.6], ['천왕성', 19.1892, .0473, .77, 74.02, 170.95], ['해왕성', 30.0699, .0086, 1.77, 131.78, 44.96]]
  .map(([, a, e, i, node, peri]) => ({ a, e, inc: i * Math.PI / 180, node: node * Math.PI / 180, peri: (peri - node) * Math.PI / 180, mean: 0 }))
const REAL_COLOR = new THREE.Color('#7fe0ff'), ICE = new THREE.Color('#8fb0e0'), WARM = new THREE.Color('#e0a878')

const get = async (url, as) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} (${r.status})`); return r[as]() }
async function load() {
  const [head, buffer] = await Promise.all([get('birth/system.json', 'json'), get('birth/system.bin', 'arrayBuffer')]), count = head.made.tries.rocky[0]
  const n = +new URLSearchParams(location.search).get('run'), run = Number.isInteger(n) && n >= 1 && n <= count ? n : 0 // 0: 고르지 않았다. 1번이 system.* 에 든 결과다
  if (run < 2) return [head, buffer, run]
  const [other, inner] = await Promise.all([get(`birth/run${run}.json`, 'json'), get(`birth/run${run}.bin`, 'arrayBuffer')])
  return [head, buffer, run, other, inner]
}

// first, buffer: system.*, other, inner: 고른 run*. 거대 행성과 바깥 미행성은 늘 system.* 의 것이다
function start(first, buffer, run, other, inner) {
  const head = other ? combine(first, other) : first
  const canvas = document.getElementById('view'), query = new URLSearchParams(location.search)
  const lost = head.giants.bodies.find(b => b.end).end.t
  const chapters = chaptersOf({ lost, moon: head.moon.t, end: head.made.end }), line = createTimeline(chapters)
  const turnAt = t => TURN * line.total * line.placeOf(t)
  const system = decode(first, buffer, turnAt), look = giantRoles(system.giants).map(k => GIANTS[k])
  if (other) system.rocky = decode(other, inner, turnAt).rocky
  for (const b of system.rocky) b.hits = head.hits.filter(h => h[1] === b.id).map(h => ({ at: line.placeOf(h[0]) * line.total, size: h[4] / h[3] }))

  let renderer
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true }) } catch (e) { throw Object.assign(e, { notice: L('이 브라우저에서 WebGL을 켤 수 없어 화면을 그리지 못합니다.', 'This browser cannot start WebGL, so the view cannot be drawn.') }) }
  renderer.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, .01, 5000)
  camera.position.set(0, Math.sin(.5), Math.cos(.5))
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: .12, zoomSpeed: .8 })
  addKeys(canvas, controls)

  const random = createRandom(), base = createBase(), gas = createGas(random, base)
  const sun = createSun({}), balls = createBalls(64), orbits = createOrbits(48), swarm = createSwarm(head.disk.bodies.length * 6, base), ring = createRing()
  const hour = 1 / 8766e6, moon = createMoonScene({ renderer, random, base, clock: h => line.placeOf(head.moon.t + h * hour) * line.total }), space = new THREE.Group()
  space.add(...gas.parts, sun.group, balls.mesh, orbits.lines, swarm.points, ring)
  scene.add(space, moon.group)

  // 이름표
  const labels = document.createElement('div')
  labels.className = 'names'
  canvas.after(labels)
  const tags = new Map(), at = new THREE.Vector3()
  let wide = 1, high = 1 // 캔버스의 크기. 이름표를 하나 옮길 때마다 물으면 그때마다 배치를 다시 계산한다
  const tag = (key, text, p, radius = 0, gap = 5) => { // p: 화면 단위의 자리, gap: 그 아래로 띄울 화소
    let it = tags.get(key)
    if (!it) labels.append((it = { el: document.createElement('div') }).el), tags.set(key, it)
    at.set(...p)
    const depth = at.distanceTo(camera.position)
    at.project(camera)
    it.used = Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1
    if (!it.used) return
    if (it.text !== text) it.el.textContent = it.text = text, it.half = it.el.offsetWidth / 2
    const x = (at.x + 1) / 2 * wide, y = (1 - at.y) / 2 * high + radius * base.uView.value / base.uPx.value / depth + gap
    for (const o of tags.values()) if (o !== it && o.used && Math.abs(o.x - x) < o.half + it.half + 4 && Math.abs(o.y - y) < 16) return it.used = false // 먼저 적은 것만 남긴다
    it.x = x; it.y = y
    it.el.style.transform = `translate(${(x - it.half).toFixed(1)}px,${y.toFixed(1)}px)`
  }

  const p = [0, 0, 0], [moonAt, moonEnd] = [line.parts.find(q => q.scene).s0, line.parts.findLast(q => q.scene).s1].map(s => s * line.total), color = new THREE.Color(), rockColor = id => color.setRGB(.42 + .1 * Math.sin(id * 3.1), .33 + .05 * Math.sin(id * 1.7), .27)
  // 합쳐질 천체는 그때 상대와 같은 쪽에 오도록 시작 자리를 고른다. 늦게 합쳐지는 것부터 정해야 상대의 자리가 먼저 정해진다
  for (const b of system.rocky.filter(b => b.end?.into !== undefined).sort((x, y) => y.stop - x.stop)) {
    b.mate = system.rocky.find(r => r.id === b.end.into)
    b.meet = line.placeOf(b.stop) * line.total
    if (b.meet < moonEnd) b.meet = Math.min(b.meet, moonAt - .5) // 달 장면으로 넘어가며 어두워지기(0.5초) 전에 만난다
    const t = line.timeAt(b.meet / line.total), side = x => { const o = x.at(t), q = place(o, o.mean); return Math.atan2(-q[2], q[0]) }
    for (let k = 0; k < 30; k++) { const d = side(b.mate) - side(b); b.at.from += .8 * Math.atan2(Math.sin(d), Math.cos(d)) }
  }
  for (const b of system.rocky.filter(b => b.end?.sun)) { // 태양에 떨어질 천체는 그때 근일점에 오게 한다
    b.meet = line.placeOf(b.stop) * line.total
    b.at.from -= b.at(b.stop).mean
  }
  let baseDistance = 1, shown = null
  const aim = createAim(!matchMedia('(prefers-reduced-motion: reduce)').matches)

  function draw(s) {
    wide = canvas.clientWidth; high = canvas.clientHeight
    const t = line.timeAt(s), sec = s * line.total, turn = TURN * sec, part = line.partAt(s), local = (s - part.s0) / (part.s1 - part.s0)
    base.uT.value = t
    base.uTurn.value = turn
    for (const it of tags.values()) it.used = false

    // 카메라: 장마다 정해 둔 거리로 물러나거나 다가간다. 사용자가 확대한 비율과 돌린 방향은 그대로 둔다
    const before = line.parts[line.parts.indexOf(part) - 1], cut = before && (before.scene !== part.scene), ease = cut || !before ? 1 : smooth(0, .3, local)
    const target = part.view[0] * (part.view[1] / part.view[0]) ** local, wanted = before ? before.view[1] * (target / before.view[1]) ** ease : target
    camera.position.multiplyScalar(wanted / baseDistance)
    baseDistance = wanted
    controls.minDistance = wanted * .12; controls.maxDistance = wanted * 4
    controls.update()
    aim(camera, ui.room(), innerWidth, innerHeight)
    camera.updateMatrixWorld() // 이름표가 이번 프레임의 카메라로 자리를 잡게 한다
    const near = part.scene === 'moon'
    space.visible = !near
    moon.group.visible = near
    const next = line.parts[line.parts.indexOf(part) + 1], left = (part.s1 - s) * line.total, gone = (s - part.s0) * line.total
    labels.style.opacity = canvas.style.opacity = !state.playing ? 1 : Math.min(cut ? smooth(0, .5, gone) : 1, next && next.scene !== part.scene ? smooth(0, .5, left) : 1)

    const star = sunAt(t)
    if (near) {
      moon.update((t - head.moon.t) * 1e6 * 365.25 * 24, head.moon)
      finish(t, part, star)
      return
    }

    // 태양
    const mass = starMass(t), born = smooth(-.15, -.12, t)
    blackbody(star.T, sun.u.uColor.value)
    sun.ball.scale.setScalar(sunSize(sunRadius(t)) * born + 1e-6)
    sun.glow.scale.setScalar((.9 + .35 * Math.log10(star.L + 1) + Math.max(0, baseDistance - 20) * .06) * born + 1e-6)
    sun.u.uPower.value = born * (.75 + .25 * Math.log10(star.L * 3 + 1))

    gas.update(t, system.giants.map((b, k) => [b.at(t).a, t > b.stop ? 0 : giantMass(k, t)]))

    // 행성
    balls.begin(); orbits.begin(); swarm.begin()
    const showReal = part.id === 'now' ? smooth(0, .15, local) : 0, fade = 1 - .45 * showReal
    let live = 0, biggest = 0
    const staying = b => b.end && b.end.into === undefined && !b.end.sun ? 1 - smooth(-.6, 0, sec - line.placeOf(b.stop) * line.total) : 1 // 튕겨 나가는 천체는 작아지고 흐려지며 사라진다
    system.giants.forEach((b, k) => {
      if (t > b.stop) return
      const m = giantMass(k, t), o = b.at(t)
      if (m <= .01) return
      const stay = staying(b)
      squash(place(o, o.mean, p))
      balls.put(p, sizeOf(radiusOf(m)) * stay, look[k].color)
      orbits.put(o, look[k].color, .5 * smooth(.01, 3, m) * stay * fade)
      if (m > 2 && stay > .5) tag(`g${k}`, m < 30 && t < 3 ? L(`${look[k].name}의 핵`, `${look[k].name}’s core`) : look[k].name, p, sizeOf(radiusOf(m)))
    })
    // 합쳐지기 직전에는 두 천체가 만나도록 자리를 옮겨 그린다. 움직이는 상대를 쫓으면 태양을 거꾸로 돌기도 하므로, 만날 때의 어긋남만큼 옮긴다. 태양에 떨어지는 천체는 가운데로 옮긴다
    const rockAt = (b, out, sec) => {
      const own = (sec, out) => { const o = b.at(line.timeAt(sec / line.total)); return squash(place(o, o.mean, out)) }
      const mix = b.meet ? smooth(-.9, 0, sec - b.meet) : 0, late = Math.max(sec, b.meet)
      const to = mix && b.mate && rockAt(b.mate, [0, 0, 0], late), from = to && own(late, [0, 0, 0])
      own(sec, out) // 마지막에 부른다. b.at() 은 늘 같은 객체를 돌려주고, 부른 쪽이 그것으로 궤도선을 그린다
      if (mix) for (let k = 0; k < 3; k++) out[k] += (to ? to[k] - from[k] : -out[k]) * mix
      return out
    }
    for (const b of system.rocky) {
      if (t < .02 || t > b.stop) continue
      const o = b.at(t), m = Math.max(b.massAt(t) * (t < GAS_GONE ? embryoGrowth(o.a, t) : 1), 0)
      if (m < 1e-4) continue
      live++
      rockAt(b, p, sec)
      biggest = Math.max(biggest, m)
      let hot = t < GAS_GONE ? .25 : .08
      for (const h of b.hits) if (sec >= h.at) hot = Math.max(hot, Math.min(1, .5 + h.size) * Math.exp(-(sec - h.at) / 1.3))
      const stay = staying(b), size = sizeOf(radiusOf(m)) * stay
      balls.put(p, size * (1 + 1.2 * Math.max(0, hot - .5)), rockColor(b.id), hot)
      orbits.put(o, WARM, (.1 + .35 * Math.max(Math.min(1, m), showReal)) * smooth(.02, 1, t) * stay * fade)
      if (b.id === head.moon.into && t > head.moon.t) tag('earth', L('지구에 해당하는 행성', 'Earth’s counterpart'), p, size)
    }
    const early = smooth(.1, 3, t) * .3 * (1 - .4 * showReal)
    let icy = 0
    if (early > 0) for (const b of system.disk) {
      if (t > b.stop) continue
      icy++
      const o = b.at(t), seat = onOrbit(o)
      for (let j = 0; j < 6; j++) swarm.put(seat, o.mean + (j + (b.id * .618 % 1)) * Math.PI / 3, ICE, early)
    }
    if (showReal) for (const o of REAL) orbits.put(o, REAL_COLOR, .55 * showReal)
    balls.end(); orbits.end(); swarm.end()
    const snow = t > 0 && t < DISK.inner + .3 ? snowLine(t) : 0 // 안쪽 기체가 걷히면 눈선도 뜻이 없다
    ring.visible = snow > 0
    if (snow) {
      const { x, z } = camera.position, far = Math.sqrt(snow), k = far / Math.max(Math.hypot(x, z), 1e-6) // far: squash() 와 같은 눈금
      ring.scale.setScalar(far)
      ring.material.opacity = .7 * smooth(0, .02, t) * (1 - smooth(DISK.inner, DISK.inner + .3, t))
      tag('snow', L('눈선(물이 어는 경계)', 'Snow line (where water freezes)'), [x * k, 0, z * k], 0, 11) // 카메라에 가까운 쪽에 적고 조금 더 띄워 태양과 그 이름표를 피한다
    }
    if (born) tag('sun', t < CLOUD.fade ? L('원시 태양', 'Protosun') : L('태양', 'Sun'), [0, 0, 0], sun.ball.scale.x)
    finish(t, part, star, { mass, live, biggest, icy: t > head.disk.t.at(-1) ? 0 : icy / head.disk.bodies.length, gas: diskMass(t), accretion: t >= SUN_BORN && t < DISK.inner + .3 ? accretion(t) : 0, snow, jupiter: giantMass(0, t) })
  }
  function finish(t, part, star, facts = {}) {
    for (const it of tags.values()) if (it.used !== it.was) it.el.style.visibility = (it.was = it.used) ? 'visible' : 'hidden'
    shown = { t, part, star, ...facts }
  }

  // 상태: 시각과 재생뿐이다
  const asked = +query.get('t')
  // 결과를 고르면 달라지기 시작하는 장부터 본다. 그 앞의 1분 40초는 어느 결과나 거의 같다
  const from = run ? line.parts.find(q => q.id === 'rocks').s0 + 1e-6 : 0
  const state = { s: query.has('t') && Number.isFinite(asked) ? line.placeOf(asked) : from, playing: !query.has('t') && !matchMedia('(prefers-reduced-motion: reduce)').matches, speed: 1 }
  const ui = createUI({ root: document.getElementById('ui'), state, line, head, run: run || 1, seek: s => { state.s = clamp(s) },
    allRuns: async () => [first, ...await Promise.all(Array.from({ length: first.made.tries.rocky[0] - 1 }, (_, k) => get(`birth/run${k + 2}.json`, 'json')))] })
  function resize() {
    const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(2.5e6 / (w * h)))) // 구름과 원반은 화소 수만큼 느려진다
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.fov = w < h ? 2 * Math.atan(Math.tan(Math.PI / 8) * Math.min(h / w, 2.5)) * 180 / Math.PI : 45 // 세로 화면에서도 옆이 잘리지 않게
    camera.updateProjectionMatrix()
    base.uPx.value = ratio
    base.uView.value = h * ratio / 2 / Math.tan(camera.fov * Math.PI / 360)
  }
  addEventListener('resize', resize)
  resize()
  let last = performance.now(), drawnAt = null, drawn = 0, awake = 0
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'click', 'resize']) addEventListener(type, () => { awake = performance.now() + 2000 }, { capture: true, passive: true })
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, .1) // 첫 프레임의 now 는 last 보다 조금 이를 수 있다
    last = now
    if (state.playing) {
      state.s = clamp(state.s + dt * state.speed / line.total)
      if (state.s >= 1) state.playing = false
    }
    if (state.playing || state.s !== drawnAt || now < awake || now - drawn > 250) { // 멈춰 두면 거의 그리지 않는다
      draw(state.s)
      moon.prepare(camera)
      renderer.render(scene, camera)
      drawnAt = state.s; drawn = now
    }
    ui.update(shown)
    window.__ready = true
    requestAnimationFrame(frame)
  }
  window.__birth = { state, line, system, head, camera, controls, renderer, get shown() { return shown } }
  requestAnimationFrame(frame)
}

load().then(data => start(...data)).catch(e => {
  console.error(e)
  const p = document.createElement('p')
  p.className = 'notice'
  p.setAttribute('role', 'alert')
  p.textContent = e.notice ?? L('계산 자료를 읽지 못했습니다. 새로 고쳐 주세요.', 'The simulation data could not be loaded. Please reload the page.')
  document.getElementById('ui').replaceChildren(p)
})
