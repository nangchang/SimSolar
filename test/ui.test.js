import test from 'node:test'
import assert from 'node:assert/strict'
import { BODY, MIN_MS, MAX_MS } from '../src/bodies.js'
import { RATES, rateLabel, rateToStep, stepToSize, sizeToStep, localValue, period, massText, bodyRows } from '../src/ui.js'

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
})
