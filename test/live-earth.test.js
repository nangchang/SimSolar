// 실시간 지구의 계산과 자료. 실제와 견준 값은 tools/live_earth_check.mjs 와 reference/README.md 26번
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createAir, limitOf, strengthen } from '../src/live/earth/air.js'
import { createBirths, seaOf } from '../src/live/earth/births.js'
import { readFields } from '../src/live/earth/data.js'
import { carry } from '../src/live/earth/drift.js'
import { createSea } from '../src/live/earth/sea.js'

const at = name => new URL(`../public/live/${name}`, import.meta.url), raw = readFileSync(at('earth.bin')), head = JSON.parse(readFileSync(at('earth.json')))
const fields = readFields(head, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), { nx, ny } = head.air, RAD = Math.PI / 180, n = nx * ny
const far = (a, b) => 2 * 6371 * Math.asin(Math.sqrt(Math.sin((a.lat - b.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((a.lon - b.lon) * RAD / 2) ** 2))
const seeded = n => () => (n = n * 16807 % 2147483647) / 2147483647
const calm = () => createAir(head.air, { start: new Float32Array(n), climate: null, sst: new Float32Array(n).fill(29), land: new Float32Array(n) }, { weather: false })
const storms = () => head.storms.map(s => ({ kind: 'low', ...s }))

test('실시간 지구: 자료의 크기가 맞고 모두 합쳐 4.5MB를 넘지 않는다', () => {
  assert.equal(fields.start.length, n); assert.equal(fields.sst.length, n); assert.equal(fields.h.length, head.sea.nx * head.sea.ny)
  const files = ['earth.bin', 'earth.json', 'earth_storm.webp', ...Array.from({ length: head.clouds }, (_, k) => `earth_clouds_${k}.webp`)]
  assert.ok(files.every(f => existsSync(at(f))) && files.reduce((s, f) => s + statSync(at(f)).size, 0) < 4.5e6)
  const read = (f, lon, lat) => f[Math.floor((lat + 90) / 180 * ny) * nx + Math.floor((lon + 180) / 360 * nx)]
  assert.ok(read(fields.land, 103, 35) > .9 && read(fields.land, -140, 0) < .1) // 티베트, 태평양: 위아래와 좌우가 뒤집히지 않았다
  assert.ok(read(fields.sst, 150, 5) > 28 && read(fields.sst, 150, -60) < 6)
})
test('실시간 지구: 바람이 관측처럼 서풍 제트와 열대의 동풍으로 나뉘고, 태풍 둘레로 반구마다 반대로 돈다', () => {
  const air = createAir(head.air, fields, { coarse: head.nino }), jet = lat => air.wind[Math.floor((lat + 90) / 180 * ny)]
  assert.ok(jet(42) > 8 && jet(-45) > 12 && jet(8) < 0, [jet(42), jet(-45), jet(8)].join())
  for (const lat of [20, -20]) {
    const quiet = calm(), s = quiet.add({ kind: 'low', lon: 0, lat, v: 50, km: 300 })
    assert.equal(Math.sign(quiet.at(quiet.v, s.lon + 3, lat)), Math.sign(lat)) // 북반구는 시계 반대 방향: 동쪽에서는 북으로 분다
    const edge = Math.abs(quiet.at(quiet.v, 300 / 111.2 / Math.cos(lat * RAD), lat)) // 둘러 놓은 반대 고리만큼 15m/s보다 약하다
    assert.ok(edge > 8 && edge < 15, `${edge}`)
  }
})
test('실시간 지구: 바람이 없으면 태풍은 자전 효과로 서쪽과 극 쪽으로 초속 1~3m로 간다', () => {
  for (const lat of [20, -20]) {
    const air = calm(), s = air.add({ kind: 'low', lon: 0, lat, v: 50, km: 300 }), from = { ...s }
    for (let k = 0; k < 96; k++) air.step()
    const speed = far(s, from) * 1e3 / (48 * 3600)
    assert.ok(s.lon < 0 && Math.sign(lat) * (s.lat - lat) > 0 && speed > .7 && speed < 3.5, `${s.lon}, ${s.lat}, ${speed}`)
  }
})
test('실시간 지구: 태풍은 따뜻한 바다에서 한계까지 세지고, 찬 바다와 육지에서 약해진다', () => {
  const run = (v, sst, land, hours) => { for (let t = 0; t < hours; t += .5) v = strengthen(v, sst, land, .5); return v }
  assert.ok(limitOf(30) > 80 && limitOf(26) > 50 && limitOf(26) < 60 && limitOf(20) === 0)
  assert.ok(run(35, 29.5, 0, 48) > 50 && run(35, 29.5, 0, 24 * 30) < limitOf(29.5))
  assert.ok(run(60, 22, 0, 48) < 30)
  assert.ok(Math.abs(limitOf(29, 2) - limitOf(29) - 15) < 1e-9 && Math.abs(limitOf(29, 2, true) - limitOf(29) - 2) < 1e-9) // 바다만 데우면 1°C에 7.5m/s, 하늘까지면 1m/s
  assert.ok(limitOf(22, 3) > 0 && limitOf(22, 3) > 2 * limitOf(22, 3, true)) // 하늘까지 데우면 찬 바다는 여전히 찬 바다다
  const land = run(60, 29, 1, 12)
  assert.ok(Math.abs(land - (10 + 50 * Math.exp(-.095 * 12))) < 1.5, `${land}`) // Kaplan & DeMaria(1995)의 꼴
})
test('실시간 지구: 라가사가 사흘 뒤 중국 남부에 닿고, 바람이 날뛰거나 잦아들지 않는다', () => {
  const air = createAir(head.air, fields, { random: seeded(3), coarse: head.nino }), strength = () => Math.sqrt(air.v.reduce((s, v) => s + v * v, 0) / n)
  air.reset(storms())
  const from = strength(), s = air.storms[0]
  while (air.hours < 72) air.step()
  assert.ok(far(s, { lon: 112.5, lat: 21.5 }) < 400, `${s.lon}, ${s.lat}`) // GFS 분석에서 기압이 가장 낮은 곳
  while (air.hours < 240) air.step()
  const now = strength()
  assert.ok(now > .7 * from && now < 1.3 * from && air.u.every(u => Math.abs(u) < 110), `${from} → ${now}`)
  air.reset(storms())
  assert.ok(air.hours === 0 && air.storms.length === 3 && Math.abs(strength() - from) < 1e-3)
})
test('실시간 지구: 걸음을 나눠 만들어도 한 번에 만든 것과 같고, 만들던 중에 태풍을 넣어도 된다', () => {
  const [a, b] = [1, 2].map(() => createAir(head.air, fields, { random: seeded(5), coarse: head.nino }))
  a.step(); a.step(); b.step(); for (const s of [.2, .5, .9]) b.work(s); b.step()
  assert.ok(a.q.every((q, k) => q === b.q[k]))
  b.work(.6); b.add({ kind: 'high', lon: 150, lat: 35, v: 14, km: 960 }); b.step()
  assert.ok(b.storms.length === 1 && b.at(b.v, 140, 35) > b.at(b.v, 160, 35)) // 고기압은 시계 방향: 서쪽에서 북쪽으로 분다
})
test('실시간 지구: 위아래 바람이 많이 다르면 태풍이 자라지 못한다', () => {
  const run = shear => { let v = 35; for (let t = 0; t < 72; t += .5) v = strengthen(v, 29, 0, .5, 0, false, 0, shear); return v }
  assert.ok(run(0) === run(8) && run(8) > 45 && run(18) < 35 && run(28) < 20, [0, 8, 18, 28].map(run).join())
})
test('실시간 지구: 엘니뇨면 서태평양의 태풍이 더 동남쪽에서 생기고, 동태평양은 늘고 대서양은 준다', () => {
  const look = nino => {
    const b = createBirths(head.nino, fields.births, { random: seeded(21) }), all = []
    b.set(nino)
    for (let k = 0; k < 2 * 92 * 48 * 20; k++) { const s = b.step(.5, []); if (s) all.push(s) }
    const west = all.filter(s => s.sea === 0), mean = key => west.reduce((t, s) => t + s[key], 0) / west.length
    return { all: all.length / 40, lon: mean('lon'), lat: mean('lat'), east: all.filter(s => s.sea === 1).length, atlantic: all.filter(s => s.sea === 2).length, ok: all.every(s => Math.abs(s.lat) >= 5 && Math.abs(s.lat) < 40) }
  }
  const [cold, usual, warm] = [-2, 0, 2].map(look), text = JSON.stringify([cold, usual, warm])
  assert.ok(cold.ok && usual.ok && warm.ok && usual.all > 40 && usual.all < 52, text) // 한 철(92일)에 마흔여섯. 그중 더러는 자라지 못하고 사라진다
  assert.ok(warm.lon - cold.lon > 4 && warm.lon - cold.lon < 10 && cold.lat - warm.lat > 1, text)
  assert.ok(warm.east > 1.5 * cold.east && warm.atlantic < .8 * cold.atlantic, text)
  assert.deepEqual([[140, 15], [-110, 12], [-60, 15], [-90, 25], [-88, 12], [70, 15], [160, -12]].map(([lon, lat]) => seaOf({ lon, lat })), [0, 1, 2, 2, 1, 3, 4])
})
test('실시간 지구: 엘니뇨면 바람과 태풍의 한계가 실제로 달라진 만큼 달라지고, 되돌리면 돌아온다', () => {
  const air = createAir(head.air, fields, { random: seeded(3), coarse: head.nino }), hurt = s => air.shearAt(s), atlantic = { lon: -70, lat: 15 }, usual = hurt(atlantic)
  air.nino = 2
  assert.ok(hurt(atlantic) > usual + 2, `${usual} → ${hurt(atlantic)}`) // 대서양의 태풍이 줄어드는 까닭
  const plain = createAir(head.air, fields, { random: seeded(3), coarse: head.nino }), gap = () => air.q.reduce((m, q, k) => Math.max(m, Math.abs(q - plain.q[k])), 0)
  air.step(); plain.step()
  assert.ok(gap() > .1 && gap() < 5, `${gap()}`)
  air.nino = 0; air.reset(); plain.reset()
  assert.equal(gap(), 0)
})
test('실시간 지구: 바람이 그대로면 바다도 그대로고, 해류의 방향이 맞다', () => {
  const sea = createSea(head.sea, { ...fields, start: fields }), usual = fields.h, o = [0, 0], flow = (lon, lat) => [...sea.velocity(lon, lat, o) ?? o]
  for (const [name, lon, lat, k, sign] of [['멕시코 만류', -79.5, 29.5, 1, 1], ['쿠로시오', 123.5, 25.5, 1, 1], ['남적도 해류', -120.5, -3.5, 0, -1], ['남극 순환류', 80.5, -50.5, 0, 1], ['아굴라스 해류', 32.5, -29.5, 1, -1]]) { flow(lon, lat); assert.equal(Math.sign(o[k]), sign, `${name} ${o}`) }
  while (sea.days < 60) sea.step()
  let most = 0
  sea.h.forEach((h, k) => { most = Math.max(most, Math.abs(h - usual[k])) })
  assert.ok(most < 3, `${most}`)
})
test('실시간 지구: 무역풍이 약해지면 동태평양의 윗물이 두꺼워지고, 세지면 얇아지며, 처음부터 다시 하면 돌아온다', () => {
  const change = (trade, days) => { const sea = createSea(head.sea, { ...fields, start: fields }), from = sea.mean(-150, -90, -5, 5); sea.blow(trade, 1); while (sea.days < days) sea.step(); const d = sea.mean(-150, -90, -5, 5) - from; sea.reset(); assert.equal(sea.days, 0); assert.ok(sea.h.every((h, k) => h === fields.h[k])); return d }
  assert.ok(change(.5, 90) > 8 && change(1.3, 90) < -4)
})
test('실시간 지구: 바다가 바람을 바꾸면 엘니뇨와 라니냐가 몇 년마다 오가고, 바꾸지 않으면 그대로다', () => {
  const run = (coupled, years) => { const sea = createSea(head.sea, { ...fields, start: fields }, { random: seeded(11) }); sea.coupled = coupled; while (sea.days < 365 * years) sea.step(); return sea.log }
  assert.ok(run(false, 1).every(t => Math.abs(t) < .15))
  const log = run(true, 5)
  assert.ok(Math.max(...log) > .8 && Math.min(...log) < -.5 && log.every(t => Math.abs(t) < 4), `${Math.min(...log)} ~ ${Math.max(...log)}`)
  let turns = 0, side = 0
  for (const t of log) if (Math.abs(t) > .5 && Math.sign(t) !== side) side = Math.sign(t), turns++
  assert.ok(turns >= 2 && turns <= 5, `${turns}`)
})
test('실시간 지구: 부표가 흐름의 빠르기로 가고 날짜변경선을 넘는다', () => {
  const p = carry([179.9, 0], [1, 0], 24)
  assert.ok(Math.abs(p[0] - (179.9 + 86.4 / 111.195 - 360)) < 1e-6 && p[1] === 0)
  assert.ok(Math.abs(carry([0, 60], [1, 0], 24)[0] - 86.4 / 111.195 * 2) < .01)
})
