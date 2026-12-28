import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AstroTime, HelioVector, KM_PER_AU, RotateVector, Rotation_EQJ_ECL } from 'astronomy-engine'
import { BODIES, BODY, MAX_MS, MIN_MS } from '../src/bodies.js'
import { info, orbitPathKm, orientation, positionKm, relativeKm, subsolarLonLat, sunL0 } from '../src/ephemeris.js'

const D2R = Math.PI / 180, DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a)
const angle = (a, b) => Math.atan2(len([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]), dot(a, b)) / D2R
const wrap = d => ((d + 540) % 360 + 360) % 360 - 180
const max = a => a.reduce((x, y) => Math.max(x, y), -Infinity)
const ttToMs = tt => J2000 + AstroTime.FromTerrestrialTime(tt).ut * DAY
// 모듈의 회전 행렬을 쓰지 않고 J2000 황도 경사각(84381.448″)으로 직접 돌린다
const EPS = 84381.448 / 3600 * D2R
const eqToEcl = ([x, y, z]) => [x, y * Math.cos(EPS) + z * Math.sin(EPS), z * Math.cos(EPS) - y * Math.sin(EPS)]
const eclToScene = ([x, y, z]) => [x, z, -y]
const rotate = ([x, y, z, w], v) => { // q v q⁻¹
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]
  return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]
}
// 황도 J2000 벡터가 천체의 어느 [동경, 위도] 위에 있는지를 쿼터니언만으로 구한다. spin 좌표: +y 북극, −z 동경 90°
const lonLat = (id, ms, v) => {
  const [x, y, z, w] = orientation(id, ms), s = rotate([-x, -y, -z, w], eclToScene(v))
  return [Math.atan2(-s[2], s[0]) / D2R, Math.asin(s[1] / len(s)) / D2R]
}
const neg = v => v.map(x => -x)
const dates = n => Array.from({ length: n }, (_, i) => MIN_MS + (MAX_MS - MIN_MS) * (i + 0.37) / n)

test('JPL Horizons 위치: 각도 0.5′, 거리 0.01% 이내', t => {
  const worst = { arcmin: 0, distPct: 0 }
  let rows = 0
  for (const id of ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon']) {
    const file = id === 'moon' ? 'moon_geocentric' : id
    const text = readFileSync(new URL(`../reference/horizons/${file}.txt`, import.meta.url), 'utf8')
    for (const line of text.split('$$SOE')[1].split('$$EOE')[0].trim().split('\n')) {
      const c = line.split(','), ref = eqToEcl(c.slice(2, 5).map(Number)).map(x => x * 149597870.7)
      const got = relativeKm(id, ttToMs(Number(c[0]) - 2451545)), a = angle(got, ref) * 60, d = Math.abs(len(got) / len(ref) - 1) * 100
      assert.ok(a < 0.5 && d < 0.01, `${id} ${c[1]}: ${a}′ ${d}%`)
      worst.arcmin = Math.max(worst.arcmin, a); worst.distPct = Math.max(worst.distPct, d); rows++
    }
  }
  assert.equal(rows, 54)
  t.diagnostic(`54개 비교, 최대 ${worst.arcmin.toFixed(3)}′, ${worst.distPct.toFixed(5)}%`)
})

// pck00011.tpc 의 \begindata 구역을 읽어 자전 요소를 공식대로 계산한다(제품 코드와 따로 구현).
const PCK = {}
for (const block of readFileSync(new URL('../reference/jpl/pck00011.tpc', import.meta.url), 'utf8').split(/^\s*\\begindata\s*$/m).slice(1)) {
  for (const [, key, list, one] of block.split('\\begintext')[0].matchAll(/(\w+)\s*=\s*(?:\(([^)]*)\)|(\S+))/g)) {
    PCK[key] = (list ?? one).trim().split(/[\s,]+/).map(x => Number(x.replace('D', 'E')))
  }
}
const NAIF = { sun: 10, mercury: 199, venus: 299, moon: 301, mars: 499, jupiter: 599, io: 501, europa: 502, ganymede: 503, callisto: 504, saturn: 699, uranus: 799, neptune: 899, ceres: 2000001, pluto: 999, charon: 901 }
function pckAxes(id, ms) {
  const n = NAIF[id], tt = new AstroTime((ms - J2000) / DAY).tt, T = tt / 36525, sys = Math.floor(n / 100)
  const deg = (PCK[`BODY${sys}_MAX_PHASE_DEGREE`]?.[0] ?? 1) + 1, angles = PCK[`BODY${sys}_NUT_PREC_ANGLES`]
  const sum = (key, trig, x) => {
    const poly = PCK[`BODY${n}_${key === 'PM' ? 'PM' : `POLE_${key}`}`]
    return poly.reduce((s, c, i) => s + c * x ** i, 0) + (PCK[`BODY${n}_NUT_PREC_${key}`] ?? []).reduce((s, c, i) =>
      s + (c && c * trig(angles.slice(i * deg, i * deg + deg).reduce((a, k, j) => a + k * T ** j, 0) * D2R)), 0)
  }
  const ra = sum('RA', Math.sin, T) * D2R, dec = sum('DEC', Math.cos, T) * D2R, w = sum('PM', Math.sin, tt) * D2R
  // 본초자오선은 적도의 승교점(적경 ra+90°)에서 동쪽으로 w
  const N = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]
  const point = a => [-Math.sin(ra) * Math.cos(a) - Math.cos(ra) * Math.sin(dec) * Math.sin(a), Math.cos(ra) * Math.cos(a) - Math.sin(ra) * Math.sin(dec) * Math.sin(a), Math.cos(dec) * Math.sin(a)]
  return [point(w), N, point(w + Math.PI / 2)].map(v => eclToScene(eqToEcl(v)))
}

test('자전: 본초자오선, 북극, 동경 90° 가 pck00011.tpc 와 같다 (지구와 논문값을 쓴 셋을 뺀 16개 천체)', t => {
  const worst = {}
  for (const id in NAIF) for (const ms of dates(20)) {
    const q = orientation(id, ms), [prime, north, east] = pckAxes(id, ms)
    const e = Math.max(angle(rotate(q, [1, 0, 0]), prime), angle(rotate(q, [0, 1, 0]), north), angle(rotate(q, [0, 0, -1]), east))
    worst[id] = Math.max(worst[id] ?? 0, e)
  }
  t.diagnostic('최대 오차(도): ' + Object.entries(worst).map(([k, v]) => `${k} ${v.toExponential(1)}`).join(', '))
  for (const id in worst) assert.ok(worst[id] < 1e-3, `${id} ${worst[id]}`)
})

test('자전: 화성·목성·토성 북극의 적경·적위(J2000)', () => {
  // pck00011.tpc 의 T=0 값. 화성은 큰 세차항(0.419057 sin 79.398797°, 1.591274 cos 166.325722°)을 더한 값
  for (const [id, ra, dec] of [['mars', 317.6811, 52.8864], ['jupiter', 268.0572, 64.4958], ['saturn', 40.589, 83.537]]) {
    const ref = eqToEcl([Math.cos(dec * D2R) * Math.cos(ra * D2R), Math.cos(dec * D2R) * Math.sin(ra * D2R), Math.sin(dec * D2R)])
    assert.ok(angle(rotate(orientation(id, J2000), [0, 1, 0]), eclToScene(ref)) < 0.002, id)
  }
})

test('왜소행성: Horizons 와 0.1′ 이내', t => {
  for (const id of ['ceres', 'haumea', 'makemake', 'eris']) {
    const rows = readFileSync(new URL(`../reference/horizons/${id}.txt`, import.meta.url), 'utf8').split('$$SOE')[1].split('$$EOE')[0].trim().split('\n')
    const worst = max(rows.map(line => {
      const c = line.split(','), ref = eqToEcl(c.slice(2, 5).map(Number)).map(x => x * 149597870.7), got = positionKm(id, ttToMs(Number(c[0]) - 2451545))
      return len(got.map((x, i) => x - ref[i])) / len(ref) / D2R * 60 // 거리 오차까지 든 값
    }))
    t.diagnostic(`${id}: ${rows.length}개, 최대 ${worst.toFixed(3)}′`)
    assert.ok(rows.length >= 6 && worst < 0.1, id)
  }
})

test('하우메아, 마케마케, 에리스: 북극과 자전 주기가 reference/README.md 15번과 같다', () => {
  for (const [id, ra, dec, hours] of [['haumea', 285.1, -10.6, 3.915341], ['makemake', 276.5, -9.2, 22.8266], ['eris', 36.17, 44.51, 378.862]]) {
    const ref = eqToEcl([Math.cos(dec * D2R) * Math.cos(ra * D2R), Math.cos(dec * D2R) * Math.sin(ra * D2R), Math.sin(dec * D2R)])
    for (const ms of dates(5)) {
      const point = dt => rotate(orientation(id, ms + dt * hours * 36e5), [1, 0, 0])
      assert.ok(angle(rotate(orientation(id, ms), [0, 1, 0]), eclToScene(ref)) < 1e-3, id)
      assert.ok(angle(point(0), point(1)) < 0.01 && Math.abs(angle(point(0), point(0.25)) - 90) < 0.01, `${id} ${angle(point(0), point(1))}`)
      // 북극에서 보아 시계 반대 방향
      assert.ok(dot(rotate(orientation(id, ms), [0, 0, -1]), point(0.25)) > 0.99, id)
    }
  }
})

test('명왕성과 카론: 늘 같은 면을 마주 보고, 질량 중심이 HelioVector 의 명왕성이다', () => {
  for (const ms of dates(40)) {
    const toCharon = relativeKm('charon', ms), pluto = positionKm('pluto', ms)
    for (const [id, v] of [['pluto', toCharon], ['charon', neg(toCharon)]]) {
      const [lon, lat] = lonLat(id, ms, v)
      assert.ok(Math.abs(lon) < 1e-3 && Math.abs(lat) < 1e-3, `${id} ${lon} ${lat}`)
    }
    assert.ok(Math.abs(len(toCharon) - 19596) < 1e-6)
    const v = RotateVector(Rotation_EQJ_ECL(), HelioVector('Pluto', new AstroTime((ms - J2000) / DAY))), center = [v.x, v.y, v.z].map(x => x * KM_PER_AU)
    const f = BODY.charon.mass / (BODY.charon.mass + BODY.pluto.mass)
    assert.ok(len(center.map((x, i) => x - pluto[i] - f * toCharon[i])) < 0.01)
  }
})

test('쿼터니언: 단위 길이, 지구와 화성은 동쪽으로 금성과 천왕성은 서쪽으로 돈다', () => {
  for (const { id } of BODIES) for (const ms of dates(40)) assert.ok(Math.abs(Math.hypot(...orientation(id, ms)) - 1) < 1e-12, id)
  for (const [id, sign] of [['earth', -1], ['mars', -1], ['venus', 1], ['uranus', 1]]) { // 태양 직하점의 이동 방향
    assert.equal(Math.sign(wrap(subsolarLonLat(id, J2000 + 36e5)[0] - subsolarLonLat(id, J2000)[0])), sign, id)
  }
  assert.ok(Math.abs(wrap(subsolarLonLat('earth', J2000 + 36e5)[0] - subsolarLonLat('earth', J2000)[0]) + 15) < 0.02)
})

test('지구: 12시 UTC 의 태양 직하점은 경도 0° 근처이고 균시차와 맞는다', t => {
  const lons = []
  for (const y of [1900, 1925, 1950, 1975, 2000, 2010, 2020, 2026, 2040, 2060, 2080, 2099]) {
    const ms = Date.UTC(y, y % 12, 1 + y % 28, 12), [lon] = subsolarLonLat('earth', ms)
    assert.ok(Math.abs(lon) < 4.2, `${y}: ${lon}`)
    assert.ok(Math.abs(wrap(lon - lonLat('earth', ms, neg(positionKm('earth', ms)))[0])) < 1e-9)
    lons.push(Math.abs(lon))
  }
  // 균시차: 11월 3일 +16.4분, 2월 11일 −14.2분 → 직하점 경도 −4.11°, +3.56°
  for (const [y, m, d, lon] of [[1900, 10, 3, -4.1], [1950, 1, 11, 3.6], [2026, 10, 3, -4.1], [2026, 1, 11, 3.55], [2099, 1, 11, 3.55]]) {
    assert.ok(Math.abs(subsolarLonLat('earth', Date.UTC(y, m, d, 12))[0] - lon) < 0.1, `${y}-${m + 1}-${d}`)
  }
  t.diagnostic(`12개 날짜의 최대 |경도| ${max(lons).toFixed(2)}°`)
})

test('지구: 지점의 태양 직하 위도 ±23.4°, 분점 0°', () => {
  for (const [ms, lat] of [[Date.UTC(1900, 5, 21, 22), 23.45], [Date.UTC(2026, 5, 21, 8), 23.44], [Date.UTC(2026, 11, 21, 21), -23.44], [Date.UTC(2099, 11, 21, 12), -23.43], [Date.UTC(2026, 2, 20, 14, 46), 0]]) {
    assert.ok(Math.abs(subsolarLonLat('earth', ms)[1] - lat) < 0.02, `${new Date(ms).toISOString()} ${subsolarLonLat('earth', ms)}`)
  }
})

test('달: 지구 직하점이 칭동 범위 안에 있다', t => {
  const got = dates(40).map(ms => lonLat('moon', ms, neg(relativeKm('moon', ms))))
  const L = max(got.map(g => Math.abs(g[0]))), B = max(got.map(g => Math.abs(g[1])))
  t.diagnostic(`최대 |경도| ${L.toFixed(2)}°, |위도| ${B.toFixed(2)}°`)
  assert.ok(L < 8.5 && B < 7.5)
})

test('목성 위성: 목성 직하점이 경도 0° 근처', t => {
  // 지도의 본초자오선은 크레이터로 정해져서 평균 목성 직하점과 조금 어긋난다. 어긋남의 기댓값은 다른 궤도 이론
  // (Lieske 평균 경도, B1950 → J2000 +0.698°)과 pck00011.tpc 의 W 로 따로 계산한 값이다. 흔들림은 이심률의 약 2배.
  for (const [id, mean, swing] of [['io', -0.44, 0.7], ['europa', -1.50, 1.4], ['ganymede', -2.34, 0.6], ['callisto', 0.82, 1.2]]) {
    const got = dates(400).map(ms => lonLat(id, ms, neg(relativeKm(id, ms)))), lon = got.map(g => g[0]), avg = lon.reduce((a, b) => a + b) / lon.length
    const far = max(lon.map(l => Math.abs(l))), B = max(got.map(g => Math.abs(g[1])))
    t.diagnostic(`${id}: 평균 ${avg.toFixed(2)}°, 최대 |경도| ${far.toFixed(2)}°, |위도| ${B.toFixed(2)}°`)
    assert.ok(Math.abs(avg - mean) < 0.1 && max(lon.map(l => Math.abs(l - mean))) < swing && B < 0.5, id)
  }
})

test('태양: Meeus 예제 29.a (1992-10-13 0h TD, L0 238.63, B0 +5.99)', t => {
  const ms = ttToMs((Date.UTC(1992, 9, 13) - J2000) / DAY), L0 = sunL0(ms), [lon, B0] = lonLat('sun', ms, positionKm('earth', ms))
  t.diagnostic(`L0 ${L0.toFixed(3)}, B0 ${B0.toFixed(3)}`)
  // 책은 겉보기 값이다: 빛이 오는 8.3분 동안의 자전 0.082° 에서 광행차 0.006° 를 뺀 만큼 기하학적 값이 작다
  assert.ok(Math.abs(L0 - (238.63 - 0.076)) < 0.01 && Math.abs(B0 - 5.99) < 0.01)
  assert.ok(Math.abs(wrap(L0 - lon)) < 1e-9)
})

test('궤도선: 닫혀 있고, 가운데 점이 현재 위치이며, 실제 궤도에서 크게 벗어나지 않는다', () => {
  const ms = Date.UTC(2026, 11, 23), n = 256
  for (const { id, parent } of BODIES) {
    if (!parent) continue
    const p = orbitPathKm(id, ms, n), at = k => [...p.subarray(3 * k, 3 * k + 3)], now = relativeKm(id, ms), r = len(now)
    assert.equal(p.length, 3 * n)
    assert.ok(len(at(0).map((x, i) => x - at(n - 1)[i])) < 1e-6 * r, id)
    assert.ok(len(at(n / 2).map((x, i) => x - now[i])) < 1e-9 * r, id)
    let turn = 0
    for (let k = 1; k < n; k++) turn += angle(at(k - 1), at(k))
    assert.ok(Math.abs(turn - 360) < 1, `${id} ${turn}`)
    const P = (BODY[id].orbitDays ?? BODY[id].orbitYears * 365.25) * DAY, part = ms + P / 4 < MAX_MS ? 1 / 4 : 1 / 8, q = relativeKm(id, ms + P * part * (n / (n - 1))) // 1/4 바퀴 뒤. 그때가 2100년을 넘는 왜소행성은 1/8 바퀴 뒤
    assert.ok(len(at(n / 2 + n * part).map((x, i) => x - q[i])) < 0.03 * r, id)
  }
})

test('궤도선: 1900년과 2100년의 끝에서도 표 밖으로 나가지 않는다', () => {
  for (const b of BODIES) for (const end of [MIN_MS, MAX_MS]) {
    if (!b.parent) continue
    const quantum = Math.max(30, b.orbitDays ?? b.orbitYears * 365.25) * DAY // scene.js 가 가운데 시각을 반올림하는 단위
    for (const ms of [end, Math.round(end / quantum) * quantum]) {
      const p = orbitPathKm(b.id, ms, 65)
      assert.ok(p.every(Number.isFinite) && len(p.subarray(0, 3)) > 0, `${b.id} ${new Date(ms).toISOString()}`)
    }
  }
})

test('info: 거리와 공전 속도', () => {
  const ms = Date.UTC(2026, 0, 3, 17) // 지구 근일점
  const e = info('earth', ms), m = info('moon', ms), s = info('sun', ms)
  assert.ok(Math.abs(e.distSunKm / 147.1e6 - 1) < 1e-3 && e.distEarthKm === 0 && Math.abs(e.speedKms - 30.29) < 0.03)
  assert.ok(m.distEarthKm > 356e3 && m.distEarthKm < 407e3 && m.speedKms > 0.96 && m.speedKms < 1.1)
  assert.ok(s.distSunKm === 0 && s.speedKms === 0 && s.distEarthKm === e.distSunKm)
})

test('시각만의 함수: 다른 시각을 거쳐 와도, 받은 배열을 고쳐도 같은 값', () => {
  const a = dates(3)
  for (const { id } of BODIES) {
    const once = [positionKm(id, a[0]), orientation(id, a[0])]
    positionKm(id, a[0]).fill(0); relativeKm(id, a[0]).fill(0)
    assert.deepEqual([positionKm(id, a[0]), orientation(id, a[0])], once)
    positionKm(id, a[1]); orientation(id, a[2])
    assert.deepEqual([positionKm(id, a[0]), orientation(id, a[0])], once)
  }
})
