// 실시간 지구를 라니냐, 평소, 엘니뇨로 오래 돌려 저절로 생긴 태풍을 견준다: node tools/live_earth_season.mjs <동태평양 수온> [날수] [난수]
import { readFileSync } from 'node:fs'
import { createAir, STEP_HOURS } from '../src/live/earth/air.js'
import { createBirths } from '../src/live/earth/births.js'
import { readFields } from '../src/live/earth/data.js'

const [nino, days, seed] = [process.argv[2], process.argv[3] ?? 90, process.argv[4] ?? 1].map(Number), live = name => readFileSync(new URL(`../public/live/${name}`, import.meta.url)), raw = live('earth.bin'), head = JSON.parse(live('earth.json'))
let state = seed * 7919
const random = () => (state = state * 16807 % 2147483647) / 2147483647, fields = readFields(head, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const air = createAir(head.air, fields, { random, coarse: head.nino }), births = createBirths(head.nino, fields.births, { random }), all = []
air.nino = nino; births.set(nino); air.reset()
while (air.hours < 24 * days) {
  air.step()
  for (const s of air.storms) s.top = Math.max(s.top, s.v), s.ace += air.hours % 6 === 0 && s.v >= 17 ? (s.v * 1.944) ** 2 / 1e4 : 0
  const s = births.step(STEP_HOURS, air.storms, s => air.landAt(s) < .5)
  if (s) all.push(Object.assign(air.add({ ...s, from: [s.lon, s.lat] }), { top: s.v, ace: 0 }))
}
console.log(JSON.stringify({ nino, days, seed, storms: all.map(s => ({ sea: s.sea, lon: Math.round(s.from[0]), lat: Math.round(s.from[1]), top: Math.round(s.top), hours: s.hours, ace: +s.ace.toFixed(2) })) }))
