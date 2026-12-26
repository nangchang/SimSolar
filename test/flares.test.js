import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { buildFlares, flareLabel, flareLevel, mapAges } from '../src/flares.js'
import { sunL0 } from '../src/ephemeris.js'
import { pick, timeline } from '../src/butterfly.js'

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR
const firstMs = Date.UTC(2001, 0, 1), lastMs = Date.UTC(2001, 0, 11)
const rows = [ // [시작, 최대, 종료, 세기, 위도, 경도] 분
  [0, 10, 20, 2e-6, 10, -30],
  [100, 200, 320, 3e-4, -15, 40], // 오래가는 플레어
  [300, 310, 316, 5e-5, null, null],
  [400, 405, null, 1e-5, 20, 90],
  [9000, 9010, 9020, 1.2e-4, null, null],
  [9100, 9110, 9120, 2e-4, 5, -90],
]
const col = k => rows.map(r => r[k])
const data = {
  firstMs, lastMs, count: rows.length, startMin: col(0), peakMin: col(1), endMin: col(2), flux: col(3), lat: col(4), lon: col(5),
  stats: { riseMin: { C: 8, M: 11, X: 16 }, decayMin: { C: 6, M: 7, X: 9 }, cycle: { minimaYear: [1996.6, 2008.9], periodYears: 11, perDay: { C: [1, 6, 1], M: [0.1, 1, 0.1], X: [0.01, 0.1, 0.01] } } },
}
const regions = [0, 90, 180, 270].map((lon, i) => ({ lat: i % 2 ? 15 : -12, lon, flux: 1 + i }))
const F = buildFlares({ data, regions, epochMs: Date.UTC(2025, 2, 16) }), at = m => firstMs + m * MIN
const angle = (a, b) => Math.abs((a - b + 540) % 360 - 180)
test('나비 그림: 건수는 모든 기록이고 점은 위치가 기록된 것만이며, 누른 자리의 M급 이상을 고른다', () => {
  assert.deepEqual(F.chart.years, { 2001: 6 })
  assert.deepEqual(F.chart.spots.map(s => s.i), [0, 1, 3, 5])
  const x = timeline(F.chart, 400), y = lat => 80 - 62 * lat / 45
  assert.equal(x(firstMs - 1), null)
  assert.equal(pick(F.chart, x(at(200)) + 3, y(-15) - 3, 400).i, 1)
  assert.equal(pick(F.chart, x(at(10)), y(10), 400), null) // C급
  const f = F.show(1)
  assert.deepEqual([f.peakMs, f.lat, f.hasLocation, f.label], [at(200), -15, true, 'X3.0'])
})

test('등급은 버림으로 적는다', () => {
  assert.deepEqual([8.688e-4, 1.464e-3, 1e-4, 9.99e-5, 4.025e-5, 2.9e-5, 1e-6].map(flareLabel), ['X8.6', 'X14.6', 'X1.0', 'M9.9', 'M4.0', 'M2.9', 'C1.0'])
})
test('세기 곡선: 시작 0, 최대 1, 종료 0.5, 수명 끝 0', () => {
  const f = { startMs: 0, peakMs: 10 * MIN, endMs: 20 * MIN, flux: 1e-4 }, L = m => flareLevel(f, m * MIN)
  assert.equal(L(0), 0); assert.equal(L(10), 1); assert.equal(L(20), 0.5); assert.equal(L(170), 0); assert.equal(L(-5), 0)
  for (let m = 0; m < 10; m++) assert.ok(L(m + 1) > L(m))
  for (let m = 10; m < 170; m++) assert.ok(L(m + 1) < L(m))
  const long = { ...f, endMs: 130 * MIN } // 수명을 6시간에서 끊어도 갑자기 꺼지지 않는다
  assert.equal(flareLevel(long, 130 * MIN), 0.5)
  assert.ok(flareLevel(long, 369 * MIN) < 0.001 && flareLevel(long, 369 * MIN) > 0)
})
test('찾기: 겹친 플레어를 모두, 밝은 것부터', () => {
  assert.deepEqual(F.active(at(309)).map(f => f.label), ['X3.0', 'M5.0'])
  assert.deepEqual(F.active(at(381)).map(f => f.peakMs), [200, 310].map(at))
  assert.deepEqual(F.active(at(404)).map(f => f.peakMs), [200, 405].map(at)) // 310 은 수명(최대 + 72분)이 끝났다
  assert.deepEqual(F.active(at(5000)), [])
  const [x] = F.active(at(260))
  assert.deepEqual([x.startMs, x.peakMs, x.endMs, x.source, x.level], [at(100), at(200), at(320), 'GOES', 2 ** -0.5])
  assert.equal(F.active(at(405)).find(f => f.peakMs === at(405)).endMs, at(412)) // 종료 기록이 없으면 등급의 중앙값
})
test('경도: 지구를 향한 자오선 + 서쪽 경도 = 카링턴', () => {
  const x = F.active(at(200)).find(f => f.flux === 3e-4)
  assert.ok(x.hasLocation && x.lat === -15 && angle(x.lon, sunL0(at(200)) + 40) < 1e-9 && x.lon >= 0 && x.lon < 360)
  const m = F.active(at(310)).find(f => f.flux === 5e-5) // 위치 기록 없음: 지구를 향한 활동 영역
  assert.ok(!m.hasLocation && regions.some(r => r.lat === m.lat) && angle(m.lon, sunL0(at(310))) < 90)
})
test('다음과 이전 플레어', () => {
  const step = (ms, dir, min) => F.next(ms, dir, min)?.peakMs
  assert.equal(step(at(0), 1, 1e-4), at(200))
  assert.equal(step(at(200), 1, 1e-4), at(9010)) // 위치 기록이 없어도 건너뛰지 않는다
  assert.equal(step(at(9110), -1, 1e-4), at(9010))
  assert.equal(F.next(at(0), 1, 1e-4).level, 1)
  const later = F.next(at(9110), 1, 1e-4), before = F.next(at(200), -1, 1e-4)
  assert.ok(later.source === '통계' && later.peakMs >= lastMs && later.flux >= 1e-4)
  assert.ok(before.source === '통계' && before.peakMs < firstMs)
  assert.equal(step(before.peakMs, 1, 1e-4), at(200))
  assert.equal(F.next(Date.UTC(2099, 11, 31, 23, 59), 1, 1), null)
  let ms = Date.UTC(1950, 0, 1) // 통계 구간에서도 차례가 어긋나지 않는다
  for (let i = 0; i < 50; i++) { const f = F.next(ms, 1, 1e-5); assert.ok(f.peakMs > ms); assert.equal(step(f.peakMs + 1, -1, 1e-5), f.peakMs); ms = f.peakMs }
})
test('재생하면서 이전·다음을 눌러도 같은 플레어에 갇히지 않는다', () => {
  for (const [dir, drift] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { // drift: 누르는 사이에 시간이 흐르는 방향
    let ms = at(9050), seen = NaN
    const got = [0, 1, 2].map(() => { seen = F.next(ms, dir, 1e-6, seen).peakMs; ms = seen + drift * 3 * MIN; return seen })
    assert.ok((got[1] - got[0]) * dir > 0 && (got[2] - got[1]) * dir > 0, `${dir} ${drift}`)
  }
  assert.equal(F.next(at(500), -1, 1e-6, at(405)).peakMs, at(405)) // 한참 지났으면 지금부터 찾는다
})
test('통계: 시각만의 함수, 기록 구간에는 없음', () => {
  const G = buildFlares({ data, regions, epochMs: Date.UTC(2025, 2, 16) })
  let n = 0
  for (let ms = Date.UTC(1957, 0, 1); ms < Date.UTC(1957, 1, 1); ms += 7 * MIN) {
    const a = F.active(ms); n += a.length
    if (n % 10 === 0) { G.active(ms + 5e9); assert.deepEqual(G.active(ms), a) }
    for (const f of a) assert.ok(f.source === '통계' && !f.hasLocation && f.level > 0 && f.level <= 1 && angle(f.lon, sunL0(f.peakMs)) < 90)
  }
  assert.ok(n > 100)
  for (let m = 1000; m < 8000; m += 50) assert.deepEqual(F.active(at(m)), [])
})
test('지도 나이: 기준 시각 0, 이어짐, 되감기', () => {
  assert.deepEqual(mapAges(5, 5), [0, -10, 0])
  const shift = ms => { const [a, b, w] = mapAges(ms, 0); return a * (1 - w) + b * w }
  for (let h = -500; h < 500; h++) assert.ok(Math.abs(shift(h * HOUR) - shift((h + 1) * HOUR)) < 0.5)
  assert.ok(Math.abs(mapAges(1234.5 * DAY, 0)[0]) <= 5)
})

const real = new URL('../public/sun/', import.meta.url), read = n => JSON.parse(readFileSync(new URL(n, real)))
test('실제 기록: 알려진 X급 플레어', { skip: !existsSync(new URL('loops.json', real)) && 'public/sun 자료 없음' }, () => {
  const d = read('flares.json'), G = buildFlares({ data: d, regions: read('regions.json'), epochMs: read('loops.json').epochMs })
  assert.ok(d.peakMin.every((p, i) => !i || p >= d.peakMin[i - 1]))
  // 등급은 2017년과 2024년 당시 발표(X9.3, X8.7, X9.0)가 아니라 다시 보정한 과학용 값이다.
  for (const [iso, label, lat, west] of [['2017-09-06T12:02Z', 'X14.6', -11, 29.9], ['2024-05-14T16:51Z', 'X8.6', -22.9, 90], ['2024-10-03T12:18Z', 'X8.9', -17, 1.4]]) {
    const ms = Date.parse(iso), [f] = G.active(ms)
    assert.deepEqual([f.peakMs, f.label, f.lat, f.level, f.hasLocation], [ms, label, lat, 1, true])
    assert.ok(angle(f.lon, sunL0(ms) + west) < 1e-9)
    assert.equal(G.next(ms - HOUR, 1, 5e-4).peakMs, ms)
  }
  // 찾아간 플레어(10:48)를 떠나 재생하는 동안 지나친 플레어(11:10)도 건너뛰지 않는다. 거꾸로 재생할 때도 같다.
  const [x1, x24] = ['2003-10-28T10:48Z', '2003-10-28T11:10Z'].map(Date.parse)
  assert.equal(G.next(x24 + 3 * MIN, -1, 1e-4, x1).peakMs, x24)
  assert.equal(G.next(x24 + 3 * MIN, -1, 1e-4, x24).peakMs, x1)
  assert.equal(G.next(x1 - 3 * MIN, 1, 1e-4, x24).peakMs, x1)
})
