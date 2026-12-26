import test from 'node:test'
import assert from 'node:assert/strict'
import { createTimeline } from '../src/birth/timeline.js'
import { readFileSync } from 'node:fs'
import { ageText, sinceText } from '../src/birth/words.js'
import { moonDistance } from '../src/birth/moon.js'
import { chaptersOf } from '../src/birth/story.js'
import { SOURCES, STORY, allHtml, span } from '../src/birth/text.js'
import { combine, decode, giantRoles, place } from '../src/birth/orbits.js'
import { GAS_GONE, NOW, SUN_BORN, accretion, approach, diskMass, gapOf, giantMass, holeRadius, radiusOf, snowLine, sunAt } from '../src/birth/model.js'

test('시간 막대: 자리와 시각이 서로 되돌아오고 뒤로 가지 않으며 장이 이어진다', () => {
  const line = createTimeline([{ from: -0.5, to: 0, seconds: 10 }, { from: 0, to: 5, seconds: 20, bend: 2 }, { from: 5, to: 4567, seconds: 30, bend: 6 }])
  let before = -Infinity
  for (let i = 0; i <= 1000; i++) {
    const s = i / 1000, t = line.timeAt(s)
    assert.ok(t > before, `${s}: ${t}`)
    assert.ok(Math.abs(line.placeOf(t) - s) < 1e-9, `${s}: ${line.placeOf(t)}`)
    before = t
  }
  assert.deepEqual([line.timeAt(0), line.timeAt(1)], [-0.5, 4567])
  assert.deepEqual([-9, 1e9].map(line.placeOf), [0, 1])
})

const orbit = { a: 2, e: .3, inc: .4, node: 1.1, peri: .7 }
test('궤도 위의 자리: 근일점·원일점 거리와 기울기가 요소와 맞고 북쪽에서 보아 반시계 방향으로 돈다', () => {
  const size = v => Math.hypot(...v), near = place(orbit, 0), far = place(orbit, Math.PI)
  assert.ok(Math.abs(size(near) - 2 * .7) < 1e-9 && Math.abs(size(far) - 2 * 1.3) < 1e-9)
  const a = place(orbit, .5), b = place(orbit, .6)
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  assert.ok(Math.abs(Math.acos(n[1] / size(n)) - .4) < 1e-6)
})

test('묶은 자료: 16비트에서 풀고, 합쳐질 때까지만 있고, a 가 변해도 자리가 튀지 않는다', () => {
  const q = (a, e, i) => [Math.round((Math.log(a) - Math.log(.05)) / Math.log(2000 / .05) * 65535), Math.round(e * 65535), Math.round(i / Math.PI * 65535)]
  const body = (id, n, more) => ({ id, n, from: 0, mass: [[5, .02], [6.5, .04]], ...more })
  const head = {
    giants: { t: [5, 6, 7], bodies: [body(0, 3)] }, rocky: { t: [5, 6, 7], bodies: [body(0, 3), body(1, 2, { end: { t: 6.5, into: 0 } })] },
    disk: { t: [5], bodies: [{ id: 0, n: 1, from: 0 }] }, hits: [],
  }
  const data = Uint16Array.from([...q(5, .1, .02), ...q(5.5, .1, .02), ...q(6, .2, .02), ...q(1, 0, 0), ...q(.9, 0, 0), ...q(.8, .1, 0), ...q(.7, 0, 0), ...q(.7, 0, 0), ...q(25, 0, 0)])
  const { giants, rocky, disk } = decode(head, data.buffer, t => 1000 * t)
  assert.ok(Math.abs(giants[0].at(5.5).a - 5.25) < .002)
  assert.equal(rocky[1].stop, 6.5)
  assert.deepEqual([rocky[0].massAt(5), rocky[0].massAt(6.4), rocky[0].massAt(6.6)], [.02, .02, .04])
  assert.ok(Math.abs(disk[0].at(99).a - 25) < .01)
  for (let t = 5.00095; t < 7; t += .001) { // 0.0001 에 0.1 라디안쯤 돈다. 기록이 바뀌는 자리에서도 그 이상 튀면 안 된다
    const a = rocky[0].at(t).mean, b = rocky[0].at(t + .0001).mean, step = Math.abs(((b - a + 9.42478) % 6.283185) - 3.141593)
    assert.ok(step < .16, `${t}: ${step}`)
  }
  assert.throws(() => decode(head, data.slice(3).buffer, t => t))
})

const near = (a, b, tol, note) => assert.ok(Math.abs(a - b) <= tol, `${note}: ${a} ≠ ${b}`)
test('태양: 지금은 1 이고 초기 어림식과 표가 이어지며, 주계열에서는 어두워지지 않는다', () => {
  const now = sunAt(NOW)
  near(now.L, 1, 1e-9, 'L'); near(now.R, 1, 1e-9, 'R'); near(now.T, 5772, 1e-6, 'T')
  near(sunAt(.975).R, 2.392, .005, '나이 100만 년의 반지름')
  near(sunAt(1000).L, .764, .005, '10억 년의 광도')
  near(sunAt(.4749).R, sunAt(.4751).R, .01, '이음매')
  near(sunAt(SUN_BORN).R, 4.9, .02, '드러날 때의 반지름')
  for (let t = 48; t < NOW; t += 10) assert.ok(sunAt(t + 10).L >= sunAt(t).L && sunAt(t + 10).R >= sunAt(t).R, `${t}`)
})

test('원반과 거대 행성: 검산표와 맞고, 틈은 무거울수록 깊고, 중력 계산이 시작될 때 기체가 없다', () => {
  near(accretion(1), 9.6e-9, 2e-10, '강착률'); near(accretion(3.8), 1.8e-9, 1e-10, '강착률')
  near(snowLine(0), 4.7, .1, '눈선'); near(snowLine(1), 2.1, .05, '눈선')
  assert.ok(holeRadius(GAS_GONE) >= 100)
  assert.equal(diskMass(GAS_GONE), 0)
  const table = { 1: [20.9, 0, 0, 0, 0], 2: [32.3, 1.6, .5, .5, .3], 3: [50, 10.1, 3.5, 3.2, 3.2], 3.3: [204, 14.5, 5.1, 4.6, 4.9], 4: [317.83, 75.4, 10, 9.1, 10.4], 5: [317.83, 95.16, 16, 14.54, 17.15] }
  for (const [t, row] of Object.entries(table)) row.forEach((m, k) => near(giantMass(k, +t), m, m * .02 + .05, `${t} 백만 년, ${k}`))
  for (let k = 0; k < 5; k++) for (let t = 0; t < 6; t += .01) assert.ok(giantMass(k, t + .01) >= giantMass(k, t) - 1e-9)
  near(gapOf(317.83, 5.2).depth, .02, .01, '목성의 틈'); near(gapOf(20, 5.2).depth, .84, .02, '목성 핵의 틈')
  for (const [m, r] of [[1, 1], [.107, .53], [317.83, 11.2], [95.16, 9.4], [14.54, 4], [17.15, 3.9]]) near(radiusOf(m) / r, 1, .13, `${m} 지구질량의 반지름`)
})

const file = name => readFileSync(new URL(`../public/birth/${name}`, import.meta.url)), bytes = name => { const b = file(name); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
const first = JSON.parse(file('system.json')), runs = Array.from({ length: first.made.tries.rocky[0] }, (_, k) => k + 1)
for (const run of runs) test(`실린 자료 ${run}번: 장이 차례대로 이어지고, 설명이 모두 있으며, 달을 만든 충돌은 지구에 해당하는 천체의 것이다`, () => {
  const other = run > 1 && JSON.parse(file(`run${run}.json`)), head = other ? combine(first, other) : first
  const open = turnAt => ({ ...decode(first, bytes('system.bin'), turnAt), ...other && { rocky: decode(other, bytes(`run${run}.bin`), turnAt).rocky } })
  const lost = head.giants.bodies.find(b => b.end).end.t, chapters = chaptersOf({ lost, moon: head.moon.t, end: head.made.end })
  chapters.forEach((c, k) => assert.ok(c.from < c.to && (!k || c.from === chapters[k - 1].to), `${c.id}: ${c.from}~${c.to}`))
  for (const { id } of chapters) for (const [kind, text] of STORY[id](head, run)) assert.ok(['측정', '모형', '가설', '보기용'].includes(kind) && !/undefined|NaN/.test(text), `${id}: ${text}`)
  assert.ok(!/undefined|NaN/.test(SOURCES(head)))
  const { giants, rocky, disk } = open(t => t)
  for (const g of [head.giants, head.rocky, head.disk]) g.t.forEach((t, k) => assert.ok(!k || t > g.t[k - 1], `같은 시각이 두 번 있다: ${t}`))
  for (const b of [...giants, ...rocky, ...disk]) for (const t of [b.start, Math.min(b.stop, head.made.end)]) assert.ok(Object.values(b.at(t)).every(Number.isFinite), `${b.id}: ${t}`)
  assert.equal(giants.filter(b => b.stop === Infinity).length, 4)
  const earth = rocky.find(b => b.id === head.moon.into)
  assert.equal(earth.stop, Infinity)
  assert.ok(head.left.every(id => rocky.find(b => b.id === id).massAt(head.made.end) <= earth.massAt(head.made.end)), '더 무거운 안쪽 행성이 있다')
  // 글에 적은 때와 수가 자료와 맞는가
  const [rocks, settle] = ['rocks', 'settle'].map(id => STORY[id](head, run)[0][1]), gone = rocky.filter(b => b.end && b.end.into === undefined), late = head.hits.filter(h => h[0] > head.moon.t)
  const told = (text, b, what) => text.split('. ').some(s => s.includes(span(b.end.t)) && s.includes(what))
  for (const b of gone) {
    assert.deepEqual(['태양에 떨어진다', '튕겨 나간다'].map(what => told(rocks, b, what)), [!!b.end.sun, !b.end.sun], rocks)
    assert.equal(told(settle, b, '태양에 떨어진다'), !!b.end.sun && b.end.t > head.moon.t, settle)
  }
  // 비교표의 안쪽 행성은 끝에 그리는 궤도, 무게와 같다
  assert.equal(head.final.length, head.left.length + 4)
  head.left.forEach((id, k) => {
    const b = rocky.find(b => b.id === id)
    near(b.at(Infinity).a / head.final[k][0], 1, .003, `${id}: 끝 궤도`); near(b.massAt(head.made.end), head.final[k][1], 1e-3, `${id}: 끝 무게`)
  })
  assert.equal(gone.length + rocky.filter(b => b.end?.into !== undefined).length + head.left.length, rocky.length)
  for (const h of late) assert.ok(settle.includes(`${late.length}번 더 부딪친다`) && settle.includes(span(h[0])), settle)
  assert.equal(settle.includes('더 부딪치지 않고'), !late.length && !gone.some(b => b.end.sun && b.end.t > head.moon.t))
  near(earth.massAt(head.moon.t + 1e-3) - earth.massAt(head.moon.t - 1e-3), head.moon.impactor, 2e-4, '충돌체의 질량')
  const sum = t => rocky.filter(b => t < b.stop).reduce((m, b) => m + b.massAt(t), 0)
  assert.ok(sum(head.made.end) <= sum(GAS_GONE) + 1e-3, '질량이 늘어난다')
  // 안쪽 천체는 재생할 때 궤도를 거꾸로 돌지 않는다. 기록을 그대로 이으면 스칠 때마다 뒤로 튄다
  const line = createTimeline(chapters), seen = open(t => 1.3 * line.total * line.placeOf(t)).rocky
  let back = 0, all = 0
  for (const b of seen) for (let s = line.placeOf(GAS_GONE), last = null; s < line.placeOf(Math.min(b.stop, head.moon.t)); s += 1 / 60 / line.total) {
    const o = b.at(line.timeAt(s)), q = place(o, o.mean), lon = Math.atan2(-q[2], q[0])
    if (last !== null) { all++; if (Math.sin(lon - last) < 0) back++ }
    last = lon
  }
  assert.ok(back < all * .01, `거꾸로 도는 프레임: ${back}/${all}`)
})

test('달을 만든 충돌: 탈출 속도의 포물선을 따라 45° 로 닿고, 달은 멀어지기만 한다', () => {
  const touch = 1.5, mu = 19.9, dt = 1e-4, [x, y] = approach(0, touch), [u, v] = approach(-dt, touch)
  near(x, touch, 1e-9, 'x'); near(y, 0, 1e-9, 'y')
  const speed = [(x - u) / dt, (y - v) / dt], size = Math.hypot(...speed)
  near(size / Math.sqrt(2 * mu / touch), 1, 1e-3, '빠르기'); near(Math.acos(-speed[0] / size) * 180 / Math.PI, 45, .1, '각')
  for (let h = 1; h < 1e12; h *= 1.5) assert.ok(moonDistance(h * 1.5) >= moonDistance(h))
})

test('시각의 글', () => {
  assert.deepEqual([-.15, 0, .5, 4.2, 163, 4567.3].map(ageText), ['첫 고체가 굳기 15만 년 전', '첫 고체가 굳은 때', '첫 고체가 굳은 뒤 50만 년', '첫 고체가 굳은 뒤 420만 년', '첫 고체가 굳은 뒤 1.63억 년', '첫 고체가 굳은 뒤 45.7억 년'])
  assert.deepEqual([-2, .5, 72, 8766 * 1000, 8766e6].map(sinceText), ['충돌 2시간 전', '충돌 뒤 30분', '충돌 뒤 3일', '충돌 뒤 1000년', '충돌 뒤 100만 년'])
})

test('거대 행성의 이름은 결과를 보고 붙인다: 누가 튕겨 나가고 누가 안쪽에 남아도 천왕성이 해왕성 안쪽이다', () => {
  const run = (...list) => giantRoles(list.map(a => ({ end: a ? undefined : { t: 6 }, at: () => ({ a }) })))
  assert.deepEqual(run(5.2, 9.5, null, 19, 30), [0, 1, 2, 3, 4])
  assert.deepEqual(run(5.1, 10.3, 22.1, null, 21.2), [0, 1, 4, 2, 3])
})

test('한눈에 보기: 결과마다 한 줄이고, 1번에 섞인 거대 행성은 빼며, 지금 보는 번호를 가리킨다', () => {
  const list = [1, 2, 3].map(run => JSON.parse(readFileSync(new URL(`../public/birth/${run > 1 ? `run${run}` : 'system'}.json`, import.meta.url)))).map(({ final, made }) => ({ final, close: made.rocky.close }))
  const rows = allHtml(list, 2).match(/<li>.*?<\/li>/g)
  assert.deepEqual(rows.map(r => [r.match(/<i /g).length, /aria-current/.test(r), r.match(/\d\/6/)[0]]), [[3, false, '4/6'], [3, true, '2/6'], [2, false, '0/6']])
  assert.match(rows[0], /1번 결과\. 0\.565 AU에 지구의 0\.43배, 0\.889 AU에 지구의 1\.5배, 1\.6 AU에 지구의 0\.11배\. 여섯 조건 가운데 4개/)
})
test('비교표: 안쪽은 가까운 것끼리 짝짓고, 멀면 짝짓지 않는다', () => {
  const giants = [[5.1, 317.8], [9, 95.2], [19, 14.5], [30, 17.1]]
  const table = (inner, more) => [...STORY.now({ final: [...inner, ...giants], ...more })[0][1].matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td>/g)].map(m => [m[1].split(' ')[1] ?? '없음', m[2].split(' ')[0]])
  assert.deepEqual(table([[.7, .85], [1.02, 1], [1.5, .107]]).slice(0, 5), [['없음', '수성'], ['0.7', '금성'], ['1.02', '지구'], ['1.5', '화성'], ['5.1', '목성']])
  assert.deepEqual(table([[.7, .85], [.78, .1], [1.02, 1]]).slice(2, 5), [['1.02', '지구'], ['없음', '화성'], ['0.78', '없음']])
  assert.deepEqual(table([[.8, .9], [1.05, .36], [1.5, .107]], { left: [7, 8, 9], moon: { into: 7 } }).slice(1, 5), [['없음', '금성'], ['0.8', '지구'], ['1.5', '화성'], ['1.05', '없음']]) // 달을 얻은 행성이 지구다
})
