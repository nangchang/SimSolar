// 카메라가 천체에서 천체로 날아가는 길. 새 초점이 원점이고 +y 가 위인 좌표를 쓴다. DOM 을 쓰지 않는다.
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

const CLEAR = 1.4, STEPS = 84 // 비켜 갈 거리(반지름의 배수), 길에서 확인할 자리 수
const TURN = 2 * Math.PI

// angle 을 near 에서 반 바퀴 안의 값으로 옮긴다. 도는 기준틀에서 각이 ±180°를 넘어도 길이 반대쪽으로 튀지 않게 한다.
export const unwrap = (angle, near) => angle - TURN * Math.round((angle - near) / TURN)

// from, to: Spherical. 거리는 로그로, 방위와 고도는 각도로 옮긴다. gap: 방위 차이(from − to), lift: 가운데에서 더 올라가는 각도.
export function flightAt(from, to, gap, lift, s, out = new Vector3()) {
  const edge = Math.min(0.05, from.phi, to.phi, Math.PI - from.phi, Math.PI - to.phi) // 극을 넘어가면 위아래가 뒤집힌다
  const phi = from.phi + (to.phi - from.phi) * s - lift * Math.sin(Math.PI * s)
  return out.setFromSphericalCoords(from.radius ** (1 - s) * to.radius ** s, Math.min(Math.PI - edge, Math.max(edge, phi)), to.theta + gap * (1 - s))
}

// eye 에서 원점의 천체를 바로 보는 자세
export const gaze = eye => new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(eye, new Vector3(), new Vector3(0, 1, 0)))

// a 에서의 자세 quat 를 b 로 옮긴다. 원점을 보던 자세면 b 에서도 원점을 본다. 같은 천체 둘레를 돌 때 천체가 옆으로 쏠리지 않게 한다.
export const carry = (quat, a, b) => gaze(b).multiply(gaze(a).invert()).multiply(quat)

// 자세 from 에서 to 로 k(0~1)만큼 돌린다. rel: 앞 프레임까지의 회전(from⁻¹·to)을 담아 두는 Quaternion, 처음에는 단위 회전.
// slerp 는 늘 짧은 쪽으로 돌아서, 도는 도중에 차이가 180°를 넘으면 한 프레임에 반대쪽으로 뒤집힌다. 처음 정한 쪽으로 계속 돈다.
export function turnTo(from, to, k, rel) {
  const r = from.clone().invert().multiply(to)
  if (r.dot(rel) < 0) r.set(-r.x, -r.y, -r.z, -r.w)
  rel.copy(r)
  return from.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(r.x, r.y, r.z).normalize(), 2 * k * Math.acos(Math.min(1, Math.max(-1, r.w)))))
}

// 길이 다른 천체를 지나면 그 위나 아래로 넘어갈 가장 작은 lift. bodies: [{ c: 중심, r }].
// shortcut: 출발할 때 한 번만 정하므로 빠른 재생에서 그 사이 움직인 천체는 길이 아니라 dodge 가 막는다, 그 움직임이 거칠어 보이면 매 프레임 다시 정한다
export function clearLift(from, to, gap, bodies) {
  const ends = [new Vector3().setFromSpherical(from), new Vector3().setFromSpherical(to)], p = new Vector3()
  const walls = bodies.map(({ c, r }) => ({ c, r: Math.min(CLEAR * r, 0.99 * c.distanceTo(ends[0]), 0.99 * c.distanceTo(ends[1])) }))
  let best = 0, least = Infinity
  for (let i = 0; i <= 28; i++) {
    const lift = (i % 2 ? 0.1 : -0.1) * Math.ceil(i / 2) // 0, 0.1, −0.1, … −1.4
    let hits = 0
    for (let k = 1; k < STEPS; k++) {
      flightAt(from, to, gap, lift, MathUtils.smoothstep(k, 0, STEPS), p) // 실제 움직임처럼 양 끝을 촘촘히: 멀리 갈 때는 첫 1/60 에 이미 옆 천체를 지난다
      for (const w of walls) if (p.distanceToSquared(w.c) < w.r * w.r) hits++
    }
    if (hits < least) best = lift, least = hits
    if (!hits) break
  }
  return best
}

// 원점의 천체를 보는 눈 eye 에 다른 천체가 다가와 덮치려 하면 그 가장자리 밖으로 돌려 세운다. 원점까지의 거리는 지킨다.
// 천체 속은 물론 바로 뒤에서 원점이 가려지는 자리에도 두지 않는다. 더 물러나 있으면 놓아둔다.
// low: 천체에서 원점 쪽의 표면 반지름(납작한 행성의 고위도에서는 r 보다 작다). flying: 날아가는 동안에는 천체 속만 피한다.
// 비켜설 각은 두 거리만으로 정한다. 눈과 천체 사이의 거리로 정하면 비켜선 만큼 다음 프레임의 각이 달라져 떨린다.
export function dodge(eye, bodies, flying = false) {
  const d = eye.length()
  for (const { c, r, low = r } of bodies) {
    const far = c.length(), wall = Math.min((flying ? 1.02 : 1.1) * r, (low + far) / 2, far) // 천체에 바짝 붙은 탐사선도 벽 밖에 있게
    const inside = Math.acos(Math.min(1, (d * d + far * far - wall * wall) / (2 * d * far)))
    const behind = !flying && d * d > far * far - wall * wall ? Math.asin(wall / far) * (1 - MathUtils.smoothstep(d, far, far + 1.5 * r)) : 0
    const edge = Math.max(inside, behind)
    const turn = edge - eye.angleTo(c)
    if (turn <= 1e-9) continue
    const axis = c.clone().cross(eye)
    if (axis.length() < 1e-9 * far * d) axis.crossVectors(c, Math.abs(c.y) < 0.9 * far ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)) // 정면으로 다가온다
    eye.applyAxisAngle(axis.normalize(), turn)
  }
  return eye
}

// 원점의 천체를 eye 에서 볼 때 다른 천체가 앞을 가리는가
export const hidden = (eye, bodies) => bodies.some(({ c, r }) => {
  const t = Math.min(1, Math.max(0, c.dot(eye) / eye.lengthSq()))
  return c.distanceTo(eye.clone().multiplyScalar(t)) < 1.1 * r
})

// 원점의 탐사선을 보는 눈의 방향. target 쪽에 있는 겉보기 반지름 size 의 행성이 뒤에 함께 보이고, 그 가장자리가 시선에서 gap 만큼 비켜 있다. target, light(해의 방향)는 단위 벡터.
// 그런 자리들은 target 둘레의 원이다. 탐사선이 가장 밝은 자리(turn = 1)에서 시작해, 화면에 걸친 큰 행성의 가장자리가 낮(햇빛의 세기 0.5)이 될 때까지만 반대쪽으로 돈다.
export function beside(target, light, size, gap) {
  const { sin, cos } = Math, angle = Math.min(Math.PI / 2, size + gap), back = target.clone().negate(), high = light.dot(back)
  const side = light.clone().addScaledVector(back, -high), low = side.length()
  if (low < 1e-3) side.crossVectors(Math.abs(back.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0), back) // 해가 바로 앞이나 뒤에 있다
  side.normalize()
  const lit = (sin(size) * high - 0.5) / (cos(size) * low), clear = (-0.9 - cos(angle) * high) / (sin(angle) * low) // clear: 해가 탐사선 뒤 25° 안에 들지 않게
  const turn = Math.min(1, Math.max(-1, lit, clear))
  if (size > 0.26 && sin(size) * high - cos(size) * low * turn > 0.1) { // 작은 행성은 다 보이고, 돌아도 밤인 행성은 그대로 둔다
    const down = back.clone().cross(side)
    side.multiplyScalar(turn).addScaledVector(down, (down.y > 0 ? -1 : 1) * Math.sqrt(1 - turn * turn)) // 행성이 화면 아래쪽에 오게
  }
  return back.multiplyScalar(cos(angle)).addScaledVector(side, sin(angle))
}
