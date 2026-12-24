import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Spherical, Vector3 } from 'three'
import { beside, carry, clearLift, flightAt, gaze, hidden, turnTo, unwrap } from '../src/flight.js'

const V = (x, y, z) => new Vector3(x, y, z), S = v => new Spherical().setFromVector3(v)
const path = (a, b, bodies) => {
  const from = S(a), to = S(b), gap = unwrap(from.theta - to.theta, 0), lift = clearLift(from, to, gap, bodies)
  return { lift, at: s => flightAt(from, to, gap, lift, s) }
}

test('길의 양 끝은 출발점과 도착점이고, 막는 것이 없으면 들어 올리지 않는다', () => {
  const a = V(-300, 20, 40), b = V(3, 1, 2), { lift, at } = path(a, b, [{ c: V(0, 500, 0), r: 50 }])
  assert.ok(lift === 0)
  assert.ok(at(0).distanceTo(a) < 1e-9 && at(1).distanceTo(b) < 1e-9)
})
test('가운데 있는 천체 밖으로 넘어간다', () => {
  for (const b of [V(5, 1, 0), V(-2, 1, 5), V(0, 1, -5)]) {
    const sun = { c: V(-100, 0, 0), r: 40 }, { at } = path(V(-300, 30, 0), b, [sun])
    for (let s = 0; s <= 1; s += 0.005) assert.ok(at(s).distanceTo(sun.c) > 1.1 * sun.r, `${s}`)
  }
})
test('천체 가까이에서 떠나도 튀지 않는다', () => {
  const big = { c: V(-30, 0, 0), r: 10 }, { at } = path(V(-41.6, 0.5, 0), V(4, 1, 0), [big])
  for (let s = 0; s < 1; s += 0.01) assert.ok(at(s).distanceTo(at(s + 0.01)) < 5)
})
test('방위 차이는 ±180°를 넘어도 이어진다', () => {
  let gap = 3
  for (let a = 3; a < 12; a += 0.4) { gap = unwrap(Math.atan2(Math.sin(a), Math.cos(a)), gap); assert.ok(Math.abs(gap - a) < 0.5) }
})
test('자세: 목표가 도는 동안 차이가 180°를 넘어도 뒤집히지 않는다', () => {
  const Y = V(0, 1, 0), from = new Quaternion(), rel = new Quaternion(), to = a => new Quaternion().setFromAxisAngle(Y, a)
  let last = from
  for (let k = 0; k <= 1; k += 0.02) {
    const q = turnTo(from, to(2.5 + 1.5 * k), k, rel) // 143° → 229°
    assert.ok(q.angleTo(last) < 0.2)
    last = q
  }
  assert.ok(turnTo(from, to(4), 1, rel).angleTo(to(4)) < 1e-6)
})
test('같은 천체 둘레를 돌 때 천체는 화면 가운데에 남는다', () => {
  const a = V(3, 1, 2), roll = 0.4
  const pose = gaze(a).multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), roll)) // 기울어진 채 원점을 보던 자세
  assert.ok(carry(pose, a, a).angleTo(pose) < 1e-6)
  for (const b of [V(-3, 2, 1), V(0, -4, 1), V(-6, -2, -4)]) {
    const q = carry(pose, a, b)
    assert.ok(V(0, 0, -1).applyQuaternion(q).angleTo(b.clone().negate()) < 1e-6)
    assert.ok(Math.abs(q.angleTo(gaze(b)) - roll) < 1e-6)
  }
})
test('다른 천체가 앞을 가리는가', () => {
  assert.ok(hidden(V(10, 0, 0), [{ c: V(5, 1, 0), r: 2 }]))
  assert.ok(!hidden(V(10, 0, 0), [{ c: V(5, 4, 0), r: 2 }])) // 옆
  assert.ok(!hidden(V(10, 0, 0), [{ c: V(-5, 0, 0), r: 2 }])) // 뒤
  assert.ok(!hidden(V(10, 0, 0), [{ c: V(20, 0, 0), r: 2 }])) // 카메라보다 뒤쪽
})
test('탐사선 뒤의 행성: 정한 각만큼 비켜 보이고, 탐사선이나 행성의 낮 쪽에서 보며, 해가 탐사선 바로 뒤에 오지 않는다', () => {
  const dirs = [V(0, 1, 0), V(0, -1, 0)], gap = 0.2
  for (let i = 0; i < 40; i++) dirs.push(new Vector3().setFromSphericalCoords(1, Math.acos(1 - 2 * (i + 0.5) / 40), 2.4 * i))
  let turned = 0
  for (const target of dirs) for (const light of [...dirs, target.clone(), target.clone().negate()]) for (const size of [0.001, 0.2, 0.5, 0.9, 1.4]) {
    const eye = beside(target, light, size, gap), angle = Math.min(Math.PI / 2, size + gap)
    assert.ok(Math.abs(eye.length() - 1) < 1e-9 && Math.abs(eye.clone().negate().angleTo(target) - angle) < 1e-6)
    // 같은 각으로 비켜 보는 자리 가운데 탐사선이 가장 밝은 곳
    const best = Math.max(...Array.from({ length: 72 }, (_, k) => eye.clone().applyAxisAngle(target, k * Math.PI / 36).dot(light)))
    if (eye.dot(light) > best - 0.01) continue
    turned++
    const limb = eye.clone().addScaledVector(target, Math.cos(angle)).normalize().multiplyScalar(-Math.cos(size)).addScaledVector(target, -Math.sin(size)) // 시선에 가장 가까운 가장자리의 법선
    assert.ok(size > 0.26 && limb.dot(light) > 0.1 - 1e-9, `${size} ${limb.dot(light)}`)
    assert.ok(eye.dot(light) > -0.9 - 1e-9)
  }
  assert.ok(turned > 500)
})
