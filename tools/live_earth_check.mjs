// 실시간 지구의 계산을 실제와 견준다: node tools/live_earth_check.mjs <tools/live_earth.py 의 임시 폴더> (1분쯤). 결과는 reference/README.md 26번에 적는다.
// 바람은 그 뒤의 GFS 분석과, 태풍은 기압이 가장 낮은 곳의 자리와, 해류는 본 화면의 부표 평년값(public/currents/)과 견준다.
import { readFileSync } from 'node:fs'
import { STEP_HOURS, createAir } from '../src/live/earth/air.js'
import { readFields } from '../src/live/earth/data.js'
import { createSea } from '../src/live/earth/sea.js'
import { readField } from '../src/currents.js'

const dir = process.argv[2], file = path => { const b = readFileSync(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }, root = new URL('..', import.meta.url).pathname
const head = JSON.parse(readFileSync(root + 'public/live/earth.json')), fields = readFields(head, file(root + 'public/live/earth.bin')), RAD = Math.PI / 180, { nx, ny } = head.air
const far = (a, b) => 2 * 6371 * Math.asin(Math.sqrt(Math.sin((a[1] - b[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((a[0] - b[0]) * RAD / 2) ** 2))
const storms = () => head.storms.map(s => ({ kind: 'low', ...s }))

const later = new Float32Array(file(dir + '/later.bin')), paths = JSON.parse(readFileSync(dir + '/paths.json')), n = nx * ny
const windsOf = start => createAir(head.air, { ...fields, start }, { weather: false }).v.slice()
const real = [0, 1, 2, 3, 4].map(k => windsOf(later.subarray(k * n, (k + 1) * n)))
function match(a, b) { // 위도 20~75° 에서 남북 바람의 상관
  let ab = 0, aa = 0, bb = 0
  for (let j = 0; j < ny; j++) {
    const lat = (j + .5) * 180 / ny - 90, w = Math.cos(lat * RAD)
    if (Math.abs(lat) > 20 && Math.abs(lat) < 75) for (let i = 0; i < nx; i++) { const k = j * nx + i; ab += w * a[k] * b[k]; aa += w * a[k] ** 2; bb += w * b[k] ** 2 }
  }
  return (ab / Math.sqrt(aa * bb)).toFixed(2)
}
const air = createAir(head.air, fields, { coarse: head.nino }), named = {}
air.reset(storms())
for (const s of air.storms) named[s.ko] = { s, off: [], v: [] }
console.log('바람  시간: 계산 / 처음 그대로')
const t0 = performance.now()
for (let h = 0; h <= 96; h += 6) {
  if (h % 24 === 0) console.log(`  ${h}: ${match(air.v, real[h / 24])} / ${match(real[0], real[h / 24])}`)
  Object.values(named).forEach(({ s, off, v }, k) => { const [lat, lon] = paths[k][h / 6]; off.push(air.storms.includes(s) ? Math.round(far([s.lon, s.lat], [lon, lat])) : '-'); v.push(Math.round(s.v)) })
  while (air.hours < h + 6) air.step()
}
console.log(`한 걸음 ${((performance.now() - t0) / air.steps).toFixed(1)} ms(${STEP_HOURS}시간)`)
for (const [name, { off, v }] of Object.entries(named)) console.log(`${name}: 6시간마다 어긋난 거리 ${off.join(' ')} km / 바람 ${v.join(' ')} m/s`)
head.storms.forEach((s, k) => console.log(`  ${s.ko} 가만히 있으면 ${[4, 8, 12].map(i => Math.round(far([s.lon, s.lat], [paths[k][i][1], paths[k][i][0]]))).join(' ')} km (24, 48, 72시간)`))

const spread = v => [[20, 75], [-75, -20]].map(([a, b]) => { let s = 0, w = 0; for (let j = 0; j < ny; j++) { const lat = (j + .5) * 180 / ny - 90; if (lat > a && lat < b) for (let i = 0; i < nx; i++) { const c = Math.cos(lat * RAD); s += c * v[j * nx + i] ** 2; w += c } } return Math.sqrt(s / w).toFixed(1) }).join('/')
console.log('오래 돌리기  일: 남북 바람의 세기 북/남, 가장 빠른 바람')
for (let d = 0; d <= 30; d += 5) {
  while (air.hours < 120 + 24 * d) air.step()
  console.log(`  ${5 + d}: ${spread(air.v)}, ${air.u.reduce((m, x) => Math.max(m, Math.abs(x)), 0).toFixed(0)}`)
}

const flow = readField(JSON.parse(readFileSync(root + 'public/currents/earth.json')), file(root + 'public/currents/earth.bin')), usual = createSea(head.sea, { ...fields, start: fields }), c = [0, 0], r = [0, 0]
for (const [name, a, b] of [['모두', 0, 60], ['열대', 0, 20], ['중위도', 20, 60]]) {
  let ab = 0, aa = 0, bb = 0
  for (let lat = -59.5; lat < 60; lat++) for (let lon = -179.5; lon < 180; lon++) if (Math.abs(lat) >= a && Math.abs(lat) < b && usual.isSea(lon, lat)) {
    usual.velocity(lon, lat, c)
    let u = 0, v = 0
    for (let m = 1; m < 24; m += 2) { flow.velocity(lon, lat, m, r); u += r[0] / 12; v += r[1] / 12 }
    const w = Math.cos(lat * RAD)
    if (u || v) { ab += w * (c[0] * u + c[1] * v); aa += w * (c[0] ** 2 + c[1] ** 2); bb += w * (u * u + v * v) }
  }
  console.log(`해류 ${name}: 상관 ${(ab / Math.sqrt(aa * bb)).toFixed(2)}, 빠르기의 비 ${Math.sqrt(aa / bb).toFixed(2)}`)
}
const fastest = (lon0, lon1, lat0, lat1) => { let m = 0; for (let y = lat0; y < lat1; y += .5) for (let x = lon0; x < lon1; x += .5) if (usual.isSea(x, y)) { usual.velocity(x, y, c); m = Math.max(m, Math.hypot(...c)) } return m.toFixed(2) }
console.log(`멕시코 만류 ${fastest(-81, -65, 26, 40)}, 쿠로시오 ${fastest(122, 145, 22, 37)}, 아굴라스 ${fastest(20, 36, -38, -26)} m/s`)
for (const [trade, west] of [[1, 1], [.5, 1], [1.3, 1], [1, 1.5]]) {
  const s = createSea(head.sea, { ...fields, start: fields }), at = [], h0 = s.mean(-150, -90, -5, 5)
  s.blow(trade, west)
  for (const d of [90, 180, 360, 720]) { while (s.days < d) s.step(); at.push((s.mean(-150, -90, -5, 5) - h0).toFixed(1)) }
  console.log(`무역풍 ${trade} 편서풍 ${west}: 동태평양 윗물 ${at.join(' ')} m (90, 180, 360, 720일)`)
}
