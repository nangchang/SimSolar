import * as THREE from 'three'
// 천체 고정 좌표계(spin): +y 북극, +x 경도 0°, −z 동경 90°.
export function latLonToVec(latDeg, lonEastDeg, r = 1, out = new THREE.Vector3()) {
  const p = latDeg * Math.PI / 180, l = lonEastDeg * Math.PI / 180
  return out.set(r * Math.cos(p) * Math.cos(l), r * Math.sin(p), -r * Math.cos(p) * Math.sin(l))
}
// 적도 반지름 1, 극 반지름 ratio 인 회전 타원체. uv.y 는 행성표면위도(planetographic)에 비례하고 uv.x=0.5 가 경도 0°.
export function createBodyGeometry(ratio = 1, lonSegs = 256, latSegs = 128) {
  const g = new THREE.SphereGeometry(1, lonSegs, latSegs)
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  const east = new THREE.BufferAttribute(new Float32Array(4 * p.count), 4) // 접선. 없으면 three.js 가 동서 방향 요철을 적도에서 절반으로 그린다
  for (let i = 0; i < p.count; i++) {
    const phi = (uv.getY(i) - 0.5) * Math.PI, c = Math.cos(phi), s = Math.sin(phi)
    const k = 1 / Math.hypot(c, ratio * s) // 법선이 위도 phi 인 타원체 위의 점
    const row = Math.floor(i / (lonSegs + 1)), l = ((i - row * (lonSegs + 1)) / lonSegs - 0.5) * 2 * Math.PI
    p.setXYZ(i, c * k * Math.cos(l), ratio * ratio * s * k, -c * k * Math.sin(l))
    n.setXYZ(i, c * Math.cos(l), s, -c * Math.sin(l))
    east.setXYZW(i, -Math.sin(l), 0, -Math.cos(l), 1)
  }
  g.setAttribute('tangent', east)
  g.computeBoundingSphere()
  return g
}
