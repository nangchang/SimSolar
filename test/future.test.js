// 먼 미래의 재구성(src/future/): 2100년에서 이어지는가, 언제 어디서도 값이 깨지지 않는가, 삼켜지고 떠나는 때가 그림과 맞는가, 글이 빠진 곳은 없는가
import test from 'node:test'
import assert from 'node:assert/strict'
import { BODIES, BODY, GONE, MAX_MS, PROBES } from '../src/bodies.js'
import { orbitOf, orbitPathKm, orientation, relativeKm } from '../src/ephemeris.js'
import { AHEAD } from '../src/era.js'
import { BARE, END, END_MS, SPENT, TIP, advance, ahead, line, secondsAt, toMs } from '../src/future/clock.js'
import { eatenBy, exists, goneAt, massAt, sizeAt } from '../src/future/history.js'
import { sunAhead } from '../src/future/sun.js'
import { scaledPositionKm, scaledRadii } from '../src/scale.js'
import { KIND } from '../src/birth/words.js'
import { CLAIMS, COMMON, EVENTS, STORY, SURE, factsAt, flowText, momentText, sureAt, whenText } from '../src/future/text.js'

const IDS = BODIES.map(b => b.id), len = v => Math.hypot(...v), gap = (a, b) => len(a.map((x, i) => x - b[i])), AU = 149597870.7
const VIEWS = [{ sizeScale: 600, distPower: .5 }, { sizeScale: 2000, distPower: .35 }, { sizeScale: 1, distPower: 1 }]
const times = step => Array.from({ length: Math.floor(line.total / step) }, (_, k) => line.timeAt((k + .5) * step / line.total)) // 재생 step 초마다

test('시계는 먼 시각을 오가도 제자리로 돌아오고, 양 끝에서 멈춘다', () => {
  for (const t of [.5, 1000, TIP - .5, BARE + .01, 4e4, 1e8]) assert.ok(Math.abs(ahead(toMs(t)) - t) < 1e-12 * t)
  for (const t of [3, 2000, TIP - 1, BARE + .01, 4e4, 1e7]) {
    const there = advance(toMs(t), 2, 1), back = advance(there, 2, -1)
    assert.ok(there > toMs(t) && Math.abs(ahead(back) - t) < 1e-9 * t, `${t}`)
  }
  assert.equal(advance(toMs(5), 1e3, -1), MAX_MS)
  assert.ok(advance(MAX_MS, 1 / 240, 1) > MAX_MS)
  assert.equal(advance(toMs(5), 1e3, 1), END_MS)
  assert.equal(ahead(END_MS), END)
})
test('2100년을 넘어도 자리, 자세, 크기, 궤도선이 이어진다', () => {
  const after = MAX_MS + 1, now = scaledRadii(VIEWS[0], MAX_MS), next = scaledRadii(VIEWS[0], after)
  for (const id of IDS) {
    const a = relativeKm(id, MAX_MS), b = relativeKm(id, after), q = orientation(id, MAX_MS), r = orientation(id, after)
    assert.ok(gap(a, b) <= 1e-8 * len(a), `${id} 자리 ${gap(a, b) / len(a)}`)
    assert.ok(Math.abs(q.reduce((s, x, i) => s + x * r[i], 0)) > .999999, `${id} 자세`)
    assert.ok(Math.abs(next[id] / now[id] - 1) < 1e-6, `${id} 크기`)
    if (id !== 'sun') assert.ok(gap(orbitPathKm(id, after, 5).slice(6, 9), a) < 1e-6 * len(a), `${id} 궤도선`)
  }
})
test('태양은 논문의 표를 지난다', () => { // Schröder·Smith 2008, 표 1
  for (const [t, L, R, M] of [[0, 1, 1, 1], [2550, 1.26, 1.11, 1], [SPENT, 1.84, 1.37, 1], [TIP, 2730, 256, .668], [TIP + 2, 53.7, 11.2, .668], [BARE, 4170, 179, .544]]) {
    const s = sunAhead(t)
    assert.ok(Math.abs(s.L / L - 1) < .02 && Math.abs(s.R / R - 1) < .01 && Math.abs(s.M - M) < .002, `${t}: ${JSON.stringify(s)}`)
  }
  for (const t of times(.2)) assert.ok(massAt('sun', t) <= massAt('sun', t * .999) + 1e-12)
})
test('언제나 값이 있고, 사라진 천체는 null 이다', () => {
  for (const t of [...times(.7), END]) for (const opts of VIEWS) {
    const ms = toMs(t), radii = scaledRadii(opts, ms)
    for (const id of [...IDS, ...GONE.map(b => b.id)]) {
      const p = scaledPositionKm(id, ms, opts)
      assert.equal(p !== null, exists(id, t), `${id} ${t}`)
      if (p) assert.ok(p.every(Number.isFinite) && radii[id] > 0 && orientation(id, ms).every(Number.isFinite), `${id} ${t}`)
    }
    for (const { id } of PROBES) assert.equal(scaledPositionKm(id, ms, opts), null)
  }
  assert.deepEqual(IDS.filter(id => exists(id, END)), ['sun'])
})
test('천체가 겹치지 않는다(태양에 삼켜지는 때만 빼고)', () => {
  const bad = new Set()
  for (const opts of VIEWS) for (const t of times(.1)) {
    const ms = toMs(t), r = scaledRadii(opts, ms), list = IDS.map(id => [id, scaledPositionKm(id, ms, opts)]).filter(x => x[1])
    const sinking = id => eatenBy(id) && secondsAt(goneAt(id)) - secondsAt(t) < 2.5
    list.forEach(([a, p], i) => list.slice(0, i).forEach(([b, q]) => { if (gap(p, q) <= r[a] + r[b] && !(b === 'sun' && sinking(a))) bad.add(`${a}, ${b}: ${t.toFixed(2)} (${opts.sizeScale})`) }))
  }
  assert.deepEqual([...bad], [])
})
test('삼켜지는 행성은 태양이 그 궤도에 이르렀을 때 태양 속에서 사라진다', () => {
  for (const id of ['mercury', 'venus', 'earth']) for (const opts of VIEWS) {
    const at = s => { const ms = toMs(line.timeAt((secondsAt(goneAt(id)) - s) / line.total)); return { r: scaledRadii(opts, ms), d: len(scaledPositionKm(id, ms, opts)) } }
    const end = at(.01), before = at(2.6)
    assert.ok(end.d + end.r[id] < end.r.sun, `${id} ${opts.sizeScale}: 끝 ${end.d / end.r.sun}`)
    assert.ok(before.d - before.r[id] > before.r.sun, `${id} ${opts.sizeScale}: 앞 ${before.d / before.r.sun}`)
    assert.ok(Math.abs(orbitOf(id, toMs(goneAt(id) - 1e-6)).a / 695700 / sizeAt('sun', goneAt(id)) - 1) < .06, id)
  }
  assert.ok(orbitOf('mars', toMs(TIP)).a / AU > 2.2)
  assert.ok(Math.abs(orbitOf('jupiter', toMs(2e4)).a / orbitOf('jupiter', MAX_MS + 1).a - 1.85) < .01) // Zink 외 2020
})
test('이웃한 행성의 궤도는 떠나기 전까지 서로 닿지 않는다', () => {
  const planets = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
  for (const t of times(.2)) {
    const list = planets.filter(id => exists(id, t)).map(id => ({ id, ...orbitOf(id, toMs(t)) }))
    list.slice(1).forEach((o, i) => assert.ok(list[i].a * (1 + list[i].e) < o.a * (1 - o.e), `${list[i].id}, ${o.id}: ${t}`))
  }
})
test('모든 장과 천체에 근거의 종류를 밝힌 글이 있고, 값이 깨지지 않는다', () => {
  const good = list => list.length && list.every(([kind, text]) => KIND[kind] && text.endsWith('.')), broken = /NaN|undefined|Infinity|null/
  for (const p of line.parts) assert.ok(good(STORY[p.id]), p.id)
  assert.ok(good(Object.values(COMMON)))
  for (const t of times(1)) {
    assert.ok(SURE[sureAt(t)], `${t}`)
    for (const f of [flowText(t, 1), momentText(t), whenText(t)]) assert.ok(!broken.test(f), `${t} ${f}`)
    for (const id of IDS) if (exists(id, t)) {
      assert.ok(good(CLAIMS[id](t)), `${id} ${t}`)
      assert.ok(factsAt(id, t, id !== 'sun' && orbitOf(id, toMs(t))).every(([, v]) => v && !broken.test(v)), `${id} ${t}`)
    }
  }
})
test('주요 사건은 때의 차례대로이고, 도착하는 때에 볼 천체가 있다', () => {
  EVENTS.forEach(({ t, kind, name, focus, lead = 1 }, k) => {
    const from = secondsAt(t) - lead
    assert.ok(k === 0 || t > EVENTS[k - 1].t, name)
    assert.ok(from >= 0 && t <= END && KIND[kind], name)
    assert.ok(exists(focus, line.timeAt(from / line.total)), `${name}: ${focus}`)
  })
})
