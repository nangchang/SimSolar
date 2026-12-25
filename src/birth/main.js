import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CLOUD, DISK, GAS_GONE, SUN_BORN, accretion, cavity, diskMass, embryoGrowth, envelope, gapOf, giantMass, holeRadius, jet, radiusOf, snowLine, starMass, sunAt } from './model.js'
import { createBalls, createOrbits, createSun, createSwarm, sizeOf, squash, sunSize } from './bodies.js'
import { createCloud, createDisk, createJet } from './shaders.js'
import { createMoonScene } from './moon.js'
import { createTimeline } from './timeline.js'
import { chaptersOf } from './story.js'
import { createUI } from './ui.js'
import { decode, giantRoles, place } from './orbits.js'
import { addKeys } from '../keys.js'

const TURN = 1.3 // 1 AU 의 천체가 재생 1초에 도는 보기용 각(라디안)
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u) }
const GIANTS = [['목성', '#dcb48a'], ['토성', '#e6cf98'], ['다섯째 거대 행성', '#c9a7e8'], ['천왕성', '#9ed8dc'], ['해왕성', '#6f93f0']].map(([name, c]) => ({ name, color: new THREE.Color(c) }))
// 지금의 궤도(JPL, J2000 황도 기준): a, e, 기울기, 승교점, 근일점 경도(도)
const REAL = [['수성', .387, .2056, 7, 48.33, 77.46], ['금성', .7233, .0068, 3.39, 76.68, 131.6], ['지구', 1, .0167, 0, 0, 102.94], ['화성', 1.5237, .0934, 1.85, 49.56, 336.06],
  ['목성', 5.2029, .0484, 1.3, 100.47, 14.73], ['토성', 9.5367, .0539, 2.49, 113.66, 92.6], ['천왕성', 19.1892, .0473, .77, 74.02, 170.95], ['해왕성', 30.0699, .0086, 1.77, 131.78, 44.96]]
  .map(([, a, e, i, node, peri]) => ({ a, e, inc: i * Math.PI / 180, node: node * Math.PI / 180, peri: (peri - node) * Math.PI / 180, mean: 0 }))
const REAL_COLOR = new THREE.Color('#7fe0ff'), ICE = new THREE.Color('#8fb0e0'), WARM = new THREE.Color('#e0a878')

async function load() {
  const get = async (url, as) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} (${r.status})`); return r[as]() }
  return Promise.all([get('birth/system.json', 'json'), get('birth/system.bin', 'arrayBuffer')])
}

function start(head, buffer) {
  const canvas = document.getElementById('view'), query = new URLSearchParams(location.search)
  const lost = head.giants.bodies.find(b => b.end).end.t
  const chapters = chaptersOf({ lost, moon: head.moon.t, end: head.made.end }), line = createTimeline(chapters)
  const turnAt = t => TURN * line.total * line.placeOf(t)
  const system = decode(head, buffer, turnAt), look = giantRoles(system.giants).map(k => GIANTS[k])
  for (const b of system.rocky) b.hits = head.hits.filter(h => h[1] === b.id).map(h => ({ at: line.placeOf(h[0]) * line.total, size: h[4] / h[3] }))

  let renderer
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true }) } catch (e) { throw Object.assign(e, { notice: '이 브라우저에서 WebGL을 켤 수 없어 화면을 그리지 못합니다.' }) }
  renderer.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, .01, 5000)
  camera.position.set(0, Math.sin(.5), Math.cos(.5))
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: .12, zoomSpeed: .8 })
  addKeys(canvas, controls)

  let seed = 7
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const number = v => ({ value: v }), base = { uT: number(0), uTurn: number(0), uPx: number(1), uView: number(500) }
  const cloudU = { ...base, uStart: number(CLOUD.start), uInflow: number(CLOUD.inflow), uRadius: number(CLOUD.radius), uCentrifugal: number(36.7), uEnvelope: number(1), uCavity: number(.5) }
  const diskU = { ...base, uSpread: number(1), uGas: number(0), uReach: number(60), uHole: number(0), uInner: number(1), uSnow: number(3), uJupiter: number(5.6), uGaps: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) } }
  const jetU = { ...base, uJet: number(0), uCavity: number(.5), uLength: number(3000) }
  const cloud = createCloud(60000, random, cloudU), disk = createDisk(70000, random, diskU), outflow = createJet(9000, random, jetU)
  const sun = createSun({}), balls = createBalls(64), orbits = createOrbits(48), swarm = createSwarm(head.disk.bodies.length * 6, base)
  const moon = createMoonScene(random, base), space = new THREE.Group()
  space.add(cloud, disk, outflow, sun.group, balls.mesh, orbits.lines, swarm.points)
  scene.add(space, moon.group)

  // 이름표
  const labels = document.createElement('div')
  labels.className = 'names'
  canvas.after(labels)
  const tags = new Map(), at = new THREE.Vector3()
  const tag = (key, text, p, radius = 0) => { // p: 화면 단위의 자리
    let it = tags.get(key)
    if (!it) labels.append((it = { el: document.createElement('div') }).el), tags.set(key, it)
    at.set(...p)
    const depth = at.distanceTo(camera.position)
    at.project(camera)
    it.used = Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1
    if (!it.used) return
    if (it.text !== text) it.el.textContent = it.text = text, it.half = it.el.offsetWidth / 2
    const x = (at.x + 1) / 2 * canvas.clientWidth, y = (1 - at.y) / 2 * canvas.clientHeight + radius * base.uView.value / base.uPx.value / depth + 5
    for (const o of tags.values()) if (o !== it && o.used && Math.abs(o.x - x) < o.half + it.half + 4 && Math.abs(o.y - y) < 16) return it.used = false // 먼저 적은 것만 남긴다
    it.x = x; it.y = y
    it.el.style.transform = `translate(${(x - it.half).toFixed(1)}px,${y.toFixed(1)}px)`
  }

  const p = [0, 0, 0], moonAt = line.parts.find(q => q.scene === 'moon').s0 * line.total, color = new THREE.Color(), rockColor = id => color.setRGB(.42 + .1 * Math.sin(id * 3.1), .33 + .05 * Math.sin(id * 1.7), .27)
  // 합쳐질 천체는 그때 상대와 같은 쪽에 오도록 시작 자리를 고른다. 늦게 합쳐지는 것부터 정해야 상대의 자리가 먼저 정해진다
  for (const b of system.rocky.filter(b => b.end?.into !== undefined).sort((x, y) => y.stop - x.stop)) {
    b.mate = system.rocky.find(r => r.id === b.end.into)
    b.meet = Math.min(line.placeOf(b.stop) * line.total, moonAt - .5) // 달 장면으로 넘어가며 어두워지기(0.5초) 전에 만난다
    const t = line.timeAt(b.meet / line.total), side = x => { const o = x.at(t), q = place(o, o.mean); return Math.atan2(-q[2], q[0]) }
    for (let k = 0; k < 30; k++) { const d = side(b.mate) - side(b); b.at.from += .8 * Math.atan2(Math.sin(d), Math.cos(d)) }
  }
  let baseDistance = 1, shown = null

  function draw(s) {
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
    const mass = starMass(t), born = smooth(-.15, -.12, t), R = star.R * Math.cbrt(Math.max(mass, .05)) // 유입이 끝나기 전의 크기는 근거가 없어 만들어 낸 것이다
    blackbody(star.T, sun.u.uColor.value)
    sun.ball.scale.setScalar(sunSize(R) * born + 1e-6)
    sun.glow.scale.setScalar((.9 + .35 * Math.log10(star.L + 1) + Math.max(0, baseDistance - 20) * .06) * born + 1e-6)
    sun.u.uPower.value = born * (.75 + .25 * Math.log10(star.L * 3 + 1))

    // 구름, 분출류, 원반
    cloudU.uEnvelope.value = envelope(t)
    cloudU.uCavity.value = jetU.uCavity.value = cavity(t)
    cloud.visible = t < CLOUD.fade
    jetU.uJet.value = jet(t)
    outflow.visible = jet(t) > 0
    disk.visible = t > -.15 && t < DISK.outer + .3
    diskU.uSpread.value = 1 + Math.max(t, 0) / DISK.ts
    diskU.uGas.value = smooth(-.15, 0, t) * (1 - smooth(DISK.outer, DISK.outer + .3, t) * .7)
    diskU.uReach.value = t < 0 ? 18 * Math.cbrt(Math.max(mass, .001) / .1) * 1.4 : 46 + 20 * Math.min(t, 4)
    diskU.uHole.value = holeRadius(t)
    diskU.uInner.value = 1 - smooth(DISK.inner, DISK.inner + .3, t)
    diskU.uSnow.value = snowLine(Math.max(t, 0))

    // 행성
    balls.begin(); orbits.begin(); swarm.begin()
    const showReal = part.id === 'now' ? smooth(0, .15, local) : 0, fade = 1 - .45 * showReal
    let live = 0, biggest = 0
    const staying = b => b.end && b.end.into === undefined ? 1 - smooth(-.6, 0, sec - line.placeOf(b.stop) * line.total) : 1 // 튕겨 나가는 천체는 작아지고 흐려지며 사라진다
    system.giants.forEach((b, k) => {
      if (t > b.stop) return
      const m = giantMass(k, t), o = b.at(t)
      diskU.uGaps.value[k].set(m > 1 ? o.a : 0, ...(m > 1 ? Object.values(gapOf(m, o.a)) : [1, 1]))
      if (k === 0) diskU.uJupiter.value = o.a
      if (m <= .01) return
      const stay = staying(b)
      squash(place(o, o.mean, p))
      balls.put(p, sizeOf(radiusOf(m)) * stay, look[k].color)
      orbits.put(o, look[k].color, .5 * smooth(.01, 3, m) * stay * fade)
      if (m > 2 && stay > .5) tag(`g${k}`, m < 30 && t < 3 ? `${look[k].name}의 핵` : look[k].name, p, sizeOf(radiusOf(m)))
    })
    const rockAt = (b, out) => { // 합쳐지기 직전에는 두 천체가 만나도록 자리를 옮겨 그린다
      const o = b.at(t), mix = b.mate ? smooth(-.9, 0, sec - b.meet) : 0
      squash(place(o, o.mean, out))
      if (mix > 0) rockAt(b.mate, [0, 0, 0]).forEach((q, k) => { out[k] += (q - out[k]) * mix })
      return out
    }
    for (const b of system.rocky) {
      if (t < .02 || t > b.stop) continue
      const o = b.at(t), m = Math.max(b.massAt(t) * (t < GAS_GONE ? embryoGrowth(o.a, t) : 1), 0)
      if (m < 1e-4) continue
      live++
      rockAt(b, p)
      biggest = Math.max(biggest, m)
      let hot = t < GAS_GONE ? .25 : .08
      for (const h of b.hits) if (sec >= h.at) hot = Math.max(hot, Math.min(1, .5 + h.size) * Math.exp(-(sec - h.at) / 1.3))
      const stay = staying(b), size = sizeOf(radiusOf(m)) * stay
      balls.put(p, size * (1 + 1.2 * Math.max(0, hot - .5)), rockColor(b.id), hot)
      orbits.put(o, WARM, (.1 + .35 * Math.max(Math.min(1, m), showReal)) * smooth(.02, 1, t) * stay * fade)
      if (b.id === head.moon.into && t > head.moon.t) tag('earth', '지구에 해당하는 행성', p, size)
    }
    const early = smooth(.1, 3, t) * .3 * (1 - .4 * showReal)
    let icy = 0
    if (early > 0) for (const b of system.disk) {
      if (t > b.stop) continue
      icy++
      const o = b.at(t)
      for (let j = 0; j < 6; j++) swarm.put(o, o.mean + (j + (b.id * .618 % 1)) * Math.PI / 3, ICE, early)
    }
    if (showReal) for (const o of REAL) orbits.put(o, REAL_COLOR, .55 * showReal)
    balls.end(); orbits.end(); swarm.end()
    const snow = t > 0 && t < DISK.inner + .3 ? snowLine(t) : 0 // 안쪽 기체가 걷히면 눈선도 뜻이 없다
    if (snow) { const o = { a: snow, e: 0, inc: 0, node: 0, peri: 0, mean: 2.2 }; tag('snow', '눈선', squash(place(o, o.mean, p))) }
    if (born) tag('sun', t < CLOUD.fade ? '원시 태양' : '태양', [0, 0, 0], sun.ball.scale.x)
    finish(t, part, star, { mass, live, biggest, icy: t > head.disk.t.at(-1) ? 0 : icy / head.disk.bodies.length, gas: diskMass(t), accretion: t >= SUN_BORN && t < DISK.inner + .3 ? accretion(t) : 0, snow, jupiter: giantMass(0, t) })
  }
  function finish(t, part, star, facts = {}) {
    for (const it of tags.values()) if (it.used !== it.was) it.el.style.visibility = (it.was = it.used) ? 'visible' : 'hidden'
    shown = { t, part, star, ...facts }
  }
  function blackbody(k, out) {
    const x = k / 100
    return out.setRGB(1, clamp(.3900816 * Math.log(x) - .6318414), clamp(.5432068 * Math.log(x - 10) - 1.196254), THREE.SRGBColorSpace)
  }

  // 상태: 시각과 재생뿐이다
  const asked = +query.get('t')
  const state = { s: query.has('t') && Number.isFinite(asked) ? line.placeOf(asked) : 0, playing: !query.has('t') && !matchMedia('(prefers-reduced-motion: reduce)').matches, speed: 1 }
  const ui = createUI({ root: document.getElementById('ui'), state, line, head, seek: s => { state.s = clamp(s) } })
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
    const dt = Math.min(.1, (now - last) / 1000)
    last = now
    if (state.playing) {
      state.s = clamp(state.s + dt * state.speed / line.total)
      if (state.s >= 1) state.playing = false
    }
    if (state.playing || state.s !== drawnAt || now < awake || now - drawn > 250) { // 멈춰 두면 거의 그리지 않는다
      draw(state.s)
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

load().then(([head, buffer]) => start(head, buffer)).catch(e => {
  console.error(e)
  const p = document.createElement('p')
  p.className = 'notice'
  p.setAttribute('role', 'alert')
  p.textContent = e.notice ?? '계산 자료를 읽지 못했습니다. 새로 고쳐 주세요.'
  document.getElementById('ui').replaceChildren(p)
})
