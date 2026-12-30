import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CYCLE, DIFFUSION, R_KM, YEAR, createFlux, driftAt, emerge, spotNumber } from '../src/live/sun/flux.js'

const file = name => readFileSync(new URL(`../public/live/${name}`, import.meta.url)), head = JSON.parse(file('sun.json')), raw = file('sun.bin')
const seed = Float32Array.from(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), v => v * head.step)
const { nx, ny } = head, still = { drift: () => 0, flow: () => 0 }, EMPTY = new Float32Array(nx * ny)
const each = f => Float32Array.from({ length: nx * ny }, (_, k) => f((Math.floor(k / nx) + .5) / ny * Math.PI - Math.PI / 2, ((k % nx + .5) / nx - .5) * 2 * Math.PI))
const sum = (b, f = v => v) => { let s = 0; for (let k = 0; k < b.length; k++) s += f(b[k]) * Math.cos((Math.floor(k / nx) + .5) / ny * Math.PI - Math.PI / 2); return s }
const seeded = n => () => (n = n * 16807 % 2147483647) / 2147483647

test('실시간 태양: 출발 자료의 크기가 맞고 알짜 자속이 0이다', () => {
  assert.equal(raw.length, 2 * nx * ny)
  assert.ok(Math.abs(sum(seed)) < 1e-3 * sum(seed, Math.abs))
  const b = createFlux(head, seed).field() // 변환을 오가도 그대로다
  assert.ok(sum(b.map((v, k) => v - seed[k]), Math.abs) < .03 * sum(seed, Math.abs))
})
test('실시간 태양: 확산만 있으면 구면조화함수가 η l(l+1)/R² 로 줄어든다', () => {
  for (const [l, f] of [[1, la => Math.sin(la)], [2, (la, lo) => Math.cos(la) ** 2 * Math.cos(2 * lo)], [8, (la, lo) => Math.cos(la) ** 8 * Math.cos(8 * lo)]]) {
    const start = each(f), flux = createFlux(head, start, still), days = 400 / l, rate = DIFFUSION * l * (l + 1) / R_KM ** 2 * 86400
    for (let t = 0; t < days; t += .5) flux.advance(.5)
    const b = flux.field(), got = sum(b.map((v, k) => v * start[k])) / sum(start, v => v * v)
    assert.ok(Math.abs(Math.log(got) / (-rate * days) - 1) < .01, `${l}: ${got}`)
  }
})
test('실시간 태양: 무늬가 위도마다 정해진 빠르기로 돌고, 극 쪽으로 흐른다', () => {
  for (const lat of [-50, 0, 30]) {
    const flux = createFlux(head, each((la, lo) => Math.exp(-(((la * 180 / Math.PI - lat) / 4) ** 2 + (lo * 180 / Math.PI / 6) ** 2))), { flow: () => 0, diffusion: 1 })
    flux.advance(10)
    const row = Math.round((lat + 90) / 180 * ny - .5), b = flux.field().subarray(row * nx, row * nx + nx)
    const x = b.reduce((s, v, i) => s + v * ((i + .5) / nx - .5) * 360, 0) / b.reduce((s, v) => s + v, 0)
    assert.ok(Math.abs(x - 10 * driftAt((row + .5) / ny * 180 - 90)) < .1, `${lat}: ${x}`)
  }
  const flux = createFlux(head, each(la => Math.exp(-(((la * 180 / Math.PI - 37.5) / 3) ** 2))), { drift: () => 0, diffusion: 20 }), middle = () => { const b = flux.field(); let s = 0, w = 0; for (let j = 0; j < ny; j++) { const la = (j + .5) / ny * 180 - 90, v = b[j * nx] * Math.cos(la * Math.PI / 180); s += v * la; w += v } return s / w }
  const from = middle()
  flux.advance(30)
  assert.ok(Math.abs((middle() - from) * R_KM * Math.PI / 180 / (30 * 86400) - .011) < .0006) // 37.5°에서 초속 11m
})
test('실시간 태양: 흑점 무리를 넣고 오래 돌려도 알짜 자속이 0이고, 앞선 극성이 서쪽에서 적도에 더 가깝다', () => {
  const flux = createFlux(head, EMPTY)
  flux.add([{ lat: 20, lon: 175, span: 9, lead: 1 }, { lat: -15, lon: 0, span: 3, lead: -1 }])
  const b = flux.field(), at = (lat, lon) => b[Math.floor((lat + 90) / 180 * ny) * nx + Math.floor(((lon + 540) % 360) / 360 * nx)]
  assert.ok(at(19.6, 179.6) > 800 && at(20.4, 170.3) < -800, `${at(19.6, 179.6)}, ${at(20.4, 170.3)}`)
  assert.ok(Math.abs(sum(b)) < 1e-4 * sum(b, Math.abs))
  flux.advance(300)
  assert.ok(Math.abs(sum(flux.field())) < 1e-3 * sum(flux.field(), Math.abs))
  assert.ok(flux.mean(50, 90) < 0) // 뒤따르는 극성이 극으로 간다
  flux.reset()
  assert.equal(flux.field().every(v => v === 0), true)
})
test('실시간 태양: 새 흑점 무리의 수, 위도, 극성이 주기를 따른다', () => {
  const random = seeded(7), year = n => { const all = []; for (let d = 0; d < 365; d += .5) all.push(...emerge(n * YEAR + d, .5, random)); return all }
  const [early, peak, late, next] = [1.5, 4, 9, 12.5].map(year), mean = list => list.reduce((s, p) => s + Math.abs(p.lat), 0) / list.length
  assert.ok(Math.abs(peak.length / 12 - spotNumber(4.5 * YEAR) / 2.1) < 8, `${peak.length}`)
  assert.ok(peak.length > 2 * early.length && peak.length > 3 * late.length)
  assert.ok(mean(early) > mean(peak) && mean(peak) > mean(late) && mean(early) < 30)
  assert.ok(peak.every(p => p.lead === Math.sign(p.lat)) && next.filter(p => Math.abs(p.lat) > 18).every(p => p.lead === -Math.sign(p.lat)))
  assert.ok(peak.every(p => p.span > 1 && p.span < 18 && Math.abs(p.lon) <= 180 && Math.abs(p.lat) < 50))
})
test('실시간 태양: 실측 지도에서 이어 돌리면 다음 극소기에 양극이 몇 가우스로 서로 반대이고, 다음 주기에 뒤집힌다', () => {
  const half = { nx: nx / 2, ny: ny / 2 }, coarse = Float32Array.from({ length: nx * ny / 4 }, (_, k) => { const p = 2 * Math.floor(k / half.nx) * nx + 2 * (k % half.nx); return (seed[p] + seed[p + 1] + seed[p + nx] + seed[p + nx + 1]) / 4 }) // 빨리 끝나게 성긴 격자로
  const flux = createFlux(half, coarse), start = (head.epochMs - Date.UTC(2019, 11, 1)) / 864e5, random = seeded(11), poles = [] // 북극과 남극의 평균(G)
  for (let t = 0; t < 14 * YEAR; t += 2) {
    flux.advance(2); flux.add(emerge(start + t, 2, random))
    if (t % 700 < 2) poles.push([Math.round((start + t) / YEAR * 10) / 10, +flux.mean(70, 90).toFixed(1), +flux.mean(-90, -70).toFixed(1)])
  }
  const near = y => poles.reduce((a, b) => Math.abs(b[0] - y) < Math.abs(a[0] - y) ? b : a), [, n, s] = near(11.5), [, n2, s2] = near(18.5), note = JSON.stringify(poles)
  assert.ok(n < -1.5 && s > 1.5 && Math.max(-n, s) < 20, note) // 25주기: 북반구에서 뒤따르는 극성이 음이다
  assert.ok(n2 > n + 1 && s2 < s - 1, note)
})
