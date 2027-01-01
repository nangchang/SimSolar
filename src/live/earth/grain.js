// 구름의 잔결을 만드는 3차원 잡음 그림. 어느 쪽으로나 되풀이된다. r: 부드러운 얼룩, g: 둥근 알갱이가 뭉친 꼴(뒤집은 워리 잡음)
import * as THREE from 'three'

const N = 64
export function grainData(n = N) {
  const out = new Uint8Array(2 * n ** 3), hash = (x, y, z, k) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(k + 1, 1274126177); h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 2 ** 32 }
  const cells = [4, 8, 16].map((m, o) => ({ m, at: Float32Array.from({ length: 3 * m ** 3 }, (_, i) => hash(i, o, 7, i % 3)), soft: Float32Array.from({ length: m ** 3 }, (_, i) => hash(i, o, 3, 5)) }))
  for (let z = 0, p = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, p += 2) {
    let r = 0, g = 0
    cells.forEach(({ m, at, soft }, o) => {
      const px = (x + .5) / n * m, py = (y + .5) / n * m, pz = (z + .5) / n * m, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz)
      let near = 4
      for (let k = iz - 1; k <= iz + 1; k++) for (let j = iy - 1; j <= iy + 1; j++) for (let i = ix - 1; i <= ix + 1; i++) {
        const c = 3 * ((((k + m) % m) * m + (j + m) % m) * m + (i + m) % m), dx = i + at[c] - px, dy = j + at[c + 1] - py, dz = k + at[c + 2] - pz, d = dx * dx + dy * dy + dz * dz
        if (d < near) near = d
      }
      g += [.55, .3, .15][o] * (1 - Math.min(1, Math.sqrt(near)))
      let s = 0
      const fx = px - ix, fy = py - iy, fz = pz - iz, e = t => t * t * (3 - 2 * t)
      for (let c = 0; c < 8; c++) s += (c & 1 ? e(fx) : 1 - e(fx)) * (c & 2 ? e(fy) : 1 - e(fy)) * (c & 4 ? e(fz) : 1 - e(fz)) * soft[(((iz + (c >> 2)) % m) * m + (iy + (c >> 1 & 1)) % m) * m + (ix + (c & 1)) % m]
      r += [.6, .28, .12][o] * s
    })
    out[p] = 255 * r; out[p + 1] = 255 * g
  }
  return out
}
export function grain() {
  const t = new THREE.Data3DTexture(grainData(), N, N, N)
  Object.assign(t, { format: THREE.RGFormat, minFilter: THREE.LinearMipmapNearestFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true })
  return t
}
