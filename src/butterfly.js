// 플레어의 나비 그림: 가로는 때, 세로는 태양의 위도. 아래에는 해마다의 건수를 같은 가로축에 막대로 그린다.
// 위치가 기록된 비율이 해마다 달라서(2016년까지 약 36%, 2018년부터 97% 이상) 점의 빽빽함은 건수가 아니다. 그래서 건수를 따로 둔다.
// 세로 치수(px)는 style.css 의 .wings 와 같다. GUTTER: 위도를 적는 왼쪽 칸
import { L, LANG } from './lang.js'

const HEIGHT = 214, GUTTER = 28, LAT = { top: 18, height: 124, max: 45 }, BAR = { top: 164, height: 32 }, M = 1e-5, X = 1e-4 // 플레어 등급의 최소 세기(W/m²)
const INK = '#b3bccb', GRID = 'rgb(255 255 255 / .12)', year = y => Date.UTC(y, 0)

// 시각의 가로 자리(px). 첫 해의 첫날부터 마지막 해의 끝까지이고, 그 밖이면 null
export function timeline({ years }, width) {
  const from = year(+Object.keys(years)[0]), to = year(+Object.keys(years).at(-1) + 1)
  return ms => ms < from || ms > to ? null : GUTTER + (width - GUTTER) * (ms - from) / (to - from)
}
const latY = lat => LAT.top + LAT.height / 2 * (1 - lat / LAT.max)
// 누른 자리에서 6px 안의 M급 이상 가운데 가장 센 것. C급은 빽빽해서 고를 수 없다.
export function pick(chart, x, y, width) {
  const place = timeline(chart, width)
  return chart.spots.filter(s => s.flux >= M && Math.hypot(place(s.ms) - x, latY(s.lat) - y) <= 6).reduce((best, s) => s.flux > (best?.flux ?? 0) ? s : best, null)
}
export function drawButterfly(canvas, chart, width) {
  const ratio = devicePixelRatio, g = canvas.getContext('2d'), place = timeline(chart, width), years = Object.entries(chart.years), most = Math.max(...Object.values(chart.years))
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(HEIGHT * ratio)
  g.scale(ratio, ratio)
  g.font = '11px system-ui, sans-serif'
  g.fillStyle = INK
  g.fillText(L('플레어가 난 위도(위치가 기록된 것만)', 'Flare latitudes (recorded positions only)'), 0, 10)
  g.fillText(L(`해마다 기록된 건수(C급 이상, 최대 ${most.toLocaleString(LANG)})`, `Flares per year (class C and up, max. ${most.toLocaleString(LANG)})`), 0, BAR.top - 6)
  for (const y of [2000, 2010, 2020]) {
    const x = place(year(y))
    g.fillStyle = GRID
    g.fillRect(x, LAT.top, 1, LAT.height)
    g.fillRect(x, BAR.top, 1, BAR.height)
    g.fillStyle = INK
    g.fillText(y, x - 12, HEIGHT - 4)
  }
  g.fillStyle = GRID
  for (const lat of [-30, 0, 30]) g.fillRect(GUTTER, latY(lat), width - GUTTER, 1)
  for (const [from, size, color] of [[0, 1, 'rgb(255 200 100 / .3)'], [M, 1.5, 'rgb(255 200 100 / .7)'], [X, 3, '#fff4dc']]) { // 센 것을 위에
    g.fillStyle = color
    for (const { ms, lat, flux } of chart.spots) if (flux >= from) g.fillRect(place(ms) - size / 2, latY(lat) - size / 2, size, size)
  }
  g.fillStyle = INK
  for (const [lat, text] of [[30, L('북30', '30° N')], [0, L('적도', '0°')], [-30, L('남30', '30° S')]]) g.fillText(text, 0, latY(lat) + 4)
  g.fillStyle = 'rgb(179 188 203 / .55)'
  for (const [y, n] of years) {
    const x = place(year(+y)), h = n / most * BAR.height
    g.fillRect(x, BAR.top + BAR.height - h, place(year(+y + 1)) - x - 1.5, h)
  }
}
