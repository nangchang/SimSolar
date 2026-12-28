import { BODIES, BODY, GONE, MIN_MS, MAX_MS, PROBES, blockers } from './bodies.js'
import { NARROW, badge, claimHtml, drawPlay, rowsHtml, ticksHtml } from './birth/words.js'
import { orbitOf } from './ephemeris.js'
import { AHEAD, PAST, eraOf } from './era.js'
import { drawButterfly, pick, timeline } from './butterfly.js'
import { flareLabel } from './flares.js'
import { addSpace } from './keys.js'
import * as aheadText from './future/text.js'
import { bornAt } from './past/history.js'
import * as pastText from './past/text.js'
import { hasFlow } from './state.js'

const AU_KM = 149597870.7, X = 1e-4, M = 1e-5 // 플레어 등급의 최소 세기(W/m²)
const MINUTE = 60, HOUR = 3600, DAY = 86400, MONTH = 2629800, YEAR = 31557600
// 슬라이더 한 칸이 약 2배(로그 눈금). 어느 칸에서도 딱 떨어지는 이름이 나오게 값을 정해 둔다.
export const RATES = [1, 2, 5, 10, 30, MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 30 * MINUTE, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 5 * DAY, 10 * DAY, MONTH, 2 * MONTH, 3 * MONTH, 6 * MONTH, YEAR]
const UNITS = [[YEAR, '년'], [MONTH, '개월'], [DAY, '일'], [HOUR, '시간'], [MINUTE, '분'], [1, '초']]

// toLocaleString 은 부를 때마다 형식을 새로 만들어 느리다. 0.1초마다 여러 번 쓰므로 만들어 둔다
const formats = {}, num = (v, digits = 2) => (formats[digits] ??= new Intl.NumberFormat('ko', { maximumFractionDigits: digits })).format(v)
const rounded = new Intl.NumberFormat('ko', { maximumSignificantDigits: 2 }), kmText = new Intl.NumberFormat('ko', { maximumSignificantDigits: 6 }), auText = new Intl.NumberFormat('ko', { minimumSignificantDigits: 4, maximumSignificantDigits: 4 })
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
export function bodyRows({ radiusKm: [eq, pole], midKm, mass, density, gravity, escape, rotationDays, orbitDays, orbitYears }) {
  const orbit = orbitDays ?? (orbitYears < 1.5 ? orbitYears * 365.25 : null)
  return [
    ['반지름', midKm ? `긴 축 ${num(eq, 0)} km<br>중간 축 ${num(midKm, 0)} km<br>짧은 축 ${num(pole, 0)} km` : eq === pole ? `${num(eq, 1)} km` : `적도 ${num(eq, 0)} km<br>극 ${num(pole, 0)} km`],
    ['질량', mass && massText(mass)],
    ['밀도', density && `${num(density, 3)} g/cm³`],
    ['표면 중력', gravity && `${num(gravity)} m/s²`],
    ['탈출 속도', escape && `${num(escape)} km/s`],
    ['자전 주기', rotationDays && period(rotationDays) + (rotationDays < 0 ? ' (역행)' : '')],
    ['공전 주기', orbit ? period(orbit) : orbitYears && `${num(orbitYears)}년`],
  ].filter(([, v]) => v)
}

// ---- 탐사선. 날짜는 시간 막대처럼 현지 시각이다. 예측이 시작되는 날만 UTC 자정으로 적힌 값이라 UTC 로 읽는다. ----
const day = new Intl.DateTimeFormat('ko', { dateStyle: 'long' }), utcDay = new Intl.DateTimeFormat('ko', { dateStyle: 'long', timeZone: 'UTC' })
export const probeRows = ({ launchMs, massKg }) => [
  ['발사한 날', day.format(launchMs)],
  ['발사 질량', Array.isArray(massKg) ? `약 ${massKg.join('~')} kg` : `${num(massKg)} kg`],
]
// 자료가 시작하기 전이면 -1, 끝난 뒤면 1, 있으면 0
export const spanSide = ({ startMs, endMs }, ms) => ms < startMs ? -1 : ms > endMs ? 1 : 0
export const spanText = ({ name }, { startMs, endMs }) =>
  `${name}의 궤적 자료는 ${day.format(startMs)}부터 ${endMs < MAX_MS ? `${day.format(endMs)}까지 ` : ''}있습니다.`
// 사건을 보는 속도: 함께 보는 천체가 하늘에서 1초에 약 1° 넘게 돌지 않고 1시간/초를 넘지 않는 가장 빠른 칸. pace 는 ephemeris 의 값이고, 부호는 지킨다.
export const eventRate = (rate, pace) => Math.sign(rate) * RATES.findLast(r => r <= Math.max(1, Math.min(HOUR, 1 / 60 / pace)))
// 날짜 칸에 친 값을 바로 써도 되는가: 볼 수 있는 범위이고, 보던 탐사선이 있으면 그 기간(span) 안인 값
export const usable = (ms, span) => ms === clampMs(ms) && !(span && spanSide(span, ms))

const UNSEEN = '남쪽 약 4분의 1은 아직 관측되지 않아 한 가지 색으로 칠했습니다.'
const IMAGINED = '가까이에서 찍은 사진이 없어 표면 무늬는 상상으로 그린 것입니다.'
const NOTES = {
  moon: ['월식 때의 붉은색은 잘 보이도록 고른 색이며, 실제로는 훨씬 어둡습니다.'],
  earth: ['구름은 고정된 그림이며, 이 날짜의 구름이 아닙니다.'],
  pluto: [UNSEEN], charon: [UNSEEN],
  haumea: [`${IMAGINED} 고리는 그리지 않았습니다.`, '회전 방향은 가정한 것입니다. 어느 쪽이 보이는지는 2009년 관측에서 이어 계산해서 먼 날짜일수록 틀립니다.'],
  makemake: [IMAGINED, '자전축의 방향은 가정한 것이고, 자전 주기는 11.4시간일 수도 있습니다. 질량과 밀도는 불확실합니다.'],
  eris: [IMAGINED, '자전축은 위성의 궤도면과 수직이라고 가정했습니다. 질량은 위성을 포함한 값입니다.'],
  cassini: ['모형은 하위헌스가 붙은 모습입니다. 실제로는 2004년 12월 25일에 떨어져 나갔습니다.'],
}
// 정보 창의 안내문. span 은 탐사선에만 있다.
export function notes({ id, kind, roughUntilMs }, ms, sizeScale, span) {
  return [
    span?.forecastMs && ms > span.forecastMs && `${utcDay.format(span.forecastMs)} 뒤는 예측한 궤적입니다.`,
    ms < roughUntilMs && '이 구간은 JPL이 ‘대략’이라고 밝힌 궤적입니다.',
    kind === 'probe' && sizeScale > 10 && '천체를 크게 그려 그 곁을 지나는 궤적이 눌리거나 휘어 보입니다. 크기 배율을 낮추면 제 모양이 나옵니다.',
    kind === 'probe' && `${id === 'parker' ? '방열판이 태양을' : '안테나가 지구를'} 보도록 세운 것이며, 실제 자세 기록이 아닙니다.`,
    sizeScale > 1 && blockers(id).length && '일식과 위성의 그림자는 실제 크기와 거리로 계산한 자리에 그립니다. 천체를 크게 그린 동안에는 가리는 천체와 그림자가 한 줄로 보이지 않습니다.',
    ...NOTES[id] ?? [],
  ].filter(Boolean)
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
  failed: '구름의 흐름을 쓸 수 없어 움직이지 않는 그림을 보여 줍니다.',
}
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const link = (href, text) => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`
const CC = link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')

const CREDITS = `
<h3>천체 표면, 토성 고리, 별 배경</h3>
<p lang="en">Textures by Solar System Scope (${link('https://www.solarsystemscope.com/textures/', 'https://www.solarsystemscope.com/textures/')}), licensed under CC BY 4.0 (${link('https://creativecommons.org/licenses/by/4.0/', 'https://creativecommons.org/licenses/by/4.0/')})</p>
<p>크기, 방향, 좌표를 바꾸는 등 이미지를 수정했습니다. 관측되지 않은 지역은 제작자가 가상 지형으로 채운 것입니다. 잘 보이도록 지구, 달, 화성, 수성의 요철을 1.5~3배로 키우고 토성 고리를 밝게 하고 색조를 고르게 맞췄습니다.</p>
<ul>
<li>하우메아·마케마케·에리스: 위의 Solar System Scope 텍스처, ${CC}. 관측한 지도가 아니라 상상도이며, 밝기를 바꿨습니다.</li>
<li>세레스 지도: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA(Dawn), USGS 배포. 위도와 밝기를 바꾸고 남극의 빈 곳을 메웠습니다.</li>
<li>명왕성·카론 지도: NASA/Johns Hopkins APL/Southwest Research Institute(New Horizons), USGS와 NASA PDS 배포(색: Stern 외, 2025, ${link('https://doi.org/10.26007/mc7j-ef52', 'doi:10.26007/mc7j-ef52')}). 색을 입히고 밝기를 맞췄습니다. 관측되지 않은 남쪽(약 30°S 아래)은 한 가지 색으로 칠했습니다.</li>
<li>이오, 유로파, 가니메데, 칼리스토 지도: USGS Astrogeology. 크기와 방향을 바꾸고, 이오를 뺀 세 위성은 극지방의 빈 곳을 메웠습니다. 칼리스토는 어두워서 밝게 했습니다.</li>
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
<h3>탐사선</h3>
<ul>
<li>궤적: ${link('https://ssd.jpl.nasa.gov/horizons/', 'NASA/JPL Horizons')}. 시각을 골라 저장하고 그 사이는 이어 계산합니다. 파이어니어 10·11호와 뉴허라이즌스의 2050년 뒤는 태양의 중력만으로 계산해 이었습니다.</li>
<li>모형: ${link('https://github.com/nasa/NASA-3D-Resources', 'NASA 3D Resources')}, 뉴허라이즌스는 ${link('https://science.nasa.gov/resource/new-horizons-3d-model/', 'NASA VTAD')}. 부품을 합치고 축, 크기, 재질을 고쳤습니다. NASA는 이 앱을 보증하지 않습니다.</li>
<li>발사 질량과 치수: ${link('https://nssdc.gsfc.nasa.gov/nmc/', 'NASA NSSDC')}와 임무별 NASA 자료. 화면 속 크기의 배수는 모형에서 어림한 값입니다.</li>
</ul>
<h3>위치, 자전, 물리량</h3>
<ul>
<li>위치 검증, 세레스·하우메아·마케마케·에리스의 위치: ${link('https://ssd-api.jpl.nasa.gov/doc/horizons.html', 'NASA/JPL Horizons')}</li>
<li>자전과 반지름: ${link('https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc', 'NASA/JPL NAIF pck00011')}, ${link('https://doi.org/10.1007/s10569-017-9805-5', 'Archinal 외, 2018')}</li>
<li>행성과 왜소행성 물리량: ${link('https://ssd.jpl.nasa.gov/planets/phys_par.html', 'NASA/JPL SSD')}</li>
<li>하우메아: ${link('https://arxiv.org/abs/2006.03113', 'Ortiz 외, 2017')}, 질량은 ${link('https://arxiv.org/abs/2403.12782', 'Proudfoot 외, 2024')}, 자전 주기는 Lellouch 외, 2010. 마케마케: ${link('https://arxiv.org/abs/1304.1041', 'Brown, 2013')}, ${link('https://arxiv.org/abs/1904.03679', 'Hromakina 외, 2019')}. 에리스: ${link('https://arxiv.org/abs/2009.13733', 'Holler 외, 2021')}, 반지름은 Sicardy 외, 2011</li>
<li>${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html', '태양')}, ${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html', '달')}, ${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html', '토성 고리')} 수치: NASA NSSDC</li>
</ul>
<h3>옛 시대(1900년보다 앞)</h3>
<p>논문의 가설과 계산에서 고른 값을 이어 만든 재구성이며, 이 앱이 계산한 시뮬레이션이 아닙니다. 논문이 서로 다를 때는 하나를 골랐습니다.</p>
<ul>
<li>거대 행성의 이동: ${link('https://arxiv.org/abs/1807.06647', 'Nesvorný, 2018')}의 그림 3에서 눈금으로 읽은 값, ${link('https://arxiv.org/abs/1208.2957', 'Nesvorný·Morbidelli, 2012')}. 지금 궤도까지의 끝부분은 이은 것입니다. 부푼 목성: ${link('https://arxiv.org/abs/2505.12652', 'Batygin·Adams, 2025')}</li>
<li>수성에서 화성까지: ${link('https://arxiv.org/abs/0908.0743', 'Hansen, 2009')}, ${link('https://arxiv.org/abs/2404.17259', 'Woo 외, 2024')}, ${link('https://arxiv.org/abs/2102.06173', 'Lammer 외, 2021')}</li>
<li>달의 거리: ${link('https://arxiv.org/abs/2207.00438', 'Farhat 외, 2022')}. 충돌 뒤의 지구: ${link('https://doi.org/10.1007/s11214-007-9225-z', 'Zahnle 외, 2007')}</li>
<li>목성의 위성: ${link('https://arxiv.org/abs/0812.4995', 'Canup·Ward, 2009')}, ${link('https://arxiv.org/abs/2005.08330', 'Batygin·Morbidelli, 2020')}. 표면의 나이: ${link('https://doi.org/10.3847/PSJ/ad29f4', 'Bottke 외, 2024')}, ${link('https://arxiv.org/abs/2307.15670', 'Nesvorný 외, 2023')}</li>
<li>왜소행성: ${link('https://arxiv.org/abs/2011.14030', 'McKinnon 외, 2020')}, ${link('https://arxiv.org/abs/1504.06021', 'Nesvorný, 2015')}, 세레스는 ${link('https://arxiv.org/abs/1707.01234', 'Raymond·Izidoro, 2017')}. 카론: ${link('https://arxiv.org/abs/2107.08126', 'Canup 외, 2021')}, ${link('https://arxiv.org/abs/1402.0625', 'Cheng 외, 2014')}</li>
<li>토성 고리의 나이: ${link('https://doi.org/10.1126/sciadv.adf8537', 'Kempf 외, 2023')}, ${link('https://dspace.mit.edu/handle/1721.1/148216', 'Wisdom 외, 2022')}, 반론은 ${link('https://doi.org/10.1038/s41561-024-01598-9', 'Hyodo 외, 2024')}</li>
<li>지구와 화성의 옛 표면: ${link('https://doi.org/10.1126/sciadv.1600983', 'Hoffman 외, 2017')}, ${link('https://doi.org/10.1073/pnas.2105746118', 'Chowdhury 외, 2021')}, ${link('https://doi.org/10.1038/s41586-018-0131-1', 'Bindeman 외, 2018')}, ${link('https://zenodo.org/records/1258929', 'Carr·Head, 2010')}</li>
<li>젊은 태양: ${link('https://arxiv.org/abs/1503.04107', 'Baraffe 외, 2015')}, ${link('https://arxiv.org/abs/0712.1763', 'Güdel, 2007')}. 궤도를 되짚을 수 있는 한계: ${link('https://arxiv.org/abs/1103.1084', 'Laskar 외, 2011')}</li>
</ul>
<h3>먼 미래(2100년보다 뒤)</h3>
<p>논문의 값과 고른 값을 이어 만든 것이며, 이 앱이 계산한 시뮬레이션이 아닙니다. 아래 논문은 원문이 아니라 검색 결과의 요약으로만 확인했습니다. 계산이 서로 다를 때는 하나를 골랐습니다.</p>
<ul>
<li>태양의 크기, 온도, 질량과 지구가 삼켜지는 때: ${link('https://arxiv.org/abs/0801.4031', 'Schröder·Smith, 2008')}. 지구가 살아남는다는 계산: ${link('https://www.aanda.org/10.1051/0004-6361/202660576', 'Esseldeurs 외, 2026')}. 삼켜질 수 있다는 계산: ${link('https://arxiv.org/abs/2304.07808', 'Lanza 외, 2023')}</li>
<li>지구의 바다와 공기: ${link('https://doi.org/10.1038/nature12827', 'Leconte 외, 2013')}, ${link('https://astrobiology.nasa.gov/news/under-the-bright-lights-of-an-aging-sun/', 'Wolf·Toon(NASA)')}, ${link('https://arxiv.org/abs/2103.02694', 'Ozaki·Reinhard, 2021')}, ${link('https://arxiv.org/abs/2409.10714', 'Graham 외, 2024')}</li>
<li>토성의 고리: ${link('https://science.nasa.gov/missions/cassini/nasa-research-reveals-saturn-is-losing-its-rings-at-worst-case-scenario-rate/', "O'Donoghue 외, 2019(NASA)")}. 수성의 궤도: ${link('https://doi.org/10.1038/nature08096', 'Laskar·Gastineau, 2009')}. 안드로메다은하: ${link('https://arxiv.org/abs/2408.00064', 'Sawala 외, 2025')}</li>
<li>적색거성 때의 목성과 위성: ${link('https://arxiv.org/abs/1605.04924', 'Ramirez·Kaltenegger, 2016')}, ${link('https://arxiv.org/abs/2505.15495', 'Mullens 외, 2025')}. 행성상성운: ${link('https://arxiv.org/abs/1805.02643', 'Gesicki 외, 2018')}</li>
<li>행성이 흩어지는 과정: ${link('https://arxiv.org/abs/2009.07296', 'Zink 외, 2020')}. 별이 모두 꺼진 뒤: ${link('https://arxiv.org/abs/astro-ph/9701131', 'Adams·Laughlin, 1997')}, ${link('https://en.wikipedia.org/wiki/Black_dwarf', '흑색왜성(위키백과)')}</li>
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
const bodyList = list => `<ul>${list.map(bodyItem).join('')}</ul>`
// 시대마다의 글과 이름 있는 장. 고르는 상자의 값은 옛 시대가 '0'부터, 먼 미래가 'f0'부터다
const TEXT = { past: { ...pastText, whenText: pastText.agoText, key: '' }, ahead: { ...aheadText, key: 'f' } }
const ERAS = { past: PAST.line.parts.filter(p => p.name), ahead: AHEAD.line.parts.filter(p => p.name) }
const options = id => ERAS[id].map((p, k) => `<option value="${TEXT[id].key}${k}">${p.name}</option>`).join('')
const eventItems = (id, name) => TEXT[id].EVENTS.map((e, k) => `<li><button type="button" data-${name}="${k}"><span>${badge(e.kind)}${e.name}</span><small>${TEXT[id].whenText(e.t)}</small></button></li>`).join('')
// 긴 시간 막대: 왼쪽 절반이 옛 시대, 가운데(NOW_AT)가 지금, 오른쪽 절반이 먼 미래. 가운데에서 SNAP 칸 안은 지금이다
const NOW_AT = 10000, SNAP = 100
const barTicks = ticksHtml([...ERAS.past.map(p => ({ s0: p.s0 / 2 })), { s0: .5 }, ...ERAS.ahead.slice(1).map(p => ({ s0: .5 + p.s0 / 2 }))])
// 볼거리: [근거, 이름, 무엇이 보이나, 때, 주소]. 화면에 그 일이 보이는 것만 담는다. 주소를 고치면 화면을 열어 확인할 것. 대적점과 지구의 낮 쪽은 날짜에 따라 옮겨 가므로 때를 적는다.
const SIGHTS = [
  ['모형', '한반도를 지나는 개기일식', '달의 본그림자가 평양과 원산 쪽을 지납니다. 재생하면 태평양으로 건너갑니다.', '2035년 9월 2일', '?focus=earth&t=2035-09-02T00:46Z&size=1&rate=600&play=0&cam=120,15,3'],
  ['모형', '지구 그림자에 잠긴 달', '한국에서도 보인 개기월식입니다. 붉은색은 잘 보이게 고른 색입니다.', '2025년 9월 8일', '?focus=moon&t=2025-09-07T18:11:41Z&size=1&rate=600&play=0&cam=165,1,5'],
  ['모형', '목성에 함께 지는 세 위성의 그림자', '이오, 유로파, 칼리스토의 그림자입니다.', '2015년 1월 24일', '?focus=jupiter&t=2015-01-24T06:00Z&size=1&rate=600&play=0&cam=315,2,4.2'],
  ['모형', '목성의 대적점을 도는 구름', '관측한 풍속으로 계산한 흐름입니다.', '', '?focus=jupiter&t=2026-01-01T00:00Z&view=surface&rate=21600&cam=35,-18,2.4'],
  ['모형', '토성 북극의 육각형 구름', '관측한 풍속으로 계산한 흐름입니다.', '', '?focus=saturn&view=surface&rate=21600&cam=0,80,2.6'],
  ['측정', 'X8.9급 태양 플레어', '시각과 세기와 위치는 GOES 기록이고, 모양은 만든 것입니다.', '2024년 10월 3일', '?focus=sun&t=2024-10-03T12:13Z&band=171&rate=60&cam=49,-20,3.4'],
  ['측정', '실제 크기와 거리로 본 지구와 달', '둘은 지구 지름의 서른 배쯤 떨어져 있습니다.', '', '?focus=earth&t=2025-03-10T00:00Z&size=1&dist=1&rate=43200&cam=320,35,170'],
  ['측정', '마주 보고 도는 명왕성과 카론', '둘 다 6.4일에 한 바퀴씩 돌아 늘 같은 면을 마주 봅니다.', '', '?focus=pluto&size=1&dist=1&rate=43200&cam=130,15,50'],
]
const MISSIONS = PROBES.flatMap(b => b.events.map((e, k) => ({ id: b.id, k, name: `${b.name} ${e.name}`, ms: k ? e.ms : b.launchMs }))).sort((a, b) => a.ms - b.ms)
const timesText = k => k < 1.05 ? '' : `실제의 ${num(k, k < 10 ? 1 : 0)}배`
const HTML = `
<div class="cols">
  <div class="side"><details class="panel list"><summary><h2>천체</h2></summary>
    <nav class="body" aria-label="천체 고르기"><button type="button" data-el="overview">태양계 전체 보기</button><button type="button" data-el="roam" aria-describedby="roam-hint">자유 비행</button>
      <p class="hint" id="roam-hint" data-el="roamHint">W·A·S·D로 움직이고 E·Q로 오르내립니다. 끌면 둘러보고, 휠로 빠르기(<span data-el="roamText"></span>)를 바꿉니다. 천체를 누르면 그 천체로 가며 끝납니다.</p>
      <a class="go" href="birth.html">태양계의 탄생 보기</a><a class="go" href="jupiter.html">실시간 목성: 소용돌이 만들기</a><a class="go" href="saturn.html">실시간 토성: 육각형과 고리</a>${bodyList(BODIES.filter(b => !b.kind && (!b.parent || b.parent === 'sun')))}
      <h3>왜소행성</h3>${bodyList(BODIES.filter(b => b.kind === 'dwarf'))}<h3>탐사선</h3>${bodyList(PROBES)}<h3>가설 속 천체</h3>${bodyList(GONE)}</nav></details>
    <details class="panel view"><summary><h2>보기 설정</h2></summary><div class="body">
      <div class="pair"><button type="button" data-preset="1,1">실제 비율</button><button type="button" data-preset="600,0.5">보기 좋게</button></div>
      <label class="slider"><span>천체 크기 <b data-el="sizeText"></b></span><input type="range" min="0" max="100" data-el="size"></label>
      <label class="slider"><span>행성 사이 거리 <b data-el="distText"></b></span><input type="range" min="0" max="65" data-el="dist"></label>
      <p class="hint" data-el="moonHint">위성은 천체 크기에 맞춰 실제보다 더 떨어뜨려 그립니다.</p>
      <div class="checks"><label><input type="checkbox" data-el="orbits">궤도선</label><label><input type="checkbox" data-el="labels">이름표</label>
        <label><input type="checkbox" data-el="surface" aria-describedby="surface-hint">표면 시점</label></div>
      <p class="hint" id="surface-hint">카메라가 천체와 함께 돌아 자전이 멈춘 것처럼 보이고, 밤인 쪽도 밝게 비춥니다.<span data-el="flowHint"> 구름의 흐름은 시간 속도가 6시간/초 이상일 때 잘 보입니다.</span></p>
      <button type="button" data-el="share">이 장면의 주소 복사</button>
    </div></details>
  </div>
  <div class="side">
    <details class="panel info"><summary><h2><span data-el="name"></span> 정보</h2></summary><div class="body">
      <div data-el="old"><dl data-el="then"></dl><div data-el="claims"></div></div>
      <div data-el="present">
      <dl data-el="facts"></dl>
      <dl>
        <div data-el="sunRow"><dt>태양까지</dt><dd data-el="sunDist"></dd></div>
        <div data-el="earthRow"><dt>지구까지</dt><dd data-el="earthDist"></dd></div>
        <div data-el="speedRow"><dt data-el="speedName"></dt><dd data-el="speed"></dd></div>
        <div data-el="timesRow"><dt>화면 속 크기</dt><dd data-el="times"></dd></div>
      </dl>
      <dl data-el="near"></dl>
      <div data-el="events"><h3>주요 사건</h3><ul class="events" data-el="eventList"></ul>
        <p class="hint">날짜는 현지 시각(${ZONE}) 기준입니다. ‘발사’는 발사 15분~1시간 뒤, 궤적 자료가 시작하는 때로 갑니다.</p></div>
      <div data-el="eclipses"><h3>일식과 월식</h3>
        <div class="pair"><button type="button" data-eclipse="solar" data-dir="-1">← 이전 일식</button><button type="button" data-eclipse="solar" data-dir="1">다음 일식 →</button></div>
        <div class="pair"><button type="button" data-eclipse="lunar" data-dir="-1">← 이전 월식</button><button type="button" data-eclipse="lunar" data-dir="1">다음 월식 →</button></div>
        <p class="hint">달이 지구의 반그림자만 지나는 월식은 거의 티가 나지 않아 건너뜁니다.</p></div>
      <div data-el="notes"></div>
      <div data-el="gas"><p class="note" data-el="flowNote">구름은 관측한 풍속으로 계산한 시뮬레이션이며, 이 날짜의 실제 구름 모습이 아닙니다.</p>
        <p class="note" data-el="frozen"></p></div>
      <div data-el="sun">
        <p class="note">극자외선 표면은 2025년 3월 관측 지도이고, 고리는 그때의 자기장 지도로 계산했습니다. 날짜가 달라도 같습니다. 가시광 무늬, 가까이서 보이는 잔무늬, 플레어의 모양은 만들어 낸 것입니다.</p>
        <fieldset><legend>관측 파장</legend><div class="seg">${[...BANDS].map(([v, [name]]) => `<label><input type="radio" name="band" value="${v}">${name}</label>`).join('')}</div></fieldset>
        <p class="hint" data-el="bandHint"></p>
        <h3>플레어</h3>
        <div class="pair"><button type="button" data-flare="-1" data-min="${X}">← 이전 X급</button><button type="button" data-flare="1" data-min="${X}">다음 X급 →</button></div>
        <div class="pair minor"><button type="button" data-flare="-1" data-min="${M}">← 이전 M급 이상</button><button type="button" data-flare="1" data-min="${M}">다음 M급 이상 →</button></div>
        <div class="wings" data-el="wings" hidden><canvas role="img" aria-label="플레어가 난 위도를 1995년부터 2026년까지 그린 그림. 11년쯤마다 위도 20도 남짓에서 시작해 적도 쪽으로 내려온다."></canvas><i data-el="wingsNow"></i></div>
        <p class="hint" data-el="wingsText"></p>
        <h4>지금 보이는 플레어 <span data-el="flareCount"></span></h4>
        <ul class="flares" data-el="flares"></ul>
        <p class="hint">등급은 NOAA가 위성끼리 맞춘 새 값이라 당시 발표와 다를 수 있습니다.</p>
      </div>
      </div>
    </div></details>
  </div>
</div>
<section class="panel dock" aria-label="시간 조절">
<div class="eras">
  <select data-el="era" aria-label="시대 고르기"><optgroup label="옛 시대">${options('past')}</optgroup><option value="now">지금의 태양계</option><optgroup label="먼 미래">${options('ahead')}</optgroup></select>
  <div class="track">${barTicks}<input type="range" min="0" max="${2 * NOW_AT}" step="10" data-el="ages" aria-label="태양계의 처음부터 끝까지"></div>
  <button type="button" data-el="jump">볼거리와 사건</button>
  <span class="sure" data-el="sure"></span>
</div>
<div class="bar">
  <div class="when"><input type="datetime-local" step="1" data-el="date" aria-label="날짜와 시각(현지 시각)"><p class="age" data-el="age"></p><button type="button" data-el="now">지금</button>
    <small><span data-el="local"></span><span data-el="utc"></span></small></div>
  <div class="play"><button type="button" data-el="reverse">거꾸로</button><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <label class="slider" data-el="rateBox"><span>시간 속도 <b data-el="rateText"></b></span><input type="range" min="0" max="${RATES.length - 1}" data-el="rate"></label>
  <label class="slider" data-el="paceBox"><span>시간 속도 <b data-el="paceText"></b></span><input type="range" min="-2" max="2" data-el="pace" aria-label="시간 속도"></label>
  <button type="button" class="plain" data-el="credits">자료 출처</button>
</div>
</section>
<p class="notice" role="status" data-el="notice"></p>
<dialog aria-labelledby="credits-title" closedby="any"><form method="dialog"><h2 id="credits-title">자료 출처</h2><button>닫기</button></form>${CREDITS}</dialog>
<dialog class="jump" aria-labelledby="jump-title" closedby="any"><form method="dialog"><h2 id="jump-title">볼거리와 주요 사건</h2><button>닫기</button></form>
  <ul class="events">${SIGHTS.map(([kind, name, what, when, url]) => `<li><a href="${url}"><span>${badge(kind)}${name}<br><small>${what}</small></span><small>${when}</small></a></li>`).join('')}</ul>
  <h3>옛 시대</h3>
  <ul class="events">${eventItems('past', 'past')}</ul>
  <h3>먼 미래</h3>
  <ul class="events">${eventItems('ahead', 'ahead')}</ul>
  <h3>탐사선</h3>
  <ul class="events">${MISSIONS.map(({ id, k, name, ms }) => `<li><button type="button" data-mission="${id}" data-k="${k}" disabled><span>${name}</span><small>${day.format(ms)}</small></button></li>`).join('')}</ul>
  <p class="hint">탐사선의 날짜는 현지 시각(${ZONE}) 기준입니다. 일식과 월식은 지구나 달, 다른 플레어는 태양을 고르면 정보 창에서 찾아갈 수 있습니다.</p></dialog>`

export function createUI({ root, state, actions }) {
  const ui = document.createElement('div')
  ui.className = 'ui'
  ui.innerHTML = HTML
  root.append(ui)
  const el = Object.fromEntries([...ui.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e]))
  const all = sel => [...ui.querySelectorAll(sel)]
  const [credits, jump] = all('dialog'), panels = all('details'), probeButtons = all('[data-body]').filter(b => BODY[b.dataset.body].kind === 'probe')
  const clock = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, hourMinute = new Intl.DateTimeFormat('ko', clock)
  const dayTime = new Intl.DateTimeFormat('ko', { month: 'long', day: 'numeric', ...clock })
  let lastDraw = -Infinity, shownDate = '', typedMs = null, range = null, flareKey = null, shownBody = null, shownNotes = '', noticeTimer = 0

  // 좁은 화면과 세로로 세운 태블릿에서는 한 번에 하나만 열리는 서랍이 된다(style.css 와 같은 조건). 낮은 화면에서는 보기 설정을 접어 두고 시작한다.
  const narrow = matchMedia(NARROW)
  const layout = () => {
    for (const p of panels) {
      p.open = !narrow.matches && (!p.matches('.view') || innerHeight >= 940)
      p.name = narrow.matches ? 'sheet' : ''
    }
  }
  layout()
  narrow.addEventListener('change', layout)
  // 가로로 든 작은 전화기에서는 알림이 뜨면 서랍을 낮춘다(style.css). 누르려던 것이 움직이지 않게 내용은 제자리에 두고, 알림이 사라져도 다음에 여닫을 때 높인다.
  const makeRoom = on => {
    const sheet = narrow.matches && ui.querySelector('details[open] .body'), top = sheet && sheet.getBoundingClientRect().top
    ui.classList.toggle('noticed', on)
    if (sheet) sheet.scrollTop += sheet.getBoundingClientRect().top - top
  }
  for (const p of panels) p.querySelector('summary').addEventListener('click', () => { if (!el.notice.textContent) makeRoom(false) })
  // 이름표와 전체 보기 구도가 패널을 비켜 가게 자리를 알린다
  const cover = () => { state.covered = all(narrow.matches ? '.dock, .cols, .cols details[open] .body' : '.panel').map(e => e.getBoundingClientRect()) }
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
      const b = BODY[s.focusId], probe = b.kind === 'probe'
      el.name.textContent = b.name
      el.facts.innerHTML = rowsHtml(probe ? probeRows(b) : bodyRows(b))
      el.speedName.textContent = probe ? '속도(태양 기준)' : '공전 속도'
      el.events.hidden = !probe
      // 자료는 발사하고 조금 뒤부터라, 첫 사건의 날짜는 위의 "발사한 날"과 어긋나지 않게 실제 발사 시각으로 적는다
      el.eventList.innerHTML = probe ? b.events.map((e, k) => `<li><button type="button" data-event="${k}">${e.name} <small>${day.format(k ? e.ms : b.launchMs)}</small></button></li>`).join('') : ''
      el.sun.hidden = s.focusId !== 'sun'
      el.eclipses.hidden = s.focusId !== 'earth' && s.focusId !== 'moon'
      el.gas.hidden = el.flowHint.hidden = !hasFlow(s.focusId)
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
    el.roam.setAttribute('aria-pressed', s.view === 'roam')
    el.roamHint.hidden = s.view !== 'roam'
    el.roamText.textContent = `지금 ${num(s.roamSpeed, 1)}배`
    el.pace.value = Math.log2(s.pace)
    el.pace.setAttribute('aria-valuetext', `${s.pace}배`)
    set(el.rate, rateToStep(s.rate), rateLabel(s.rate), el.rateText)
    el.reverse.setAttribute('aria-pressed', s.rate < 0)
    drawPlay(el.play, s.playing)
    cover() // 패널의 높이가 바뀐 뒤에 재야 전체 보기의 구도가 맞는다
  }
  state.subscribe(sync)

  for (const b of all('[data-body]')) b.onclick = e => { closeSheet(e); actions.focus(b.dataset.body) }
  el.eventList.onclick = e => {
    const b = e.target.closest('button')
    if (b) closeSheet(e), actions.probeEvent(state.focusId, +b.dataset.event)
  }
  el.overview.onclick = e => { closeSheet(e); actions.overview() }
  el.roam.onclick = e => { closeSheet(e); actions.roam(e.detail > 0) }
  for (const r of all('[name=band]')) r.onchange = () => state.set({ sunBand: r.value })
  for (const b of all('[data-flare]')) b.onclick = e => { closeSheet(e); actions.nextFlare(+b.dataset.flare, +b.dataset.min) }
  for (const b of all('[data-eclipse]')) b.onclick = e => { closeSheet(e); actions.nextEclipse(b.dataset.eclipse, +b.dataset.dir) }
  for (const b of all('[data-preset]')) b.onclick = () => { const [sizeScale, distPower] = b.dataset.preset.split(',').map(Number); state.set({ sizeScale, distPower }) }
  el.size.oninput = () => state.set({ sizeScale: stepToSize(+el.size.value) })
  el.dist.oninput = () => state.set({ distPower: (100 - el.dist.value) / 100 })
  el.orbits.onchange = () => state.set({ showOrbits: el.orbits.checked })
  el.labels.onchange = () => state.set({ showLabels: el.labels.checked })
  const sign = () => state.rate < 0 ? -1 : 1
  el.surface.onchange = () => state.set({ view: el.surface.checked ? 'surface' : 'free' })
  el.rate.oninput = () => state.set({ rate: sign() * RATES[el.rate.value] })
  el.pace.oninput = () => state.set({ pace: 2 ** el.pace.value })
  el.reverse.onclick = () => state.set({ rate: -state.rate })
  const togglePlay = () => state.set({ playing: !state.playing })
  el.play.onclick = togglePlay
  el.now.onclick = () => actions.setTime(Date.now())
  el.era.onchange = () => { const v = el.era.value; if (v === 'now') actions.setTime(Date.now()); else v[0] === 'f' ? actions.era(ERAS.ahead[v.slice(1)], AHEAD) : actions.era(ERAS.past[v], PAST) }
  el.ages.oninput = () => {
    const s = el.ages.value / NOW_AT
    actions.scrub(s < 1 ? PAST.toMs(PAST.line.timeAt(s)) : s > 1 + SNAP / NOW_AT ? AHEAD.toMs(AHEAD.line.timeAt(s - 1)) : Date.now())
  }
  el.share.onclick = () => actions.copyLink()
  el.credits.onclick = () => credits.showModal()
  el.jump.onclick = () => jump.showModal()
  const jumpTo = go => () => {
    jump.close()
    if (narrow.matches) for (const p of panels) p.open = false
    go()
  }
  for (const b of all('[data-past]')) b.onclick = jumpTo(() => actions.farEvent(pastText.EVENTS[b.dataset.past], PAST))
  for (const b of all('[data-ahead]')) b.onclick = jumpTo(() => actions.farEvent(aheadText.EVENTS[b.dataset.ahead], AHEAD))
  const missions = all('[data-mission]')
  for (const b of missions) b.onclick = jumpTo(() => actions.probeEvent(b.dataset.mission, +b.dataset.k))

  // 날짜 칸: 치는 동안 0002년이나 보던 탐사선이 없는 해 같은 중간값이 들어온다. 쓸 수 있는 값만 바로 쓰고, 나머지는 typedMs 에 두었다가 칸을 떠날 때 쓴다.
  el.date.min = localValue(MIN_MS)
  el.date.max = localValue(MAX_MS)
  el.date.oninput = () => {
    typedMs = el.date.value ? new Date(el.date.value).getTime() : null
    if (typedMs !== null && usable(typedMs, range)) actions.setTime(typedMs), typedMs = null
  }
  el.date.onblur = () => {
    if (typedMs !== null) actions.setTime(clampMs(typedMs))
    typedMs = null
    shownDate = ''
  }
  el.date.onkeydown = e => { if (e.key === 'Enter') el.date.blur() }

  addSpace(togglePlay, () => credits.open || jump.open)

  function distance(row, out, km) {
    row.hidden = !km
    if (km) out.textContent = `${kmText.format(km)} km · ${auText.format(km / AU_KM)} AU`
  }
  let chart = null, wingsWidth = 0
  const wings = el.wings.querySelector('canvas'), WINGS = '약 11년마다 위도 20° 남짓에서 시작해 적도 쪽으로 내려옵니다. 밝고 큰 점일수록 센 플레어입니다. M급 이상의 점을 누르면 그 플레어로 갑니다.'
  const spotAt = e => pick(chart, e.offsetX, e.offsetY, wingsWidth)
  el.wingsText.textContent = WINGS
  wings.onpointermove = e => {
    const s = spotAt(e)
    wings.style.cursor = s ? 'pointer' : ''
    el.wingsText.textContent = s ? `${flareLabel(s.flux)} · ${day.format(s.ms)} · ${s.lat < 0 ? '남위' : '북위'} ${num(Math.abs(s.lat), 0)}°` : WINGS
  }
  wings.onpointerleave = () => { el.wingsText.textContent = WINGS }
  wings.onclick = e => { const s = spotAt(e); if (s) closeSheet(e), actions.pickFlare(s.i) }
  function drawWings(ms) {
    el.wings.hidden = el.wingsText.hidden = !chart
    if (!chart) return
    const width = el.wings.clientWidth // 접힌 패널에서는 0
    if (width && (width !== wingsWidth || wings.width !== Math.round(width * devicePixelRatio))) drawButterfly(wings, chart, wingsWidth = width)
    const x = timeline(chart, wingsWidth)(ms)
    el.wingsNow.hidden = x === null
    el.wingsNow.style.left = `${x}px`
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

  // ---- 옛 시대와 먼 미래 ----
  let shownFar = null, shownThen = '', shownClaims = ''
  function drawFar(ms, sizeTimes) { // 돌려주는 값: 실제 위치의 바깥이면 true
    const era = eraOf(ms), far = !!era, t = far ? era.t(ms) : null, text = TEXT[era?.id ?? 'past'], sure = text.sureAt(t), [name, kind, why] = text.SURE[sure]
    if (far !== shownFar) {
      shownFar = far
      for (const k of ['old', 'age', 'paceBox']) el[k].hidden = !far
      for (const k of ['present', 'date', 'rateBox', 'utc']) el[k].hidden = far
      if (!far) el.local.innerHTML = `현지 시각 <span data-el="zone">${ZONE}</span>`
    }
    if (el.sure.textContent !== name || el.sure.title !== why) el.sure.textContent = name, el.sure.title = why, el.sure.className = `sure ${kind}`
    for (const b of all('[data-body]')) {
      const { id, kind } = BODY[b.dataset.body], off = far ? kind === 'probe' || !era.exists(id, t) : kind === 'gone'
      if (b.classList.contains('unborn') !== off) b.classList.toggle('unborn', off), b.title = off ? '이때는 없습니다. 누르면 볼 수 있는 때로 갑니다.' : ''
    }
    const s = far ? era.line.placeOf(t) : 0, parts = far && ERAS[era.id], k = far && parts.findLastIndex(p => s >= p.s0), value = far ? text.key + k : 'now'
    if (el.era.value !== value) el.era.value = value
    if (document.activeElement !== el.ages || state.playing || !far) el.ages.value = NOW_AT * (era === PAST ? s : 1 + s)
    if (!far) return el.ages.setAttribute('aria-valuetext', '지금의 태양계'), false
    el.age.textContent = text.whenText(t)
    el.local.textContent = text.momentText(t)
    el.ages.setAttribute('aria-valuetext', `${text.whenText(t)}, ${el.local.textContent}, ${parts[k].name}`)
    el.paceText.textContent = `${state.pace}배 · ${text.flowText(t, state.pace)}`
    const id = state.focusId
    const then = !era.exists(id, t) || era === PAST && t < bornAt(id) ? '' : rowsHtml([...text.factsAt(id, t, id !== 'sun' && id !== 'theia' && orbitOf(id, ms)), ...timesText(sizeTimes) ? [['화면 속 크기', timesText(sizeTimes)]] : []])
    if (then !== shownThen) el.then.innerHTML = shownThen = then
    const html = `${(text.CLAIMS[id]?.(t) ?? []).map(claimHtml).join('')}<h3>${parts[k].name}</h3>${[...text.STORY[parts[k].id], text.COMMON[sure]].map(claimHtml).join('')}`
    if (html !== shownClaims) el.claims.innerHTML = shownClaims = html
    return true
  }

  sync()
  return {
    update(ms, extra) {
      const now = performance.now()
      if (now - lastDraw < 100) return
      lastDraw = now
      const { info, span, flares, chart: spots, flareNote, failedBands, probesFailed, probesHere, flowStill, sizeTimes } = extra()
      range = span
      for (const b of probeButtons) b.disabled = probesFailed
      for (const b of missions) b.disabled = !probesHere // 궤적을 받기 전에는 갈 수 없다
      if (drawFar(ms, sizeTimes)) return cover()
      const date = localValue(ms)
      if (date !== shownDate && document.activeElement !== el.date) el.date.value = shownDate = date
      el.utc.textContent = `UTC ${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')}`
      distance(el.sunRow, el.sunDist, info.distSunKm)
      const b = BODY[state.focusId], { near } = info, planet = BODY[near?.id]?.name
      distance(el.earthRow, el.earthDist, near?.id === 'earth' ? 0 : info.distEarthKm) // 지구 곁이면 아래에 따로 적는다
      el.near.hidden = !near
      if (near) el.near.innerHTML = rowsHtml([[`${planet}까지(중심에서)`, `${num(+near.distKm.toPrecision(6), 0)} km`], [`속도(${planet} 기준)`, `${num(near.speedKms)} km/s`]])
      const text = notes(b, ms, state.sizeScale, span).map(t => `<p class="note">${t}</p>`).join('')
      if (text !== shownNotes) el.notes.innerHTML = shownNotes = text
      el.speedRow.hidden = !info.speedKms
      el.speed.textContent = `${num(info.speedKms)} km/s`
      el.timesRow.hidden = !timesText(sizeTimes)
      el.times.textContent = b.reachM ? `실제의 약 ${rounded.format(sizeTimes)}배` : timesText(sizeTimes)
      el.frozen.hidden = !flowStill
      el.frozen.textContent = STILL[flowStill] ?? ''
      el.flowNote.hidden = flowStill === 'failed'
      for (const r of all('[name=band]')) r.disabled = !!failedBands?.has(r.value)
      if (state.focusId === 'sun') chart = spots, drawFlares(flares, flareNote), drawWings(ms)
      cover()
    },
    notify(text) { // 화면 위쪽에 잠깐 띄우는 한 줄
      el.notice.textContent = text
      if (text) makeRoom(true)
      clearTimeout(noticeTimer)
      noticeTimer = setTimeout(() => { el.notice.textContent = '' }, 6000)
    },
  }
}
