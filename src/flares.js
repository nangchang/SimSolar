// 플레어 목록: GOES 기록이 있는 기간은 기록 그대로, 그 밖은 날짜를 씨앗으로 하는 통계. DOM 과 three.js 를 쓰지 않는다.
import { MIN_MS, MAX_MS } from './bodies.js'
import { sunL0 } from './ephemeris.js'

const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, RAD = Math.PI / 180
const MAX_LIFE = 6 * HOUR
// 등급의 기준 세기(W/m²)와 보이는 수명(반감기의 배수). M·X급은 식어 가는 고리가 한두 시간 더 남는다.
const BASE = { C: 1e-6, M: 1e-5, X: 1e-4 }, LIFE = { C: 6, M: 12, X: 16 }

const letterOf = flux => flux >= BASE.X ? 'X' : flux >= BASE.M ? 'M' : 'C'
// GOES 등급은 반올림하지 않고 버린다(8.688e-4 → X8.6).
export const flareLabel = flux => letterOf(flux) + (Math.floor(flux / BASE[letterOf(flux)] * 10 + 1e-6) / 10).toFixed(1)
const goneMs = f => f.peakMs + Math.min(MAX_LIFE, LIFE[letterOf(f.flux)] * (f.endMs - f.peakMs))
// 0~1. 최대에서 1, "종료"(X선이 최대의 절반)에서 0.5, 보이는 수명의 끝에서 0.
export function flareLevel(f, ms) {
  const end = goneMs(f)
  if (ms <= f.startMs || ms >= end) return 0
  if (ms < f.peakMs) return ((ms - f.startMs) / (f.peakMs - f.startMs)) ** 2
  const x = Math.min(1, (end - ms) / (0.25 * (end - f.peakMs)))
  return 2 ** (-(ms - f.peakMs) / (f.endMs - f.peakMs)) * x * x * (3 - 2 * x)
}

// 차등 자전: 카링턴 좌표에 대한 하루 이동각(도). 전체 자전에서 14.1844°를 뺀 값.
const driftRate = latDeg => { const s2 = Math.sin(latDeg * RAD) ** 2; return 14.42 - 2.00 * s2 - 2.09 * s2 * s2 - 14.1844 }
// 지도를 몇 년씩 밀면 무늬가 실처럼 늘어나므로 10일마다 되감는다. 되감는 이틀 동안 두 장을 겹쳐 넘긴다.
// 반환: [앞 지도의 나이(일), 뒤 지도의 나이(일), 뒤 지도의 비중 0~0.5]. 지도의 기준 시각에는 [0, _, 0].
export function mapAges(ms, epochMs) {
  const P = 10, x = (ms - epochMs) / DAY / P, ph = x - Math.floor(x + 0.5)
  const t = Math.max(0, (Math.abs(ph) - 0.4) / 0.2)
  return [ph * P, (ph - (Math.sign(ph) || 1)) * P, t * t * (3 - 2 * t)]
}

function rng(seed) { // mulberry32
  let a = Math.imul(seed, 0x9E3779B1) | 0
  return () => {
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
// 태양 활동 주기 위상(극소기 0, 다음 극소기 1). 기록에 있는 극소기 밖은 평균 주기로 이어 간다.
function cyclePhase(ms, { minimaYear: m, periodYears }) {
  const y = 1970 + ms / (365.25 * DAY), i = m.findLastIndex(v => v <= y)
  const from = i < 0 ? m[0] : m[i], len = i >= 0 && i < m.length - 1 ? m[i + 1] - from : periodYears
  const x = (y - from) / len
  return x - Math.floor(x)
}

// data: flares.json(C급 이상), regions: regions.json, epochMs: 태양 지도의 기준 시각(loops.json)
export function buildFlares({ data, regions, epochMs }) {
  const { firstMs, lastMs, startMin, peakMin, endMin, flux, lat, lon, stats } = data, n = flux.length
  const ofClass = Object.fromEntries(Object.keys(BASE).map(c => [c, flux.filter(f => letterOf(f) === c)]))
  const maxRise = peakMin.reduce((m, p, i) => Math.max(m, p - startMin[i]), 0) * MINUTE
  // 하루 평균 건수. 위상을 똑같이 나눈 구간 값(perDay)의 가운데를 직선으로 잇는다.
  const dailyRate = (c, ms) => {
    const r = stats.cycle.perDay[c], k = r.length, x = cyclePhase(ms, stats.cycle) * k - 0.5, i = Math.floor(x)
    return r[(i + k) % k] * (1 - x + i) + r[(i + 1) % k] * (x - i)
  }

  const at = m => firstMs + m * MINUTE
  const recorded = i => ({
    startMs: at(startMin[i]), peakMs: at(peakMin[i]),
    endMs: at(endMin[i] ?? peakMin[i] + stats.decayMin[letterOf(flux[i])]),
    flux: flux[i], source: 'GOES', at: lat[i] == null ? null : [lat[i], lon[i]],
  })
  // 최대 시각이 ms 이상인 첫 기록. peakMin 은 오름차순이다.
  const lowerBound = ms => {
    let a = 0, b = n
    while (a < b) { const m = a + b >> 1; if (at(peakMin[m]) < ms) a = m + 1; else b = m }
    return a
  }
  // 기록이 없는 날의 플레어. 날짜 번호만으로 정해진다. 세기는 같은 등급의 기록에서 뽑고,
  // 지속 시간은 기록의 중앙값을 0.5~2배로 흩뜨린다.
  function statistical(day) {
    const r = rng(day), out = []
    for (const c in ofClass)
      for (let p = r(), stop = Math.exp(-dailyRate(c, (day + 0.5) * DAY)); p > stop; p *= r()) { // 푸아송 분포
        const peakMs = Math.round((day + r()) * DAY), stretch = 2 ** (2 * r() - 1), f = ofClass[c][Math.floor(r() * ofClass[c].length)]
        if (peakMs >= firstMs && peakMs < lastMs) continue
        out.push({
          startMs: Math.round(peakMs - stats.riseMin[c] * stretch * MINUTE), peakMs,
          endMs: Math.round(peakMs + stats.decayMin[c] * stretch * MINUTE), flux: f, source: '통계', at: null,
        })
      }
    return out
  }
  // 위치 기록이 없으면(통계 플레어는 언제나) 실제 위치를 모른다. 그때 지구를 향하던 지도의 활동 영역 가운데
  // 하나를 자기선속에 비례해 고르고 hasLocation 을 false 로 둔다. GOES 는 지구를 향한 면만 보기 때문이다.
  function place(f) {
    const l0 = sunL0(f.peakMs), age = mapAges(f.peakMs, epochMs)[0]
    if (f.at) return { lat: f.at[0], lon: (l0 + f.at[1] + 720) % 360, hasLocation: true }
    const moved = regions.map(r => ({ ...r, lon: r.lon + driftRate(r.lat) * age }))
    const facing = moved.filter(r => Math.cos((r.lon - l0) * RAD) * Math.cos(r.lat * RAD) > 0.1)
    const pool = facing.length ? facing : moved
    let u = rng(Math.floor(f.peakMs / MINUTE))() * pool.reduce((s, r) => s + r.flux, 0)
    const r = pool.find(r => (u -= r.flux) <= 0) ?? pool[0]
    return { lat: r.lat, lon: (r.lon + 720) % 360, hasLocation: false }
  }
  const finish = (f, ms) => {
    const { at: _, ...rest } = f
    return { ...rest, label: flareLabel(f.flux), ...place(f), level: flareLevel(f, ms) }
  }

  // 지금 보이는 플레어. 밝은 것부터.
  function active(ms) {
    const found = []
    for (let i = lowerBound(ms - MAX_LIFE); i < n && at(peakMin[i]) <= ms + maxRise; i++) found.push(recorded(i))
    if (ms < firstMs + MAX_LIFE || ms > lastMs - DAY)
      for (let d = Math.floor(ms / DAY) - 1, k = 0; k < 3; k++) found.push(...statistical(d + k))
    return found.filter(f => flareLevel(f, ms) > 0).map(f => finish(f, ms)).sort((a, b) => b.flux * b.level - a.flux * a.level)
  }

  // ms 다음(dir 1) 또는 이전(dir −1)에 최대가 되는 minFlux 이상의 플레어.
  // seen: 방금 찾아간 플레어의 최대 시각. 재생 중에는 그 시각을 곧 지나치거나 되돌아가므로, 같은 플레어가 또 나오면 그다음 것을 준다.
  function next(ms, dir, minFlux = 0, seen = NaN) {
    const ok = f => f.flux >= minFlux && (f.peakMs - ms) * dir > 0 && f.peakMs >= MIN_MS && f.peakMs <= MAX_MS
    const scanDays = (from, to) => {
      const end = Math.floor(to / DAY)
      for (let d = Math.floor(from / DAY); (end - d) * dir >= 0; d += dir) {
        const [f] = statistical(d).filter(ok).sort((a, b) => (a.peakMs - b.peakMs) * dir)
        if (f) return f
      }
    }
    const scanRecord = () => {
      for (let i = lowerBound(ms) - (dir > 0 ? 0 : 1); i >= 0 && i < n; i += dir)
        if (flux[i] >= minFlux) { const f = recorded(i); if (ok(f)) return f }
    }
    const [near, far, limit] = dir > 0 ? [firstMs, lastMs, MAX_MS] : [lastMs, firstMs, MIN_MS]
    const f = ((near - ms) * dir > 0 && scanDays(ms, near)) || scanRecord()
      || scanDays((ms - far) * dir > 0 ? ms : far, limit)
    if (f?.peakMs === seen && Math.abs(ms - seen) < HOUR) return next(seen, dir, minFlux)
    return f ? finish(f, f.peakMs) : null
  }
  // 나비 그림(butterfly.js)에 쓸 것. years: 해마다 기록된 건수, spots: 그 가운데 위치가 기록된 것. show(i): i 번째 기록
  const years = {}, spots = []
  for (let i = 0; i < n; i++) {
    const ms = at(peakMin[i]), y = new Date(ms).getUTCFullYear()
    years[y] = (years[y] ?? 0) + 1
    if (lat[i] != null) spots.push({ i, ms, lat: lat[i], flux: flux[i] })
  }
  const show = i => finish(recorded(i), at(peakMin[i]))
  return { active, next, show, chart: { years, spots } }
}

export async function loadFlares(baseUrl) {
  const get = async name => {
    const r = await fetch(baseUrl + name)
    if (!r.ok) throw new Error(`${name}을 읽지 못했습니다 (${r.status})`)
    return r.json()
  }
  const [data, regions, loops] = await Promise.all(['flares.json', 'regions.json', 'loops.json'].map(get))
  return buildFlares({ data, regions, epochMs: loops.epochMs })
}
