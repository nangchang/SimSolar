// 태양 표면의 자기장이 흩어지고 옮겨 가는 것을 푼다(표면 자속 수송 모형). 값과 출처는 reference/README.md 12번. three.js 와 DOM 을 쓰지 않는다.
// 자전, 극 쪽 흐름, 확산이 모두 위도에만 달려 있어 경도 파수 m 마다 따로 풀린다. 위도 방향은 음해법이라 한 걸음을 길게 잡아도 안정하다.
// 격자는 남쪽 행부터, 가운데가 카링턴 경도 0°. 자기장은 가우스, 시간은 일.
const RAD = Math.PI / 180, DAY = 86400
export const R_KM = 695700, KM_PER_DEG = R_KM * RAD
export const DIFFUSION = 250 // km²/s
export const YEAR = 365.25, CYCLE = 11 * YEAR
// 카링턴 좌표에 대한 하루 이동각(도). 본 화면의 태양(src/sun.js 의 drift)과 같은 식이다
export const driftAt = lat => { const s = Math.sin(lat * RAD) ** 2; return 14.42 - 2 * s - 2.09 * s * s - 14.1844 }
export const flowAt = lat => Math.abs(lat) < 75 ? .011 * Math.sin(2.4 * lat * RAD) : 0 // 극 쪽 흐름(km/s, 북쪽이 +)

// 주기가 시작한 뒤 days 가 지난 때의 흑점군 수(R_G)와 한 달에 생기는 무리의 수
export const spotNumber = days => { const x = (days / (YEAR / 12) + 4) / 56; return x > 0 ? 195 * x ** 3 / (Math.exp(x * x) - .8) : 0 }
const PEAK = 102, MIN_AREA = 10, MAX_AREA = 3000 // R_G 의 최대, 흑점 무리의 넓이(태양 반구의 백만분의 1)
const areaDensity = a => a < 300 ? .3 * a ** -1.1 : .003 * Math.exp(-((Math.log(a / 45)) ** 2) / (2 * Math.log(3)))
export const spanOf = area => .45 * Math.sqrt((area + 414 + 21 * area - .0036 * area * area) * 1e-6 * 360 ** 2 / (2 * Math.PI)) // 두 극성 사이의 각도(도)

// days 동안 새로 생기는 흑점 무리. since: 25주기가 시작한 뒤 지난 날
export function emerge(since, days, random = Math.random) {
  const list = []
  const normal = () => { for (;;) { const z = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()); if (Math.abs(z) < 2) return z } }
  for (let n = Math.max(0, Math.floor(since / CYCLE) - 1); n * CYCLE <= since + YEAR; n++) { // 새 주기는 앞 주기가 끝나기 전에 시작한다
    const age = since - n * CYCLE, x = Math.min(.9, Math.max(4 / 30, age / CYCLE))
    let left = spotNumber(age) / 2.1 / (YEAR / 12) * days // 푸아송 분포를 지수 간격으로 센다
    while ((left += Math.log(1 - random())) > 0) {
      const mean = (26.4 - 34.2 * x + 16.1 * x * x) * (12.2 + .022 * PEAK) / 14.6, lat = mean * (1 + (.14 + 1.05 * x - .78 * x * x) * normal()), north = random() < .5 ? 1 : -1
      let area
      do area = Math.exp(Math.log(MIN_AREA) + random() * Math.log(MAX_AREA / MIN_AREA)); while (random() * MIN_AREA * areaDensity(MIN_AREA) > area * areaDensity(area))
      list.push({ lat: north * Math.max(1, lat), lon: 360 * random() - 180, span: spanOf(area), lead: north * (n % 2 ? -1 : 1) })
    }
  }
  return list
}

// 복소 푸리에 변환(길이 n 은 2의 거듭제곱). sign: -1 정변환, 1 역변환
function createFFT(n) {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), order = new Uint16Array(n)
  for (let i = 0; i < n / 2; i++) cos[i] = Math.cos(2 * Math.PI * i / n), sin[i] = Math.sin(2 * Math.PI * i / n)
  for (let i = 1; i < n; i++) order[i] = order[i >> 1] >> 1 | (i & 1 ? n / 2 : 0)
  return (re, im, sign) => {
    for (let i = 0; i < n; i++) { const j = order[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
    for (let half = 1; half < n; half *= 2) for (let i = 0, step = n / 2 / half; i < n; i += 2 * half) for (let k = 0; k < half; k++) {
      const a = i + k, b = a + half, c = cos[k * step], s = sign * sin[k * step], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y
    }
  }
}

// seed: 출발 자기장(nx×ny). drift, flow, diffusion 은 시험에서만 바꾼다
export function createFlux({ nx, ny }, seed, { drift = driftAt, flow = flowAt, diffusion = DIFFUSION } = {}) {
  const M = nx / 2, d = Math.PI / ny, latOf = j => (j + .5) / ny * 180 - 90
  const area = Float64Array.from({ length: ny }, (_, j) => Math.sin((j + 1) * d - Math.PI / 2) - Math.sin(j * d - Math.PI / 2))
  // 위도마다 확산과 흐름이 이웃한 행과 주고받는 몫(하루에). 칸 넓이로 나눈 유량이라 알짜 자속이 그대로다
  const down = new Float64Array(ny), up = new Float64Array(ny), stay = new Float64Array(ny), round = new Float64Array(ny), turn = Float64Array.from({ length: ny }, (_, j) => drift(latOf(j)) * RAD)
  for (let j = 0; j < ny; j++) round[j] = diffusion / (R_KM * Math.cos(latOf(j) * RAD)) ** 2 * DAY
  for (let j = 1; j < ny; j++) { // j-1 행과 j 행 사이
    const edge = Math.cos(j * d - Math.PI / 2) * DAY, mix = edge * diffusion / R_KM ** 2 / d, carry = edge * flow(j / ny * 180 - 90) / R_KM / 2
    down[j] = (mix + carry) / area[j]; stay[j] -= (mix - carry) / area[j]
    up[j - 1] = (mix - carry) / area[j - 1]; stay[j - 1] -= (mix + carry) / area[j - 1]
  }
  const re = new Float64Array(M * ny), im = new Float64Array(M * ny), ratio = new Float64Array(M * ny), fft = createFFT(nx), a = new Float64Array(nx), b = new Float64Array(nx), grid = new Float32Array(nx * ny)
  let dirty = true

  // 격자의 두 행씩 실수부와 허수부로 묶어 한 번에 변환해 더한다
  function put(field, from = 0, to = ny) {
    for (let j = from & ~1; j < to; j += 2) {
      for (let i = 0; i < nx; i++) a[i] = field[j * nx + i] / nx, b[i] = field[(j + 1) * nx + i] / nx
      fft(a, b, -1)
      for (let m = 0; m < M; m++) {
        const k = (nx - m) % nx, p = j * M + m, q = p + M
        re[p] += (a[m] + a[k]) / 2; im[p] += (b[m] - b[k]) / 2; re[q] += (b[m] + b[k]) / 2; im[q] += (a[k] - a[m]) / 2
      }
    }
    dirty = true
  }
  function step(days) {
    for (let j = 0; j < ny; j++) { // 자전: 위도마다 통째로 돌린다
      const c = Math.cos(turn[j] * days), s = -Math.sin(turn[j] * days)
      for (let m = 0, p = j * M, x = 1, y = 0; m < M; m++, p++) {
        const r = re[p]
        re[p] = r * x - im[p] * y; im[p] = r * y + im[p] * x
        const t = x * c - y * s; y = x * s + y * c; x = t
      }
    }
    for (let j = 0; j < ny; j++) { // 위도 방향의 삼중대각. 아래에서 위로 지우고
      const low = down[j] * days, high = up[j] * days, own = 1 - stay[j] * days, wide = round[j] * days
      for (let m = 0, p = j * M; m < M; m++, p++) {
        const k = 1 / (own + wide * m * m - (j ? low * ratio[p - M] : 0))
        ratio[p] = high * k
        re[p] = (re[p] + (j ? low * re[p - M] : 0)) * k; im[p] = (im[p] + (j ? low * im[p - M] : 0)) * k
      }
    }
    for (let p = M * (ny - 1) - 1; p >= 0; p--) re[p] += ratio[p] * re[p + M], im[p] += ratio[p] * im[p + M] // 위에서 아래로 되짚는다
    dirty = true
  }
  const flux = {
    nx, ny,
    advance(days) { for (let n = Math.ceil(days - 1e-9), k = n; k > 0; k--) step(days / n) }, // 하루보다 길게는 나눈다
    // 두 극성으로 된 흑점 무리를 넣는다. span: 두 극성 사이(도), lead: 앞선(서쪽) 극성의 부호. tight: 덩어리의 폭을 0.4×span 의 몇 배로 할지. 논문은 4°로 고정했지만 그러면 흑점만큼 센 곳이 없다. 격자에 담기게 1.1° 밑으로는 줄이지 않고, 자속은 폭과 상관없이 같다
    add(list, tight = .5) {
      const sum = new Float32Array(nx * ny)
      let first = ny, last = 0
      for (const { lat, lon, span, lead } of list) {
        const tilt = Math.sign(lat) * .7 * (1.73 - .0035 * PEAK) * Math.sqrt(Math.abs(lat)) * RAD, width = Math.max(1.1, .4 * span * tight), peak = 374 * (.4 * span / width) ** 2
        const from = Math.max(0, Math.floor((lat - span - 4 * width + 90) / 180 * ny)), to = Math.min(ny, Math.ceil((lat + span + 4 * width + 90) / 180 * ny)), blobs = []
        for (const side of [1, -1]) { // 1: 앞선 쪽. 적도에 더 가깝다
          const la = lat - side * span / 2 * Math.sin(tilt), lo = (lon + side * span / 2 * Math.cos(tilt) / Math.cos(lat * RAD)) * RAD, sin = Math.sin(la * RAD), cos = Math.cos(la * RAD), blob = new Float32Array((to - from) * nx)
          let total = 0
          for (let j = from, k = 0; j < to; j++) {
            const y = latOf(j) * RAD, s = Math.sin(y) * sin, c = Math.cos(y) * cos
            for (let i = 0; i < nx; i++, k++) total += (blob[k] = Math.exp(-2 * (1 - s - c * Math.cos(((i + .5) / nx - .5) * 2 * Math.PI - lo)) / (width * RAD) ** 2)) * area[j]
          }
          blobs.push([blob, total])
        }
        const [[one, p], [two, q]] = blobs
        for (let k = 0, at = from * nx; k < one.length; k++) sum[at + k] += lead * peak * (one[k] - two[k] * p / q) // 두 극성의 자속이 똑같게
        first = Math.min(first, from); last = Math.max(last, to)
      }
      if (last > first) put(sum, first, last)
    },
    field() { // 지금의 자기장. 바뀌었을 때만 다시 만든다
      if (!dirty) return grid
      for (let j = 0; j < ny; j += 2) {
        a[M] = b[M] = 0
        for (let m = 0; m < M; m++) {
          const k = (nx - m) % nx, p = j * M + m, q = p + M
          a[k] = re[p] + im[q]; b[k] = re[q] - im[p]
          a[m] = re[p] - im[q]; b[m] = re[q] + im[p]
        }
        fft(a, b, 1)
        for (let i = 0; i < nx; i++) grid[j * nx + i] = a[i], grid[(j + 1) * nx + i] = b[i]
      }
      dirty = false
      return grid
    },
    // 위도 from~to(도)의 평균 자기장
    mean(from, to) { let s = 0, w = 0; for (let j = 0; j < ny; j++) if (latOf(j) > from && latOf(j) < to) s += re[j * M] * area[j], w += area[j]; return s / w },
    reset() { re.fill(0); im.fill(0); put(seed) },
  }
  flux.reset()
  return flux
}
