import test from 'node:test'
import assert from 'node:assert/strict'
import { ABOUT } from '../src/about.js'
import { BODIES, BODY, COMETS, MIN_MS, MAX_MS, PROBES } from '../src/bodies.js'
import { RATES, rateLabel, rateToStep, stepToSize, sizeToStep, localValue, period, massText, bodyRows, probeRows, spanSide, spanText, eventRate, usable, notes } from '../src/ui.js'

test('시간 속도: 이름과 슬라이더 칸', () => {
  assert.deepEqual([1, 60, 3600, 21600, 86400, 2629800, 31557600].map(rateLabel),
    ['1초/초 (실제 속도)', '1분/초', '1시간/초', '6시간/초', '1일/초', '1개월/초', '1년/초'])
  assert.equal(rateLabel(-21600), '거꾸로 6시간/초')
  assert.equal(rateLabel(-1), '거꾸로 1초/초')
  assert.equal(rateLabel(5400), '1.5시간/초')
  assert.equal(rateLabel(0), '0초/초')
  RATES.forEach((r, i) => { assert.equal(rateToStep(r), i); assert.equal(rateToStep(-r), i); assert.ok(!i || r > RATES[i - 1]) })
  assert.equal(rateToStep(0), 0)
})
test('크기 슬라이더: 어느 칸에서도 화살표 키로 빠져나갈 수 있다', () => {
  for (let x = 0; x <= 100; x++) assert.equal(sizeToStep(stepToSize(x)), x)
  assert.deepEqual([stepToSize(0), stepToSize(100)], [1, 2000])
})
test('현지 시각 문자열은 같은 시각으로 돌아온다', () => {
  for (const ms of [MIN_MS, MAX_MS, Date.UTC(1908, 5, 1, 3, 4, 5), Date.UTC(2026, 11, 23, 14, 29, 49)]) assert.equal(new Date(localValue(ms)).getTime(), ms)
})
test('천체 정보', () => {
  assert.equal(period(0.41354), '9시간 55분')
  assert.equal(massText(1988400), '1.988 × 10³⁰ kg')
  const venus = Object.fromEntries(bodyRows(BODY.venus))
  assert.equal(venus['자전 주기'], '243.02일 (역행)')
  assert.equal(venus['공전 주기'], '224.7일')
  assert.deepEqual(bodyRows(BODY.io).map(r => r[0]), ['반지름', '자전 주기', '공전 주기'])
  assert.ok(!bodyRows(BODY.sun).some(r => r[0] === '공전 주기'))
  assert.equal(bodyRows(BODY.haumea)[0][1], '긴 축 1,161 km<br>중간 축 852 km<br>짧은 축 513 km')
  assert.equal(Object.fromEntries(probeRows(BODY.voyager1))['발사 질량'], '815 kg')
  assert.deepEqual(['parker', 'newhorizons'].map(id => Object.fromEntries(probeRows(BODY[id]))['발사 질량']), ['약 635~685 kg', '약 465~478 kg'])
  assert.equal(Object.fromEntries(bodyRows(BODY.haumea))['표면 중력'], '0.41 m/s²') // 0.4146. 두 번 반올림하면 0.42 가 된다
})
test('소개 글: 모든 천체와 혜성과 탐사선에 있다', () => {
  assert.deepEqual(Object.keys(ABOUT).sort(), [...BODIES, ...COMETS, ...PROBES].map(b => b.id).sort())
})
// 카시니와 보이저 1호의 자료 기간(public/probes/tracks.json 에서 읽은 값)
const CASSINI = { startMs: Date.UTC(1997, 9, 15, 9, 26, 9), endMs: Date.UTC(2017, 8, 15, 10, 31, 58), forecastMs: null }
const VOYAGER1 = { startMs: Date.UTC(1977, 8, 5, 13, 58, 37), endMs: MAX_MS, forecastMs: Date.UTC(1992, 3, 24) }
test('탐사선의 기간: 어느 쪽으로 벗어났는가와 그 문구', () => {
  const { startMs, endMs } = CASSINI, day = ms => new Intl.DateTimeFormat('ko', { dateStyle: 'long' }).format(ms) // 현지 날짜라 시간대마다 다르다
  assert.deepEqual([startMs - 1, startMs, endMs, endMs + 0.5, MIN_MS, MAX_MS].map(ms => spanSide(CASSINI, ms)), [-1, 0, 0, 1, -1, 1])
  assert.equal(spanText(BODY.cassini, CASSINI), `카시니의 궤적 자료는 ${day(startMs)}부터 ${day(endMs)}까지 있습니다.`)
  assert.equal(spanText(BODY.voyager1, VOYAGER1), `보이저 1호의 궤적 자료는 ${day(VOYAGER1.startMs)}부터 있습니다.`) // 볼 수 있는 끝(2100년)까지 이어진다
})
test('사건의 속도: 부호를 지키고, 천체가 1초에 약 1° 넘게 돌지 않는 가장 빠른 칸', () => {
  assert.deepEqual([1, 1 / 60, 1 / 1071, 1 / 11999, 1e-9].map(pace => eventRate(86400, pace)), [1, 1, 10, 120, 3600])
  assert.equal(eventRate(-1, 1 / 1071), -10) // 앞의 사건에서 느려진 속도를 물려받지 않는다
})
test('날짜 칸: 치는 동안의 중간값 가운데 바로 쓸 것', () => {
  const at = (y, m) => Date.UTC(y, m - 1, 15)
  assert.deepEqual([at(2010, 12), at(2017, 12), at(2017, 3), at(1997, 7), at(1997, 12)].map(ms => usable(ms, CASSINI)), [true, false, true, false, true])
  assert.deepEqual([at(2017, 12), Date.parse('0002-12-15T00:00Z'), MIN_MS, MAX_MS, MAX_MS + 1].map(ms => usable(ms, null)), [true, false, true, true, false]) // 탐사선이 아니면 1900~2100년만 본다
})
test('안내문: 해당할 때만 나온다', () => {
  const has = (list, word) => list.some(t => t.includes(word)), v = (ms, size = 1) => notes(BODY.voyager1, ms, size, VOYAGER1)
  assert.ok(has(v(Date.UTC(1992, 3, 24, 1)), '1992년 4월 24일 뒤는 예측') && !has(v(VOYAGER1.forecastMs), '예측')) // 어느 시간대에서도 UTC 날짜
  assert.ok(has(v(Date.UTC(1980, 10, 12)), '대략') && !has(v(Date.UTC(1981, 0, 1)), '대략'))
  assert.ok([1979, 2026].every(y => has(v(Date.UTC(y, 2, 5), 100), '휘어') && !has(v(Date.UTC(y, 2, 5), 10), '휘어'))) // 행성을 떠난 뒤에도 지나온 길에 남는다
  assert.ok(has(notes(BODY.parker, 0, 1, null), '방열판이 태양을') && has(notes(BODY.cassini, 0, 1, CASSINI), '하위헌스') && !has(notes(BODY.cassini, MAX_MS, 1, CASSINI), '예측'))
  assert.ok(has(notes(BODY.pluto, 0, 600), '4분의 1') && has(notes(BODY.haumea, 0, 1), '고리는') && has(notes(BODY.eris, 0, 1), '위성을 포함한') && has(notes(BODY.makemake, 0, 1), '불확실'))
  assert.ok(['earth', 'moon', 'jupiter', 'io'].every(id => has(notes(BODY[id], 0, 600), '한 줄로') && !has(notes(BODY[id], 0, 1), '한 줄로')) && has(notes(BODY.moon, 0, 1), '붉은색')) // 실제 크기에서는 그림자가 제자리에 보인다
  assert.deepEqual([notes(BODY.mars, 0, 600), notes(BODY.sun, 0, 600), notes(BODY.ceres, 0, 600)], [[], [], []])
})
