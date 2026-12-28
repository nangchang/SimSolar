// 일식과 월식의 때를 찾는다. 식은 Astronomy Engine 의 것이고, 그림자를 그리는 일은 shading.js 가 한다.
import { NextGlobalSolarEclipse, NextLunarEclipse, SearchGlobalSolarEclipse, SearchLunarEclipse } from 'astronomy-engine'
import { BODY, MAX_MS, MIN_MS } from './bodies.js'
import { positionKm, shadeKm, time } from './ephemeris.js'
import { L } from './lang.js'

const DAY = 864e5, MINUTE = 6e4, STEP = 200 * DAY
const KINDS = {
  solar: { search: SearchGlobalSolarEclipse, after: NextGlobalSolarEclipse, names: { total: L('개기일식', 'Total solar eclipse'), annular: L('금환일식', 'Annular solar eclipse'), partial: L('부분일식', 'Partial solar eclipse') } },
  lunar: { search: SearchLunarEclipse, after: NextLunarEclipse, names: { total: L('개기월식', 'Total lunar eclipse'), partial: L('부분월식', 'Partial lunar eclipse') } }, // 반영월식은 눈에 거의 띄지 않아 뺀다
}
// ms 에서 dir 쪽으로 가장 가까운 식 { ms: 식이 최대인 때, name }. 1900~2100년에 더 없으면 null. seen: 방금 찾아간 식의 때. 하루 안으로 흐른 뒤에 눌러도 거기 갇히지 않게 뺀다.
export function nextEclipse(kind, ms, dir, seen = NaN) {
  const { search, after, names } = KINDS[kind]
  const inside = function* (from, to) {
    for (let e = search(time(from - DAY)); ; e = after(e.peak)) { // 엔진은 넘긴 때 뒤의 삭이나 망부터 본다. 삭은 지나고 최대는 아직인 몇 분에 놓치지 않게 하루 앞에서 시작한다
      const at = e.peak.date.getTime()
      if (at > to) return
      if (at >= from && names[e.kind] && !(Math.abs(at - seen) < MINUTE && Math.abs(ms - seen) < DAY)) yield { ms: at, name: names[e.kind] }
    }
  }
  if (dir > 0) return inside(ms + 1, MAX_MS).next().value ?? null
  for (let from = ms; from > MIN_MS;) { // 엔진은 앞으로만 찾으므로 조금씩 물러나며 마지막 것을 고른다
    const to = from - 1
    from = Math.max(MIN_MS, from - STEP)
    const last = [...inside(from, to)].at(-1)
    if (last) return last
  }
  return null
}

// 달 그림자의 축이 지구에 닿는 곳의 방향(황도 J2000, 길이 1). 부분일식처럼 빗나가면 축에 가장 가까운 가장자리다.
export function shadowSpot(ms) {
  const moon = shadeKm('earth', 'moon', ms), sun = positionKm('earth', ms).map(x => -x), far = Math.hypot(...sun), R = BODY.earth.radiusKm[0]
  const along = moon.reduce((a, x, i) => a + x * sun[i] / far, 0), foot = moon.map((x, i) => x - along * sun[i] / far), q = Math.hypot(...foot)
  return foot.map((x, i) => q < R ? x / R + Math.sqrt(1 - (q / R) ** 2) * sun[i] / far : x / q)
}
