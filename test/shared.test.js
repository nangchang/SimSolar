import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { createBodyGeometry, latLonToVec } from '../src/geo.js'
import { boostRate, createState } from '../src/state.js'

test('타원체: uv 와 위치, 법선이 행성표면위도로 맞는다', () => {
  const q = 54364 / 60268, g = createBodyGeometry(q, 64, 32), { position: p, normal: n, uv } = g.attributes
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z)
    assert.ok(Math.abs(r * r + (y / q) ** 2 - 1) < 1e-5)
    const lat = (uv.getY(i) - 0.5) * 180, v = latLonToVec(lat, (uv.getX(i) - 0.5) * 360)
    assert.ok(Math.abs(Math.asin(n.getY(i)) * 180 / Math.PI - lat) < 0.05)
    if (r > 0.05) assert.ok(Math.hypot(x / r - v.x / Math.hypot(v.x, v.z), z / r - v.z / Math.hypot(v.x, v.z)) < 1e-4)
    if (r > 0.05 && Math.abs(lat) > 1) assert.ok(Math.abs(Math.atan2(y, r) - Math.atan(q * q * Math.tan(lat * Math.PI / 180))) < 1e-4)
  }
})
test('지형: 경도 이음새와 두 극이 닫히고, 고점과 저점의 방향이 원본과 맞는다', () => {
  const { position, uv } = createBodyGeometry().attributes
  // reference/README.md 10번의 달 최고점, 올림푸스산, 라흐마니노프 분지
  for (const [id, lat, lon, extreme] of [['moon', 5.4, -158.7, Math.max], ['mars', 18, -133, Math.max], ['mercury', 27.6, 57, Math.min]]) {
    const data = readFileSync(new URL(`../public/textures/${id}_relief.bin`, import.meta.url))
    const h = new Int16Array(data.buffer, data.byteOffset, data.byteLength / 2)
    assert.equal(h.length, position.count)
    for (let i = 0; i < h.length; i += 257) assert.equal(h[i], h[i + 256])
    for (const pole of [h.slice(0, 257), h.slice(-257)]) assert.equal(new Set(pole).size, 1)
    const i = h.indexOf(extreme(...h))
    assert.ok(Math.abs(uv.getY(i) * 180 - 90 - lat) < 1.5 && Math.abs(uv.getX(i) * 360 - 180 - lon) < 1.5, id)
  }
})
test('접선은 동쪽이고, 법선 × 접선은 북쪽이다', () => {
  const { normal: n, tangent: t } = createBodyGeometry(0.9, 64, 32).attributes, v = [new Vector3(), new Vector3()]
  for (let i = 0; i < n.count; i++) {
    v[0].fromBufferAttribute(n, i); v[1].fromBufferAttribute(t, i)
    assert.ok(Math.abs(v[0].dot(v[1])) < 1e-6 && t.getW(i) === 1)
    assert.ok(v[0].clone().cross(v[1]).y >= -1e-6)
  }
  const lon0 = 16 * 65 + 32, e = v[1].fromBufferAttribute(t, lon0) // 적도, 경도 0°
  assert.ok(Math.abs(n.getX(lon0) - 1) < 1e-6 && Math.abs(e.z + 1) < 1e-6)
})
test('상태: 바뀐 키만 알린다', () => {
  const s = createState({ a: 1, b: 2 }), got = []
  s.subscribe(k => got.push(k)); s.set({ a: 1, b: 3 }); s.set({ a: 1 })
  assert.deepEqual(got, [['b']])
})
test('표면 시점의 속도: 목성·토성에 들어갈 때 올리고, 손대지 않았으면 나올 때 되돌린다', () => {
  const s = createState({ view: 'free', focusId: 'earth', rate: -3600, labels: true }), go = p => { s.set(p); return s.rate }
  boostRate(s)
  assert.equal(go({ view: 'surface' }), -3600)
  assert.equal(go({ focusId: 'jupiter' }), -21600)
  assert.equal(go({ focusId: 'saturn' }), -21600)
  assert.equal(go({ focusId: 'sun', view: 'free' }), -3600)
  assert.equal(go({ focusId: 'jupiter', view: 'surface' }), -21600)
  assert.equal(go({ rate: 60 }), 60) // 직접 낮추면 다시 올리지 않고
  assert.equal(go({ labels: false }), 60)
  assert.equal(go({ view: 'free' }), 60) // 나올 때도 그대로 둔다
  s.set({ rate: 86400 })
  assert.equal(go({ view: 'surface' }), 86400) // 이미 빠르면 그대로
  assert.equal(go({ view: 'free' }), 86400)
  s.set({ rate: 3600 })
  assert.equal(go({ view: 'surface' }), 21600)
  assert.equal(go({ rate: -21600 }), -21600)
  assert.equal(go({ view: 'free' }), -3600) // 거꾸로만 바꾼 것은 속도를 고른 것이 아니다
  s.set({ view: 'surface' }); s.set({ rate: 43200 }); s.set({ rate: 21600 })
  assert.equal(go({ view: 'free' }), 21600) // 다른 속도를 거쳐 직접 고른 6시간/초는 지킨다
})
