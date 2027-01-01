import { ABOUT } from './about.js'
import { BODIES, BODY, COMETS, GONE, MIN_MS, MAX_MS, PROBES, blockers, nameIn } from './bodies.js'
import { NARROW, badge, claimHtml, drawPlay, rowsHtml, ticksHtml } from './birth/words.js'
import { orbitOf } from './ephemeris.js'
import { AHEAD, PAST, eraOf } from './era.js'
import { drawButterfly, pick, timeline } from './butterfly.js'
import { flareLabel } from './flares.js'
import { addSpace } from './keys.js'
import { L, LANG, plural, setLangLink } from './lang.js'
import * as aheadText from './future/text.js'
import { appTools, createMenu } from './menu.js'
import { RAMP } from './currents.js'
import { alignment, levelAt, LEVELS } from './tides.js'
import { bornAt } from './past/history.js'
import * as pastText from './past/text.js'
import { hasFlow } from './state.js'

const AU_KM = 149597870.7, X = 1e-4, M = 1e-5 // 플레어 등급의 최소 세기(W/m²)
const MINUTE = 60, HOUR = 3600, DAY = 86400, MONTH = 2629800, YEAR = 31557600
// 슬라이더 한 칸이 약 2배(로그 눈금). 어느 칸에서도 딱 떨어지는 이름이 나오게 값을 정해 둔다.
export const RATES = [1, 2, 5, 10, 30, MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 30 * MINUTE, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 5 * DAY, 10 * DAY, MONTH, 2 * MONTH, 3 * MONTH, 6 * MONTH, YEAR]
const UNITS = [[YEAR, L('년', 'year')], [MONTH, L('개월', 'month')], [DAY, L('일', 'day')], [HOUR, L('시간', 'hour')], [MINUTE, L('분', 'minute')], [1, L('초', 'second')]]

// toLocaleString 은 부를 때마다 형식을 새로 만들어 느리다. 0.1초마다 여러 번 쓰므로 만들어 둔다
const formats = {}, num = (v, digits = 2) => (formats[digits] ??= new Intl.NumberFormat(LANG, { maximumFractionDigits: digits })).format(v)
const rounded = new Intl.NumberFormat(LANG, { maximumSignificantDigits: 2 }), kmText = new Intl.NumberFormat(LANG, { maximumSignificantDigits: 6 }), auText = new Intl.NumberFormat(LANG, { minimumSignificantDigits: 4, maximumSignificantDigits: 4 })
const two = v => String(v).padStart(2, '0')
const clampMs = ms => Math.min(MAX_MS, Math.max(MIN_MS, ms))

export function rateLabel(rate) {
  const r = Math.abs(rate), [size, unit] = UNITS.find(([s]) => r >= s) ?? UNITS.at(-1), n = num(r / size, 1)
  return `${rate < 0 ? L('거꾸로 ', 'Reverse ') : ''}${L(`${n}${unit}/초`, `${plural(n, unit)}/s`)}${rate === 1 ? L(' (실제 속도)', ' (real time)') : ''}`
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
  return d < 1.5 ? L(`${Math.floor(min / 60)}시간 ${min % 60}분`, `${Math.floor(min / 60)} h ${min % 60} min`) : L(`${num(d)}일`, plural(num(d), 'day'))
}
export function massText(e24) {
  const [m, e] = (e24 * 1e24).toExponential(3).split('e+')
  return `${m} × 10${[...e].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')} kg`
}
export function bodyRows({ radiusKm: [eq, pole], midKm, mass, density, gravity, escape, rotationDays, orbitDays, orbitYears }) {
  const orbit = orbitDays ?? (orbitYears < 1.5 ? orbitYears * 365.25 : null)
  return [
    [L('반지름', 'Radius'), midKm ? `${L('긴 축', 'Long axis')} ${num(eq, 0)} km<br>${L('중간 축', 'Middle axis')} ${num(midKm, 0)} km<br>${L('짧은 축', 'Short axis')} ${num(pole, 0)} km` : eq === pole ? `${num(eq, 1)} km` : `${L('적도', 'Equator')} ${num(eq, 0)} km<br>${L('극', 'Pole')} ${num(pole, 0)} km`],
    [L('질량', 'Mass'), mass && massText(mass)],
    [L('밀도', 'Density'), density && `${num(density, 3)} g/cm³`],
    [L('표면 중력', 'Surface gravity'), gravity && `${num(gravity)} m/s²`],
    [L('탈출 속도', 'Escape velocity'), escape && `${num(escape)} km/s`],
    [L('자전 주기', 'Rotation period'), rotationDays && period(rotationDays) + (rotationDays < 0 ? L(' (역행)', ' (retrograde)') : '')],
    [L('공전 주기', 'Orbital period'), orbit ? period(orbit) : orbitYears && L(`${num(orbitYears)}년`, plural(num(orbitYears), 'year'))],
  ].filter(([, v]) => v)
}

export const cometRows = ({ sizeKm: [long, short], near, far, tilt, orbitYears, rotationDays }) => [
  [L('핵의 크기', 'Nucleus size'), L(`약 ${num(long, 0)} × ${num(short, 0)} km`, `about ${num(long, 0)} × ${num(short, 0)} km`)],
  [L('공전 주기', 'Orbital period'), L(`약 ${orbitYears}년`, `about ${orbitYears} years`)],
  [L('태양 거리', 'Distance from Sun'), L(`${num(near)}~${num(far, 1)} AU`, `${num(near)}–${num(far, 1)} AU`)],
  [L('궤도 기울기', 'Orbital tilt'), `${tilt}°${tilt > 90 ? L(' (행성과 반대로 돎)', ' (opposite to the planets)') : ''}`],
  [L('자전 주기', 'Rotation period'), L(`약 ${num(rotationDays, 1)}일`, `about ${num(rotationDays, 1)} days`)],
]

// ---- 탐사선. 날짜는 시간 막대처럼 현지 시각이다. 예측이 시작되는 날만 UTC 자정으로 적힌 값이라 UTC 로 읽는다. ----
const day = new Intl.DateTimeFormat(LANG, { dateStyle: 'long' }), utcDay = new Intl.DateTimeFormat(LANG, { dateStyle: 'long', timeZone: 'UTC' })
const listDay = L(day, new Intl.DateTimeFormat(LANG, { dateStyle: 'medium' })) // 영어의 긴 달 이름은 정보 창의 사건 단추에 들어가지 않는다
export const probeRows = ({ launchMs, massKg }) => [
  [L('발사한 날', 'Launch date'), day.format(launchMs)],
  [L('발사 질량', 'Launch mass'), Array.isArray(massKg) ? L(`약 ${massKg.join('~')} kg`, `about ${massKg.join('–')} kg`) : `${num(massKg)} kg`],
]
// 자료가 시작하기 전이면 -1, 끝난 뒤면 1, 있으면 0
export const spanSide = ({ startMs, endMs }, ms) => ms < startMs ? -1 : ms > endMs ? 1 : 0
export const spanText = ({ name, kind }, { startMs, endMs }) => kind === 'comet' ? L(`${name}은 궤도 자료가 있는 1900~2100년에만 보여 줍니다.`, `${name} is shown only from 1900 to 2100, the years covered by its orbit data.`) : L(
  `${name}의 궤적 자료는 ${day.format(startMs)}부터 ${endMs < MAX_MS ? `${day.format(endMs)}까지 ` : ''}있습니다.`,
  `Trajectory data for ${name} ${endMs < MAX_MS ? `runs from ${day.format(startMs)} to ${day.format(endMs)}` : `starts on ${day.format(startMs)}`}.`)
// 사건을 보는 속도: 함께 보는 천체가 하늘에서 1초에 약 1° 넘게 돌지 않고 1시간/초를 넘지 않는 가장 빠른 칸. pace 는 ephemeris 의 값이고, 부호는 지킨다.
export const eventRate = (rate, pace) => Math.sign(rate) * RATES.findLast(r => r <= Math.max(1, Math.min(HOUR, 1 / 60 / pace)))
// 날짜 칸에 친 값을 바로 써도 되는가: 볼 수 있는 범위이고, 보던 탐사선이 있으면 그 기간(span) 안인 값
export const usable = (ms, span) => ms === clampMs(ms) && !(span && spanSide(span, ms))

const UNSEEN = L('남쪽 약 4분의 1은 아직 관측되지 않아 한 가지 색으로 칠했습니다.', 'About a quarter of the surface, in the south, has not been observed yet, so it is filled in with a single color.')
const IMAGINED = L('가까이에서 찍은 사진이 없어 표면 무늬는 상상으로 그린 것입니다.', 'There are no close-up photos, so the surface markings are imagined.')
const NOTES = {
  moon: [L('월식 때의 붉은색은 잘 보이도록 고른 색이며, 실제로는 훨씬 어둡습니다.', 'The red color during a lunar eclipse was chosen to be easy to see. The real one is much darker.')],
  pluto: [UNSEEN], charon: [UNSEEN],
  haumea: [`${IMAGINED} ${L('고리는 그리지 않았습니다.', 'The ring is not drawn.')}`, L('회전 방향은 가정한 것입니다. 어느 쪽이 보이는지는 2009년 관측에서 이어 계산해서 먼 날짜일수록 틀립니다.', 'The direction of rotation is assumed. Which side is in view is extrapolated from observations made in 2009, so it gets less accurate the farther the date is from then.')],
  makemake: [IMAGINED, L('자전축의 방향은 가정한 것이고, 자전 주기는 11.4시간일 수도 있습니다. 질량과 밀도는 불확실합니다.', 'The direction of the spin axis is assumed, and the rotation period could instead be 11.4 hours. The mass and density are uncertain.')],
  eris: [IMAGINED, L('자전축은 위성의 궤도면과 수직이라고 가정했습니다. 질량은 위성을 포함한 값입니다.', 'The spin axis is assumed to be perpendicular to the orbital plane of its moon. The mass includes the moon.')],
  halley: [L('꼬리는 태양에서 약 3 AU 안에 있을 때만 그립니다. 위의 근일점을 누르면 볼 수 있습니다.', 'The tails are drawn only within about 3 AU of the Sun. Click a perihelion above to see them.'), L('먼지 꼬리의 휜 모양은 계산했습니다. 핵의 지형과 자세, 가스 분출, 코마의 크기, 꼬리의 길이와 밝기, 가닥의 움직임은 보기용입니다.', 'The curve of the dust tail is calculated. The terrain and orientation of the nucleus, gas jets, coma size, tail lengths, brightness and moving filaments are illustrative.')],
  cassini: [L('모형은 하위헌스가 붙은 모습입니다. 실제로는 2004년 12월 25일에 떨어져 나갔습니다.', 'The model shows Cassini with the Huygens probe attached. In reality, Huygens separated on December 25, 2004.')],
}
// 정보 창의 안내문. span 은 탐사선에만 있다.
export function notes({ id, kind, roughUntilMs }, ms, sizeScale, span) {
  return [
    span?.forecastMs && ms > span.forecastMs && L(`${utcDay.format(span.forecastMs)} 뒤는 예측한 궤적입니다.`, `After ${utcDay.format(span.forecastMs)}, the trajectory is a forecast.`),
    ms < roughUntilMs && L('이 구간은 JPL이 ‘대략’이라고 밝힌 궤적입니다.', 'JPL describes this part of the trajectory as “rough.”'),
    kind === 'probe' && sizeScale > 10 && L('천체를 크게 그려 그 곁을 지나는 궤적이 눌리거나 휘어 보입니다. 크기 배율을 낮추면 제 모양이 나옵니다.', 'Bodies are drawn enlarged, so trajectories passing close to them look squashed or bent. Lower the body size to see the trajectories in their true shape.'),
    kind === 'probe' && L(`${id === 'parker' ? '방열판이 태양을' : '안테나가 지구를'} 보도록 세운 것이며, 실제 자세 기록이 아닙니다.`, `The spacecraft is posed with its ${id === 'parker' ? 'heat shield facing the Sun' : 'antenna facing Earth'}. This is not a record of its actual orientation.`),
    sizeScale > 1 && blockers(id).length && L('일식과 위성의 그림자는 실제 크기와 거리로 계산한 자리에 그립니다. 천체를 크게 그린 동안에는 가리는 천체와 그림자가 한 줄로 보이지 않습니다.', 'Solar eclipse shadows and the shadows of moons are drawn at positions calculated from real sizes and distances. While bodies are drawn enlarged, a shadow does not line up with the body that casts it.'),
    ...NOTES[id] ?? [],
  ].filter(Boolean)
}

const BANDS = new Map([
  ['visible', [L('가시광', 'Visible'), L('눈에 보이는 빛입니다. 약 5,500℃인 표면이 보입니다. 플레어와 고리는 극자외선에서 잘 보입니다.', 'Light that our eyes can see. It shows the surface, at about 5,500 °C. Flares and coronal loops are easier to see in extreme ultraviolet.')]],
  ['171', ['171 Å', L('극자외선입니다. 약 60만 ℃인 코로나와 가는 고리가 보입니다.', 'Extreme ultraviolet. It shows the corona, at about 600,000 °C, and thin coronal loops.')]],
  ['193', ['193 Å', L('극자외선입니다. 약 150만 ℃인 코로나가 보이고, 어두운 곳은 코로나 구멍입니다.', 'Extreme ultraviolet. It shows the corona, at about 1.5 million °C. The dark areas are coronal holes.')]],
  ['304', ['304 Å', L('극자외선입니다. 표면 바로 위, 약 5만 ℃인 채층이 보입니다.', 'Extreme ultraviolet. It shows the chromosphere, just above the surface, at about 50,000 °C.')]],
])
// 구름이 무엇인지. real: 지금 시각이 위성이 찍은 그때인가
const flowNote = (id, real) => id !== 'earth' ? L('구름은 관측한 풍속으로 계산한 시뮬레이션이며, 이 날짜의 실제 구름 모습이 아닙니다.', 'The clouds are a simulation calculated from observed wind speeds, not how the clouds really looked on this date.')
  : real ? L('위성이 이 날짜에 찍은 실제 구름입니다. 극지방은 기상 분석으로 채웠습니다.', 'These are the real clouds seen by satellites on this date. The polar regions were filled in from a weather analysis.')
  : L('위성이 2025년 9월 17~26일에 찍은 실제 구름을 열흘마다 되풀이합니다. 이 날짜의 구름이 아닙니다.', 'These are real clouds seen by satellites on September 17–26, 2025, repeated every 10 days. They are not the clouds on this date.')
const STILL = {
  fast: L('지금은 시간이 너무 빨라 구름을 멈춘 그림으로 보여 줍니다.', 'Time is running too fast right now, so the clouds are shown as a still picture.'),
  late: L('구름 자료를 받는 중입니다.', 'Loading cloud data.'),
  retry: L('구름 자료를 읽지 못해 다시 받는 중입니다.', 'Could not read the cloud data. Trying again.'),
  failed: L('구름의 흐름을 쓸 수 없어 움직이지 않는 그림을 보여 줍니다.', 'Cloud flow is not available, so a still picture is shown.'),
}
const OCEAN = { currents: {
  fast: L('지금은 시간이 너무 빨라 해류를 감췄습니다. 2개월/초 이하로 낮추면 다시 보입니다.', 'Time is running too fast right now, so the currents are hidden. Lower the speed to 2 months/s or less to see them again.'),
  late: L('해류 자료를 받는 중입니다.', 'Loading the ocean current data.'),
  failed: L('해류 자료를 읽지 못했습니다. 새로고침해 보세요.', 'The ocean current data could not be loaded. Try reloading the page.'),
}, tides: {
  fast: L('지금은 시간이 너무 빨라 조석을 감췄습니다. 12시간/초 이하로 낮추면 다시 보입니다.', 'Time is running too fast right now, so the tides are hidden. Lower the speed to 12 hours/s or less to see them again.'),
  late: L('조석 자료를 받는 중입니다.', 'Loading the tide data.'),
  failed: L('조석 자료를 읽지 못했습니다. 새로고침해 보세요.', 'The tide data could not be loaded. Try reloading the page.'),
} }
// 달과 태양이 당기는 줄이 어긋난 때, 그 사이, 나란한 때
const SPRING = [
  L('지금은 상현이나 하현 무렵입니다. 달과 태양이 엇갈려 당겨 물이 적게 드나드는 조금입니다.', 'The Moon is near its first or last quarter. It pulls across the Sun’s direction, so the tides are small (neap tides).'),
  L('지금은 사리와 조금의 사이입니다.', 'It is now between spring and neap tides.'),
  L('지금은 보름이나 그믐 무렵입니다. 달과 태양이 나란히 당겨 물이 크게 드나드는 사리입니다.', 'The Moon is near new or full. It pulls in line with the Sun, so the tides are large (spring tides).'),
]
const SPEEDS = RAMP.at(-1)[0] // 범례의 오른쪽 끝(m/s)
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const link = (href, text) => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`
const CC = link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')
const ETAL = L('외', 'et al.'), AND = L('·', ' &amp; ') // 출처의 저자 이름에 붙인다

const CREDITS = `
<h3>${L('천체 표면, 토성 고리, 별 배경', 'Surfaces, Saturn’s rings and the starry background')}</h3>
<p lang="en">Textures by Solar System Scope (${link('https://www.solarsystemscope.com/textures/', 'https://www.solarsystemscope.com/textures/')}), licensed under CC BY 4.0 (${link('https://creativecommons.org/licenses/by/4.0/', 'https://creativecommons.org/licenses/by/4.0/')})</p>
<p>${L('크기, 방향, 좌표를 바꾸는 등 이미지를 수정했습니다. 관측되지 않은 지역은 제작자가 가상 지형으로 채운 것입니다. 잘 보이도록 지구, 달, 화성, 수성의 요철을 1.5~3배로 키우고 토성 고리를 밝게 하고 색조를 고르게 맞췄습니다.', 'The images were modified, including changes to their size, orientation and coordinates. Areas that have not been observed were filled with fictional terrain by the makers of the textures. To make details easier to see, the relief of Earth, the Moon, Mars and Mercury was exaggerated 1.5 to 3 times, and Saturn’s rings were brightened and given an even color tone.')}</p>
<ul>
<li>${L('하우메아·마케마케·에리스: 위의 Solar System Scope 텍스처', 'Haumea, Makemake and Eris: the Solar System Scope textures above')}, ${CC}. ${L('관측한 지도가 아니라 상상도이며, 밝기를 바꿨습니다.', 'These are imagined maps, not maps made from observations. The brightness was changed.')}</li>
<li>${L('세레스 지도: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA(Dawn), USGS 배포. 위도와 밝기를 바꾸고 남극의 빈 곳을 메웠습니다.', 'Ceres map: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA (Dawn), distributed by USGS. The latitudes and brightness were changed, and the gap at the south pole was filled in.')}</li>
<li>${L('명왕성·카론 지도: NASA/Johns Hopkins APL/Southwest Research Institute(New Horizons), USGS와 NASA PDS 배포(색: Stern 외, 2025', 'Pluto and Charon maps: NASA/Johns Hopkins APL/Southwest Research Institute (New Horizons), distributed by USGS and NASA PDS (color: Stern et al., 2025')}, ${link('https://doi.org/10.26007/mc7j-ef52', 'doi:10.26007/mc7j-ef52')}). ${L('색을 입히고 밝기를 맞췄습니다. 관측되지 않은 남쪽(약 30°S 아래)은 한 가지 색으로 칠했습니다.', 'Color was added and the brightness was adjusted. The unobserved area (south of about 30°S) was filled in with a single color.')}</li>
<li>${L('이오, 유로파, 가니메데, 칼리스토 지도: USGS Astrogeology. 크기와 방향을 바꾸고, 이오를 뺀 세 위성은 극지방의 빈 곳을 메웠습니다. 칼리스토는 어두워서 밝게 했습니다.', 'Io, Europa, Ganymede and Callisto maps: USGS Astrogeology. The size and orientation were changed, and gaps near the poles were filled in for all but Io. Callisto is dark, so it was brightened.')}</li>
<li>${L('달 고도', 'Moon elevation')}: ${link('https://svs.gsfc.nasa.gov/4720', 'NASA SVS CGI Moon Kit')}</li>
<li>${L('화성 고도', 'Mars elevation')}: ${link('https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/', 'NASA PDS, MGS MOLA MEGDR')}</li>
<li>${L('수성 고도', 'Mercury elevation')}: ${link('https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m', 'USGS, MESSENGER Global DEM')} (Becker ${ETAL}, 2016)</li>
</ul>
<h3>${L('지구의 구름', 'Earth’s clouds')}</h3>
<ul>
<li>${L('흐르는 구름', 'Moving clouds')}: ${link('https://registry.opendata.aws/noaa-gmgsi', 'NOAA GMGSI')}(${L('정지궤도 위성 다섯 대의 적외선 합성', 'a mosaic of infrared images from five geostationary satellites')}), ${link('https://registry.opendata.aws/noaa-gfs-bdp-pds', 'NOAA GFS')}. ${L('2025년 9월 17~26일의 3시간 간격 자료입니다. 지표보다 차가운 정도로 구름의 짙기를 정하고, 그림 사이의 움직임을 계산해 이었습니다. 극지방과 빠진 곳은 GFS 분석으로 메웠습니다. NOAA가 이 결과를 보증하지 않습니다.', 'Data every 3 hours from September 17–26, 2025. Cloud thickness was set by how much colder each spot looks than the ground, and the motion between images was calculated to join them. The polar regions and gaps were filled in from the GFS analysis. NOAA does not endorse the result.')}</li>
</ul>
<h3>${L('지구의 해류', 'Earth’s ocean currents')}</h3>
<ul>
<li>${L('표류 부이의 시간별 관측', 'Hourly drifter observations')}: NOAA Global Drifter Program v2.01.1, Elipot ${ETAL}, 2022, ${link('https://doi.org/10.25921/x46c-3620', 'doi:10.25921/x46c-3620')}, ${link('https://doi.org/10.1002/2016JC011716', `Elipot ${ETAL}, 2016`)}. ${L('닻(수심 15m의 저항체)이 달린 동안의 관측만 골라 하루 평균을 내고, 격자마다 평균과 계절 변화를 맞췄습니다.', 'Only observations made while the drogue (an underwater sail at 15 m) was attached were used. They were averaged by day and fitted to a grid as a mean and a seasonal cycle.')}</li>
</ul>
<h3>${L('지구의 조석과 조류', 'Earth’s tides and tidal currents')}</h3>
<ul>
<li>${L('수위와 유속', 'Water levels and currents')}: ${link('https://registry.opendata.aws/noaa-gestofs', 'NOAA STOFS-2D-Global')}. ${L('2025년의 64시각에서 달과 태양이 일으키는 주기만 골라내 격자로 옮겼습니다. NOAA가 이 결과를 보증하지 않습니다.', 'The cycles driven by the Moon and the Sun were extracted from 64 moments in 2025 and moved to a grid. NOAA does not endorse the result.')}</li>
</ul>
<h3>${L('목성·토성의 구름', 'Clouds of Jupiter and Saturn')}</h3>
<ul>
<li>${L('목성 풍속', 'Jupiter wind speeds')}: ${link('https://archive.stsci.edu/hlsp/wfcj', 'HST WFCJ')}, ${CC}, ${link('https://doi.org/10.17909/T94T1H', 'doi:10.17909/T94T1H')}. ${link('https://doi.org/10.1016/j.icarus.2017.06.007', `Tollefson ${ETAL}, 2017`)}. ${L('풍속표를 시뮬레이션용 속도장으로 바꿨습니다.', 'The wind speed table was converted into a velocity field for the simulation.')}</li>
<li>${L('토성 풍속', 'Saturn wind speeds')}: ${link('https://doi.org/10.17189/1518962', L('NASA PDS, 카시니', 'NASA PDS, Cassini'))}. García-Melendo ${ETAL}, 2011, Icarus 215, 62–74</li>
<li>${L('구름 바탕 그림: 위의 Solar System Scope 텍스처', 'Base images of the clouds: the Solar System Scope textures above')}, ${CC}. ${L('풍속에 따라 흐르게 하고, 눈에 띄는 구름 몇 개를 지우는 등 수정했습니다. 토성 육각형 안의 무늬는 실제 관측인지 확인하지 못했습니다.', 'They were modified, including making them flow with the wind speeds and removing a few conspicuous clouds. We could not confirm whether the pattern inside Saturn’s hexagon is a real observation.')}</li>
<li>${L('허블 전체 지도', 'Hubble global maps')}: ${link('https://archive.stsci.edu/hlsp/opal', 'OPAL')}, ${CC}. ${L('빈 곳을 메우고 색과 구름 모양을 바꾸는 등 수정했습니다.', 'They were modified, including filling gaps and changing colors and cloud shapes.')}</li>
<li>${L('대적점과 육각형 수치', 'Figures for the Great Red Spot and the hexagon')}: ${link('https://ntrs.nasa.gov/api/citations/20210021164/downloads/wong-GRSflakes_ACCEPTED.pdf', `Wong ${ETAL}, 2021`)}, ${link('https://ui.adsabs.harvard.edu/abs/2018AJ....155..151S', `Simon ${ETAL}, 2018`)}, ${link('https://arxiv.org/pdf/1609.09626', `Sayanagi ${ETAL}`)}</li>
</ul>
<p lang="en">This work used data acquired from the NASA/ESA HST Space Telescope, associated with OPAL program (PI: Simon, GO13937), and archived by the Space Telescope Science Institute, which is operated by the Association of Universities for Research in Astronomy, Inc., under NASA contract NAS 5-26555. All maps are available at ${link('http://dx.doi.org/10.17909/T9G593', 'http://dx.doi.org/10.17909/T9G593')}.</p>
<h3>${L('태양', 'The Sun')}</h3>
<p lang="en">Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.</p>
<ul>
<li>${L('극자외선 지도', 'Extreme ultraviolet maps')}: ${link('https://stereo-ssc.nascom.nasa.gov/data/ins_data/secchi/carrmaps/aia/cm/fits/', 'SDO/AIA')}, ${L('카링턴 회전 2295. 빈 곳을 메우고 색을 입혔습니다.', 'Carrington rotation 2295. Gaps were filled in and color was added.')}</li>
<li>${L('자기장 지도', 'Magnetic field map')}: ${link('http://jsoc.stanford.edu/HMI/LOS_Synoptic_charts.html', 'SDO/HMI, JSOC')}</li>
<li>${L('플레어 기록', 'Flare records')}: ${link('https://www.ncei.noaa.gov/products/goes-r-extreme-ultraviolet-xray-irradiance', L('NOAA NCEI, GOES 통합 플레어 보고서', 'NOAA NCEI, GOES combined flare reports'))}</li>
<li>${L('자전과 플레어 수치', 'Figures for rotation and flares')}: Komm ${ETAL}, 1993 (${link('https://arxiv.org/pdf/1501.01285', `Sudar ${ETAL}, 2015`)}), ${link('https://link.springer.com/article/10.1007/s41116-018-0013-5', `Rincon${AND}Rieutord, 2018`)}, ${link('https://link.springer.com/article/10.1007/s41116-016-0004-3', 'Benz, 2017')}</li>
</ul>
<h3>${L('탐사선', 'Spacecraft')}</h3>
<ul>
<li>${L('궤적', 'Trajectories')}: ${link('https://ssd.jpl.nasa.gov/horizons/', 'NASA/JPL Horizons')}. ${L('시각을 골라 저장하고 그 사이는 이어 계산합니다. 파이어니어 10·11호와 뉴허라이즌스의 2050년 뒤는 태양의 중력만으로 계산해 이었습니다.', 'Positions are stored for selected times and interpolated in between. After 2050, the paths of Pioneer 10, Pioneer 11 and New Horizons are continued using the Sun’s gravity alone.')}</li>
<li>${L('모형', 'Models')}: ${link('https://github.com/nasa/NASA-3D-Resources', 'NASA 3D Resources')}, ${L('뉴허라이즌스는', 'New Horizons from')} ${link('https://science.nasa.gov/resource/new-horizons-3d-model/', 'NASA VTAD')}. ${L('부품을 합치고 축, 크기, 재질을 고쳤습니다. NASA는 이 앱을 보증하지 않습니다.', 'Parts were merged, and axes, sizes and materials were adjusted. NASA does not endorse this app.')}</li>
<li>${L('발사 질량과 치수', 'Launch masses and dimensions')}: ${link('https://nssdc.gsfc.nasa.gov/nmc/', 'NASA NSSDC')}${L('와 임무별 NASA 자료. 화면 속 크기의 배수는 모형에서 어림한 값입니다.', ' and NASA material for each mission. The size multiples shown on screen are estimated from the models.')}</li>
</ul>
<h3>${L('위치, 자전, 물리량', 'Positions, rotation and physical data')}</h3>
<ul>
<li>${L('위치 검증, 세레스·하우메아·마케마케·에리스와 핼리 혜성의 위치', 'Position checks, and the positions of Ceres, Haumea, Makemake, Eris and Halley’s Comet')}: ${link('https://ssd-api.jpl.nasa.gov/doc/horizons.html', 'NASA/JPL Horizons')}</li>
<li>${L('자전과 반지름', 'Rotation and radii')}: ${link('https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc', 'NASA/JPL NAIF pck00011')}, ${link('https://doi.org/10.1007/s10569-017-9805-5', `Archinal ${ETAL}, 2018`)}</li>
<li>${L('천체와 탐사선 소개', 'Introductions to the bodies and spacecraft')}: ${link('https://science.nasa.gov/solar-system/', 'NASA Science')}</li>
<li>${L('행성과 왜소행성 물리량', 'Physical data for planets and dwarf planets')}: ${link('https://ssd.jpl.nasa.gov/planets/phys_par.html', 'NASA/JPL SSD')}</li>
<li>${L('핼리 혜성의 크기와 자전', 'Size and rotation of Halley’s Comet')}: ${link('https://science.nasa.gov/solar-system/comets/1p-halley/', 'NASA')}, ${link('https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=1P&phys-par=1', 'NASA/JPL SBDB')}</li>
<li>${L('하우메아', 'Haumea')}: ${link('https://arxiv.org/abs/2006.03113', `Ortiz ${ETAL}, 2017`)}, ${L('질량은', 'mass from')} ${link('https://arxiv.org/abs/2403.12782', `Proudfoot ${ETAL}, 2024`)}, ${L('자전 주기는', 'rotation period from')} Lellouch ${ETAL}, 2010. ${L('마케마케', 'Makemake')}: ${link('https://arxiv.org/abs/1304.1041', 'Brown, 2013')}, ${link('https://arxiv.org/abs/1904.03679', `Hromakina ${ETAL}, 2019`)}. ${L('에리스', 'Eris')}: ${link('https://arxiv.org/abs/2009.13733', `Holler ${ETAL}, 2021`)}, ${L('반지름은', 'radius from')} Sicardy ${ETAL}, 2011</li>
<li>${L('', 'Figures for ')}${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html', L('태양', 'the Sun'))}, ${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html', L('달', 'the Moon'))}, ${L('', 'and ')}${link('https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html', L('토성 고리', 'Saturn’s rings'))}${L(' 수치', '')}: NASA NSSDC</li>
</ul>
<h3>${L('옛 시대(1900년보다 앞)', 'Deep past (before 1900)')}</h3>
<p>${L('논문의 가설과 계산에서 고른 값을 이어 만든 재구성이며, 이 앱이 계산한 시뮬레이션이 아닙니다. 달을 만든 충돌의 처음 몇 시간만 이 프로젝트가 입자로 계산했습니다. 논문이 서로 다를 때는 하나를 골랐습니다.', 'This is a reconstruction that joins values chosen from hypotheses and calculations in research papers. It is not a simulation computed by this app, except for the first few hours of the Moon-forming impact, which this project calculated with particles. Where papers disagree, one was chosen.')}</p>
<ul>
<li>${L('거대 행성의 이동', 'Migration of the giant planets')}: ${link('https://arxiv.org/abs/1807.06647', 'Nesvorný, 2018')}${L('의 그림 3에서 눈금으로 읽은 값', ' (values read off the axes of Figure 3)')}, ${link('https://arxiv.org/abs/1208.2957', `Nesvorný${AND}Morbidelli, 2012`)}. ${L('지금 궤도까지의 끝부분은 이은 것입니다. 부푼 목성', 'The final stretch was added to connect these values to today’s orbits. Puffed-up Jupiter')}: ${link('https://arxiv.org/abs/2505.12652', `Batygin${AND}Adams, 2025`)}</li>
<li>${L('수성에서 화성까지', 'Mercury through Mars')}: ${link('https://arxiv.org/abs/0908.0743', 'Hansen, 2009')}, ${link('https://arxiv.org/abs/2404.17259', `Woo ${ETAL}, 2024`)}, ${link('https://arxiv.org/abs/2102.06173', `Lammer ${ETAL}, 2021`)}</li>
<li>${L('달을 만든 충돌', 'The Moon-forming impact')}: ${link('https://arxiv.org/abs/1506.04853', `Nakajima${AND}Stevenson, 2015`)}, ${link('https://arxiv.org/abs/1210.0932', `Salmon${AND}Canup, 2012`)}, ${L('원반을 거치지 않는다는 계산은', 'with a calculation without a disk from')} ${link('https://arxiv.org/abs/2210.01814', `Kegerreis ${ETAL}, 2022`)}</li>
<li>${L('달의 거리', 'Distance of the Moon')}: ${link('https://arxiv.org/abs/2207.00438', `Farhat ${ETAL}, 2022`)}. ${L('충돌 뒤의 지구', 'Earth after the impact')}: ${link('https://doi.org/10.1007/s11214-007-9225-z', `Zahnle ${ETAL}, 2007`)}</li>
<li>${L('목성의 위성', 'Jupiter’s moons')}: ${link('https://arxiv.org/abs/0812.4995', `Canup${AND}Ward, 2009`)}, ${link('https://arxiv.org/abs/2005.08330', `Batygin${AND}Morbidelli, 2020`)}. ${L('표면의 나이', 'Surface ages')}: ${link('https://doi.org/10.3847/PSJ/ad29f4', `Bottke ${ETAL}, 2024`)}, ${link('https://arxiv.org/abs/2307.15670', `Nesvorný ${ETAL}, 2023`)}</li>
<li>${L('왜소행성', 'Dwarf planets')}: ${link('https://arxiv.org/abs/2011.14030', `McKinnon ${ETAL}, 2020`)}, ${link('https://arxiv.org/abs/1504.06021', 'Nesvorný, 2015')}, ${L('세레스는', 'Ceres from')} ${link('https://arxiv.org/abs/1707.01234', `Raymond${AND}Izidoro, 2017`)}. ${L('카론', 'Charon')}: ${link('https://arxiv.org/abs/2107.08126', `Canup ${ETAL}, 2021`)}, ${link('https://arxiv.org/abs/1402.0625', `Cheng ${ETAL}, 2014`)}</li>
<li>${L('토성 고리의 나이', 'Age of Saturn’s rings')}: ${link('https://doi.org/10.1126/sciadv.adf8537', `Kempf ${ETAL}, 2023`)}, ${link('https://dspace.mit.edu/handle/1721.1/148216', `Wisdom ${ETAL}, 2022`)}, ${L('반론은', 'with a counterargument from')} ${link('https://doi.org/10.1038/s41561-024-01598-9', `Hyodo ${ETAL}, 2024`)}</li>
<li>${L('지구와 화성의 옛 표면', 'Ancient surfaces of Earth and Mars')}: ${link('https://doi.org/10.1126/sciadv.1600983', `Hoffman ${ETAL}, 2017`)}, ${link('https://doi.org/10.1073/pnas.2105746118', `Chowdhury ${ETAL}, 2021`)}, ${link('https://doi.org/10.1038/s41586-018-0131-1', `Bindeman ${ETAL}, 2018`)}, ${link('https://zenodo.org/records/1258929', `Carr${AND}Head, 2010`)}</li>
<li>${L('젊은 태양', 'The young Sun')}: ${link('https://arxiv.org/abs/1503.04107', `Baraffe ${ETAL}, 2015`)}, ${link('https://arxiv.org/abs/0712.1763', 'Güdel, 2007')}. ${L('궤도를 되짚을 수 있는 한계', 'Limit on how far back orbits can be traced')}: ${link('https://arxiv.org/abs/1103.1084', `Laskar ${ETAL}, 2011`)}</li>
</ul>
<h3>${L('먼 미래(2100년보다 뒤)', 'Far future (after 2100)')}</h3>
<p>${L('논문의 값과 고른 값을 이어 만든 것이며, 이 앱이 계산한 시뮬레이션이 아닙니다. 아래 논문은 원문이 아니라 검색 결과의 요약으로만 확인했습니다. 계산이 서로 다를 때는 하나를 골랐습니다.', 'This joins values from research papers with values we chose. It is not a simulation computed by this app. The papers below were checked only through summaries in search results, not in the original text. Where calculations disagree, one was chosen.')}</p>
<ul>
<li>${L('태양의 크기, 온도, 질량과 지구가 삼켜지는 때', 'Size, temperature and mass of the Sun, and when Earth is engulfed')}: ${link('https://arxiv.org/abs/0801.4031', `Schröder${AND}Smith, 2008`)}. ${L('지구가 살아남는다는 계산', 'Calculation in which Earth survives')}: ${link('https://www.aanda.org/10.1051/0004-6361/202660576', `Esseldeurs ${ETAL}, 2026`)}. ${L('삼켜질 수 있다는 계산', 'Calculation in which Earth may be engulfed')}: ${link('https://arxiv.org/abs/2304.07808', `Lanza ${ETAL}, 2023`)}</li>
<li>${L('지구의 바다와 공기', 'Earth’s oceans and air')}: ${link('https://doi.org/10.1038/nature12827', `Leconte ${ETAL}, 2013`)}, ${link('https://astrobiology.nasa.gov/news/under-the-bright-lights-of-an-aging-sun/', `Wolf${AND}Toon${L('', ' ')}(NASA)`)}, ${link('https://arxiv.org/abs/2103.02694', `Ozaki${AND}Reinhard, 2021`)}, ${link('https://arxiv.org/abs/2409.10714', `Graham ${ETAL}, 2024`)}</li>
<li>${L('토성의 고리', 'Saturn’s rings')}: ${link('https://science.nasa.gov/missions/cassini/nasa-research-reveals-saturn-is-losing-its-rings-at-worst-case-scenario-rate/', `O'Donoghue ${ETAL}, 2019${L('', ' ')}(NASA)`)}. ${L('수성의 궤도', 'Mercury’s orbit')}: ${link('https://doi.org/10.1038/nature08096', `Laskar${AND}Gastineau, 2009`)}. ${L('안드로메다은하', 'Andromeda Galaxy')}: ${link('https://arxiv.org/abs/2408.00064', `Sawala ${ETAL}, 2025`)}</li>
<li>${L('적색거성 때의 목성과 위성', 'Jupiter and its moons during the red giant phase')}: ${link('https://arxiv.org/abs/1605.04924', `Ramirez${AND}Kaltenegger, 2016`)}, ${link('https://arxiv.org/abs/2505.15495', `Mullens ${ETAL}, 2025`)}. ${L('행성상성운', 'Planetary nebula')}: ${link('https://arxiv.org/abs/1805.02643', `Gesicki ${ETAL}, 2018`)}</li>
<li>${L('행성이 흩어지는 과정', 'How the planets scatter')}: ${link('https://arxiv.org/abs/2009.07296', `Zink ${ETAL}, 2020`)}. ${L('별이 모두 꺼진 뒤', 'After all the stars go out')}: ${link('https://arxiv.org/abs/astro-ph/9701131', `Adams${AND}Laughlin, 1997`)}, ${link('https://en.wikipedia.org/wiki/Black_dwarf', L('흑색왜성(위키백과)', 'Black dwarf (Wikipedia)'))}</li>
</ul>
<h3>${L('소프트웨어', 'Software')}</h3>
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
  ['모형', L('한반도를 지나는 개기일식', 'Total solar eclipse over the Korean Peninsula'), L('달의 본그림자가 평양과 원산 쪽을 지납니다. 재생하면 태평양으로 건너갑니다.', 'The Moon’s umbra passes over the Pyongyang and Wonsan area. Press play and it crosses to the Pacific.'), L('2035년 9월 2일', 'September 2, 2035'), '?focus=earth&t=2035-09-02T00:46Z&size=1&rate=600&play=0&cam=120,15,3'],
  ['모형', L('지구 그림자에 잠긴 달', 'The Moon deep in Earth’s shadow'), L('한국에서도 보인 개기월식입니다. 붉은색은 잘 보이게 고른 색입니다.', 'A total lunar eclipse that was also visible from Korea. The red was chosen to be easy to see.'), L('2025년 9월 8일', 'September 7–8, 2025'), '?focus=moon&t=2025-09-07T18:11:41Z&size=1&rate=600&play=0&cam=165,1,5'],
  ['측정', L('쿠로시오와 태평양의 해류', 'The Kuroshio and the currents of the Pacific'), L('표류 부이로 잰 평균 해류입니다. 계절에 따라 바뀝니다.', 'Average currents measured by drifting buoys. They change with the seasons.'), '', '?focus=earth&view=surface&currents=1&rate=864000&cam=150,22,3.2'],
  ['모형', L('황해의 밀물과 썰물', 'High and low tide in the Yellow Sea'), L('물이 높아진 곳이 바다를 돌고, 인천 앞바다는 몇 시간 만에 몇 m씩 오르내립니다.', 'The high water circles around the sea, and off Incheon the level rises and falls by several meters within hours.'), '', '?focus=earth&view=surface&tides=1&rate=3600&cam=124,35,1.45'],
  ['측정', L('태풍 라가사와 허리케인 가브리엘', 'Typhoon Ragasa and Hurricane Gabrielle'), L('위성이 찍은 실제 구름입니다. 필리핀으로 다가가는 큰 태풍이 보이고, 지구가 반 바퀴 돌면 대서양의 허리케인이 나옵니다.', 'Real clouds seen by satellites. A huge typhoon closes in on the Philippines, and half a turn later a hurricane comes into view in the Atlantic.'), L('2025년 9월 21일', 'September 21, 2025'), '?focus=earth&t=2025-09-21T00:00Z&view=surface&rate=10800&cam=128,18,2.4'],
  ['모형', L('목성에 함께 지는 세 위성의 그림자', 'Three moon shadows on Jupiter at once'), L('이오, 유로파, 칼리스토의 그림자입니다.', 'The shadows of Io, Europa and Callisto.'), L('2015년 1월 24일', 'January 24, 2015'), '?focus=jupiter&t=2015-01-24T06:00Z&size=1&rate=600&play=0&cam=315,2,4.2'],
  ['모형', L('목성의 대적점을 도는 구름', 'Clouds circling Jupiter’s Great Red Spot'), L('관측한 풍속으로 계산한 흐름입니다.', 'The flow is calculated from observed wind speeds.'), '', '?focus=jupiter&t=2026-01-01T00:00Z&view=surface&rate=21600&cam=35,-18,2.4'],
  ['모형', L('토성 북극의 육각형 구름', 'The cloud hexagon at Saturn’s north pole'), L('관측한 풍속으로 계산한 흐름입니다.', 'The flow is calculated from observed wind speeds.'), '', '?focus=saturn&view=surface&rate=21600&cam=0,80,2.6'],
  ['모형', L('1986년에 태양을 스쳐 간 핼리 혜성', 'Halley’s Comet rounding the Sun in 1986'), L('푸른 꼬리는 태양의 반대쪽으로 곧게 뻗고, 먼지 꼬리는 휩니다.', 'The blue tail points straight away from the Sun, and the dust tail curves.'), L('1986년 2월 9일', 'February 9, 1986'), '?focus=halley&t=1986-02-09T11:00Z&rate=86400&cam=196,49,14400'],
  ['모형', L('다음에 돌아올 핼리 혜성', 'The next return of Halley’s Comet'), L('태양에 가장 가까운 때입니다. 약 76년마다 돌아옵니다.', 'When it is closest to the Sun. It returns about every 76 years.'), L('2061년 7월', 'July 2061'), '?focus=halley&t=2061-07-28T17:15Z&rate=86400&cam=196,49,14400'],
  ['측정', L('X8.9급 태양 플레어', 'X8.9 solar flare'), L('시각과 세기와 위치는 GOES 기록이고, 모양은 만든 것입니다.', 'The time, strength and position are from GOES records. The shape is made up.'), L('2024년 10월 3일', 'October 3, 2024'), '?focus=sun&t=2024-10-03T12:13Z&band=171&rate=60&cam=49,-20,3.4'],
  ['측정', L('실제 크기와 거리로 본 지구와 달', 'Earth and the Moon at true size and distance'), L('둘은 지구 지름의 서른 배쯤 떨어져 있습니다.', 'They are about thirty Earth diameters apart.'), '', '?focus=earth&t=2025-03-10T00:00Z&size=1&dist=1&rate=43200&cam=320,35,170'],
  ['측정', L('마주 보고 도는 명왕성과 카론', 'Pluto and Charon, always face to face'), L('둘 다 6.4일에 한 바퀴씩 돌아 늘 같은 면을 마주 봅니다.', 'Both turn once every 6.4 days, so each always shows the other the same side.'), '', '?focus=pluto&size=1&dist=1&rate=43200&cam=130,15,50'],
]
const VORTEX = L('실시간 시뮬레이션: 소용돌이 만들기', 'Live simulation: make a vortex')
const LIVE = { sun: L('실시간 시뮬레이션: 흑점 만들기', 'Live simulation: make sunspots'), earth: L('실시간 시뮬레이션: 태풍 만들기', 'Live simulation: make a typhoon'), jupiter: VORTEX, saturn: VORTEX } // <천체>.html 이 있는 천체와 정보 창의 단추
// 따로 여는 시뮬레이션. 고른 천체나 시대의 정보 창에서도 연다
const SIMULATIONS = [
  ['모형', L('태양계의 탄생', 'Birth of the Solar System'), L('구름이 무너져 행성이 자라기까지를 중력 계산으로 봅니다.', 'From a collapsing cloud to grown planets, with computed gravity.'), '', 'birth.html'],
  ['모형', L('실시간 태양', 'Live Sun'), L('흑점 무리를 만들고, 자기장이 극으로 흘러가 뒤집히는 것을 봅니다. 태양을 고르면 정보 창에도 있습니다.', 'Make sunspot groups and watch the magnetic field drift to the poles and flip. Also in the info panel when you choose the Sun.'), '', 'sun.html'],
  ['모형', L('실시간 지구', 'Live Earth'), L('태풍을 만들어 어디로 가는지 보고, 바람을 바꿔 해류와 엘니뇨를 봅니다. 지구를 고르면 정보 창에도 있습니다.', 'Make a typhoon and see where it goes, or change the winds and watch the currents and El Niño respond. Also in the info panel when you choose Earth.'), '', 'earth.html'],
  ['모형', L('실시간 목성', 'Live Jupiter'), L('구름을 눌러 소용돌이를 만듭니다. 목성을 고르면 정보 창에도 있습니다.', 'Click the clouds to make a vortex. Also in the info panel when you choose Jupiter.'), '', 'jupiter.html'],
  ['모형', L('실시간 토성', 'Live Saturn'), L('북극의 육각형 둘레로 소용돌이가 휘어 돕니다. 토성을 고르면 정보 창에도 있습니다.', 'Vortices bend around the north polar hexagon. Also in the info panel when you choose Saturn.'), '', 'saturn.html'],
]
const sightItems = list => list.map(([kind, name, what, when, url]) => `<li><a href="${url}"><span>${badge(kind)}${name}<br><small>${what}</small></span><small>${when}</small></a></li>`).join('')
const MISSIONS = PROBES.flatMap(b => b.events.map((e, k) => ({ id: b.id, k, name: `${b.name}${L('', ':')} ${e.name}`, ms: k ? e.ms : b.launchMs }))).sort((a, b) => a.ms - b.ms)
const timesText = k => { const n = num(k, k < 10 ? 1 : 0); return k < 1.05 ? '' : L(`실제의 ${n}배`, `${n}× actual size`) }
const HTML = `
<div class="cols">
  <div class="side"><details class="panel list"><summary><h2>${L('천체', 'Bodies')}</h2></summary>
    <nav class="body" aria-label="${L('천체 고르기', 'Choose a body')}"><button type="button" data-el="overview">${L('태양계 전체 보기', 'Whole Solar System')}</button>
      ${bodyList(BODIES.filter(b => !b.kind && (!b.parent || b.parent === 'sun')))}
      <h3>${L('왜소행성', 'Dwarf planets')}</h3>${bodyList(BODIES.filter(b => b.kind === 'dwarf'))}<h3>${L('혜성', 'Comets')}</h3>${bodyList(COMETS)}<h3>${L('탐사선', 'Spacecraft')}</h3>${bodyList(PROBES)}<h3>${L('가설 속 천체', 'Hypothetical bodies')}</h3>${bodyList(GONE)}</nav></details>
    <details class="panel view"><summary><h2>${L('보기 설정', 'Settings')}</h2></summary><div class="body">
      <fieldset><legend>${L('시점', 'Camera')}</legend><div class="seg">${[['free', L('기본', 'Default')], ['surface', L('표면', 'Surface')], ['roam', L('자유 비행', 'Free flight')]].map(([v, name]) => `<label><input type="radio" name="view" value="${v}" data-el="${v}" aria-describedby="${v}-hint">${name}</label>`).join('')}</div></fieldset>
      <div class="modes">
        <p class="hint" id="free-hint" data-el="freeHint">${L('고른 천체를 따라가며 태양 빛에 따른 낮과 밤을 보여 줍니다.', 'Follows the chosen body, with day and night as lit by the Sun.')}</p>
        <p class="hint" id="surface-hint" data-el="surfaceHint">${L('카메라가 천체와 함께 돌고, 밤인 쪽도 밝게 비춥니다.', 'The camera turns with the body, and the night side is lit up too.')}<span data-el="flowHint"> ${L('구름의 흐름은 6시간/초 이상일 때 잘 보입니다.', 'Cloud flow is easiest to see at 6 hours/s or more.')}</span></p>
        <p class="hint" id="roam-hint" data-el="roamHint">${L('W·A·S·D 이동, E·Q 오르내리기, 끌어서 둘러보기, 휠로 빠르기(<span data-el="roamText"></span>). 천체를 누르면 끝납니다.', 'W·A·S·D to move, E·Q for up and down, drag to look, wheel for speed (<span data-el="roamText"></span>). Click a body to end.')}</p>
      </div>
      <h3>${L('크기와 거리', 'Size and distance')}</h3>
      <div class="pair"><button type="button" data-preset="1,1">${L('실제 비율', 'True scale')}</button><button type="button" data-preset="600,0.5">${L('보기 좋게', 'Easy to see')}</button></div>
      <label class="slider"><span>${L('천체 크기', 'Body size')} <b data-el="sizeText"></b></span><input type="range" min="0" max="100" data-el="size"></label>
      <label class="slider"><span>${L('행성 사이 거리', 'Spacing')} <b data-el="distText"></b></span><input type="range" min="0" max="65" data-el="dist"></label>
      <p class="hint" data-el="moonHint">${L('위성은 천체 크기에 맞춰 실제보다 더 떨어뜨려 그립니다.', 'Moons are drawn farther away than they really are, to match the body size.')}</p>
      <div class="checks"><label><input type="checkbox" data-el="orbits">${L('궤도선', 'Orbit lines')}</label><label><input type="checkbox" data-el="labels">${L('이름표', 'Labels')}</label></div>
      <button type="button" data-el="share">${L('이 장면의 주소 복사', 'Copy link to this scene')}</button>
    </div></details>
  </div>
  <div class="side">
    <details class="panel info"><summary><h2><span data-el="name"></span> ${L('정보', 'info')}</h2></summary><div class="body">
      <div data-el="old"><a class="go" data-el="birth" href="birth.html">${L('중력 계산으로 보는 태양계의 탄생', 'Birth of the Solar System, simulated')}</a><dl data-el="then"></dl><div data-el="claims"></div></div>
      <div data-el="present"><a class="go" data-el="live"></a>
      <p class="claim" data-el="about"></p>
      <dl data-el="facts"></dl>
      <dl>
        <div data-el="sunRow"><dt>${L('태양까지', 'To Sun')}</dt><dd data-el="sunDist"></dd></div>
        <div data-el="earthRow"><dt>${L('지구까지', 'To Earth')}</dt><dd data-el="earthDist"></dd></div>
        <div data-el="speedRow"><dt data-el="speedName"></dt><dd data-el="speed"></dd></div>
        <div data-el="timesRow"><dt>${L('화면 속 크기', 'Size on screen')}</dt><dd data-el="times"></dd></div>
      </dl>
      <dl data-el="near"></dl>
      <div data-el="events"><h3>${L('주요 사건', 'Key events')}</h3><ul class="events" data-el="eventList"></ul>
        <p class="hint" data-el="launchHint">${L(`날짜는 현지 시각(${ZONE}) 기준입니다. ‘발사’는 발사 15분~1시간 뒤, 궤적 자료가 시작하는 때로 갑니다.`, `Dates are in local time (${ZONE}). “Launch” goes to the start of the trajectory data, 15 minutes to 1 hour after launch.`)}</p></div>
      <div data-el="eclipses"><h3>${L('일식과 월식', 'Solar and lunar eclipses')}</h3>
        <div class="pair"><button type="button" data-eclipse="solar" data-dir="-1">${L('← 이전 일식', '← Prev. solar')}</button><button type="button" data-eclipse="solar" data-dir="1">${L('다음 일식 →', 'Next solar →')}</button></div>
        <div class="pair"><button type="button" data-eclipse="lunar" data-dir="-1">${L('← 이전 월식', '← Prev. lunar')}</button><button type="button" data-eclipse="lunar" data-dir="1">${L('다음 월식 →', 'Next lunar →')}</button></div>
        <p class="hint">${L('달이 지구의 반그림자만 지나는 월식은 거의 티가 나지 않아 건너뜁니다.', 'Lunar eclipses in which the Moon crosses only Earth’s penumbra are barely noticeable, so they are skipped.')}</p></div>
      <div data-el="ocean"><h3>${L('바다', 'Ocean')}</h3>
        <div class="checks"><label><input type="checkbox" data-el="currents">${L('해류 보기', 'Show ocean currents')}</label><label><input type="checkbox" data-el="tides">${L('조석·조류 보기', 'Show tides')}</label></div>
        <p class="note" data-el="oceanStill"></p>
        <div data-el="tidesOn">
        <div class="ramp levels"><i style="background:linear-gradient(to right, ${LEVELS.map(([v, c]) => `${c} ${Math.round(100 * levelAt(v))}%`).join(', ')})"></i>${LEVELS.map(([v]) => `<span style="left:${100 * levelAt(v)}%">${v > 0 ? '+' : ''}${`${v}`.replace('-', '−')}</span>`).join('')}</div>
        <p class="note" data-el="spring"></p>
        <p class="hint">${L('빛깔은 평균 해수면에서 잰 물의 높이(m)이고, 화살은 물이 밀려가는 쪽과 빠르기입니다. 가까이 가면 화살이 촘촘해집니다. NOAA의 조석 모형에서 뽑은 달과 태양의 몫만 담았고, 바람과 기압으로 생기는 해일은 없습니다. 좁은 만과 해협은 실제보다 약하게 나옵니다. 항해에 쓰지 마세요.', 'The colors show the water level in meters above or below mean sea level, and the arrows show which way the water is moving and how fast. Move closer for more arrows. This is only the part driven by the Moon and the Sun, taken from a NOAA tide model. Storm surges from wind and pressure are not included, and narrow bays and straits appear weaker than they really are. Do not use it for navigation.')}</p></div>
        <div data-el="currentsOn">
        <div class="ramp"><i style="background:linear-gradient(to right, ${RAMP.map(([v, c]) => `${c} ${Math.round(100 * v / SPEEDS)}%`).join(', ')})"></i><span>0</span><span>${L('빠르기', 'Speed')} (m/s)</span><span>${SPEEDS}+</span></div>
        <p class="hint">${L('표류 부이로 잰 1987~2022년의 평균과 계절 변화입니다. 이 날짜의 실제 해류가 아니며, 그때그때 생기는 소용돌이는 나오지 않습니다. 선이 없는 바다는 관측이 모자란 곳입니다. 수심 15m 안팎의 흐름이고, 10일/초쯤에서 잘 보입니다.', 'The average and seasonal change measured by drifting buoys from 1987 to 2022. These are not the actual currents on this date, and passing eddies do not appear. Seas without lines have too few observations. The flow is at a depth of about 15 m and is easiest to see at around 10 days/s.')}</p></div></div>
      <div data-el="notes"></div>
      <div data-el="gas"><p class="note" data-el="flowNote"></p>
        <p class="note" data-el="frozen"></p></div>
      <div data-el="sun">
        <p class="note">${L('극자외선 표면은 2025년 3월 관측 지도이고, 고리는 그때의 자기장 지도로 계산했습니다. 날짜가 달라도 같습니다. 가시광 무늬, 가까이서 보이는 잔무늬, 플레어의 모양은 만들어 낸 것입니다.', 'The extreme ultraviolet surface is a map from observations made in March 2025, and the coronal loops were calculated from a magnetic field map of that time. They are the same on every date. The visible-light pattern, the fine detail seen up close and the shapes of flares are made up.')}</p>
        <fieldset><legend>${L('관측 파장', 'Observed wavelength')}</legend><div class="seg">${[...BANDS].map(([v, [name]]) => `<label><input type="radio" name="band" value="${v}">${name}</label>`).join('')}</div></fieldset>
        <p class="hint" data-el="bandHint"></p>
        <h3>${L('플레어', 'Flares')}</h3>
        <div class="pair"><button type="button" data-flare="-1" data-min="${X}">${L('← 이전 X급', '← Prev. X-class')}</button><button type="button" data-flare="1" data-min="${X}">${L('다음 X급 →', 'Next X-class →')}</button></div>
        <div class="pair minor"><button type="button" data-flare="-1" data-min="${M}">${L('← 이전 M급 이상', '← Prev. M or up')}</button><button type="button" data-flare="1" data-min="${M}">${L('다음 M급 이상 →', 'Next M or up →')}</button></div>
        <div class="wings" data-el="wings" hidden><canvas role="img" aria-label="${L('플레어가 난 위도를 1995년부터 2026년까지 그린 그림. 11년쯤마다 위도 20도 남짓에서 시작해 적도 쪽으로 내려온다.', 'Chart of the latitudes where flares occurred from 1995 to 2026. About every 11 years they start a little above 20 degrees latitude and move down toward the equator.')}"></canvas><i data-el="wingsNow"></i></div>
        <p class="hint" data-el="wingsText"></p>
        <h4>${L('지금 보이는 플레어', 'Flares visible now')} <span data-el="flareCount"></span></h4>
        <ul class="flares" data-el="flares"></ul>
        <p class="hint">${L('등급은 NOAA가 위성끼리 맞춘 새 값이라 당시 발표와 다를 수 있습니다.', 'Classes are newer values that NOAA made consistent across satellites, so they may differ from those announced at the time.')}</p>
      </div>
      </div>
    </div></details>
  </div>
</div>
<section class="panel dock" aria-label="${L('시간 조절', 'Time controls')}">
<div class="eras">
  <select data-el="era" aria-label="${L('시대 고르기', 'Choose an era')}"><optgroup label="${L('옛 시대', 'Deep past')}">${options('past')}</optgroup><option value="now">${L('지금의 태양계', 'Present day')}</option><optgroup label="${L('먼 미래', 'Far future')}">${options('ahead')}</optgroup></select>
  <div class="track">${barTicks}<input type="range" min="0" max="${2 * NOW_AT}" step="10" data-el="ages" aria-label="${L('태양계의 처음부터 끝까지', 'The Solar System from beginning to end')}"></div>
  <button type="button" data-el="jump">${L('볼거리와 사건', 'Highlights')}</button>
  <span class="sure" data-el="sure"></span>
  ${appTools}
</div>
<div class="bar">
  <div class="when"><input type="datetime-local" step="1" data-el="date" aria-label="${L('날짜와 시각(현지 시각)', 'Date and time (local time)')}"><p class="age" data-el="age"></p><button type="button" data-el="now">${L('지금', 'Now')}</button>
    <small><span data-el="local"></span><span data-el="utc"></span></small></div>
  <div class="play"><button type="button" data-el="reverse">${L('거꾸로', 'Reverse')}</button><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <label class="slider" data-el="rateBox"><span>${L('시간 속도', 'Speed')} <b data-el="rateText"></b></span><input type="range" min="0" max="${RATES.length - 1}" data-el="rate"></label>
  <label class="slider" data-el="paceBox"><span>${L('시간 속도', 'Speed')} <b data-el="paceText"></b></span><input type="range" min="-2" max="2" data-el="pace" aria-label="${L('시간 속도', 'Speed')}"></label>
  <button type="button" class="plain" data-el="credits">${L('자료 출처', 'Credits')}</button>
</div>
</section>
<p class="notice" role="status" data-el="notice"></p>
<dialog aria-labelledby="credits-title" closedby="any"><form method="dialog"><h2 id="credits-title">${L('자료 출처', 'Credits')}</h2><button>${L('닫기', 'Close')}</button></form>${CREDITS}</dialog>
<dialog class="jump" aria-labelledby="jump-title" closedby="any"><form method="dialog"><h2 id="jump-title">${L('볼거리와 주요 사건', 'Highlights and key events')}</h2><button>${L('닫기', 'Close')}</button></form>
  <h3>${L('시뮬레이션', 'Simulations')}</h3>
  <ul class="events">${sightItems(SIMULATIONS)}</ul>
  <h3>${L('볼거리', 'Highlights')}</h3>
  <ul class="events">${sightItems(SIGHTS)}</ul>
  <h3>${L('옛 시대', 'Deep past')}</h3>
  <ul class="events">${eventItems('past', 'past')}</ul>
  <h3>${L('먼 미래', 'Far future')}</h3>
  <ul class="events">${eventItems('ahead', 'ahead')}</ul>
  <h3>${L('탐사선', 'Spacecraft')}</h3>
  <ul class="events">${MISSIONS.map(({ id, k, name, ms }) => `<li><button type="button" data-mission="${id}" data-k="${k}" disabled><span>${name}</span><small>${day.format(ms)}</small></button></li>`).join('')}</ul>
  <p class="hint">${L(`탐사선의 날짜는 현지 시각(${ZONE}) 기준입니다. 일식과 월식은 지구나 달, 다른 플레어는 태양을 고르면 정보 창에서 찾아갈 수 있습니다.`, `Spacecraft dates are in local time (${ZONE}). To find solar and lunar eclipses, choose Earth or the Moon and use the info panel. For other flares, choose the Sun.`)}</p></dialog>`

export function createUI({ root, state, actions }) {
  const ui = document.createElement('div')
  ui.className = 'ui'
  ui.innerHTML = HTML
  root.append(ui)
  const el = Object.fromEntries([...ui.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e]))
  const all = sel => [...ui.querySelectorAll(sel)]
  const [credits, jump] = all('dialog'), panels = all('details'), probeButtons = all('[data-body]').filter(b => BODY[b.dataset.body].kind === 'probe')
  const clock = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, hourMinute = new Intl.DateTimeFormat(LANG, clock)
  const dayTime = new Intl.DateTimeFormat(LANG, { month: L('long', 'short'), day: 'numeric', ...clock })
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
  // 이름표와 천체가 패널을 비켜 가게 자리를 알린다
  const menu = createMenu(ui, () => cover())
  const cover = () => {
    state.covered = all(menu.hidden ? '.hide' : narrow.matches ? '.dock, .app, .cols, .cols details[open] .body' : '.panel').map(e => e.getBoundingClientRect())
    state.room = menu.room()
  }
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
      el.about.textContent = ABOUT[s.focusId] ?? '' // 옛 시대에만 있던 천체에는 없다
      el.facts.innerHTML = rowsHtml(probe ? probeRows(b) : b.kind === 'comet' ? cometRows(b) : bodyRows(b))
      el.speedName.textContent = probe ? L('속도(태양 기준)', 'Speed (relative to the Sun)') : L('공전 속도', 'Orbital speed')
      el.events.hidden = !b.events
      el.launchHint.hidden = !probe
      // 자료는 발사하고 조금 뒤부터라, 첫 사건의 날짜는 위의 "발사한 날"과 어긋나지 않게 실제 발사 시각으로 적는다
      el.eventList.innerHTML = b.events ? b.events.map((e, k) => `<li><button type="button" data-event="${k}">${e.name} <small>${listDay.format(k || !probe ? e.ms : b.launchMs)}</small></button></li>`).join('') : ''
      el.sun.hidden = s.focusId !== 'sun'
      el.eclipses.hidden = s.focusId !== 'earth' && s.focusId !== 'moon'
      el.ocean.hidden = s.focusId !== 'earth'
      el.flowHint.hidden = !hasFlow(s.focusId)
      el.gas.hidden = !hasFlow(s.focusId) && s.focusId !== 'earth'
      el.live.hidden = !(s.focusId in LIVE)
      if (!el.live.hidden) {
        el.live.href = `${s.focusId}.html`
        el.live.textContent = LIVE[s.focusId]
      }
      lastDraw = -Infinity
    }
    for (const r of all('[name=band]')) r.checked = r.value === s.sunBand
    el.bandHint.textContent = BANDS.get(s.sunBand)[1]
    for (const b of all('[data-preset]')) b.setAttribute('aria-pressed', b.dataset.preset === `${s.sizeScale},${s.distPower}`)
    set(el.size, sizeToStep(s.sizeScale), s.sizeScale === 1 ? L('실제 크기', 'actual size') : L(`최대 ${num(s.sizeScale)}배`, `up to ${num(s.sizeScale)}×`), el.sizeText)
    set(el.dist, Math.round((1 - s.distPower) * 100), s.distPower === 1 ? L('실제 거리', 'real distances') : L(`압축 (${num(s.distPower)}제곱)`, `compressed (^${num(s.distPower)})`), el.distText)
    el.moonHint.hidden = s.sizeScale === 1
    el.orbits.checked = s.showOrbits
    for (const k of ['currents', 'tides']) el[k].checked = s.ocean === k, el[`${k}On`].hidden = s.ocean !== k
    el.labels.checked = s.showLabels
    el[s.view].checked = true
    for (const v of ['free', 'surface', 'roam']) el[`${v}Hint`].style.visibility = s.view === v ? '' : 'hidden'
    el.roamText.textContent = L(`지금 ${num(s.roamSpeed, 1)}배`, `now ${num(s.roamSpeed, 1)}×`)
    el.pace.value = Math.log2(s.pace)
    el.pace.setAttribute('aria-valuetext', L(`${s.pace}배`, `${s.pace}×`))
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
  el.roam.onclick = e => { if (state.view !== 'roam') closeSheet(e), actions.roam(e.detail > 0) }
  for (const r of all('[name=band]')) r.onchange = () => state.set({ sunBand: r.value })
  for (const b of all('[data-flare]')) b.onclick = e => { closeSheet(e); actions.nextFlare(+b.dataset.flare, +b.dataset.min) }
  for (const b of all('[data-eclipse]')) b.onclick = e => { closeSheet(e); actions.nextEclipse(b.dataset.eclipse, +b.dataset.dir) }
  for (const b of all('[data-preset]')) b.onclick = () => { const [sizeScale, distPower] = b.dataset.preset.split(',').map(Number); state.set({ sizeScale, distPower }) }
  el.size.oninput = () => state.set({ sizeScale: stepToSize(+el.size.value) })
  el.dist.oninput = () => state.set({ distPower: (100 - el.dist.value) / 100 })
  el.orbits.onchange = () => state.set({ showOrbits: el.orbits.checked })
  for (const k of ['currents', 'tides']) el[k].onchange = () => actions.ocean(el[k].checked ? k : '')
  el.labels.onchange = () => state.set({ showLabels: el.labels.checked })
  const sign = () => state.rate < 0 ? -1 : 1
  for (const v of ['free', 'surface']) el[v].onchange = () => state.set({ view: v })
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
  setLangLink(ui, actions.sceneQuery)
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
  const wings = el.wings.querySelector('canvas'), WINGS = L('약 11년마다 위도 20° 남짓에서 시작해 적도 쪽으로 내려옵니다. 밝고 큰 점일수록 센 플레어입니다. M급 이상의 점을 누르면 그 플레어로 갑니다.', 'About every 11 years, flares start just above 20° latitude and drift toward the equator. Bigger, brighter dots are stronger. Click a dot of class M or up to go to it.')
  const spotAt = e => pick(chart, e.offsetX, e.offsetY, wingsWidth)
  el.wingsText.textContent = WINGS
  wings.onpointermove = e => {
    const s = spotAt(e)
    wings.style.cursor = s ? 'pointer' : ''
    el.wingsText.textContent = s ? `${flareLabel(s.flux)} · ${day.format(s.ms)} · ${L(`${s.lat < 0 ? '남위' : '북위'} ${num(Math.abs(s.lat), 0)}°`, `${num(Math.abs(s.lat), 0)}° ${s.lat < 0 ? 'S' : 'N'}`)}` : WINGS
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
    el.flareCount.textContent = flares.length ? L(`${flares.length}건`, `(${flares.length})`) : ''
    el.flares.innerHTML = flares.map(f => `<li><b>${f.label}</b><span>${f.source !== 'GOES' ? L('시각·세기·위치 모두 통계로 생성', 'Time, strength and position all generated from statistics') : f.hasLocation ? L('GOES 기록', 'GOES record') : L('GOES 기록 · 위치는 기록이 없어 임의', 'GOES record · position not recorded, so chosen arbitrarily')}
      <small>${L('시작', 'Start')} ${dayTime.format(f.startMs)} · ${L('최대', 'peak')} ${hourMinute.format(f.peakMs)}</small></span></li>`).join('') || `<li class="none">${note || L('없음', 'None')}</li>`
  }

  // ---- 옛 시대와 먼 미래 ----
  let shownFar = null, shownThen = '', shownClaims = ''
  function drawFar(ms, sizeTimes) { // 돌려주는 값: 실제 위치의 바깥이면 true
    const era = eraOf(ms), far = !!era, t = far ? era.t(ms) : null, text = TEXT[era?.id ?? 'past'], sure = text.sureAt(t), [name, kind, why] = text.SURE[sure]
    if (far !== shownFar) {
      shownFar = far
      for (const k of ['old', 'age', 'paceBox']) el[k].hidden = !far
      for (const k of ['present', 'date', 'rateBox', 'utc']) el[k].hidden = far
      if (!far) el.local.innerHTML = `${L('현지 시각', 'Local time')} <span data-el="zone">${ZONE}</span>`
    }
    if (el.sure.textContent !== name || el.sure.title !== why) el.sure.textContent = name, el.sure.title = why, el.sure.className = `sure ${kind}`
    for (const b of all('[data-body]')) {
      const { id, kind } = BODY[b.dataset.body], off = far ? kind === 'probe' || kind === 'comet' || !era.exists(id, t) : kind === 'gone'
      if (b.classList.contains('unborn') !== off) b.classList.toggle('unborn', off), b.title = off ? L('이때는 없습니다. 누르면 볼 수 있는 때로 갑니다.', 'Does not exist at this time. Click to go to a time when you can see it.') : ''
    }
    el.birth.hidden = era !== PAST
    const s = far ? era.line.placeOf(t) : 0, parts = far && ERAS[era.id], k = far && parts.findLastIndex(p => s >= p.s0), value = far ? text.key + k : 'now'
    if (el.era.value !== value) el.era.value = value
    if (document.activeElement !== el.ages || state.playing || !far) el.ages.value = NOW_AT * (era === PAST ? s : 1 + s)
    if (!far) return el.ages.setAttribute('aria-valuetext', L('지금의 태양계', 'Present day')), false
    el.age.textContent = text.whenText(t)
    el.local.textContent = text.momentText(t)
    el.ages.setAttribute('aria-valuetext', `${text.whenText(t)}, ${el.local.textContent}, ${parts[k].name}`)
    el.paceText.textContent = `${state.pace}${L('배', '×')} · ${text.flowText(t, state.pace * actions.eventSpeed())}`
    const id = state.focusId
    const then = !era.exists(id, t) || era === PAST && t < bornAt(id) ? '' : rowsHtml([...text.factsAt(id, t, id !== 'sun' && id !== 'theia' && orbitOf(id, ms)), ...timesText(sizeTimes) ? [[L('화면 속 크기', 'Size on screen'), timesText(sizeTimes)]] : []])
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
      const { info, span, flares, chart: spots, flareNote, failedBands, probesFailed, probesHere, flowStill, realClouds, oceanStill, sizeTimes } = extra()
      range = span
      for (const b of probeButtons) b.disabled = probesFailed
      for (const b of missions) b.disabled = !probesHere // 궤적을 받기 전에는 갈 수 없다
      if (drawFar(ms, sizeTimes)) return cover()
      const date = localValue(ms)
      if (date !== shownDate && document.activeElement !== el.date) el.date.value = shownDate = date
      el.utc.textContent = `UTC ${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')}`
      distance(el.sunRow, el.sunDist, info.distSunKm)
      const b = BODY[state.focusId], { near } = info, planet = near && nameIn(BODY[near.id])
      distance(el.earthRow, el.earthDist, near?.id === 'earth' ? 0 : info.distEarthKm) // 지구 곁이면 아래에 따로 적는다
      el.near.hidden = !near
      if (near) el.near.innerHTML = rowsHtml([[L(`${planet}까지(중심에서)`, `To ${planet} (from center)`), `${num(+near.distKm.toPrecision(6), 0)} km`], [L(`속도(${planet} 기준)`, `Speed (relative to ${planet})`), `${num(near.speedKms)} km/s`]])
      const text = notes(b, ms, state.sizeScale, span).map(t => `<p class="note">${t}</p>`).join('')
      if (text !== shownNotes) el.notes.innerHTML = shownNotes = text
      el.speedRow.hidden = !info.speedKms
      el.speed.textContent = `${num(info.speedKms)} km/s`
      el.timesRow.hidden = !timesText(sizeTimes)
      el.times.textContent = b.reachM ? L(`실제의 약 ${rounded.format(sizeTimes)}배`, `~${rounded.format(sizeTimes)}× actual size`) : timesText(sizeTimes)
      el.frozen.hidden = !flowStill
      el.frozen.textContent = STILL[flowStill] ?? ''
      el.oceanStill.hidden = !oceanStill
      el.oceanStill.textContent = OCEAN[state.ocean]?.[oceanStill] ?? ''
      if (state.ocean === 'tides') el.spring.textContent = SPRING[Math.round(alignment(ms) + 1)]
      el.flowNote.hidden = flowStill === 'failed' || state.focusId === 'earth' && !!flowStill
      el.flowNote.textContent = flowNote(state.focusId, realClouds)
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
