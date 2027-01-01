// 바람이 끄는 윗바다. 따뜻한 윗물 한 층(수온약층까지)이 찬 아랫물 위에 떠 있다고 보고 그 층의 흐름과 두께를 푼다(1.5층 모형, 겉물은 Zebiak & Cane 1987 처럼 따로 더한다).
// 격자는 C 격자: h 와 바람은 칸 가운데, u 는 동쪽 변, v 는 북쪽 변. 행은 남쪽부터, 첫 칸은 서경 180°부터. three.js 와 DOM 을 쓰지 않는다.
const A = 6371e3, RAD = Math.PI / 180, SPIN = 2 * 7.2921e-5, RHO = 1025
export const STEP_HOURS = 2
export const DEPTH = 200, SPEED = 2.7 // 윗물의 두께(m), 층의 물결이 가는 빠르기(m/s)
const SKIN = 25, SKIN_DRAG = 1 / (2 * 86400) // 바람이 바로 끄는 겉물의 두께와 마찰
const DRAG = 1 / (500 * 86400), RELAX = 1 / (30 * 365 * 86400) // 흐름과 두께가 사그라지는 빠르기
const VISCOSITY = 2e4
const ROWS = 36

// head: { nx, ny, south(첫 칸의 아래쪽 위도), step(도) }. wet: 바다면 1. tx, ty: 평년의 바람이 끄는 힘(N/m²)
export function createSea({ nx, ny, south, step }, { wet, tx, ty, start }) {
  const n = nx * ny, d = step * RAD, dt = STEP_HOURS * 3600, G = SPEED ** 2 / DEPTH
  const lat = Float64Array.from({ length: ny }, (_, j) => south + (j + .5) * step), cos = lat.map(l => Math.cos(l * RAD)), cosN = lat.map(l => Math.cos((l + step / 2) * RAD))
  const f = lat.map(l => SPIN * Math.sin(l * RAD)), fN = lat.map(l => SPIN * Math.sin((l + step / 2) * RAD))
  const h = new Float32Array(n), u = new Float32Array(n), v = new Float32Array(n), h2 = new Float32Array(n), uOld = new Float32Array(n), vOld = new Float32Array(n)
  const fx = new Float32Array(n), fy = new Float32Array(n), skinU = new Float32Array(n), skinV = new Float32Array(n)
  const east = Int32Array.from({ length: n }, (_, k) => k % nx === nx - 1 ? k + 1 - nx : k + 1), west = Int32Array.from({ length: n }, (_, k) => k % nx ? k - 1 : k - 1 + nx)
  const openU = Uint8Array.from({ length: n }, (_, k) => wet[k] & wet[east[k]]), openV = Uint8Array.from({ length: n }, (_, k) => k + nx < n ? wet[k] & wet[k + nx] : 0)
  // 점성은 격자가 좁아지는 높은 위도에서 줄여 안정하게 한다
  const nu = cos.map(c => VISCOSITY * Math.min(1, c * 1.3))
  // 무역풍(적도 쪽 동풍)과 편서풍(중위도)의 세기를 곱한다. 위도 25~35° 에서 갈린다
  function blow(trade, westerly) {
    for (let j = 0; j < ny; j++) {
      const t = Math.min(1, Math.max(0, (Math.abs(lat[j]) - 25) / 10)), g = trade + (westerly - trade) * t * t * (3 - 2 * t)
      for (let k = j * nx; k < j * nx + nx; k++) {
        fx[k] = g * tx[k]; fy[k] = g * ty[k]
        // 겉물: 마찰과 전향력과 바람이 맞선다
        const a = SKIN_DRAG, b = f[j], den = (a * a + b * b) * RHO * SKIN
        skinU[k] = wet[k] ? (a * fx[k] + b * fy[k]) / den : 0
        skinV[k] = wet[k] ? (a * fy[k] - b * fx[k]) / den : 0
      }
    }
  }
  let odd = false
  function momentumU(j) {
    const dx = A * cos[j] * d, dy = A * d, kx = nu[j] / (dx * dx), ky = nu[j] / (dy * dy), keep = 1 - dt * DRAG
    for (let k = j * nx, e = k + nx; k < e; k++) {
      if (!openU[k]) continue
      const r = east[k], s = j ? k - nx : -1, t = j < ny - 1 ? k + nx : -1, o = uOld[k]
      const across = .25 * (v[k] + v[r] + (j ? v[k - nx] + v[r - nx] : 0))
      const rub = kx * (uOld[east[k]] + uOld[west[k]] - 2 * o) + ky * ((t < 0 ? 0 : uOld[t]) + (s < 0 ? 0 : uOld[s]) - 2 * o)
      u[k] = o * keep + dt * (f[j] * across - G * (h[r] - h[k]) / dx + (fx[k] + fx[r]) / (2 * RHO * DEPTH) + rub)
    }
  }
  function momentumV(j) {
    const dx = A * cosN[j] * d, dy = A * d, kx = nu[j] / (dx * dx), ky = nu[j] / (dy * dy), keep = 1 - dt * DRAG
    for (let k = j * nx, e = k + nx; k < e; k++) {
      if (!openV[k]) continue
      const o = vOld[k], t = k + nx, s = k - nx, across = .25 * (u[k] + u[west[k]] + u[t] + u[west[t]])
      const rub = kx * (vOld[east[k]] + vOld[west[k]] - 2 * o) + ky * ((t < n ? vOld[t] : 0) + (s < 0 ? 0 : vOld[s]) - 2 * o)
      v[k] = o * keep + dt * (-fN[j] * across - G * (h[t] - h[k]) / dy + (fy[k] + fy[t]) / (2 * RHO * DEPTH) + rub)
    }
  }
  function thickness(j) {
    const ax = dt * DEPTH / (A * cos[j] * d), keep = 1 - dt * RELAX, cs = j ? cosN[j - 1] : 0
    for (let k = j * nx, e = k + nx; k < e; k++) if (wet[k]) h[k] = h[k] * keep - ax * (u[k] - u[west[k]] + cosN[j] * v[k] - (j ? cs * v[k - nx] : 0))
  }
  function* advance() {
    for (let j = 0; j < ny; j++) { thickness(j); if (j % ROWS === ROWS - 1) yield }
    uOld.set(u); vOld.set(v)
    // 전향력은 u 와 v 를 번갈아 먼저 풀어 치우치지 않게 한다
    for (const part of odd ? [momentumV, momentumU] : [momentumU, momentumV]) { for (let j = 0; j < ny; j++) { part(j); if (j % ROWS === ROWS - 1) yield } }
    odd = !odd
  }
  const col = lon => ((Math.floor((lon + 180) / step) % nx) + nx) % nx, rowOf = l => Math.floor((l - south) / step)
  let todo = null
  const sea = {
    nx, ny, h, u, v, skinU, skinV, wet, steps: 0,
    get days() { return sea.steps * STEP_HOURS / 24 },
    blow,
    step() { todo ??= advance(); while (!todo.next().done); todo = null; sea.steps++ },
    isSea: (lon, l) => { const j = rowOf(l); return j >= 0 && j < ny && !!wet[j * nx + col(lon)] },
    // 겉물의 흐름(m/s)을 out 에 적는다. 땅인 칸은 빼고 섞는다
    velocity(lon, l, out) {
      const x = (lon + 180) / step - .5, y = (l - south) / step - .5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
      let su = 0, sv = 0, t = 0
      for (let c = 0; c < 4; c++) {
        const r = j + (c >> 1), q = (((i + (c & 1)) % nx) + nx) % nx, k = r * nx + q
        if (r < 0 || r >= ny || !wet[k]) continue
        const w = (c & 1 ? a : 1 - a) * (c >> 1 ? b : 1 - b)
        su += w * ((u[k] + u[west[k]]) / 2 + skinU[k]); sv += w * ((v[k] + (r ? v[k - nx] : 0)) / 2 + skinV[k]); t += w
      }
      out[0] = t ? su / t : 0; out[1] = t ? sv / t : 0
      return out
    },
    // 윗물 두께가 평소와 다른 만큼의 평균(m)
    mean(lon0, lon1, lat0, lat1) {
      let s = 0, t = 0
      for (let j = Math.max(0, rowOf(lat0)); j <= Math.min(ny - 1, rowOf(lat1)); j++) for (let i = col(lon0); i !== col(lon1); i = (i + 1) % nx) { const k = j * nx + i; if (wet[k]) s += cos[j] * h[k], t += cos[j] }
      return s / t
    },
    reset() {
      todo = null; odd = false; sea.steps = 0
      for (const [a, b] of [[h, start?.h], [u, start?.u], [v, start?.v]]) b ? a.set(b) : a.fill(0)
      blow(1, 1)
    },
  }
  sea.reset()
  return sea
}
