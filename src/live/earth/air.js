// 지구의 바람을 실시간으로 푼다. 대류권을 한 층으로 보고, 구면 위에서 (회전 + 지구 자전)을 흐름에 실어 옮긴다(등가 순압 와도 방정식).
// 태풍은 격자(적도에서 78km)보다 속이 잘아서, 바깥 소용돌이만 격자에 두고 중심의 자리와 세기는 따로 센다. 상수와 출발 상태는 tools/live_earth.py, 검증은 reference/README.md 26번.
// 행은 남쪽부터, 가운데가 경도 0°. 회전의 단위는 1e-5/s, 속도는 m/s, 길이는 m. three.js 와 DOM 을 쓰지 않아 test/live-earth.test.js 가 그대로 돌려 본다.
const A = 6371e3, UNIT = 1e-5, RAD = Math.PI / 180, SPIN = 2 * 7.2921e-5, WAVES = 170 // WAVES: 이보다 잔 동서 물결은 풀지 않는다
export const STEP_HOURS = .5
const ROWS = 32 // 한 번에 이만큼의 줄을 풀고 쉰다(여러 프레임에 나눠 돌린다)
const DRAG_DAYS = 15, CLIMATE_DAYS = 20, FADE_LAT = 84 // 바람이 느려지는 때, 평년의 바람으로 돌아가는 때, 극점 둘레에서 바람을 줄이기 시작하는 위도
export const GALE = 15 // 강풍 반지름을 재는 바람(m/s)
const CORE = 110e3 // 격자에 두는 소용돌이의 크기(가우스의 시그마)

// 복소수 푸리에 변환(Stockham, 길이 2^k). re, im 을 제자리에서 바꾼다
export function createFFT(n) {
  const cos = Float64Array.from({ length: n }, (_, k) => Math.cos(2 * Math.PI * k / n)), sin = Float64Array.from({ length: n }, (_, k) => Math.sin(2 * Math.PI * k / n))
  const r2 = new Float64Array(n), i2 = new Float64Array(n)
  return (re, im, sign) => {
    let a = re, b = im, c = r2, d = i2
    for (let half = n / 2, span = 1; half >= 1; half /= 2, span *= 2) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * span], wi = sign * sin[k * span]
        for (let j = 0; j < span; j++) {
          const p = span * k + j, q = p + n / 2, o = 2 * span * k + j, xr = a[p] - a[q], xi = b[p] - b[q]
          c[o] = a[p] + a[q]; d[o] = b[p] + b[q]
          c[o + span] = xr * wr - xi * wi; d[o + span] = xr * wi + xi * wr
        }
      }
      [a, b, c, d] = [c, d, a, b]
    }
    if (a !== re) re.set(a), im.set(b)
  }
}

// 바다 온도(°C)에서 태풍이 오를 수 있는 바람의 끝(m/s): DeMaria & Kaplan(1994). 26° 아래에서는 20°까지 0으로 줄인다(고른 값)
// warm: 평소보다 데운 만큼(°C). 바다만 데우면 1°C에 7.5m/s, 하늘까지 함께 데우면 1m/s 씩 는다(Ramsay & Sobel 2011). 하늘까지 데우면 태풍이 살 수 있는 수온의 문턱도 함께 오른다
// local: 엘니뇨나 라니냐로 그곳이 열대의 평균보다 더 더워진 만큼(°C). 바다만 데운 것과 같다
export const limitOf = (sst, warm = 0, whole = false, local = 0) => Math.max(0, 28.2 + 55.8 * Math.exp(.1813 * (sst - 30)) + warm * (whole ? 1 : 7.5) + local * 7.5) * Math.min(1, Math.max(0, (sst + (whole ? 0 : warm) + local - 20) / 6))
// dt 시간 뒤의 세기(m/s). 바다: LGEM(DeMaria 2009)의 꼴 dV/dt = V(κ - (V/한계)^2.5/24), 육지: 시간당 0.095씩 13.75 m/s 로(Kaplan & DeMaria 1995)
const GROW = .02 // κ(1/시간). 가로막는 것이 적은 태풍의 값을 골랐다
const CALM = 8, TEAR = .002 // 위아래 바람의 차이(시어)가 CALM(m/s)을 넘으면 1m/s마다 κ 가 TEAR 씩 준다. 18m/s면 자라지 못한다(고른 값)
export function strengthen(v, sst, land, hours, warm, whole, local, shear = 0) {
  const top = limitOf(sst, warm, whole, local), sea = Math.max(-.06, GROW - TEAR * Math.max(0, shear - CALM) - (top > 1 ? (v / top) ** 2.5 : 9) / 24) * v, dry = -.095 * Math.max(0, v - 10)
  return Math.max(0, v + hours * (sea * (1 - land) + dry * land))
}

// head: { nx, ny }. fields: start(출발 회전, 동서 평균 포함), climate(평년), sst(°C), land(0~1)
// shearU, shearV: 200hPa 바람에서 850hPa 바람을 뺀 것(8~10월 평년, m/s). nino-: 동태평양 수온 1°C마다의 변화. 이 여섯은 coarse 격자이고 없어도 된다
export function createAir({ nx, ny }, { start, climate, sst, land, shearU, shearV, ninoShearU, ninoShearV, ninoSst, ninoCurl }, { coarse: { nx: cx, ny: cy } = {}, random = Math.random, longRange = 1, weather = true } = {}) {
  const dl = 2 * Math.PI / nx, dp = Math.PI / ny, dt = STEP_HOURS * 3600, n = nx * ny
  const lat = Float64Array.from({ length: ny }, (_, j) => (j + .5) * dp - Math.PI / 2), cos = lat.map(Math.cos), edge = Float64Array.from({ length: ny + 1 }, (_, j) => Math.max(0, Math.cos(j * dp - Math.PI / 2)))
  const polar = lat.map(p => { const t = Math.min(1, Math.max(0, (90 - Math.abs(p) / RAD - 1) / (90 - FADE_LAT))); return t * t * (3 - 2 * t) })
  const rowMean = a => Float64Array.from({ length: ny }, (_, j) => { let s = 0; for (let i = 0; i < nx; i++) s += a[j * nx + i]; return s / nx })
  // 동서 평균 바람은 출발한 때의 것을 그대로 둔다: -(1/(a cos)) d(U cos)/dlat = 평균 회전
  const mean = rowMean(start), wind = new Float64Array(ny), edgeWind = new Float64Array(ny + 1)
  for (let j = 0, s = 0; j < ny; j++) { s -= mean[j] * UNIT * A * cos[j] * dp; edgeWind[j + 1] = s }
  const leak = edgeWind[ny] // 온 지구의 합은 0이어야 한다. 남은 것은 넓이에 고르게 뺀다
  for (let j = 0; j <= ny; j++) edgeWind[j] -= leak * (1 + Math.sin(j * dp - Math.PI / 2)) / 2
  for (let j = 0; j < ny; j++) wind[j] = (edgeWind[j] + edgeWind[j + 1]) / 2 / cos[j] * polar[j]
  const back = Float64Array.from({ length: ny }, (_, j) => SPIN * Math.sin(lat[j]) / UNIT + mean[j]) // 배경: 지구 자전 + 평균류의 회전
  const eddy = a => { const m = rowMean(a), o = new Float32Array(n); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) o[j * nx + i] = a[j * nx + i] - m[j]; return o }
  const first = eddy(start), usual = climate && eddy(climate)

  const rough = (f, lon, deg) => { // 성긴 격자를 읽는다
    if (!f || !cx) return 0
    const x = (lon + 180) / 360 * cx - .5 + cx, y = Math.min(cy - 1.001, Math.max(0, (deg + 90) / 180 * cy - .5)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, o = j * cx, l = i % cx, r = (i + 1) % cx
    return (f[o + l] * (1 - a) + f[o + r] * a) * (1 - b) + (f[o + cx + l] * (1 - a) + f[o + cx + r] * a) * b
  }
  const bend = ninoCurl && eddy(Float32Array.from({ length: n }, (_, k) => rough(ninoCurl, (k % nx + .5) * 360 / nx - 180, (Math.floor(k / nx) + .5) * 180 / ny - 90))) // 엘니뇨 1°C가 태풍을 미는 바람을 바꾸는 만큼

  // 위도 방향 삼중대각: 동서 물결 m 마다 (∇² - F) 를 미리 갈라 둔다. F 는 아주 긴 물결이 서쪽으로 내달리지 않게 한다(Cressman 1958)
  const M = WAVES + 1, up = new Float64Array(ny * M), pivot = new Float64Array(ny * M), low = new Float64Array(ny), high = new Float64Array(ny)
  for (let j = 0; j < ny; j++) {
    const k = 1 / (A * A * cos[j] * dp * dp), F = longRange * (SPIN * Math.sin(lat[j])) ** 2 / (9.81 * 8000)
    low[j] = k * edge[j]; high[j] = k * edge[j + 1]
    for (let m = 0; m < M; m++) {
      const di = -(low[j] + high[j]) - F - (m / (A * cos[j])) ** 2 - (m ? 0 : 1e-12)
      pivot[j * M + m] = 1 / (di - (j ? low[j] * up[(j - 1) * M + m] : 0))
      up[j * M + m] = high[j] * pivot[j * M + m]
    }
  }
  const fft = createFFT(nx), re = new Float64Array(nx), im = new Float64Array(nx), sr = new Float64Array(ny * M), si = new Float64Array(ny * M)
  const psi = new Float32Array(n)
  // 회전 q 에서 바람 u, v (동서 평균 포함)
  function* solve(q, u, v) {
    for (let j = 0; j < ny; j += 2) { // 실수 두 줄을 복소수 한 줄로 묶어 변환한다
      for (let i = 0; i < nx; i++) re[i] = q[j * nx + i], im[i] = q[j * nx + nx + i]
      fft(re, im, -1)
      for (let m = 1; m < M; m++) {
        const k = nx - m, a = j * M + m, b = a + M
        sr[a] = (re[m] + re[k]) / 2; si[a] = (im[m] - im[k]) / 2
        sr[b] = (im[m] + im[k]) / 2; si[b] = (re[k] - re[m]) / 2
      }
      if (j % (2 * ROWS) === 2 * ROWS - 2) yield
    }
    for (let j = 0; j < ny; j++) for (let m = 1, a = j * M + 1, l = low[j]; m < M; m++, a++) {
      sr[a] = (sr[a] - (j ? l * sr[a - M] : 0)) * pivot[a]
      si[a] = (si[a] - (j ? l * si[a - M] : 0)) * pivot[a]
    }
    for (let j = ny - 2; j >= 0; j--) for (let m = 1, a = j * M + 1; m < M; m++, a++) sr[a] -= up[a] * sr[a + M], si[a] -= up[a] * si[a + M]
    yield
    for (let j = 0; j < ny; j += 2) {
      re.fill(0); im.fill(0)
      for (let m = 1; m < M; m++) {
        const k = nx - m, a = j * M + m, b = a + M
        re[m] = sr[a] - si[b]; im[m] = si[a] + sr[b]
        re[k] = sr[a] + si[b]; im[k] = sr[b] - si[a]
      }
      fft(re, im, 1)
      for (let i = 0; i < nx; i++) psi[j * nx + i] = re[i] / nx, psi[j * nx + nx + i] = im[i] / nx
      if (j % (2 * ROWS) === 2 * ROWS - 2) yield
    }
    for (let j = 0; j < ny; j++) {
      const s = Math.max(0, j - 1) * nx, t = Math.min(ny - 1, j + 1) * nx, a = -UNIT * polar[j] / (A * dp * (j && j < ny - 1 ? 2 : 1)), b = UNIT * polar[j] / (2 * A * cos[j] * dl), o = j * nx
      for (let i = 0; i < nx; i++) {
        u[o + i] = wind[j] + a * (psi[t + i] - psi[s + i])
        v[o + i] = b * (psi[o + (i + 1) % nx] - psi[o + (i + nx - 1) % nx])
      }
    }
  }
  // 격자 사이를 읽는다. x, y: 칸 가운데가 정수인 자리
  function read(f, x, y) {
    y = Math.min(ny - 1.001, Math.max(0, y))
    let i = Math.floor(x); const j = Math.floor(y), a = x - i, b = y - j
    i = ((i % nx) + nx) % nx
    const o = j * nx + i, e = i + 1 === nx ? o + 1 - nx : o + 1
    return (f[o] * (1 - a) + f[e] * a) * (1 - b) + (f[o + nx] * (1 - a) + f[e + nx] * a) * b
  }
  const xOf = lon => (lon + 180) / 360 * nx - .5, yOf = deg => (deg + 90) / 180 * ny - .5
  const uMid = new Float32Array(n), vMid = new Float32Array(n)
  // 흐름을 반 걸음씩 되짚어 떠나온 자리의 회전을 읽는다(semi-Lagrangian, 세제곱 보간)
  function* move(q, out) {
    const keep = Math.exp(-STEP_HOURS / 24 / DRAG_DAYS), w = new Float64Array(8)
    for (let j = 0; j < ny; j++) {
      const ky = dt / (A * dp), cy = Math.min(ny - 1, Math.max(0, j))
      for (let i = 0; i < nx; i++) {
        let du = uMid[j * nx + i] * dt / (A * cos[j] * dl), dv = vMid[j * nx + i] * ky
        for (let k = 0; k < 2; k++) {
          const x = i - du / 2, y = j - dv / 2, c = Math.cos(Math.min(1.55, Math.max(-1.55, (y + .5) * dp - Math.PI / 2)))
          du = read(uMid, x, y) * dt / (A * c * dl); dv = read(vMid, x, y) * ky
        }
        const x = i - du, y = Math.min(ny - 1, Math.max(0, j - dv)), c = Math.floor(x), r = Math.min(ny - 2, Math.floor(y)), a = x - c, b = y - r
        w[0] = -a * (a - 1) * (a - 2) / 6; w[1] = (a + 1) * (a - 1) * (a - 2) / 2; w[2] = -(a + 1) * a * (a - 2) / 2; w[3] = (a + 1) * a * (a - 1) / 6
        w[4] = -b * (b - 1) * (b - 2) / 6; w[5] = (b + 1) * (b - 1) * (b - 2) / 2; w[6] = -(b + 1) * b * (b - 2) / 2; w[7] = (b + 1) * b * (b - 1) / 6
        const c0 = (c - 1 + 2 * nx) % nx, c1 = (c + 2 * nx) % nx, c2 = (c + 1 + 2 * nx) % nx, c3 = (c + 2 + 2 * nx) % nx
        let s = 0
        for (let k = 0; k < 4; k++) {
          const o = Math.min(ny - 1, Math.max(0, r + k - 1)) * nx
          s += w[4 + k] * (w[0] * q[o + c0] + w[1] * q[o + c1] + w[2] * q[o + c2] + w[3] * q[o + c3])
        }
        out[j * nx + i] = (s + back[r] + b * (back[r + 1] - back[r]) - back[cy]) * keep
      }
      if (j % ROWS === ROWS - 1) yield
    }
  }

  // ---- 태풍과 고기압 ----
  // { kind: 'low' | 'high', lon, lat, v: 중심 바람(m/s), km: 강풍 반지름, hours: 나이, name }
  const around = (s, reach, each) => { // 중심에서 reach 안의 칸마다 each(번호, 거리 m)
    const j0 = Math.max(0, Math.floor(yOf(s.lat - reach / A / RAD))), j1 = Math.min(ny - 1, Math.ceil(yOf(s.lat + reach / A / RAD))), x = xOf(s.lon)
    for (let j = j0; j <= j1; j++) {
      const wide = Math.min(nx / 2 - 1, Math.ceil(reach / (A * cos[j] * dl)))
      for (let k = -wide; k <= wide; k++) {
        const i = Math.round(x) + k, h = Math.sin((lat[j] - s.lat * RAD) / 2) ** 2 + cos[j] * Math.cos(s.lat * RAD) * Math.sin((i - x) * dl / 2) ** 2, r = 2 * A * Math.asin(Math.min(1, Math.sqrt(h)))
        if (r < reach) each(j * nx + ((i % nx) + nx) % nx, r)
      }
    }
  }
  const coreOf = s => s.kind === 'high' ? s.km * 1e3 / 1.585 : CORE
  // 가운데의 회전. 강풍 반지름에서 그 바람이 불게 한다. 고기압은 가장 센 바람이 v 인 가우스 덩어리다
  const peakOf = s => Math.sign(s.lat) * (s.kind === 'high' ? -s.v / (.4513 * coreOf(s)) : GALE * s.km * 1e3 / CORE ** 2 * Math.min(1, s.v / 33)) / UNIT
  function put(q, s, share) { // 격자의 회전을 그 소용돌이의 모양으로 share 만큼 당긴다
    const core = coreOf(s), top = peakOf(s)
    around(s, 2.6 * core, (k, r) => { const g = Math.exp(-r * r / (2 * core * core)); q[k] += share * Math.exp(-((r / (2 * core)) ** 6)) * (top * g - q[k]) })
  }
  const FAR = 4
  function ring(q, s) { // 새 태풍의 바깥에 반대로 도는 옅은 고리를 둘러 바람이 먼 데까지 미치지 않게 한다. 없으면 자전 효과로 실제(초속 1~3m)보다 빨리 극 쪽으로 간다
    const wide = FAR * coreOf(s), top = peakOf(s) / FAR ** 2
    around(s, 3 * wide, (k, r) => { q[k] -= top * Math.exp(-r * r / (2 * wide * wide)) })
  }
  const steer = s => { // 둘레의 평균 바람. 제 소용돌이는 돌며 지워진다
    const reach = s.kind === 'high' ? coreOf(s) : 2.5 * CORE
    let u = 0, v = 0, t = 0
    around(s, reach, (k, r) => { const w = cos[Math.floor(k / nx)] * (1 - (r / reach) ** 2); u += w * uMid[k]; v += w * vMid[k]; t += w })
    return [u / t, v / t]
  }
  function live(s) { // 한 걸음 뒤의 자리와 세기
    const [u, v] = steer(s)
    s.lat = Math.min(88, Math.max(-88, s.lat + v * dt / A / RAD))
    s.lon = ((s.lon + u * dt / (A * Math.cos(s.lat * RAD)) / RAD + 540) % 360 + 360) % 360 - 180
    s.hours += STEP_HOURS
    s.v = s.kind === 'high' ? s.v * Math.exp(-STEP_HOURS / 24 / 8) : strengthen(s.v, air.sstAt(s), read(land, xOf(s.lon), yOf(s.lat)), STEP_HOURS, air.warm, air.whole, air.nino * rough(ninoSst, s.lon, s.lat), air.shearAt(s) + (s.gust ?? 0))
  }

  // ---- 날씨가 얻는 힘 ----
  // 실제 중위도의 저기압과 고기압은 남북의 온도 차이에서 힘을 얻는다. 이 모형에는 온도가 없으므로, 출발한 때의 세기보다 약해진 만큼 있는 소용돌이를 키우고 작은 것을 아무 데나 조금 섞는다
  const sides = [-1, 1].map(side => ({ side, rows: [...lat.keys()].filter(j => side * lat[j] > 30 * RAD && side * lat[j] < 65 * RAD), full: 0 }))
  const force = lat.map(l => { const a = Math.abs(l) / RAD, up = Math.min(1, Math.max(0, (a - 22) / 12)), down = Math.min(1, Math.max(0, (78 - a) / 10)); return up * down })
  const windy = ({ rows }, v) => { let s = 0, t = 0; for (const j of rows) for (let i = 0; i < nx; i += 4) s += cos[j] * v[j * nx + i] ** 2, t += cos[j]; return Math.sqrt(s / t) }
  function feed(q) {
    for (const e of sides) {
      const lack = Math.max(0, 1 - windy(e, v) / e.full), grow = Math.min(.5, 2 * lack) * STEP_HOURS / 24
      for (let j = e.side > 0 ? ny / 2 : 0, to = j + ny / 2; j < to; j++) { const g = grow * force[j]; for (let k = j * nx; k < j * nx + nx; k++) q[k] += g * q[k] }
      if (air.steps % 12) continue
      const s = { lon: 360 * random() - 180, lat: e.side * (38 + 22 * random()) }, core = 300e3 + 400e3 * random(), top = (random() < .5 ? -1 : 1) * (1 + random())
      around(s, 3 * core, (k, r) => { q[k] += top * Math.exp(-r * r / (2 * core * core)) })
    }
  }

  let q = new Float32Array(n), next = new Float32Array(n), u = new Float32Array(n), v = new Float32Array(n), uNew = new Float32Array(n), vNew = new Float32Array(n), bent = 0, todo = null, done = 0, total = 1
  const drain = it => { while (!it.next().done); }
  function* advance() {
    for (let k = 0; k < n; k++) uMid[k] = 1.5 * u[k] - .5 * uNew[k], vMid[k] = 1.5 * v[k] - .5 * vNew[k] // uNew 에는 아직 앞 걸음의 바람이 있다
    yield
    yield* move(q, next)
    if (usual) { const a = STEP_HOURS / 24 / CLIMATE_DAYS; for (let k = 0; k < n; k++) next[k] += a * (usual[k] + (bend ? air.nino * bend[k] : 0) - next[k]) }
    if (bend && bent !== air.nino) { const d = air.nino - bent; bent = air.nino; for (let k = 0; k < n; k++) next[k] += d * bend[k] } // 막대를 움직이면 바로 달라진다
    if (weather) feed(next)
    yield
    for (const s of air.storms) live(s), put(next, s, s.kind === 'high' ? .15 : .4)
    yield* solve(next, uNew, vNew)
  }
  const air = {
    nx, ny, steps: 0, storms: [], warm: 0, whole: false, nino: 0, // nino: 동태평양의 수온이 평소와 다른 만큼(°C). warm, whole: 바다를 데운 만큼과, 하늘까지 데웠는가
    get u() { return u }, get v() { return v }, get q() { return q }, wind,
    get hours() { return air.steps * STEP_HOURS },
    landAt: s => read(land, xOf(s.lon), yOf(s.lat)),
    sstAt: s => read(sst, xOf(s.lon), yOf(s.lat)),
    // 그곳의 시어(m/s). 달마다의 평균이라 날마다의 것보다 약하다. 그 나머지는 태풍마다의 gust 로 둔다
    shearAt: ({ lon, lat }) => Math.hypot(rough(shearU, lon, lat) + air.nino * rough(ninoShearU, lon, lat), rough(shearV, lon, lat) + air.nino * rough(ninoShearV, lon, lat)),
    at: (f, lon, deg) => read(f, xOf(lon), yOf(deg)),
    // 다음 걸음을 share(0~1)만큼 만들어 둔다
    work(share) {
      todo ??= (done = 0, advance())
      while (done < share * total && !todo.next().done) done++
    },
    step() {
      air.work(Infinity)
      total = done; todo = null
      ;[q, next] = [next, q]; [u, uNew] = [uNew, u]; [v, vNew] = [vNew, v]
      air.steps++
      air.storms = air.storms.filter(s => s.v > (s.kind === 'high' ? 2 : 12) && Math.abs(s.lat) < 75)
    },
    add(s) { // 만들던 걸음은 버리고 지금에 넣는다
      todo = null
      air.storms.push(s = { hours: 0, ...s })
      put(q, s, 1)
      ring(q, s)
      drain(solve(q, u, v))
      uNew.set(u); vNew.set(v)
      return s
    },
    reset(storms = []) {
      todo = null
      air.steps = 0
      q.set(first); bent = air.nino
      if (bend && bent) for (let k = 0; k < n; k++) q[k] += bent * bend[k]
      air.storms = storms.map(s => ({ hours: 0, ...s }))
      drain(solve(q, u, v))
      uNew.set(u); vNew.set(v)
    },
  }
  air.reset()
  for (const e of sides) e.full = windy(e, v)
  return air
}
