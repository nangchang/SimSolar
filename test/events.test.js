import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { AHEAD, PAST } from '../src/era.js'
import { eventShot } from '../src/eventShot.js'
import { cassiniParts, createEventDust } from '../src/eventDust.js'
import { EVENTS as past } from '../src/past/text.js'
import { EVENTS as future } from '../src/future/text.js'
import { faceAt, extrasAt } from '../src/past/look.js'
import { scaledRadii } from '../src/scale.js'

const time = (era, event, dt) => era.line.timeAt((era.secondsAt(event.t) + dt) / era.line.total)
test('사건의 시작과 끝 사이에 과정이 보인다', () => {
  for (const [start, end] of [[8, 8.15], [62, 68], [800, 1000], [3847, 3850.3], [4400, 4410]]) {
    assert.ok(PAST.secondsAt(end) - PAST.secondsAt(start) > 2, start)
  }
  assert.deepEqual([4400, 4405, 4410].map(t => Math.round(extrasAt(t).rings * 100)), [0, 50, 100])
  assert.ok(faceAt('moon', 950).lava > 0)
  assert.equal(faceAt('moon', 1267).lava, undefined)
})
test('사건을 열 때 재생 속도가 양수이고 구간 밖으로 가면 추적이 끝난다', () => {
  for (const [era, events] of [[PAST, past], [AHEAD, future]]) for (const e of events) {
    const shot = eventShot(e, era)
    assert.ok(shot.update(time(era, e, -(e.lead ?? 1))), e.name)
    assert.ok(shot.speed > 0 && shot.speed <= 1)
    assert.equal(shot.update(era === PAST ? 4567.3 : 0), false, e.name)
  }
})
test('삼켜지는 행성은 접촉 직전까지 시선 중앙에 있고 이탈 궤적은 되감아도 같다', () => {
  for (const [era, events] of [[PAST, past], [AHEAD, future]]) for (const e of events.filter(e => e.target)) {
    const shot = eventShot(e, era)
    for (const opts of [{ sizeScale: 600, distPower: .5 }, { sizeScale: 1, distPower: 1 }]) {
      const sample = dt => {
        const t = time(era, e, dt)
        assert.ok(shot.update(t))
        const r = scaledRadii(opts, era.toMs(t)).sun / 1000
        const eye = shot.eye({ r }, opts, 1, 1000)
        assert.ok(eye.length() > r)
        if (shot.sink && dt < -1.2) assert.ok(shot.aim.distanceTo(shot.point(dt, opts)) < 1e-4)
        return [shot.speed, ...eye, ...shot.aim]
      }
      const before = sample(-2)
      assert.ok(sample(-1)[0] < 1)
      sample(.5)
      assert.deepEqual(sample(-2), before)
    }
  }
})
test('시대를 오갈 때 지구의 비와 가스 입자를 섞지 않는다', () => {
  const group = new Group(), earth = { group, spin: new Group(), here: true, screen: { r: 80 }, r: 1 }
  const draw = createEventDust({ earth, sun: { group: new Group() }, cassini: {} })
  draw(PAST, 64, 0, 1, 500)
  const [rain] = group.children
  draw(AHEAD, time(AHEAD, future.find(e => e.target === 'earth'), -2), 0, 1, 500)
  const gas = group.children[1]
  assert.ok(gas.visible && !rain.visible)
  draw(PAST, 64, 0, 1, 500)
  assert.ok(rain.visible && !gas.visible)
  draw(null, null, 0, 1, 500)
  assert.ok(!rain.visible && !gas.visible)
})
test('카시니의 분해 전으로 돌아오면 부품의 위치와 빛이 원래대로다', () => {
  const part = new Mesh(undefined, new MeshStandardMaterial())
  const entry = cassiniParts(part), wind = new Vector3(1, 0, 0)
  entry(3, wind)
  assert.ok(part.position.x > 0 && part.material.emissive.r > 0)
  entry(Infinity, wind)
  assert.ok(part.position.length() === 0 && part.scale.x === 1 && part.rotation.z === 0)
  assert.equal(part.material.emissive.r, 0)
})
