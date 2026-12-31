import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { BODIES, BODY, COMETS, GONE, MAX_MS, MIN_MS, PROBES, blockers } from './bodies.js'
import { createCraft } from './craft.js'
import { AIR_KM, orbitOf, orbitPathKm, orientation, positionKm, shadeKm } from './ephemeris.js'
import { beside, carry, clearLift, dodge, flightAt, gaze, hidden, turnTo, unwrap } from './flight.js'
import { createBodyGeometry } from './geo.js'
import { addKeys } from './keys.js'
import { centerOf, createAim } from './menu.js'
import { cassiniParts, createEventDust } from './eventDust.js'
import { eventShot } from './eventShot.js'
import { eraOf } from './era.js'
import { extrasAt as extrasAhead, faceAt as faceAhead, lightAt, starsAt, sunFace } from './future/look.js'
import { createStage as createStageAhead } from './future/stage.js'
import { place } from './birth/orbits.js'
import { LEAVE, massAt, sizeAt, toKm } from './past/history.js'
import { createLook, extrasAt, faceAt, sunAtT } from './past/look.js'
import { createStage } from './past/stage.js'
import { probeState } from './probes.js'
import { anchorOf, createPilot } from './roam.js'
import { keepSunView, scaledPositionKm, scaledRadii, scaleRelative } from './scale.js'
import { cloudUniforms } from './clouds.js'
import { createCurrents } from './currents.js'
import { createTides } from './tides.js'
import { CLOUD_SCALE, createAtmosphere, createRing, createShade, patchClouds, patchEarth, patchHaze, patchMatte, patchSaturn, patchShade, patchSky, patchTrail } from './shading.js'
import { createNucleus, createTail, patchNucleus } from './tail.js'
import { createTrail } from './trail.js'
import { STRIP, loadImage, upload } from './upload.js'

const UNIT_KM = 1000, FOV = 45, TAN = Math.tan(FOV / 2 * Math.PI / 180)
const FLY_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400
const DAY = 864e5
const PATH = 256, LINE = 400 // 궤도 한 바퀴의 표본 수(2의 거듭제곱), 화면에 그리는 꼭짓점 수
// 궤도선의 꼭짓점마다: 지금 자리에서 떨어진 표본 수(천체 가까이가 촘촘하다)와, 거기서 차이 g 를 메우는 몫
const OFF = Float64Array.from({ length: LINE + 1 }, (_, j) => { const x = 2 * j / LINE - 1; return Math.sign(x) * Math.abs(x) ** 2.2 * PATH / 2 })
const PULL = OFF.map(off => Math.cos(Math.PI * off / PATH) ** 2)
const EDGE_KM = 6.7e10 // 450au. 그릴 것 가운데 태양에서 가장 먼 것은 2100년의 보이저 1호(431au)다
const AU_KM = 149597870.7, FAR_KM = { past: 7000 * AU_KM, ahead: 4e5 * AU_KM } // 옛 시대의 구름, 먼 미래의 성운
const DOT_PX = 5, TAP_PX = 12
const WHEEL_ZOOM = 2.5
const RELIEF = ['moon', 'mars', 'mercury']
const UP = new THREE.Vector3(0, 1, 0), IDENTITY = new THREE.Quaternion()

// 황도 J2000 km → 화면 좌표. 배정도 배열로 두고 초점을 뺀 뒤에만 three.js 에 넣는다.
const toScene = ([x, y, z]) => [x / UNIT_KM, z / UNIT_KM, -y / UNIT_KM]
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep

// onPick(id): 화면에서 천체를 골랐을 때 부른다. 목록에서 고를 때와 같은 길로 가게 main.js 가 준다.
// early(): 첫 화면에 보이는 다른 자료를 다 받는 Promise. 나머지 지도는 그 뒤에 받는다.
export function createScene({ canvas, state, onPick, early }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true })
  renderer.toneMapping = THREE.NeutralToneMapping
  const gl = renderer.getContext(), maxDraw = Math.min(...gl.getParameter(gl.MAX_VIEWPORT_DIMS))
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV)
  const sunLight = new THREE.PointLight('#fff', Math.PI, 0, 0)
  const ambient = new THREE.AmbientLight('#fff'), headLight = new THREE.DirectionalLight('#fff')
  scene.add(camera, sunLight, ambient, headLight)

  // ---- 텍스처: 자리마다 1×1 임시 지도를 넣어 두어 지도가 도착해도 셰이더를 다시 컴파일하지 않는다. ----
  const slots = [] // { id, name, srgb, gray, apply, base }
  function slot(id, name, fill, apply, { srgb = false, gray = false } = {}) {
    const base = new THREE.DataTexture(new Uint8Array(fill), 1, 1)
    if (srgb) base.colorSpace = THREE.SRGBColorSpace
    base.needsUpdate = true
    apply(base)
    slots.push({ id, name, srgb, gray, apply, base })
  }
  // shortcut: 올린 뒤 원본을 버려 WebGL 컨텍스트를 잃으면 되살리지 못한다, 컨텍스트 복구를 지원할 때 다시 받는다
  async function load(s, suffix = '', stale) {
    const bitmap = await loadImage(`${import.meta.env.BASE_URL}textures/${s.name}${suffix}.${s.name === 'ring' ? 'png' : 'jpg'}`, suffix ? STRIP : 0)
    const t = new THREE.Texture()
    if (s.srgb) t.colorSpace = THREE.SRGBColorSpace
    if (s.gray) t.format = THREE.RedFormat // 8k 한 장이 178MB 에서 45MB 로 준다
    if (s.name !== 'ring') t.wrapS = THREE.RepeatWrapping
    if (s.name === 'stars') t.generateMipmaps = false, t.minFilter = THREE.LinearFilter
    t.anisotropy = renderer.capabilities.getMaxAnisotropy()
    if (suffix) await upload(renderer, t, bitmap, stale)
    else { // 기본판은 (별 배경 말고는) 한 장에 약 2ms 다. 25장이 줄을 서면 첫 화면만 늦어진다.
      t.image = bitmap
      t.needsUpdate = true
      renderer.initTexture(t)
      bitmap.close()
    }
    return t
  }

  // ---- 천체 ----
  const even = { value: 0 }, bodies = new Map(), items = [], shapes = {} // shapes: 극과 적도의 비가 같은 천체는 형상 하나를 함께 쓴다(하나에 2MB)
  for (const b of [...BODIES, ...COMETS, ...GONE]) {
    const { id } = b, comet = b.kind === 'comet', relief = RELIEF.includes(id), ratio = b.radiusKm[1] / b.radiusKm[0]
    const geometry = comet ? createNucleus(ratio) : relief ? createBodyGeometry(ratio) : shapes[ratio] ??= createBodyGeometry(ratio)
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 })
    const mesh = new THREE.Mesh(geometry, material), spin = new THREE.Group(), group = new THREE.Group()
    if (b.midKm) mesh.scale.z = b.midKm / b.radiusKm[0]
    scene.add(group.add(spin.add(mesh)))
    bodies.set(id, { group, spin, mesh })
    const item = { id, b, group, spin, sun: { value: new THREE.Vector3(1, 0, 0) }, pos: [0, 0, 0], here: true, r: 1, screen: {} }
    items.push(item)
    if (id === 'sun') {
      material.color.set(0)
      material.emissive.set(b.color)
      material.emissiveIntensity = 1.6
    } else if (comet) patchNucleus(material)
    else if (b.kind === 'gone') material.color.set(b.color)
    else {
      const c = new THREE.Color(b.color).getHex()
      slot(id, id, [c >> 16, c >> 8 & 255, c & 255, 255], t => { material.map = t }, { srgb: true })
    }
    if (id !== 'sun' && id !== 'earth') patchMatte(material)
    if (['venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(id)) patchHaze(material, b.color)
    if (blockers(id).length) patchShade(material, item.shade = createShade(even))
    if (id === 'earth' || relief) slot(id, id + '_normal', [128, 128, 255, 255], t => { material.normalMap = t })
    if (relief) {
      material.defines.USE_RELIEF = 1
      geometry.setAttribute('relief', new THREE.Int16BufferAttribute(geometry.attributes.position.count, 1))
    }
  }
  const solid = [...items] // 다른 것을 가리는 천체. 탐사선은 점이나 다름없어 뺀다.
  // here: 지금 있는가. 옛 시대에는 아직 생기지 않은 천체가 있고, GONE 은 옛 시대에만 있다.
  // 탐사선. here: 지금 자료에 있는가. 없는 동안 pos 는 마지막 자리로 남아 비행의 출발점이 된다. near: 지금 중력권 안에 든 행성의 id
  for (const b of PROBES) {
    const spin = new THREE.Group(), group = new THREE.Group()
    scene.add(group.add(spin))
    items.push({ id: b.id, b, group, spin, sun: null, pos: [0, 0, 0], here: false, near: null, r: 1, screen: {} })
  }
  const item = Object.fromEntries(items.map(i => [i.id, i]))

  const dust = createEventDust(item)
  const earth = bodies.get('earth'), earthMaterial = earth.mesh.material
  const water = { value: null } // 물이 밝은 지도
  slot('earth', 'earth_spec', [0, 0, 0, 255], t => { water.value = earthMaterial.roughnessMap = t }, { gray: true })
  slot('earth', 'earth_night', [0, 0, 0, 255], t => { earthMaterial.emissiveMap = t }, { srgb: true })
  earthMaterial.emissive.set('#fff')
  const cloudMap = { value: null }, cloudCover = { value: 1 }, cloudFlow = cloudUniforms()
  patchEarth(earthMaterial, { sun: item.earth.sun, even, cloudMap, cloudCover, flow: cloudFlow })
  const clouds = new THREE.Mesh(earth.mesh.geometry, new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false }))
  slot('earth', 'earth_clouds', [0, 0, 0, 255], t => { cloudMap.value = clouds.material.alphaMap = t }, { gray: true })
  patchClouds(clouds.material, cloudFlow)
  patchMatte(clouds.material)
  patchShade(clouds.material, item.earth.shade)
  item.moon.shade.uShGlow.value.setRGB(0.11, 0.028, 0.01) // 지구의 대기를 스치며 꺾여 들어온 붉은빛. 실제로는 훨씬 어둡고, 눈이 익은 뒤의 모습처럼 고른 색이다
  clouds.scale.setScalar(CLOUD_SCALE)
  clouds.renderOrder = 1
  const coarse = matchMedia('(pointer: coarse)').matches, currents = createCurrents({ parent: earth.spin, count: coarse ? 6000 : 14000 })
  const tides = createTides({ parent: earth.spin, geometry: earth.mesh.geometry, water, most: coarse ? 9000 : 40000 })
  let cover = 1, oceanStill = '' // cover: 그 시대의 구름의 양
  const air = { value: 1 }, rings = { value: 1 } // 옛 시대에 대기와 고리가 있는 정도
  earth.spin.add(clouds, createAtmosphere(earth.mesh.geometry, { sun: item.earth.sun, even, air }, item.earth.shade))

  const saturn = bodies.get('saturn'), ringMap = { value: null }
  slot('saturn', 'ring', [0, 0, 0, 0], t => { ringMap.value = t }, { srgb: true })
  const ringUniforms = { sun: item.saturn.sun, even, ring: ringMap, rings, formation: { value: 1 } }
  patchSaturn(saturn.mesh.material, ringUniforms)
  const ring = createRing(ringUniforms)
  saturn.spin.add(ring.mesh)
  for (const it of solid) if (it.id !== 'sun' && it.b.kind !== 'comet') it.look = createLook(it.id, bodies.get(it.id).mesh.material)

  // ---- 배경: 카메라를 따라다니는 안쪽 면. z 를 뒤집으면 uv 가 DESIGN.md 의 별 지도 식과 같아진다. ----
  const stars = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32).scale(1, 1, -1),
    new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false }))
  patchSky(stars.material)
  stars.renderOrder = -1
  stars.frustumCulled = false
  slot(null, 'stars', [0, 0, 0, 255], t => { stars.material.map = t }, { srgb: true })
  scene.add(stars)

  // ---- 태양의 빛무리와, 너무 작아 보이지 않는 천체의 점 ----
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, 1], [0.12, 0.75], [0.3, 0.3], [0.6, 0.07], [1, 0]]), color: BODY.sun.color,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
  }))
  item.sun.group.add(glow)
  const comets = items.filter(it => it.b.kind === 'comet')
  for (const it of comets) it.tail = createTail(it, bodies.get(it.id).mesh, glow.material.map, toScene)
  const dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    map: radialTexture([[0, 1], [0.7, 1], [1, 0]]), vertexColors: true, size: DOT_PX, sizeAttenuation: false,
    transparent: true, depthWrite: false, toneMapped: false,
  }))
  const dotPos = new THREE.BufferAttribute(new Float32Array(3 * items.length), 3)
  const dotColor = new THREE.BufferAttribute(new Float32Array(4 * items.length), 4)
  items.forEach((it, i) => new THREE.Color(it.b.color).toArray(dotColor.array, 4 * i))
  dots.geometry.setAttribute('position', dotPos).setAttribute('color', dotColor)
  dots.frustumCulled = false
  dots.renderOrder = 4
  scene.add(dots)

  // ---- 궤도선. 꼭짓점은 천체의 지금 위치에서 뺀 값이라 천체 가까이에서 가장 정밀하다. ----
  function createLine(count, parent) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * count), 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(4 * count), 4))
    geometry.boundingSphere = new THREE.Sphere() // 비워 두면 처음 그린 날짜의 모양으로 정해져, 겹친 궤도선의 그리는 순서가 날짜마다 달라진다
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }))
    line.frustumCulled = false
    line.renderOrder = 3
    parent.add(line)
    return line
  }
  for (const it of solid) {
    if (!it.b.parent || it.id === 'theia') continue
    it.line = createLine(LINE + 1, it.group)
    const color = new THREE.Color(it.b.color), rgba = it.line.geometry.attributes.color.array
    // 지나온 쪽은 밝고 멀수록 흐리게, 나아갈 쪽은 흐리게
    for (let j = 0; j <= LINE; j++) color.toArray(rgba, 4 * j), rgba[4 * j + 3] = 0.16 + 0.6 * (j <= LINE / 2 ? (2 * j / LINE) ** 2 : 0)
    // 한 공전보다 짧게 나누면 빠른 재생에서 매 프레임 다시 계산하게 된다. 그 사이의 작은 차이는 drawOrbit 이 메운다.
    it.quantum = (it.b.kind === 'comet' ? 30 : Math.max(30, it.b.orbitDays ?? it.b.orbitYears * 365.25)) * DAY // 옛 시대에는 쓰지 않는다
  }
  function drawOrbit(it, ms, opts) {
    if (it.drawn === ms && it.path) return // 멈춰 두고 카메라만 움직일 때. 배율이 바뀌면 path 가 비어 있다
    it.drawn = ms
    const past = !!eraOf(ms), step = past ? ms : Math.round(ms / it.quantum), n = PATH
    if (it.step !== step) {
      it.step = step
      it.raw = orbitPathKm(it.id, past ? ms : Math.min(MAX_MS, Math.max(step * it.quantum, MIN_MS)), n + 1) // 처음과 끝이 같은 점이라 하나를 버린다. 1900~2100년의 밖을 가운데로 삼으면 그 시대의 타원이 나온다
      it.path = null
    }
    if (!it.path) {
      it.path = new Float64Array(3 * n)
      for (let a = 0; a < 3 * n; a += 3) it.path.set(toScene(scaleRelative(it.id, [it.raw[a], it.raw[a + 1], it.raw[a + 2]], opts, ms)), a)
    }
    const p = it.path, c = minus(it.pos, item[it.b.parent].pos)
    // 지금 위치에 가장 가까운 선분과 그 위의 자리 t
    let best = Infinity, t = 0
    for (let k = 0; k < n; k++) {
      const a = 3 * k, b = 3 * ((k + 1) % n), dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]
      const ex = c[0] - p[a], ey = c[1] - p[a + 1], ez = c[2] - p[a + 2]
      const f = clamp((ex * dx + ey * dy + ez * dz) / (dx * dx + dy * dy + dz * dz), 0, 1)
      const d = (ex - f * dx) ** 2 + (ey - f * dy) ** 2 + (ez - f * dz) ** 2
      if (d < best) best = d, t = k + f
    }
    const at = [0, 0, 0]
    const sample = u => { // 닫힌 Catmull-Rom 곡선
      const k = Math.floor(u), f = u - k, a = 3 * (k - 1 & n - 1), b = 3 * (k & n - 1), d = 3 * (k + 1 & n - 1), e = 3 * (k + 2 & n - 1)
      for (let x = 0; x < 3; x++) {
        at[x] = p[b + x] + 0.5 * f * (p[d + x] - p[a + x] + f * (2 * p[a + x] - 5 * p[b + x] + 4 * p[d + x] - p[e + x]
          + f * (3 * (p[b + x] - p[d + x]) + p[e + x] - p[a + x])))
      }
      return at
    }
    // 곡선이 지금 위치를 정확히 지나도록 차이 g 를 더한다. 천체에서 멀수록 줄어 반대편에서는 0 이다.
    const g = minus(c, sample(t)), out = it.line.geometry.attributes.position
    for (let j = 0; j <= LINE; j++) {
      sample(t + OFF[j])
      for (let i = 0; i < 3; i++) out.array[3 * j + i] = at[i] - c[i] + g[i] * PULL[j]
    }
    out.needsUpdate = true
  }

  // ---- 탐사선의 궤적선: 초점을 둔 것만. 꼭짓점이 초점(원점)에서 뺀 값이라 장면에 바로 놓는다. ----
  const enteringSaturn = (id, ms) => id === 'cassini' && ms >= BODY.cassini.events.at(-1).ms
  const trailOf = createTrail()
  let trail = null, traced = null // traced: 궤적선에 든 탐사선과 시각과 배율
  function drawTrail(it, ms, opts) {
    const key = state.showOrbits && !enteringSaturn(it.id, ms) && it.b.kind === 'probe' && [it.id, ms, opts.sizeScale, opts.distPower].join()
    if (key && key === traced) return
    const t = key ? trailOf(it.id, ms, opts) : null
    traced = t && key
    if (trail) trail.visible = !!t
    if (!t) return
    if (!trail) patchTrail((trail = createLine(t.alpha.length, scene)).material, it.r)
    const { position, color } = trail.geometry.attributes, { points: p } = t, tint = new THREE.Color(it.b.color)
    for (let i = 0; i < t.count; i++) {
      position.setXYZ(i, p[3 * i] / UNIT_KM, p[3 * i + 2] / UNIT_KM, -p[3 * i + 1] / UNIT_KM)
      color.setXYZW(i, tint.r, tint.g, tint.b, t.alpha[i])
    }
    position.needsUpdate = color.needsUpdate = true
    trail.geometry.setDrawRange(0, t.count)
  }

  // ---- 이름표. 끌기와 확대를 가로막지 않게 클릭은 pick 이 처리한다. ----
  const labels = document.createElement('div')
  labels.className = 'names'
  canvas.after(labels)
  for (const it of items) {
    it.label = document.createElement('div')
    it.label.textContent = it.b.name
    labels.append(it.label)
    it.labelWidth = it.label.offsetWidth
  }

  // ---- 카메라: 조작은 기준틀(자유 시점은 화면 좌표, 표면 시점은 spin) 안의 rig 가 받고, 실제 카메라는 매번 기준틀 × rig 로 만든다. ----
  const rig = new THREE.PerspectiveCamera(FOV), controls = new OrbitControls(rig, canvas)
  controls.enablePan = false
  controls.enableDamping = true
  controls.zoomSpeed = WHEEL_ZOOM
  let focus = null, view = state.view, frame = IDENTITY, fly = null, roll = 0, movedAt = 0, systemR = 1, width = 0, height = 0
  let midX = 0, midY = 0 // 카메라가 보는 점이 비치는 자리(px). 메뉴가 비워 둔 자리의 가운데다
  const aim = createAim(FLY_MS > 0)
  let anchor = null // 자유 비행에서 다음에 초점으로 삼을 천체. 그 밖에는 null
  let asked = null, home = null // asked: 초점은 그대로 두고 새로 잡을 구도, home: 표면 시점에서 처음 선 낮 쪽 자리(밤 쪽이었으면 null)
  const changed = new Set(['sizeScale'])
  state.subscribe(keys => { for (const k of keys) changed.add(k) })

  let directed = null, eventEye = null
  const direct = (event, era) => { directed = eventShot(event, era) }
  const release = () => { directed = null }
  controls.addEventListener('start', release)
  canvas.addEventListener('keydown', e => { if (e.key.startsWith('Arrow') || ['+', '=', '-'].includes(e.key)) release() })
  const narrow = () => Math.min(1, width / height)
  // 표면 시점으로 해류를 볼 때는 지구만 남긴다. 며칠/초로 흐르면 하늘이 1초에 몇 바퀴씩 돌고 달이 화면을 휩쓴다
  let alone = null
  const gone = it => alone && it !== alone
  const others = it => solid.filter(o => o !== it && o.here && !gone(o)).map(o => {
    const c = o.group.position.clone(), [eq, pole] = o.b.radiusKm, sin = UP.clone().applyQuaternion(o.spin.quaternion).dot(c) / c.length()
    return { id: o.id, c, r: o.r, low: o.r / Math.sqrt(1 + sin * sin * ((eq / pole) ** 2 - 1)) }
  })
  function besidePlanet(it, away) { // 행성 곁의 탐사선. 겉보기가 가장 큰 행성이나 위성의 가장자리가 본체 옆(화면 높이의 1/5, 조작판 위)에 오게 비켜서 본다.
    const sun = new THREE.Vector3(...it.pos).negate().normalize()
    const seen = solid.filter(o => o.here && (o.id === (it.near ?? 'sun') || o.b.parent === it.near)).map(o => {
      const to = new THREE.Vector3(...minus(o.pos, it.pos))
      return { angle: Math.asin(Math.min(1, o.r / to.length())), to: to.normalize() }
    }).sort((a, b) => b.angle - a.angle)[0]
    return beside(seen.to, sun, seen.angle, Math.atan(TAN * narrow() * 0.42)).setLength(away)
  }
  function frameBody(it) { // 짧은 변의 절반 가까이 채운다. 토성은 고리까지 담고, 탐사선은 긴 붐을 빼고 본다.
    const fill = it.b.kind === 'probe' ? 0.8 : it.id === 'saturn' ? 1 / 3 : 0.46
    const away = it.r / Math.sin(Math.atan(TAN * narrow() * fill)), rest = others(it)
    if (it.near || it.id === 'parker') return besidePlanet(it, away)
    if (it.tail?.reach > away) { // 꼬리가 난 혜성은 핵이 아니라 꼬리를 담는다. 태양은 옆이나 뒤쪽에 있다
      const across = new THREE.Vector3(...it.pos).cross(UP).normalize()
      return it.tail.side.multiplyScalar(1.5).add(across).setLength(it.tail.reach / TAN / narrow() / 1.15)
    }
    const views = (it.id === 'sun' ? [0] : [0.6, -0.6, 1.2, -1.2]).map(turn => {
      const dir = it.id === 'sun' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(...it.pos).negate().normalize().applyAxisAngle(UP, turn)
      dir.y += 0.3
      return dir.setLength(away)
    })
    return views.find(eye => !hidden(eye, rest)) ?? views[0]
  }
  function frameSystem() { // 태양계 끝과 그 이름표가 메뉴가 비워 둔 자리에 들어오게
    const dir = new THREE.Vector3(0.18, 0.55, -1).normalize(), focal = height / 2 / TAN
    const horizontal = Math.hypot(dir.x, dir.z)
    const room = state.room ?? { left: 0, top: 0, right: width, bottom: height }, [x, y] = centerOf(room, width, height)
    const half = Math.max(40, Math.min(x - room.left, room.right - x) - 26), tall = Math.max(40, 0.8 * Math.min(y - room.top, room.bottom - y))
    return dir.setLength(systemR * Math.max(Math.hypot(focal / half, horizontal), focal * dir.y / tall + horizontal))
  }

  const pilot = createPilot({ canvas, state, radPerPx: () => 2 * TAN / height })
  const tilt = roll => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll)
  // 세로로 긴 화면에서 전체 보기에 필요한 거리(약 7배)보다 넉넉하게. 태양계 밖의 탐사선에서도 태양계가 다 보이게.
  const reach = it => Math.max(10 * systemR, 3 * Math.hypot(...it.pos))

  // 자유 비행. rig 는 화면 좌표이고 원점은 초점이다. 초점은 가까운 천체로 바뀌지만(anchor) 카메라의 자리는 이어진다.
  function roam(resize) {
    const now = performance.now(), it = item[state.focusId], eye = rig.position, dt = Math.min(0.1, (now - movedAt) / 1000) // 멈춰 두면 1초에 네 번만 그려서, 키를 누른 첫 프레임이 길다
    if (view !== 'roam') { // 보던 자리와 자세에서 시작한다
      eye.copy(camera.position)
      roll = pilot.start(camera.quaternion)
      view = 'roam', frame = IDENTITY, fly = home = null
    }
    if (resize) eye.setLength(resize(focus, eye.length()))
    if (focus !== it.id) {
      eye.add(new THREE.Vector3(...minus(item[focus].pos, it.pos)))
      focus = it.id
      dropHi(), loadHi(it.id)
    }
    const near = items.filter(o => o.here && (o.b.kind !== 'probe' || o === it)), gap = o => Math.max(0.05 * o.r, eye.distanceTo(o.group.position) - o.r)
    const far = Math.max(reach(it), eye.length()) // 초점이 바뀌며 한계가 줄어도 안쪽으로 끌려가지 않는다
    pilot.step(rig, Math.min(...near.map(gap)), dt)
    for (const { group: { position: c }, r } of near) if (eye.distanceTo(c) < 1.05 * r) eye.sub(c).setLength(1.05 * r).add(c)
    eye.clampLength(0, far)
    anchor = anchorOf(near.map(o => ({ id: o.id, gap: gap(o) })), focus)
    roll = FLY_MS ? unwrap(roll, 0) * Math.exp((movedAt - now) / 300) : 0
    movedAt = now
    camera.position.copy(eye)
    camera.quaternion.copy(rig.quaternion).multiply(tilt(roll))
  }

  function moveCamera(resize) {
    controls.enabled = state.view !== 'roam'
    if (controls.enabled) orbit(resize)
    else roam(resize)
    const gap = Math.min(...items.filter(i => i.here).map(i => camera.position.distanceTo(i.group.position) - i.r))
    // 고리 사이에서는 본체까지의 거리로 절단면을 잡으면 눈앞의 얼음이 잘린다.
    camera.near = item.saturn.here && camera.position.distanceTo(saturn.group.position) < 2.7 * item.saturn.r
      ? item.saturn.r * 1e-6 : Math.max(1e-3, gap * 0.02)
    camera.far = camera.position.length() + Math.hypot(...item[focus].pos) + edge
    ;[midX, midY] = aim(camera, state.room, width, height)
    camera.updateMatrixWorld()
  }

  function orbit(resize) {
    const now = performance.now(), it = item[state.focusId], oldFrame = frame.clone()
    const first = focus === null, moved = focus !== it.id, turned = view !== state.view
    frame = state.view === 'surface' ? it.spin.quaternion : IDENTITY
    const toFrame = frame.clone().invert()
    if (asked && !moved && !turned && !resize && rig.position.distanceTo(asked(it).applyQuaternion(toFrame)) < 0.02 * rig.position.length()) asked = null // 보고 있던 것을 다시 골랐고 이미 그 자리거나 그리로 가는 중이다
    // 같은 천체를 표면 시점으로 볼 때는 떠난 자리도 천체와 함께 돌려야 행성이 출렁이지 않는다(frame)
    if (!first && (moved || asked || turned)) fly = { t0: now, id: focus, frame: !moved && state.view === 'surface' ? toFrame : null, pos: camera.position.clone(), quat: camera.quaternion.clone(), gap: null, lift: 0, rel: new THREE.Quaternion() }
    const night = () => rig.position.dot(new THREE.Vector3(...it.pos)) > 0 // rig 가 화면 좌표일 때만
    if (moved || asked) {
      rig.position.copy((asked ?? frameBody)(it))
      focus = it.id
      if (moved) dropHi(), loadHi(it.id)
    } else if (turned) {
      const still = home && home.angleTo(rig.position) < 0.02
      rig.position.applyQuaternion(oldFrame)
      // 낮 쪽에 서서 손대지 않았는데 함께 도는 동안 밤 쪽으로 넘어갔으면 낮 쪽으로 돌아온다
      if (state.view === 'free' && still && night()) rig.position.copy(frameBody(it).setLength(rig.position.length()))
    } else if (resize) rig.position.setLength(resize(focus, rig.position.length()))
    if (moved || asked || turned) {
      const dark = night()
      rig.position.applyQuaternion(toFrame)
      home = dark ? null : rig.position.clone()
    }
    if (resize && fly) fly.pos.setLength(resize(fly.id, fly.pos.length()))
    view = state.view
    asked = anchor = null

    const probe = it.b.kind === 'probe'
    controls.minDistance = it.r * (probe ? 0.5 : 1.15) // 탐사선은 붐이 길어 본체가 작다
    controls.maxDistance = Math.max(reach(it), eventEye?.length() ?? 0)
    controls.rotateSpeed = probe ? 1 : Math.min(1, 0.7 * (rig.position.length() / it.r - 1)) // 표면에 가까울수록 천천히
    if (eventEye) rig.position.copy(eventEye)
    controls.update()
    const walls = others(it).map(o => ({ ...o, c: o.c.applyQuaternion(toFrame) })), eye = rig.position.clone()
    if (!dodge(rig.position, walls).equals(eye)) {
      const turn = new THREE.Quaternion().setFromUnitVectors(eye.normalize(), rig.position.clone().normalize())
      home?.applyQuaternion(turn) // 손댄 것으로 보이지 않게
      // 극 곁에서는 조금만 비켜서도 위쪽이 홱 돌아간다. 한 번에 도는 각을 roll 에 담아 두고 서서히 푼다.
      const { z, w } = gaze(rig.position).invert().multiply(turn.multiply(rig.quaternion)), spin = unwrap(2 * Math.atan2(z, w), 0)
      if (Math.abs(spin) > 0.05) roll += spin
      rig.quaternion.copy(gaze(rig.position))
    }
    roll = fly || !FLY_MS ? 0 : unwrap(roll, 0) * Math.exp((movedAt - now) / 300)
    movedAt = now
    camera.position.copy(rig.position)
    camera.quaternion.copy(rig.quaternion).multiply(tilt(roll))
    if (fly && now - fly.t0 >= FLY_MS) fly = null
    if (fly) {
      const s = smooth((now - fly.t0) / FLY_MS, 0, 1), left = fly.frame ?? toFrame, quat = fly.quat.clone().premultiply(left)
      const from = new THREE.Spherical().setFromVector3(fly.pos.clone().add(new THREE.Vector3(...minus(item[fly.id].pos, it.pos))).applyQuaternion(left))
      const to = new THREE.Spherical().setFromVector3(rig.position), start = fly.gap === null
      fly.gap = unwrap(from.theta - to.theta, fly.gap ?? 0)
      if (start) {
        fly.lift = clearLift(from, to, fly.gap, walls)
        fly.room = Object.fromEntries(walls.map(w => [w.id, Math.min(1, w.c.distanceTo(new THREE.Vector3().setFromSpherical(from)) / w.r / 1.02)])) // 행성에 바짝 붙은 탐사선에서 떠날 때 밀려나지 않게. 날아가는 중에 배율이 바뀌어도 맞게 비율로 둔다
      }
      const path = flightAt(from, to, fly.gap, fly.lift, s)
      dodge(camera.position.copy(path), walls.map(w => { const k = fly.room[w.id] ?? 1; return { c: w.c, r: w.r * k, low: w.low * k } }), true) // ?? 1: 날아가는 동안 생긴 천체
      // 시선은 앞의 절반 동안 새 초점으로 돌린다
      // 비켜선 만큼만 자세를 옮긴다. 비켜선 자리에서 새로 잡으면 극을 넘을 때 위쪽이 홱 돌아간다.
      const turn = new THREE.Quaternion().setFromUnitVectors(path.normalize(), camera.position.clone().normalize())
      const leave = fly.id === it.id ? carry(quat, new THREE.Vector3().setFromSpherical(from), path).premultiply(turn) : quat
      camera.quaternion.copy(turnTo(leave, gaze(path).premultiply(turn), Math.min(1, 2 * s), fly.rel))
    }
    if (directed?.aim) {
      const look = gaze(camera.position.clone().sub(directed.aim))
      camera.quaternion.slerp(look, fly ? smooth((now - fly.t0) / FLY_MS, .5, 1) : 1)
    }
    camera.position.applyQuaternion(frame)
    camera.quaternion.premultiply(frame)
  }

  // ---- 화면에 비친 자리: 점, 이름표, 고르기가 함께 쓴다. ----
  const v = new THREE.Vector3()
  // 화면의 (x, y) 를 지나는 시선이 천체에 닿는가. 가장자리에 걸린 큰 행성은 길쭉하게 비쳐서 화면의 원으로 재면 틀린다.
  function covers({ screen: { eye }, r }, x, y) {
    v.set(x - midX, midY - y, -height / 2 / TAN).normalize()
    const t = eye.dot(v)
    return t > 0 && eye.lengthSq() - t * t < r * r
  }
  function project() {
    const px = height / 2 / TAN
    for (const it of items) {
      const s = it.screen
      if (!it.here || gone(it)) { Object.assign(s, { depth: -1, r: 0, away: 0, own: 0 }); continue }
      const eye = s.eye = it.group.position.clone().applyMatrix4(camera.matrixWorldInverse), d = eye.length()
      s.depth = -eye.z
      s.x = midX + eye.x / s.depth * px
      s.y = midY - eye.y / s.depth * px
      // 탐사선은 붐이 바깥 절반이고, 반지름 안까지 다가간다
      s.r = it.b.kind === 'probe' ? it.r / 2 * px / d : it.r * px / Math.sqrt(Math.max(d * d - it.r * it.r, 1e-12))
      s.world = d / px // 화면 1px 의 길이
      // 궤도가 화면에서 몇 px 안 되는 위성과 행성 곁의 탐사선은 행성 점에 합친다
      const parent = item[it.near ?? it.b.parent]
      s.away = it.id === focus || !parent?.b.parent ? Infinity : Math.hypot(...minus(it.pos, parent.pos)) / d * px
      s.own = smooth(s.away, 14, 24) * it.fade
    }
    const front = item[focus].b.kind === 'probe' ? item[focus].screen : { r: 0 } // 가까이에서 보는 모형의 본체 위에 뒤쪽 이름표가 겹치지 않게
    for (const it of items) {
      const s = it.screen
      s.seen = s.depth > 0 && s.own > 0 && !solid.some(o => o !== it && o.screen.r > 3 && o.screen.eye.lengthSq() < s.eye.lengthSq() && covers(o, s.x, s.y))
        && (s === front || !(Math.hypot(s.x - front.x, s.y - front.y) < 0.6 * front.r))
    }
  }
  let escape, beacon
  const trailSeconds = 5, samples = 16, tail = trailSeconds * samples
  function drawEscape(opts) {
    if (escape) escape.visible = beacon.visible = false
    if (!directed?.target || directed.sink || !state.showOrbits) return
    const { s, end, point } = directed
    const n = Math.ceil((trailSeconds + (directed.event.lead ?? 1)) * samples)
    if (!escape) {
      escape = createLine(tail + 2, scene)
      beacon = new THREE.Sprite(glow.material.clone())
      beacon.material.color.set('#ffc680')
      scene.add(beacon)
    }
    const { position, color } = escape.geometry.attributes
    // 이미 지나온 길은 고정된다. 같은 막대 눈금을 다시 계산하지 않는다.
    const key = [directed.target, opts.distPower].join()
    if (escape.userData.key !== key) {
      escape.userData.key = key
      escape.userData.points = Array.from({ length: n + 1 }, (_, i) => point((i - n) / samples, opts))
    }
    const last = Math.max(tail, n + Math.floor(Math.min(s, 0) * samples)), at = point(s, opts)
    for (let i = 0; i <= tail; i++) {
      const p = escape.userData.points[last - tail + i]
      position.setXYZ(i, p.x, p.y, p.z)
      color.setXYZW(i, 1, .65, .23, (i / tail) ** 2)
    }
    position.setXYZ(tail + 1, at.x, at.y, at.z)
    color.setXYZW(tail + 1, 1, .65, .23, 1)
    position.needsUpdate = color.needsUpdate = escape.visible = true
    escape.material.opacity = 1 - smooth(s, 0, end)
    const body = item[directed.target]
    beacon.visible = body.here && s < 0
    if (!beacon.visible) return
    beacon.position.copy(at)
    beacon.scale.setScalar(32 * body.screen.world)
    beacon.material.opacity = body.fade * (1 - smooth(body.screen.r, 2, 9))
  }
  function drawMarks(largest) {
    const close = smooth(largest, 0.07, 0.22)
    const entering = enteringSaturn(focus, drawnMs)
    items.forEach((it, i) => {
      // 점이 제 천체의 밤 쪽에 가려 구멍이 나지 않게 반지름만큼 카메라 쪽으로 당긴다
      v.copy(camera.position).sub(it.group.position)
      v.setLength(Math.min(it.r * 2, v.length() / 2)).add(it.group.position).toArray(dotPos.array, 3 * i)
      // 모형을 아직 못 받은 탐사선은 가까이에서도 점이다
      dotColor.array[4 * i + 3] = it.screen.own * (it.spin.children.length ? 1 - smooth(it.screen.r, 1.5, 2.5) : 1) * (1 - (it.tail?.act ?? 0)) // 빛나는 코마 위에는 찍지 않는다
      it.spin.visible = (it.id !== 'sun' || it.fade > 0) && it.screen.r > 0.5 // 태양은 생기기 전에도 자리가 있다
      const related = (!directed && !entering) || it.id === focus || it.id === directed?.target ||
        focus !== 'sun' && it.b.parent === focus && (focus !== 'earth' || it.id === 'theia' || stages.past?.covers)
      it.quiet = !related
      if (it.line) {
        it.line.visible = state.showOrbits && it.screen.own > 0 && !it.leaving
        // 가까이에서는 제 궤도를 감추고 다른 선도 옅게 해 표면의 결을 가리지 않는다
        const own = smooth(it.screen.r / Math.min(width, height), 0.07, 0.22)
        it.line.material.opacity = (related ? 1 : .06) * it.screen.own * (1 - Math.max(own, 0.65 * close))
      }
    })
    dotPos.needsUpdate = dotColor.needsUpdate = true
    // 멀리서는 화면 크기를 지키고, 태양이 크게 보이면 src/sun.js 의 코로나에 자리를 내준다
    glow.scale.setScalar(Math.max(10 * item.sun.r, 72 * item.sun.screen.world))
    glow.material.opacity = (1 - smooth(item.sun.screen.r, 5, 80)) * item.sun.fade

    if (directed?.event.t < 0) {
      const newborn = smooth(directed.s, .1, 2.8) * (1 - smooth(directed.s, 4, 11))
      glow.scale.multiplyScalar(1 + 1.35 * newborn)
      glow.material.opacity *= 1 + 1.8 * newborn
    }
    const placed = []
    const rank = it => it.id === focus ? 0 : it.b.kind === 'probe' ? 3 : it.b.kind ? 2 : 1 // 행성과 위성의 이름표가 왜소행성과 탐사선에 밀리지 않게
    for (const it of [...items].sort((a, b) => rank(a) - rank(b) || b.screen.r - a.screen.r)) {
      const s = it.screen, w = it.labelWidth, x = s.x - w / 2, gap = Math.max(s.r, 3) + 4
      const big = it.b.kind === 'probe' && it.spin.children.length ? 0.1 * Math.min(width, height) : 0.3 * height // 모형이 크게 보이는 탐사선의 이름표는 접시나 옆의 점에 겹친다
      const y = !it.quiet && state.showLabels && s.seen && s.away > 50 && s.r < big && x >= 0 && x + w <= width
        ? [s.y + gap, s.y - gap - 16].find(y => y >= 0 && y + 16 <= height
          && !solid.some(({ screen: o }) => o !== s && o.seen && o.r > 3
            && (o.x - clamp(o.x, x, x + w)) ** 2 + (o.y - clamp(o.y, y, y + 16)) ** 2 < (o.r + 2) ** 2)
          && !placed.some(p => x < p.x + p.w + 4 && p.x < x + w + 4 && y < p.y + 16 && p.y < y + 16)
          && !state.covered.some(r => x < r.right && r.left < x + w && y < r.bottom && r.top < y + 16)) : undefined
      it.box = y === undefined ? null : { x, y, w }
      if (it.box) {
        placed.push(it.box)
        it.label.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
      }
      it.label.style.visibility = it.box ? 'visible' : 'hidden'
    }
  }

  // x, y: 캔버스 왼쪽 위에서 잰 CSS px. 없으면 null.
  function pick(x, y) {
    const inBox = items.find(({ box: b }) => b && x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y && y <= b.y + 16)
    if (inBox) return inBox.id
    const seen = items.filter(i => i.screen.seen), away = i => Math.hypot(i.screen.x - x, i.screen.y - y)
    const nearest = (list, key) => list.reduce((a, i) => a && key(a) <= key(i) ? a : i, null)
    const hit = nearest(seen.filter(i => i.screen.r < TAP_PX && away(i) < TAP_PX), away)
      ?? nearest(seen.filter(i => i.b.kind === 'probe' ? away(i) < i.screen.r : covers(i, x, y)), i => i.screen.depth)
    return hit?.id ?? null
  }
  const on = (type, fn) => canvas.addEventListener(type, fn)
  let down = null
  // 휠에 맞춘 배율을 두 손가락 확대에 쓰면 손가락 간격의 2.5제곱으로 움직인다
  const matchZoom = e => { controls.zoomSpeed = e.pointerType === 'touch' ? 1 : WHEEL_ZOOM }
  on('pointerdown', e => { matchZoom(e); down = e.isPrimary && e.button === 0 ? [e.offsetX, e.offsetY] : null })
  on('pointerup', e => {
    const id = down && Math.hypot(e.offsetX - down[0], e.offsetY - down[1]) < 5 && pick(e.offsetX, e.offsetY)
    down = null
    if (!id) return
    if (state.view !== 'roam' && id === state.focusId && rig.position.length() <= 20 * item[id].r) return // 가까이서 보던 천체를 눌러도 구도를 지킨다
    onPick(id)
  })
  on('pointermove', e => { matchZoom(e); if (!e.buttons) canvas.style.cursor = pick(e.offsetX, e.offsetY) ? 'pointer' : '' })

  addKeys(canvas, controls)

  // ---- 텍스처 받기 ----
  const failed = e => console.error('텍스처를 읽지 못했습니다:', e)
  const manifest = fetch(import.meta.env.BASE_URL + 'textures/manifest.json').then(r => r.json()).catch(failed)
  const hi = []
  let hiTurn = 0
  const get = async s => {
    const t = await load(s).catch(failed)
    if (!t) return false
    s.base.dispose()
    s.apply(s.base = t)
    return true
  }
  // 하늘과 초점 천체부터 받는다. 한꺼번에 받으면 아직 점으로만 보이는 천체의 지도 약 10MB 와 회선을 나눠 써서 첫 화면이 늦는다.
  const isFirst = s => !s.id || s.id === state.focusId, rest = slots.filter(s => !isFirst(s))
  const first = Promise.all(slots.filter(isFirst).map(get))
  const begin = Promise.race([first.then(early), new Promise(r => setTimeout(r, 10000))]) // 요청 하나가 오류도 없이 멈춰도 나머지 지도는 받는다
  async function loadRelief(id) {
    const r = await fetch(`${import.meta.env.BASE_URL}textures/${id}_relief.bin`)
    if (!r.ok) throw new Error(`${r.url} (${r.status})`)
    const a = bodies.get(id).mesh.geometry.attributes.relief
    a.array.set(new Int16Array(await r.arrayBuffer()))
    a.needsUpdate = true
    return true
  }
  const terrain = RELIEF.map(id => loadRelief(id).catch(failed))
  const ready = Promise.all([first, begin.then(() => Promise.all(rest.map(get))), ...terrain]).then(all => all.flat()).then(all => { renderer.compile(scene, camera); return all.every(Boolean) }) // 모두 받았으면 true
  async function loadHi(id) { // null 은 배경
    // shortcut: 휴대기기는 기본판만 쓴다(지구 고해상도는 약 500MB), 압축 텍스처(KTX2)를 만들면 없앤다
    if (coarse) return
    const mine = hiTurn, stale = () => id && mine !== hiTurn
    await ready
    const sizes = await manifest
    // 지나가는 천체의 지도까지 받지 않게 카메라가 도착한 뒤에 한 장씩 받는다
    if (id) await new Promise(r => setTimeout(r, FLY_MS + 100))
    for (const s of slots) {
      if (s.id !== id || !sizes?.[s.name]?.hi || sizes[s.name].hi[0] > renderer.capabilities.maxTextureSize) continue
      if (stale()) return
      const t = await load(s, '_hi', stale).catch(failed)
      if (!t) continue
      if (stale()) return t.dispose()
      s.apply(t)
      if (id) hi.push({ s, t }); else s.base.dispose() // 배경은 기본판으로 돌아가지 않는다
    }
  }
  function dropHi() {
    hiTurn++
    for (const { s, t } of hi.splice(0)) s.apply(s.base), t.dispose()
  }
  loadHi(null)

  // ---- 탐사선 모형: 초점을 둘 때 받는다. 붙였으면 true(탐사선이 아니면 받을 것이 없어 true), 못 받았으면 false. 거절하지 않는다. ----
  const craft = createCraft({ renderer, scene, camera, baseUrl: import.meta.env.BASE_URL + 'probes/' })
  function loadModel(id) {
    const it = item[id]
    if (it.b.kind !== 'probe') return Promise.resolve(true)
    return it.model ??= craft(it.b.model).then(m => {
      it.spin.add(m)
      if (id === 'cassini') it.entry = cassiniParts(m)
      return true
    },
      e => { console.error('탐사선 모형을 읽지 못했습니다:', e); it.model = null; return false })
  }

  // ---- 위성과 모행성의 그림자. 화면의 자리는 배율 때문에 해와의 줄이 어긋나므로 실제 자리로 구한다. 옛 시대에는 그리지 않는다. ----
  function drawShade(it, ms) {
    if (it.shaded === ms) return
    it.shaded = ms
    const { uShSun, uShBy, uShFlat } = it.shade, R = it.b.radiusKm[0], turn = it.spin.quaternion.clone().invert()
    const put = (out, km, r) => { const p = v.set(...toScene(km)).multiplyScalar(UNIT_KM / R).applyQuaternion(turn); out.set(p.x, p.y, p.z, r / R) }
    if (eraOf(ms)) return uShBy.value[0].setW(0)
    put(uShSun.value, positionKm(it.id, ms).map(x => -x), BODY.sun.radiusKm[0])
    blockers(it.id).forEach((id, k) => put(uShBy.value[k], shadeKm(it.id, id, ms), BODY[id].radiusKm[0] + (id === 'earth' ? AIR_KM : 0)))
    const { parent } = it.b, [eq, pole] = BODY[parent].radiusKm
    if (parent !== 'sun') v.copy(UP).applyQuaternion(item[parent].spin.quaternion).applyQuaternion(turn), uShFlat.value.set(v.x, v.y, v.z, eq / pole - 1)
  }

  // ---- 옛 시대(src/past/): 처음 들어갈 때 구름과 원반을 만들고, 천체의 겉모습을 그때의 것으로 덮는다. 1900년 뒤에는 모두 원래대로다. ----
  const GIANTS = ['jupiter', 'saturn', 'lost', 'uranus', 'neptune'], sunColor = new THREE.Color(BODY.sun.color), white = new THREE.Color('#fff')
  const sunDot = items.indexOf(item.sun), stages = {} // stages: 옛 시대의 구름과 원반, 먼 미래의 바람과 성운. 처음 들어갈 때 만든다
  let light = null // 먼 미래에 행성을 비추는 빛. 그 밖에는 null
  function dress(era, t) { // 1900~2100년이면 둘 다 null
    const past = era?.id === 'past', far = era?.id === 'ahead'
    for (const it of items) it.fade = era ? era.fadeAt(it.id, t) : 1, it.look?.(past ? faceAt(it.id, t) : far && it.b.kind !== 'gone' ? faceAhead(it.id, t) : null), it.leaving = far && era.leaving(it.id, t)
    if (past) item.lost.leaving = t > LEAVE
    const x = far ? extrasAhead(t) : extrasAt(t), tint = far ? sunFace(t).tint : sunAtT(t).tint
    light = far ? lightAt(t) : null
    sunLight.color.copy(light?.tint ?? white)
    stars.material.color.setScalar(far ? starsAt(t) : 1)
    if (light) sunColor.clone().multiply(tint).toArray(dotColor.array, 4 * sunDot); else sunColor.toArray(dotColor.array, 4 * sunDot)
    cover = x.clouds
    air.value = x.air
    rings.value = x.rings
    ringUniforms.formation.value = past ? x.rings : 1
    earthMaterial.emissiveIntensity = x.lights
    glow.material.color.copy(sunColor).multiply(tint)
  }
  function drawStage(era, t, ms, opts, ratio) {
    for (const k in stages) if (k !== era?.id) stages[k].hide()
    if (!era) return
    const common = { sun: item.sun.group.position, distPower: opts.distPower, px: ratio, view: height * ratio / 2 / TAN }
    if (era.id === 'ahead') return (stages.ahead ??= createStageAhead(scene)).update(t, common)
    const mass = id => item[id].here ? massAt(id, t) * BODY[id].mass / BODY.earth.mass : 0
    const km = BODY.earth.radiusKm[0], unit = item.earth.r / sizeAt('earth', t), times = unit * UNIT_KM / km
    // 달이 놓일 자리(생기기 전에도 구한다)와, 원반의 거리도 달과 같이 줄어들게 하는 지수
    const o = orbitOf('moon', ms), at = toKm(place(o, o.mean)), real = Math.hypot(...at) / km, moonAt = toScene(scaleRelative('moon', at, opts, ms)).map(x => x / unit), shown = Math.hypot(...moonAt)
    const pull = times > 1.001 ? Math.log((shown - real / times) / (1 - 1 / times)) / Math.log(real) : 1
    const stage = stages.past ??= createStage(scene, earth.group, { renderer, spinAt: ms => new THREE.Quaternion(...orientation('earth', ms)) })
    stage.update(t, { ...common, giants: GIANTS.map(id => [orbitOf(id, ms).a / AU_KM, mass(id)]), unit, times, moon: { at: moonAt, real }, pull })
  }

  new ResizeObserver(() => changed.add('resize')).observe(canvas)
  let radii, edge, drawnMs = null
  const inverse = new THREE.Quaternion()
  function update(ms) {
    const resized = changed.has('resize') || !width
    if (resized) width = canvas.clientWidth || 1, height = canvas.clientHeight || 1
    const era = eraOf(ms), t = era ? era.t(ms) : null, aged = ms !== drawnMs && !!(era || drawnMs !== null && eraOf(drawnMs)) // aged: 천체의 크기가 시각에 따라 바뀌었다
    const most = era && stages[era.id]?.gassy ? Math.max(1, Math.sqrt(2.5e6 / (width * height))) : 2 // 구름과 원반은 화소 수만큼 느려진다
    const ratio = Math.min(devicePixelRatio, most, maxDraw / Math.max(width, height)) // 한도를 넘으면 화면 일부만 그려진다
    if (resized || renderer.getPixelRatio() !== ratio) { // 다른 모니터로 옮기면 크기는 그대로고 배율만 바뀐다
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
    }
    const opts = { sizeScale: state.sizeScale, distPower: state.distPower }
    const rescaled = changed.has('sizeScale') || changed.has('distPower')
    changed.clear()

    const old = radii && { radii, system: systemR }
    if (rescaled || aged) radii = scaledRadii(opts, ms), edge = scaleRelative('eris', [era ? FAR_KM[era.id] : EDGE_KM, 0, 0], opts)[0] / UNIT_KM
    for (const it of items) {
      const p = scaledPositionKm(it.id, ms, opts)
      it.here = !!p
      if (p) it.pos = toScene(p)
      if (it.b.kind === 'probe') it.near = era ? null : probeState(it.id, ms)?.near?.id ?? null
      it.r = radii[it.id] / UNIT_KM
      if (rescaled) it.path = null
    }
    for (const it of comets) it.tail.update(ms, opts, it.here)
    systemR = era ? scaleRelative('neptune', [era.stageAU(t) * AU_KM, 0, 0], opts)[0] / UNIT_KM : Math.hypot(...item.neptune.pos)
    if (aged || drawnMs === null) dress(era, t)
    drawnMs = ms
    const flowing = state.focusId === 'earth' && !era && state.ocean
    alone = flowing && state.view === 'surface' ? item.earth : null
    stars.visible = !alone
    cloudCover.value = clouds.material.opacity = cover * (flowing ? 0.12 : 1)
    const origin = item[state.focusId].pos
    for (const it of items) {
      it.group.visible = it.here && !gone(it)
      if (!it.here) continue
      it.group.position.set(...minus(it.pos, origin))
      it.spin.quaternion.set(...orientation(it.id, ms))
      it.spin.scale.setScalar(it.r)
      it.sun?.value.set(...it.pos).negate().normalize().applyQuaternion(inverse.copy(it.spin.quaternion).invert())
    }
    // 배율을 바꿔도 보던 천체의 화면 크기를 지킨다. 태양은 멀리서 보면 태양계 전체의 크기를 지킨다.
    // 옛 시대에 자라는 천체는 자란 만큼 카메라도 물러나되, 자라는 것이 보이게 조금 덜 물러난다.
    if (directed && (era !== directed.era || state.focusId !== directed.event.focus || state.view !== 'free' || !directed.update(t))) release()
    eventEye = directed?.eye(item[state.focusId], opts, narrow(), systemR)
    moveCamera((rescaled || aged && state.view !== 'roam') && old && ((id, far) => id === 'sun'
      ? keepSunView(far, { r: old.radii.sun / UNIT_KM, system: old.system }, { r: item.sun.r, system: systemR })
      : item[id].tail && far > 100 * old.radii[id] / UNIT_KM ? far // 혜성의 꼬리는 크기 배율과 상관없다
      : far * (radii[id] / old.radii[id]) ** (rescaled ? 1 : 0.7)))
    drawStage(era, t, ms, opts, ratio)

    project()
    const largest = Math.max(...solid.map(it => it.screen.r)) / Math.min(width, height)
    const surface = state.view === 'surface'
    even.value = surface ? 1 : 0
    sunLight.position.copy(item.sun.group.position)
    sunLight.intensity = surface ? 0 : Math.PI * (light?.dim ?? 1)
    // 전체 보기에서 밤 쪽을 보이는 작은 행성도 알아보게 한다. 가까이 가면 원래 명암으로 돌아온다.
    const wide = 1 - smooth(largest, 0.025, 0.09)
    ambient.intensity = Math.PI * (surface ? 0.6 : item[focus].b.kind === 'probe' ? 0.04 : 0.012 + 0.12 * wide * (light?.dim ?? 1))
    headLight.intensity = surface ? 0.45 * Math.PI : 0
    headLight.position.copy(camera.position)
    stars.position.copy(camera.position)
    stars.scale.setScalar(camera.far / 2)

    drawMarks(largest)
    drawEscape(opts)
    dust(era, t, ms, ratio, height * ratio / 2 / TAN)
    if (item.saturn.here && saturn.spin.visible) ring.update(camera, ms / 1000, height * ratio, state.playing ? Math.abs(state.rate) : 0)
    for (const it of comets) if (it.here) it.tail.face(it.screen.world * height / 2 / TAN, it.screen.world)
    for (const it of items) if (it.shade && it.spin.visible) drawShade(it, ms)
    for (const it of items) if (it.line?.visible) drawOrbit(it, ms, opts)
    drawTrail(item[focus], ms, opts)
    const pace = state.playing ? state.rate : 0, view = { width, height, ratio, far: camera.position.length() / item.earth.r, half: TAN }
    oceanStill = [currents.update(ms, pace, flowing === 'currents', view), tides.update(ms, pace, flowing === 'tides', view)].join('') // 켜지 않은 쪽은 늘 빈 글이다
    if (stages.past?.covers) earth.spin.visible = item.theia.spin.visible = false // 입자가 대신한다
    if (era?.id === 'past') stages.past.prepare(camera)
    renderer.render(scene, camera)
  }

  // 천체로 간다. dir(화면 좌표의 방향)과 radii(중심까지의 거리, 반지름의 배수)를 주면 그쪽에서 본다. onBody: dir 가 천체 고정 좌표다. 돌려주는 것은 loadModel 의 결과다.
  function lookAt(id, dir, radii, onBody) {
    release()
    asked = dir ? it => dir.clone().setLength(it.r * radii / narrow()).applyQuaternion(onBody ? it.spin.quaternion : IDENTITY) : frameBody
    state.set({ focusId: id, view: state.view === 'roam' ? 'free' : state.view })
    return loadModel(id)
  }
  // 지금 구도 [경도, 위도, 거리]. 앞의 둘은 도이고 자유 시점은 황도, 표면 시점은 천체 고정 좌표다. latLonToVec 과 lookAt 으로 되돌린다. 날아가는 중이면 도착할 자리다.
  function shot() {
    const { x, y, z } = rig.position, r = rig.position.length()
    return [Math.atan2(-z, x) * 180 / Math.PI, Math.asin(y / r) * 180 / Math.PI, r * narrow() / item[focus].r]
  }
  // 태양계 전체가 보이는 자리로 간다.
  function overview() {
    release()
    asked = frameSystem
    state.set({ focusId: 'sun', view: 'free' }) // 표면 시점이면 태양계가 태양의 자전을 따라 돈다
  }
  return { direct, get event() { return directed?.event }, get eventSpeed() { return directed?.speed ?? 1 },
    get oceanStill() { return oceanStill }, currents, tides, cloudFlow, renderer, scene, camera, controls, bodies, update, pick, lookAt, shot, overview, loadModel, ready, get impact() { return stages.past?.impact }, get impactReady() { return stages.past?.ready }, get flying() { return !!fly }, get moving() { return pilot.moving }, get anchor() { return anchor } }
}

function radialTexture(stops) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), n = c.width = c.height = 128
  const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
  for (const [at, a] of stops) grad.addColorStop(at, `rgba(255,255,255,${a})`)
  g.fillStyle = grad
  g.fillRect(0, 0, n, n)
  const t = new THREE.CanvasTexture(c)
  t.flipY = false // 위아래가 같은 그림이다. 켜 두면 그 설정이 남아, three.js 가 텍스처 한도에 맞춰 줄이는 다른 지도가 뒤집힌다.
  return t
}
