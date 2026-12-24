import test from 'node:test'
import assert from 'node:assert/strict'
import { BODIES, BODY, MAX_MS, MIN_MS, RING_KM } from '../src/bodies.js'
import { positionKm, relativeKm } from '../src/ephemeris.js'
import { keepSunView, scaledPositionKm, scaledRadii, scaleRelative } from '../src/scale.js'

const IDS = BODIES.map(b => b.id), GALILEAN = ['io', 'europa', 'ganymede', 'callisto']
const len = v => Math.hypot(...v), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const DATES = Array.from({ length: 60 }, (_, i) => MIN_MS + (MAX_MS - MIN_MS) * i / 59)
const GRID = [1, 10, 100, 1000, 2000].flatMap(sizeScale => [0.35, 0.5, 0.75, 1].map(distPower => ({ sizeScale, distPower })))
const reach = r => ({ ...r, saturn: r.saturn * RING_KM[1] / BODY.saturn.radiusKm[0] }) // 토성은 고리 끝까지
const label = o => `s=${o.sizeScale} p=${o.distPower}`

test('s=1, p=1 은 정확히 실제 값이다', () => {
  const opts = { sizeScale: 1, distPower: 1 }, r = scaledRadii(opts)
  for (const id of IDS) {
    assert.equal(r[id], BODY[id].radiusKm[0])
    for (const ms of DATES) assert.deepEqual(scaledPositionKm(id, ms, opts), positionKm(id, ms))
  }
})

test('어떤 두 천체도 겹치지 않고, 태양은 수성 근일점 안쪽에 있다', t => {
  let worst = { ratio: Infinity }
  for (const opts of GRID) {
    const r = reach(scaledRadii(opts))
    for (const ms of DATES) {
      const pos = IDS.map(id => scaledPositionKm(id, ms, opts))
      for (let i = 0; i < IDS.length; i++) for (let j = 0; j < i; j++) {
        const ratio = dist(pos[i], pos[j]) / (r[IDS[i]] + r[IDS[j]])
        if (ratio < worst.ratio) worst = { ratio, pair: `${IDS[j]}-${IDS[i]}`, at: label(opts) }
      }
      assert.ok(len(pos[1]) - r.mercury > 1.5 * r.sun, label(opts))
    }
  }
  t.diagnostic(`가장 가까운 쌍: 중심 거리 / 반지름 합 = ${worst.ratio.toFixed(3)} (${worst.pair}, ${worst.at})`)
  assert.ok(worst.ratio > 1.1)
})

test('날짜와 무관하게 이웃한 행성계의 껍질이 떨어져 있다', t => {
  // 표본 날짜에 두 행성이 가까이 오지 않아도 걸리도록, 1900~2100년의 최소·최대 거리를 직접 훑어 계의 끝을 잰다
  const planets = IDS.filter(id => BODY[id].parent === 'sun' && BODY[id].kind !== 'dwarf')
  const range = Object.fromEntries(IDS.slice(1).map(id => {
    let lo = Infinity, hi = 0
    for (let ms = MIN_MS; ms <= MAX_MS; ms += (BODY[id].parent === 'sun' ? 10 : 1.3) * 864e5) { const d = len(relativeKm(id, ms)); lo = Math.min(lo, d); hi = Math.max(hi, d) }
    return [id, [lo, hi]]
  }))
  let worst = Infinity
  for (const opts of GRID) {
    const r = reach(scaledRadii(opts)), at = (id, k) => len(scaleRelative(id, [range[id][k], 0, 0], opts))
    const end = id => Math.max(r[id], ...IDS.filter(m => BODY[m].parent === id).map(m => at(m, 1) + r[m]))
    planets.slice(1).forEach((b, i) => {
      const a = planets[i]
      worst = Math.min(worst, 1 - (end(a) + end(b)) / (at(b, 0) - at(a, 1)))
    })
  }
  t.diagnostic(`이웃 간격 중 비어 있는 비율의 최솟값 ${(worst * 100).toFixed(1)}%`)
  assert.ok(worst > 0.0999)
})

test('위성은 모천체 밖에 있고 순서를 지키며 서로 닿지 않는다', t => {
  let surface = Infinity, between = Infinity
  for (const opts of GRID) {
    const r = scaledRadii(opts)
    for (const ms of DATES) {
      surface = Math.min(surface, (len(scaleRelative('moon', relativeKm('moon', ms), opts)) - r.moon) / r.earth)
      const d = GALILEAN.map(id => len(scaleRelative(id, relativeKm(id, ms), opts)))
      surface = Math.min(surface, (d[0] - r.io) / r.jupiter)
      for (let k = 1; k < 4; k++) between = Math.min(between, (d[k] - d[k - 1]) / (r[GALILEAN[k]] + r[GALILEAN[k - 1]]))
    }
  }
  t.diagnostic(`위성 안쪽 끝 / 모행성 반지름 ≥ ${surface.toFixed(2)}, 이웃 궤도 간격 / 두 위성 반지름 합 ≥ ${between.toFixed(2)}`)
  assert.ok(surface > 1.3 && between > 2)
})

test('s 와 p 에 대해 단조롭고 이어져 있다', t => {
  const ms = DATES[37], state = opts => {
    const r = scaledRadii(opts)
    return [r.sun, ...IDS.slice(1).flatMap(id => [r[id], len(scaleRelative(id, relativeKm(id, ms), opts))])]
  }
  const n = 2000, sAt = i => 2000 ** (i / n), pAt = i => 0.35 + 0.65 * i / n
  let jump = 0
  const sweep = (make, check) => {
    let prev = state(make(0))
    const sign = prev.map(() => 0)
    for (let i = 1; i <= n; i++) {
      const now = state(make(i))
      now.forEach((x, k) => {
        const d = x / prev[k] - 1
        jump = Math.max(jump, Math.abs(d))
        if (Math.abs(d) > 1e-12) { assert.ok(sign[k] * d >= 0, `단조롭지 않음: ${k} ${label(make(i))}`); sign[k] = Math.sign(d) }
      })
      prev = now
    }
    check(sign)
  }
  for (const p of [0.35, 0.5, 0.75, 1]) sweep(i => ({ sizeScale: sAt(i), distPower: p }), sign => assert.ok(sign.every(x => x >= 0))) // s 가 크면 모두 커진다
  for (const s of [1, 10, 100, 1000, 2000]) sweep(i => ({ sizeScale: s, distPower: pAt(i) }), () => {}) // p 는 천체마다 한 방향
  t.diagnostic(`슬라이더 1/${n} 칸의 최대 변화 ${(jump * 100).toFixed(2)}%`)
  assert.ok(jump < 0.01)
})

test('방향을 지키고, 위성 위치는 모행성 위치에 배율을 준 상대 벡터를 더한 것이다', () => {
  for (const opts of GRID) for (const ms of DATES.slice(0, 5)) for (const id of IDS.slice(1)) {
    const rel = relativeKm(id, ms), out = scaleRelative(id, rel, opts), k = len(out) / len(rel), { parent } = BODY[id]
    assert.ok(out.every((x, i) => Math.abs(x - rel[i] * k) < 1e-9 * len(out)))
    const p = scaledPositionKm(parent, ms, opts)
    assert.deepEqual(scaledPositionKm(id, ms, opts), out.map((x, i) => x + p[i]))
    if (parent === 'sun') assert.ok(Math.abs(len(out) / (149597870.7 * (len(rel) / 149597870.7) ** opts.distPower) - 1) < 1e-12)
  }
})

test('배율을 바꾼 뒤 태양을 보는 거리: 끊김이 없고, 되돌리면 제자리, 태양 속으로도 태양계 밖 멀리로도 가지 않는다', () => {
  const at = o => ({ r: scaledRadii(o).sun, system: len(scaledPositionKm('neptune', DATES[30], o)) })
  for (const x of GRID) for (const y of GRID) {
    const a = at(x), b = at(y)
    let last = 0
    for (let k = 0; k <= 200; k++) {
      const d = a.r * 1.15 * (20 * a.system / a.r) ** (k / 200), e = keepSunView(d, a, b)
      assert.ok(e > last && e >= 1.149 * b.r && Math.abs(keepSunView(e, b, a) / d - 1) < 1e-9, `${label(x)} → ${label(y)} ${d / a.r}R`)
      assert.ok(d > a.system || e <= b.system * 1.001)
      last = e
    }
  }
})
