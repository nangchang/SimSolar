// 태풍이 저절로 생기는 자리와 때. 엘니뇨와 라니냐에 따라 달라지는 지도(tools/live_earth_nino.py)에서 뽑는다. three.js 와 DOM 을 쓰지 않는다
const PER_DAY = .5 // 8~10월에 온 지구에서 하루에 생기는 수. 자라지 못하고 사라지는 것을 빼면 한 철에 서른 중반
const CROWD = 1200, MANY = 9 // 다른 태풍에서 이만큼(km) 안에는 생기지 않고, 모두 이만큼이면 쉰다(누르는 사람의 자리를 남긴다)
const FIRST = 14 // 갓 생긴 것의 바람(m/s)
const RAD = Math.PI / 180

// 그 바다: 0 서태평양, 1 동태평양, 2 대서양, 3 인도양, 4 남반구
export function seaOf({ lon, lat }) {
  if (lat < 0) return 4
  if (lon > 100) return 0
  if (lon > 20) return 3
  return lon < -100 || lon < -92 && lat < 17 || lon < -85 && lat < 14 || lon < -77 && lat < 9 ? 1 : 2
}
const gapKm = (a, b) => 12742 * Math.asin(Math.sqrt(Math.sin((a.lat - b.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((a.lon - b.lon) * RAD / 2) ** 2))

// head: { nx, ny, index: 지도마다의 동태평양 수온(°C) }. maps: 지도를 차례로 이어 붙인 것
export function createBirths({ nx, ny, index }, maps, { random = Math.random } = {}) {
  const n = nx * ny, map = new Float32Array(n), sums = new Float64Array(n), area = Float64Array.from({ length: ny }, (_, j) => Math.cos(((j + .5) * 180 / ny - 90) * RAD))
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  let usual = 0
  const births = {
    nx, ny, map, all: [], // all: 지금까지 생긴 자리
    // 그 수온의 지도. 사이는 섞는다
    set(nino) {
      const x = Math.min(index.length - 1, Math.max(0, (nino - index[0]) / (index[1] - index[0]))), k = Math.min(index.length - 2, Math.floor(x)), a = x - k
      let s = 0
      for (let c = 0; c < n; c++) { map[c] = maps[k * n + c] * (1 - a) + maps[(k + 1) * n + c] * a; sums[c] = s += map[c] * area[Math.floor(c / nx)] }
      return s
    },
    reset() { births.all = [] },
    // hours 동안 생긴 것. 없으면 null. storms: 지금 있는 것들, fits(s): 그 자리가 괜찮은가
    step(hours, storms, fits = () => true) {
      if (random() > PER_DAY * hours / 24 * sums[n - 1] / usual || storms.length >= MANY) return null
      for (let tries = 0; tries < 20; tries++) {
        const at = random() * sums[n - 1]
        let lo = 0, hi = n - 1
        while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] > at) hi = mid; else lo = mid + 1 }
        const s = { kind: 'low', lon: (lo % nx + random()) * 360 / nx - 180, lat: (Math.floor(lo / nx) + random()) * 180 / ny - 90, v: FIRST, km: 150 + 150 * random(), gust: 3 * Math.abs(gauss()) }
        if (Math.abs(s.lat) < 5 || storms.some(o => gapKm(o, s) < CROWD) || !fits(s)) continue
        births.all.push({ lon: s.lon, lat: s.lat, sea: seaOf(s) })
        return { ...s, sea: seaOf(s), no: births.all.filter(o => o.sea === seaOf(s)).length }
      }
      return null
    },
  }
  usual = births.set(0)
  return births
}
