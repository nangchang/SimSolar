import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { centerOf, createAim } from '../src/menu.js'

test('천체를 둘 자리: 메뉴가 비워 둔 자리의 가운데', () => {
  assert.deepEqual(centerOf(null, 1280, 800), [640, 400])
  assert.deepEqual(centerOf({ left: 222, top: 0, right: 994, bottom: 690 }, 1280, 800), [608, 345])
  assert.deepEqual(centerOf({ left: 0, top: 0, right: 568, bottom: 60 }, 568, 320), [284, 80]) // 자리가 거의 없어도 화면 밖으로 잘리지 않는다
})
test('카메라가 보는 점이 그 자리에 비치고, 크기는 그대로다', () => {
  const room = { left: 222, top: 0, right: 994, bottom: 690 }, camera = new PerspectiveCamera(45), aim = createAim(true)
  camera.position.z = 10
  camera.updateMatrixWorld()
  const px = (...p) => { const v = new Vector3(...p).project(camera); return [(v.x + 1) * 640, (1 - v.y) * 400] }, near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-6, `${a} ${b}`))
  aim(camera, null, 1280, 800)
  const wide = px(1, 0, 0)[0] - px(0, 0, 0)[0]
  const [x] = aim(camera, room, 1280, 800)
  assert.ok(x > 608 && x <= 640) // 여닫을 때는 미끄러져 간다
  const now = createAim(false)
  near(now(camera, room, 1280, 800), [608, 345])
  near(px(0, 0, 0), [608, 345])
  near([px(1, 0, 0)[0] - px(0, 0, 0)[0]], [wide])
})
