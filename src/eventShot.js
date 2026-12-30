// 사건을 골랐을 때만 쓰는 구도. 경과 시간은 실제 시계 대신 시간 막대에서 읽는다.
import { MathUtils, Vector3 } from 'three'
import { AHEAD, PAST } from './era.js'
import { SPENT, END } from './future/clock.js'
import { IMPACT } from './past/clock.js'
import { scaledPositionKm } from './scale.js'

const smooth = MathUtils.smoothstep, up = new Vector3(0, 1, 0)
export function eventShot(event, era) {
  const { t, target, focus, lead = 1 } = event, at = era.secondsAt(t)
  const sink = !!target && era === AHEAD && era.eatenBy(target) === 'sun'
  const dark = era === AHEAD && t === END * .9, core = era === AHEAD && t === SPENT
  const growing = focus === 'jupiter' && t < 1
  const end = target ? 1.8 : growing ? 27 : 12
  const shot = { event, era, target, sink, end, speed: 1, aim: null }
  shot.update = now => {
    const s = shot.s = era.secondsAt(now) - at
    if (s < -lead - .01 || s > end) return false
    // 1초 남짓인 접촉 구간은 느리게 통과하고 잔광이 가라앉으면 원래 빠르기로 돌아간다.
    if (target) shot.speed = sink ? .16 + .84 * smooth(Math.abs(s + 1.1), .5, 1.8) : .45 + .55 * smooth(Math.abs(s + 1.5), 1, 2)
    return true
  }
  // 사라진 뒤에도 마지막 방향과 궤적을 잠시 남긴다. 거리 압축까지 본 화면과 같다.
  shot.point = (s, opts) => {
    const ms = era.toMs(era.line.timeAt((at + Math.min(s, -.001)) / era.line.total))
    const [x, y, z] = scaledPositionKm(target, ms, opts)
    return new Vector3(x, z, -y).multiplyScalar(.001)
  }
  shot.eye = (it, opts, width, system) => {
    const s = shot.s, r = it.r, far = k => k * r / width
    if (target) {
      const release = smooth(s, -.25, end), p = shot.point(s, opts)
      if (sink) {
        // 태양의 가장자리를 비스듬히 내려다본다. 행성이 잠기면 시선은 접촉 지점에 남는다.
        const normal = shot.point(Math.min(s, -1), opts).normalize()
        const tangent = up.clone().cross(normal).normalize()
        shot.aim = normal.clone().multiplyScalar(Math.max(r, p.length()) * (1 - release))
        return normal.multiplyScalar(1.14 * r).addScaledVector(tangent, far(.46)).addScaledVector(up, far(.2)).multiplyScalar(1 + 2.3 * release)
      }
      const leaving = smooth(s, -2.6, -.35)
      shot.aim = p.clone().multiplyScalar((.65 - .26 * leaving) * (1 - release))
      const distance = (1.4 + .85 * leaving) * p.length() / width
      return new Vector3(.2, 1, -.37).setLength(MathUtils.lerp(distance, system * 3 / width, release)).add(shot.aim)
    }
    if (focus === 'sun') {
      if (t < 0) return new Vector3(.2, .25, -1).setLength(system * (2.7 - .88 * smooth(s, 0, 6)) / width)
      if (core || dark) return new Vector3(.3, .18, 1).setLength(far(core ? 5.1 - 1.6 * smooth(s, 0, 8) : 3.9))
      return null
    }
    if (era === PAST && t === IMPACT) return null
    const eye = new Vector3(...it.pos).negate().normalize().applyAxisAngle(up, .29)
    eye.y += .18
    let distance = 3.85
    if (growing) eye.y += .35
    if (focus === 'saturn') {
      const pole = up.clone().applyQuaternion(it.spin.quaternion)
      eye.addScaledVector(pole, .65 - eye.dot(pole))
      distance = 7.5
    }
    if (focus === 'pluto' || focus === 'jupiter' && !growing) {
      eye.y += 1.25
      distance = focus === 'pluto' ? 9 : 7.4
    } else if (growing) distance = 4.6 + 8 * Math.exp(-s * .24)
    return eye.setLength(far(distance))
  }
  return shot
}
