import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BODY } from '../src/bodies.js'
import { iceAngle } from '../src/ringIce.js'
import { createRing } from '../src/shading.js'

test('고리 안쪽이 더 빠르게 공전하고, 시선을 한 바퀴 돌려도 같은 입자가 보인다', () => {
  const speed = r => iceAngle(r, 1, 0, 0, 16000)
  assert.ok(Math.abs(100000 * speed(100000) - 19.48) < 0.02)
  assert.ok(Math.abs(speed(85000) / speed(130000) - (130000 / 85000) ** 1.5) < 1e-10)
  for (const reach of [16000, 5]) {
    const angle = eye => iceAngle(97000, -2208988800, 0.27, eye, reach)
    assert.ok(Math.abs(angle(0) - angle(2 * Math.PI)) < 1e-9)
  }
})

test('근접 입자는 토성 자전과 따로 돌고, 시각을 되돌리면 같은 자리에 온다', () => {
  const camera = new THREE.PerspectiveCamera(), rings = { value: 1 }
  const { mesh, update } = createRing({ rings })
  const ice = mesh.children[0], g = ice.geometry
  camera.position.set(5, 0, 0)
  update(camera, 0, 720, 0)
  assert.ok(!ice.visible && !g.attributes.position)
  camera.position.set(1.8, 0.04, 0)
  const sample = t => {
    update(camera, t, 720, 1)
    assert.ok(ice.visible && g.drawRange.count > 0)
    return g.attributes.position.array.slice(0, 3 * g.drawRange.count)
  }
  const first = sample(0)
  assert.notDeepEqual(sample(1), first)
  assert.deepEqual(sample(0), first)
  mesh.rotation.y = 0.35
  const next = sample(0)
  assert.equal(next.length, first.length)
  const v = new THREE.Vector3()
  for (let i = 0; i < next.length; i += 3) {
    v.fromArray(next, i).applyQuaternion(mesh.quaternion)
    assert.ok(Math.hypot(v.x - first[i], v.z - first[i + 2]) < 1e-6)
    assert.ok(Math.abs(v.y) * BODY.saturn.radiusKm[0] <= 0.005)
  }
  update(camera, 0, 720, 86400)
  assert.ok(!ice.visible)
  rings.value = 0
  update(camera, 0, 720, 0)
  assert.ok(!ice.visible)
})
