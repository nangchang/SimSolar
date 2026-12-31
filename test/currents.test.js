import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DAYS, drift, lifeOf, readField } from '../src/currents.js'
import { boostRate, createState } from '../src/state.js'

const file = name => readFileSync(new URL(`../public/currents/${name}`, import.meta.url)), raw = file('earth.bin')
const head = JSON.parse(file('earth.json')), field = readField(head, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const dayOf = (month, date = 15) => Date.UTC(2026, month - 1, date) / 86400000
const at = (lat, lon, month) => { const [u, v] = field.velocity(lon, lat, field.seasonAt(dayOf(month)), [0, 0]); return { speed: Math.hypot(u, v), to: Math.atan2(v, u) * 180 / Math.PI } } // to: 흘러가는 쪽. 동쪽에서 반시계로 도
const flows = (lat, lon, month, to, low, high) => {
  const a = at(lat, lon, month), off = Math.abs((a.to - to + 540) % 360 - 180)
  assert.ok(off < 40 && a.speed > low && a.speed < high, `${lat},${lon} ${month}월: ${a.to.toFixed()}° ${a.speed.toFixed(2)} m/s`)
}

test('해류 자료: 파일의 크기, 바다와 땅', () => {
  assert.equal(raw.length, 4 * head.nx * head.ny)
  for (const [lat, lon] of [[0, -150], [33, 135], [-55, 0], [36, 18]]) assert.ok(field.sea(lon, lat), `${lat},${lon}`)
  for (const [lat, lon] of [[23, 10], [-25, 135], [50, 100], [-85, 0], [85, 0]]) assert.ok(!field.sea(lon, lat), `${lat},${lon}`)
  assert.ok(field.sea(180.2, 0) && field.sea(-179.8, 0)) // 날짜 변경선을 넘어도 이어진다
})
test('해류 자료: 이름난 해류의 방향과 세기', () => {
  flows(26, -79.7, 7, 90, .7, 2) // 플로리다 해류
  flows(32.5, 134, 4, 20, .4, 1.5) // 쿠로시오
  flows(-33.3, 28.7, 1, 225, .4, 1.6) // 아굴라스 해류
  flows(6, -140, 10, 0, .15, .8) // 북적도 반류
  flows(1.5, -120, 10, 180, .3, 1.2) // 남적도 해류
})
test('해류 자료: 소말리아 해류는 여름과 겨울에 반대로 흐른다', () => {
  flows(5, 49.5, 7, 45, .4, 2)
  flows(5, 49.5, 1, 225, .15, 1.5)
})
test('해류의 점: 길은 번호와 차례만으로 정해지고 바다를 벗어나지 않는다', () => {
  const a = new Float32Array(3 * (DAYS + 1)), b = a.slice(), life = lifeOf(0, 500, dayOf(7))
  let moved = 0
  for (let k = 0; k < 500; k++) {
    if (!drift(field, k, life, 500, a)) continue
    drift(field, k + 1, life - 3, 500, b)
    drift(field, k, life, 500, b)
    assert.deepEqual(a, b)
    for (let p = 0; p <= DAYS; p++) assert.ok(field.sea(a[3 * p], a[3 * p + 1]))
    for (let p = 1; p <= DAYS; p++) assert.ok(Math.abs(a[3 * p + 1] - a[3 * p - 2]) < 2) // 하루에 2° 안
    moved += Math.hypot((a[3 * DAYS] - a[0]) * Math.cos(a[1] * Math.PI / 180), a[3 * DAYS + 1] - a[1])
  }
  assert.ok(moved / 500 > 1 && moved / 500 < 20, `${moved / 500}`)
})
test('해류의 점: 차례는 날마다 번호 순서로 넘어간다', () => {
  const day = dayOf(3) + .3, n = 400, before = Array.from({ length: n }, (_, k) => lifeOf(k, n, day)), after = before.map((_, k) => lifeOf(k, n, day + 2))
  const born = after.flatMap((life, k) => life === before[k] ? [] : [k])
  assert.ok(Math.abs(born.length - 2 * n / DAYS) <= 1 && born.at(-1) - born[0] === born.length - 1)
  assert.deepEqual(before.map(x => x + 1), before.map((_, k) => lifeOf(k, n, day + DAYS)))
})
test('해류를 볼 때의 속도: 표면 시점에서만 올리고, 목성을 거쳐 떠나도 처음의 속도로 되돌린다', () => {
  const s = createState({ view: 'free', focusId: 'earth', rate: -3600, showCurrents: false }), go = p => { s.set(p); return s.rate }
  boostRate(s)
  assert.equal(go({ showCurrents: true }), -3600)
  assert.equal(go({ view: 'surface' }), -864000)
  assert.equal(go({ focusId: 'jupiter' }), -21600)
  assert.equal(go({ focusId: 'earth' }), -864000)
  assert.equal(go({ focusId: 'mars' }), -3600)
  assert.equal(go({ focusId: 'earth' }), -864000)
  assert.equal(go({ rate: 86400 }), 86400) // 직접 고르면
  assert.equal(go({ showCurrents: false }), 86400) // 그대로 둔다
})
