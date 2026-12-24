import { BODIES, BODY, MIN_MS, MAX_MS } from './bodies.js'
import { hasFlow } from './state.js'

const AU_KM = 149597870.7, X = 1e-4, M = 1e-5 // 플레어 등급의 최소 세기(W/m²)
const MINUTE = 60, HOUR = 3600, DAY = 86400, MONTH = 2629800, YEAR = 31557600
// 슬라이더 한 칸이 약 2배(로그 눈금). 어느 칸에서도 딱 떨어지는 이름이 나오게 값을 정해 둔다.
export const RATES = [1, 2, 5, 10, 30, MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 30 * MINUTE, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 5 * DAY, 10 * DAY, MONTH, 2 * MONTH, 3 * MONTH, 6 * MONTH, YEAR]
const UNITS = [[YEAR, '년'], [MONTH, '개월'], [DAY, '일'], [HOUR, '시간'], [MINUTE, '분'], [1, '초']]

const num = (v, digits = 2) => v.toLocaleString('ko', { maximumFractionDigits: digits })
const two = v => String(v).padStart(2, '0')
const clampMs = ms => Math.min(MAX_MS, Math.max(MIN_MS, ms))

export function rateLabel(rate) {
  const r = Math.abs(rate), [size, unit] = UNITS.find(([s]) => r >= s) ?? UNITS.at(-1)
  return `${rate < 0 ? '거꾸로 ' : ''}${num(r / size, 1)}${unit}/초${rate === 1 ? ' (실제 속도)' : ''}`
}
export const rateToStep = rate => {
  const far = RATES.map(r => Math.abs(Math.log(r / Math.max(1, Math.abs(rate)))))
  return far.indexOf(Math.min(...far))
}
export const stepToSize = x => +(2000 ** (x / 100)).toPrecision(3)
export const sizeToStep = size => Math.round(Math.log(size) / Math.log(2000) * 100)
export function localValue(ms) { // datetime-local 값. 1900년 서울처럼 초 단위 시차도 그대로 나온다.
  const d = new Date(ms)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}
export function period(days) {
  const d = Math.abs(days), min = Math.round(d * 1440)
  return d < 1.5 ? `${Math.floor(min / 60)}시간 ${min % 60}분` : `${num(d)}일`
}
export function massText(e24) {
  const [m, e] = (e24 * 1e24).toExponential(3).split('e+')
  return `${m} × 10${[...e].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')} kg`
}
export function bodyRows({ radiusKm: [eq, pole], mass, density, gravity, escape, rotationDays, orbitDays, orbitYears }) {
  const orbit = orbitDays ?? (orbitYears < 1.5 ? orbitYears * 365.25 : null)
  return [
    ['반지름', eq === pole ? `${num(eq, 1)} km` : `적도 ${num(eq, 0)} km<br>극 ${num(pole, 0)} km`],
    ['질량', mass && massText(mass)],
    ['밀도', density && `${num(density, 3)} g/cm³`],
    ['표면 중력', gravity && `${num(gravity)} m/s²`],
    ['탈출 속도', escape && `${num(escape)} km/s`],
    ['자전 주기', rotationDays && period(rotationDays) + (rotationDays < 0 ? ' (역행)' : '')],
    ['공전 주기', orbit ? period(orbit) : orbitYears && `${num(orbitYears)}년`],
  ].filter(([, v]) => v)
}

const BANDS = new Map([
  ['visible', ['가시광', '눈에 보이는 빛입니다. 약 5,500℃인 표면이 보입니다. 플레어와 고리는 극자외선에서 잘 보입니다.']],
  ['171', ['171 Å', '극자외선입니다. 약 60만 ℃인 코로나와 가는 고리가 보입니다.']],
  ['193', ['193 Å', '극자외선입니다. 약 150만 ℃인 코로나가 보이고, 어두운 곳은 코로나 구멍입니다.']],
  ['304', ['304 Å', '극자외선입니다. 표면 바로 위, 약 5만 ℃인 채층이 보입니다.']],
])
const STILL = {
  fast: '지금은 시간이 너무 빨라 구름을 멈춘 그림으로 보여 줍니다.',
  late: '구름 자료를 받는 중입니다.',
  retry: '구름 자료를 읽지 못해 다시 받는 중입니다.',
  failed: '구름 자료를 읽지 못해 움직이지 않는 그림을 보여 줍니다.',
}
const link = (href, text) => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`
const CC = link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')

const CREDITS = `
<h3>천체 표면, 토성 고리, 별 배경</h3>
<p lang="en">Textures by Solar System Scope (${link('https://www.solarsystemscope.com/textures/', 'https://www.solarsystemscope.com/textures/')}), licensed under CC BY 4.0 (${link('https://creativecommons.org/licenses/by/4.0/', 'https://creativecommons.org/licenses/by/4.0/')})</p>
<p>크기, 방향, 좌표를 바꾸는 등 이미지를 수정했습니다. 관측되지 않은 지역은 제작자가 가상 지형으로 채운 것입니다. 잘 보이도록 지구, 달, 화성, 수성의 요철을 1.5~3배로 키우고 토성 고리를 밝게 하고 색조를 고르게 맞췄습니다.</p>
<ul>
<li>이오, 유로파, 가니메데, 칼리스토 지도: ${link('https://planetarymaps.usgs.gov/mosaic/', 'USGS Astrogeology')}. 크기와 방향을 바꾸고, 이오를 뺀 세 위성은 극지방의 빈 곳을 메웠습니다. 칼리스토는 어두워서 밝게 했습니다.</li>
<li>달 고도: ${link('https://svs.gsfc.nasa.gov/4720', 'NASA SVS CGI Moon Kit')}</li>
<li>화성 고도: ${link('https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/', 'NASA PDS, MGS MOLA MEGDR')}</li>
<li>수성 고도: ${link('https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m', 'USGS, MESSENGER Global DEM')} (Becker 외, 2016)</li>
</ul>
<h3>목성·토성의 구름</h3>
<ul>
<li>목성 풍속: ${link('https://archive.stsci.edu/hlsp/wfcj', 'HST WFCJ')}, ${CC}, ${link('https://doi.org/10.17909/T94T1H', 'doi:10.17909/T94T1H')}. ${link('https://doi.org/10.1016/j.icarus.2017.06.007', 'Tollefson 외, 2017')}. 풍속표를 시뮬레이션용 속도장으로 바꿨습니다.</li>
<li>토성 풍속: ${link('https://doi.org/10.17189/1518962', 'NASA PDS, 카시니')}. García-Melendo 외, 2011, Icarus 215, 62–74</li>
<li>구름 바탕 그림: 위의 Solar System Scope 텍스처, ${CC}. 풍속에 따라 흐르게 하고, 눈에 띄는 구름 몇 개를 지우는 등 수정했습니다. 토성 육각형 안의 무늬는 실제 관측인지 확인하지 못했습니다.</li>
<li>허블 전체 지도: ${link('https://archive.stsci.edu/hlsp/opal', 'OPAL')}, ${CC}. 빈 곳을 메우고 색과 구름 모양을 바꾸는 등 수정했습니다.</li>
<li>대적점과 육각형 수치: ${link('https://ntrs.nasa.gov/api/citations/20210021164/downloads/wong-GRSflakes_ACCEPTED.pdf', 'Wong 외, 2021')}, ${link('https://ui.adsabs.harvard.edu/abs/2018AJ....155..151S', 'Simon 외, 2018')}, ${link('https://arxiv.org/pdf/1609.09626', 'Sayanagi 외')}</li>
</ul>
<p lang="en">This work used data acquired from the NASA/ESA HST Space Telescope, associated with OPAL program (PI: Simon, GO13937), and archived by the Space Telescope Science Institute, which is operated by the Association of Universities for Research in Astronomy, Inc., under NASA contract NAS 5-26555. All maps are available at ${link('http://dx.doi.org/10.17909/T9G593', 'http://dx.doi.org/10.17909/T9G593')}.</p>
<h3>태양</h3>
<p lang="en">Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.</p>
<ul>
<li>극자외선 지도: ${link('https://stereo-ssc.nascom.nasa.gov/data/ins_data/secchi/carrmaps/aia/cm/fits/', 'SDO/AIA')}, 카링턴 회전 2295. 빈 곳을 메우고 색을 입혔습니다.</li>
<li>자기장 지도: ${link('http://jsoc.stanford.edu/HMI/LOS_Synoptic_charts.html', 'SDO/HMI, JSOC')}</li>
<li>플레어 기록: ${link('https://www.ncei.noaa.gov/products/goes-r-extreme-ultraviolet-xray-irradiance', 'NOAA NCEI, GOES 통합 플레어 보고서')}</li>
<li>자전과 플레어 수치: Komm 외, 1993 (${link('https://arxiv.org/pdf/1501.01285', 'Sudar 외, 2015')}), ${link('https://link.springer.com/article/10.1007/s41116-018-0013-5', 'Rincon·Rieutord, 2018')}, ${link('https://link.springer.com/article/10.1007/s41116-016-0004-3', 'Benz, 2017')}</li>
</ul>
<h3>위치, 자전, 물리량</h3>
<ul>
<li>위치 검증: ${link('https://ssd-api.jpl.nasa.gov/doc/horizons.html', 'NASA/JPL Horizons')}</li>
<li>자전과 반지름: ${link('https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc', 'NASA/JPL NAIF pck00011')}, ${link('https://doi.org/10.1007/s10569-017-9805-5', 'Archinal 외, 2018')}</li>
<li>행성 물리량: ${link('https://ssd.jpl.nasa.gov/planets/phys_par.html', 'NASA/JPL SSD')}</li>
<li>${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html', '태양')}, ${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html', '달')}, ${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html', '토성 고리')} 수치: NASA NSSDC</li>
</ul>
<h3>소프트웨어</h3>
<ul>
<li>${link('https://threejs.org', 'three.js')}: MIT, © 2010–2026 three.js authors</li>
<li>${link('https://github.com/cosinekitty/astronomy', 'Astronomy Engine')}: MIT, © 2019–2023 Don Cross</li>
</ul>
<div lang="en"><p>The MIT License</p>
<p>Copyright © 2010-2026 three.js authors<br>Copyright (c) 2019-2023 Don Cross &lt;cosinekitty@gmail.com&gt;</p>
<p>Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:</p>
<p>The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.</p>
<p>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</p></div>`

const bodyItem = b => {
  const moons = BODIES.filter(m => m.parent === b.id && b.id !== 'sun')
  return `<li><button type="button" data-body="${b.id}"><i style="background:${b.color}"></i>${b.name}</button>${moons.length ? `<ul>${moons.map(bodyItem).join('')}</ul>` : ''}</li>`
}
const HTML = `
<div class="cols">
  <div class="side"><details class="panel list"><summary><h2>천체</h2></summary>
    <nav class="body" aria-label="천체 고르기"><button type="button" data-el="overview">태양계 전체 보기</button><ul>${BODIES.filter(b => !b.parent || b.parent === 'sun').map(bodyItem).join('')}</ul></nav></details>
    <details class="panel view"><summary><h2>보기 설정</h2></summary><div class="body">
      <div class="pair"><button type="button" data-preset="1,1">실제 비율</button><button type="button" data-preset="600,0.5">보기 좋게</button></div>
      <label class="slider"><span>천체 크기 <b data-el="sizeText"></b></span><input type="range" min="0" max="100" data-el="size"></label>
      <label class="slider"><span>행성 사이 거리 <b data-el="distText"></b></span><input type="range" min="0" max="65" data-el="dist"></label>
      <p class="hint" data-el="moonHint">위성은 천체 크기에 맞춰 실제보다 더 떨어뜨려 그립니다.</p>
      <div class="checks"><label><input type="checkbox" data-el="orbits">궤도선</label><label><input type="checkbox" data-el="labels">이름표</label>
        <label><input type="checkbox" data-el="surface" aria-describedby="surface-hint">표면 시점</label></div>
      <p class="hint" id="surface-hint">카메라가 천체와 함께 돌아 자전이 멈춘 것처럼 보이고, 밤인 쪽도 밝게 비춥니다.<span data-el="flowHint"> 구름의 흐름은 시간 속도가 6시간/초 이상일 때 잘 보입니다.</span></p>
    </div></details>
  </div>
  <div class="side">
    <details class="panel info"><summary><h2><span data-el="name"></span> 정보</h2></summary><div class="body">
      <dl data-el="facts"></dl>
      <dl>
        <div data-el="sunRow"><dt>태양까지</dt><dd data-el="sunDist"></dd></div>
        <div data-el="earthRow"><dt>지구까지</dt><dd data-el="earthDist"></dd></div>
        <div data-el="speedRow"><dt>공전 속도</dt><dd data-el="speed"></dd></div>
        <div data-el="timesRow"><dt>화면 속 크기</dt><dd data-el="times"></dd></div>
      </dl>
      <p class="note" data-el="earthNote">구름은 고정된 그림이며, 이 날짜의 구름이 아닙니다.</p>
      <div data-el="gas"><p class="note" data-el="flowNote">구름은 관측한 풍속으로 계산한 시뮬레이션이며, 이 날짜의 실제 구름 모습이 아닙니다.</p>
        <p class="note" data-el="frozen"></p></div>
      <div data-el="sun">
        <p class="note">극자외선 표면은 2025년 3월 관측 지도이고, 고리는 그때의 자기장 지도로 계산했습니다. 날짜가 달라도 같습니다. 가시광 무늬, 가까이서 보이는 잔무늬, 플레어의 모양은 만들어 낸 것입니다.</p>
        <fieldset><legend>관측 파장</legend><div class="seg">${[...BANDS].map(([v, [name]]) => `<label><input type="radio" name="band" value="${v}">${name}</label>`).join('')}</div></fieldset>
        <p class="hint" data-el="bandHint"></p>
        <h3>플레어</h3>
        <div class="pair"><button type="button" data-flare="-1" data-min="${X}">← 이전 X급</button><button type="button" data-flare="1" data-min="${X}">다음 X급 →</button></div>
        <div class="pair minor"><button type="button" data-flare="-1" data-min="${M}">← 이전 M급 이상</button><button type="button" data-flare="1" data-min="${M}">다음 M급 이상 →</button></div>
        <h4>지금 보이는 플레어 <span data-el="flareCount"></span></h4>
        <ul class="flares" data-el="flares"></ul>
        <p class="hint">등급은 NOAA가 위성끼리 맞춘 새 값이라 당시 발표와 다를 수 있습니다.</p>
      </div>
    </div></details>
  </div>
</div>
<section class="panel bar" aria-label="시간 조절">
  <div class="when"><input type="datetime-local" step="1" data-el="date" aria-label="날짜와 시각(현지 시각)"><button type="button" data-el="now">지금</button>
    <small><span>현지 시각 <span data-el="zone"></span></span><span data-el="utc"></span></small></div>
  <div class="play"><button type="button" data-el="reverse">거꾸로</button><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <label class="slider"><span>시간 속도 <b data-el="rateText"></b></span><input type="range" min="0" max="${RATES.length - 1}" data-el="rate"></label>
  <button type="button" class="plain" data-el="credits">자료 출처</button>
</section>
<p class="notice" role="status" data-el="notice"></p>
<dialog aria-labelledby="credits-title" closedby="any"><form method="dialog"><h2 id="credits-title">자료 출처</h2><button>닫기</button></form>${CREDITS}</dialog>`

export function createUI({ root, state, actions }) {
  const ui = document.createElement('div')
  ui.className = 'ui'
  ui.innerHTML = HTML
  root.append(ui)
  const el = Object.fromEntries([...ui.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e]))
  const all = sel => [...ui.querySelectorAll(sel)]
  const dialog = ui.querySelector('dialog'), panels = all('details')
  const clock = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, hourMinute = new Intl.DateTimeFormat('ko', clock)
  const dayTime = new Intl.DateTimeFormat('ko', { month: 'long', day: 'numeric', ...clock })
  let lastDraw = -Infinity, shownDate = '', typedMs = null, flareKey = null, shownBody = null, noticeTimer = 0

  // 좁은 화면과 세로로 세운 태블릿에서는 한 번에 하나만 열리는 서랍이 된다(style.css 와 같은 조건). 낮은 화면에서는 보기 설정을 접어 두고 시작한다.
  const narrow = matchMedia('(max-width: 719.98px), (max-width: 1000px) and (orientation: portrait)')
  const layout = () => {
    for (const p of panels) {
      p.open = !narrow.matches && (!p.matches('.view') || innerHeight >= 940)
      p.name = narrow.matches ? 'sheet' : ''
    }
  }
  layout()
  narrow.addEventListener('change', layout)
  // 이름표와 전체 보기 구도가 패널을 비켜 가게 자리를 알린다
  const cover = () => { state.covered = all(narrow.matches ? '.bar, .cols, .cols details[open] .body' : '.panel').map(e => e.getBoundingClientRect()) }
  // 서랍은 고른 천체를 가리므로 닫는다. 안에 있던 초점은 서랍의 이름으로 옮긴다.
  const closeSheet = e => {
    const sheet = narrow.matches && e.currentTarget.closest('details')
    if (sheet) sheet.open = false, sheet.querySelector('summary').focus()
  }

  // 상태 → 화면. 다른 곳에서 바뀐 값도 같은 길로 들어온다.
  function sync() {
    const s = state, set = (e, value, text, out) => { e.value = value; e.setAttribute('aria-valuetext', text); out.textContent = text }
    for (const b of all('[data-body]')) b.setAttribute('aria-current', b.dataset.body === s.focusId)
    if (shownBody !== s.focusId) {
      shownBody = s.focusId
      el.name.textContent = BODY[s.focusId].name
      el.facts.innerHTML = bodyRows(BODY[s.focusId]).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
      el.sun.hidden = s.focusId !== 'sun'
      el.gas.hidden = el.flowHint.hidden = !hasFlow(s.focusId)
      el.earthNote.hidden = s.focusId !== 'earth'
      lastDraw = -Infinity
    }
    for (const r of all('[name=band]')) r.checked = r.value === s.sunBand
    el.bandHint.textContent = BANDS.get(s.sunBand)[1]
    for (const b of all('[data-preset]')) b.setAttribute('aria-pressed', b.dataset.preset === `${s.sizeScale},${s.distPower}`)
    set(el.size, sizeToStep(s.sizeScale), s.sizeScale === 1 ? '실제 크기' : `최대 ${num(s.sizeScale)}배`, el.sizeText)
    set(el.dist, Math.round((1 - s.distPower) * 100), s.distPower === 1 ? '실제 거리' : `압축 (${num(s.distPower)}제곱)`, el.distText)
    el.moonHint.hidden = s.sizeScale === 1
    el.orbits.checked = s.showOrbits
    el.labels.checked = s.showLabels
    el.surface.checked = s.view === 'surface'
    set(el.rate, rateToStep(s.rate), rateLabel(s.rate), el.rateText)
    el.reverse.setAttribute('aria-pressed', s.rate < 0)
    el.play.setAttribute('aria-label', s.playing ? '일시정지' : '재생')
    el.play.title = `${s.playing ? '일시정지' : '재생'} (스페이스)`
    el.play.querySelector('path').setAttribute('d', s.playing ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M6 3l11 7-11 7z')
    cover() // 패널의 높이가 바뀐 뒤에 재야 전체 보기의 구도가 맞는다
  }
  state.subscribe(sync)

  for (const b of all('[data-body]')) b.onclick = e => { closeSheet(e); actions.focus(b.dataset.body) }
  el.overview.onclick = e => { closeSheet(e); actions.overview() }
  for (const r of all('[name=band]')) r.onchange = () => state.set({ sunBand: r.value })
  for (const b of all('[data-flare]')) b.onclick = e => { closeSheet(e); actions.nextFlare(+b.dataset.flare, +b.dataset.min) }
  for (const b of all('[data-preset]')) b.onclick = () => { const [sizeScale, distPower] = b.dataset.preset.split(',').map(Number); state.set({ sizeScale, distPower }) }
  el.size.oninput = () => state.set({ sizeScale: stepToSize(+el.size.value) })
  el.dist.oninput = () => state.set({ distPower: (100 - el.dist.value) / 100 })
  el.orbits.onchange = () => state.set({ showOrbits: el.orbits.checked })
  el.labels.onchange = () => state.set({ showLabels: el.labels.checked })
  const sign = () => state.rate < 0 ? -1 : 1
  el.surface.onchange = () => state.set({ view: el.surface.checked ? 'surface' : 'free' })
  el.rate.oninput = () => state.set({ rate: sign() * RATES[el.rate.value] })
  el.reverse.onclick = () => state.set({ rate: -state.rate })
  const togglePlay = () => state.set({ playing: !state.playing })
  el.play.onclick = togglePlay
  el.now.onclick = () => actions.setTime(Date.now())
  el.credits.onclick = () => dialog.showModal()

  // 날짜 칸: 연도를 치는 동안 0002년 같은 중간값이 들어오므로 범위 안의 값만 바로 쓰고, 벗어난 값은 칸을 떠날 때 자른다.
  el.date.min = localValue(MIN_MS)
  el.date.max = localValue(MAX_MS)
  el.date.oninput = () => {
    typedMs = el.date.value ? new Date(el.date.value).getTime() : null
    if (typedMs !== null && typedMs === clampMs(typedMs)) actions.setTime(typedMs)
  }
  el.date.onblur = () => {
    if (typedMs !== null && typedMs !== clampMs(typedMs)) actions.setTime(clampMs(typedMs))
    typedMs = null
    shownDate = ''
  }
  el.date.onkeydown = e => { if (e.key === 'Enter') el.date.blur() }
  el.zone.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone

  // 키보드로 옮겨 간 단추에서는 스페이스가 그 단추를 누른다. 마우스로 누른 단추에 초점이 남아 있으면 재생/일시정지로 쓴다.
  // (:focus-visible 로는 구별할 수 없다. 크롬은 키를 누르는 순간 참으로 바꾼다.)
  let byPointer = false
  addEventListener('pointerdown', () => { byPointer = true }, true)
  addEventListener('keydown', e => {
    if (e.key === 'Tab') byPointer = false
    if (e.key !== ' ' || dialog.open || e.target.closest('input:not([type=range],[type=checkbox],[type=radio]),textarea,select')) return
    if (!byPointer && e.target.matches('button,summary,a,[type=checkbox],[type=radio]')) return
    e.preventDefault()
    if (!e.repeat) togglePlay()
  })

  const digits = { minimumSignificantDigits: 4, maximumSignificantDigits: 4 }
  function distance(row, out, km) {
    row.hidden = !km
    if (km) out.textContent = `${km.toLocaleString('ko', { maximumSignificantDigits: 6 })} km · ${(km / AU_KM).toLocaleString('ko', digits)} AU`
  }
  function drawFlares(flares, note = '') { // note: 기록을 아직 못 읽은 까닭
    const key = note + flares.map(f => f.startMs + f.label).join()
    if (key === flareKey) return
    flareKey = key
    for (const b of all('[data-flare]')) b.disabled = !!note
    el.flareCount.textContent = flares.length ? `${flares.length}건` : ''
    el.flares.innerHTML = flares.map(f => `<li><b>${f.label}</b><span>${f.source !== 'GOES' ? '시각·세기·위치 모두 통계로 생성' : f.hasLocation ? 'GOES 기록' : 'GOES 기록 · 위치는 기록이 없어 임의'}
      <small>시작 ${dayTime.format(f.startMs)} · 최대 ${hourMinute.format(f.peakMs)}</small></span></li>`).join('') || `<li class="none">${note || '없음'}</li>`
  }

  sync()
  return {
    update(ms, { info, flares, flareNote, failedBands, flowStill, sizeTimes }) {
      const now = performance.now()
      if (now - lastDraw < 100) return
      lastDraw = now
      const date = localValue(ms)
      if (date !== shownDate && document.activeElement !== el.date) el.date.value = shownDate = date
      el.utc.textContent = `UTC ${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')}`
      distance(el.sunRow, el.sunDist, info.distSunKm)
      distance(el.earthRow, el.earthDist, info.distEarthKm)
      el.speedRow.hidden = !info.speedKms
      el.speed.textContent = `${num(info.speedKms)} km/s`
      el.timesRow.hidden = sizeTimes < 1.05
      el.times.textContent = `실제의 ${num(sizeTimes, sizeTimes < 10 ? 1 : 0)}배`
      el.frozen.hidden = !flowStill
      el.frozen.textContent = STILL[flowStill] ?? ''
      el.flowNote.hidden = flowStill === 'failed'
      for (const r of all('[name=band]')) r.disabled = !!failedBands?.has(r.value)
      if (state.focusId === 'sun') drawFlares(flares, flareNote)
      cover()
    },
    notify(text) { // 화면 위쪽에 잠깐 띄우는 한 줄
      el.notice.textContent = text
      clearTimeout(noticeTimer)
      noticeTimer = setTimeout(() => { el.notice.textContent = '' }, 6000)
    },
  }
}
