// 옛 시대의 재구성(src/past/): 1900년에서 이어지는가, 언제 어디서도 값이 깨지지 않는가, 글이 빠진 곳은 없는가
import test from 'node:test'
import assert from 'node:assert/strict'
import { BODIES, BODY, GONE, MIN_MS, PROBES } from '../src/bodies.js'
import { orbitOf, orbitPathKm, orientation, relativeKm } from '../src/ephemeris.js'
import { scaledPositionKm, scaledRadii } from '../src/scale.js'
import { KIND } from '../src/birth/words.js'
import { IMPACT, START_MS, advance, line, myr, secondsAt, toMs } from '../src/past/clock.js'
import { bornAt, exists, massAt, sizeAt } from '../src/past/history.js'
import { CLAIMS, COMMON, EVENTS, STORY, factsAt, flowText, sureAt } from '../src/past/text.js'

const ALL = [...BODIES, ...GONE].map(b => b.id), len = v => Math.hypot(...v), gap = (a, b) => len(a.map((x, i) => x - b[i]))
const times = step => Array.from({ length: Math.floor(line.total / step) }, (_, k) => line.timeAt((k + .5) * step / line.total)) // 재생 step 초마다

test('시계는 옛 시각을 오가도 제자리로 돌아오고, 양 끝에서 멈춘다', () => {
  for (const t of [-.1, .5, 11, IMPACT + 1e-9, 900, 4560]) assert.ok(Math.abs(myr(toMs(t)) - t) < 1e-11 * 4600)
  for (const t of [.05, 3, 30, 2000, 4500]) {
    const there = advance(toMs(t), 2, 1), back = advance(there, 2, -1)
    assert.ok(there > toMs(t) && Math.abs(myr(back) - t) < 1e-6 * Math.max(1, t), `${t}`)
  }
  assert.equal(advance(toMs(4567), 1e3, 1), MIN_MS)
  assert.equal(advance(MIN_MS, .02, -1) < MIN_MS, true)
  assert.equal(advance(toMs(0), 1e3, -1), START_MS)
})
test('모니터의 주사율이 달라도 충돌 장면은 같은 빠르기로 흐른다', () => { // 이 무렵 timeMs 의 간격은 16초라, 느린 배속의 한 프레임이 그보다 짧다
  for (const hz of [60, 120, 144, 240]) for (const pace of [.25, 1, -.25]) {
    const from = line.placeOf(IMPACT); let ms = toMs(line.timeAt(from))
    for (let k = 0; k < 2 * hz; k++) ms = advance(ms, 1 / hz, pace)
    const ratio = (line.placeOf(myr(ms)) - from) * line.total / (2 * pace)
    const grain = 20 / Math.abs(ms - toMs(IMPACT)) * 1e3 // 잰 값에는 timeMs 의 간격만큼 오차가 남는다
    assert.ok(Math.abs(ratio - 1) < .01 + grain, `${hz}Hz ${pace}배: ${ratio}`)
  }
})
test('1900년을 넘어도 자리, 자세, 크기, 궤도선이 이어진다', () => {
  const opts = { sizeScale: 600, distPower: .5 }, before = MIN_MS - .01, now = scaledRadii(opts, MIN_MS), old = scaledRadii(opts, before)
  for (const { id } of BODIES) {
    const a = relativeKm(id, MIN_MS), b = relativeKm(id, before), q = orientation(id, MIN_MS), r = orientation(id, before)
    assert.ok(gap(a, b) <= 1e-9 * len(a), `${id} 자리`)
    assert.ok(Math.abs(q.reduce((s, x, i) => s + x * r[i], 0)) > .9999999, `${id} 자세`)
    assert.ok(Math.abs(old[id] / now[id] - 1) < 1e-6, `${id} 크기`)
    assert.ok(Math.abs(sizeAt(id, myr(before)) - 1) < 1e-6 && Math.abs(massAt(id, myr(before)) - 1) < 1e-6, `${id} 질량`)
    if (id !== 'sun') assert.ok(gap(orbitPathKm(id, before, 5).slice(0, 3), orbitPathKm(id, before - 1, 5).slice(0, 3)) < 1e-3 * len(a), `${id} 궤도선`)
  }
})
test('언제나 값이 있고, 아직 없거나 사라진 천체는 null 이다', () => {
  for (const t of [line.parts[0].from, ...times(.7)]) {
    const ms = toMs(t), radii = scaledRadii({ sizeScale: 600, distPower: .5 }, ms)
    for (const id of ALL) {
      const p = scaledPositionKm(id, ms, { sizeScale: 600, distPower: .5 })
      assert.equal(p !== null, exists(id, t), `${id} ${t}`)
      if (p) assert.ok(p.every(Number.isFinite) && radii[id] > 0 && orientation(id, ms).every(Number.isFinite), `${id} ${t}`)
    }
    for (const { id } of PROBES) assert.equal(scaledPositionKm(id, ms, { sizeScale: 1, distPower: 1 }), null)
  }
  for (const { id, parent } of BODIES) if (parent && parent !== 'sun') assert.ok(bornAt(id) >= bornAt(parent), `${id}이 모천체보다 먼저 생긴다`)
})
test('천체가 겹치지 않는다(부딪치는 테이아만 빼고)', () => {
  for (const opts of [{ sizeScale: 600, distPower: .5 }, { sizeScale: 2000, distPower: .35 }]) for (const t of times(.25)) {
    const ms = toMs(t), r = scaledRadii(opts, ms), list = ALL.filter(id => id !== 'theia').map(id => [id, scaledPositionKm(id, ms, opts)]).filter(x => x[1])
    list.forEach(([a, p], i) => list.slice(0, i).forEach(([b, q]) => assert.ok(gap(p, q) > r[a] + r[b], `${a}, ${b}: ${t}`)))
  }
})
test('이웃한 행성의 궤도는 한 번도 서로 닿지 않는다', () => {
  const planets = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
  for (const t of times(.2)) {
    const list = planets.filter(id => exists(id, t)).map(id => ({ id, ...orbitOf(id, toMs(t)) }))
    list.slice(1).forEach((o, i) => assert.ok(list[i].a * (1 + list[i].e) < o.a * (1 - o.e), `${list[i].id}, ${o.id}: ${t}`))
  }
})
test('모든 장과 천체에 근거의 종류를 밝힌 글이 있다', () => {
  const good = list => list.length && list.every(([kind, text]) => KIND[kind] && text.endsWith('.'))
  for (const p of line.parts) assert.ok(good(STORY[p.id]), p.id)
  assert.ok(good(Object.values(COMMON)))
  for (const id of ALL) for (const t of times(3)) if (exists(id, t)) {
    assert.ok(CLAIMS[id](t).every(c => good([c])), id)
    assert.ok(factsAt(id, t, id !== 'sun' && id !== 'theia' && orbitOf(id, toMs(t))).every(([, v]) => !/NaN|undefined|Infinity/.test(v)), `${id} ${t}`)
  }
  assert.deepEqual([null, 4540, 4500].map(sureAt), ['real', 'theory', 'guess'])
  for (const t of times(2)) assert.match(flowText(t, 1), /^1초에 [\d.,]+(만 |억 )?(년|시간)$/)
})
test('주요 사건은 때의 차례대로이고, 도착하는 때에 볼 천체가 있다', () => {
  EVENTS.forEach(({ t, kind, name, focus, lead = 1 }, k) => {
    const from = secondsAt(t) - lead, start = line.timeAt(from / line.total)
    assert.ok(k === 0 || t > EVENTS[k - 1].t, name)
    assert.ok(from >= 0 && t < myr(MIN_MS) && KIND[kind], name)
    assert.ok(exists(focus, start), `${name}: ${focus}`)
  })
})
