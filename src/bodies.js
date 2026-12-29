import { EN, L } from './lang.js'

// 천체 표. 반지름과 해왕성의 자전은 reference/jpl/pck00011.tpc, 물리량은 reference/jpl/phys_par.html 과 NSSDC(태양, 달).
// 왜소행성과 카론의 물리량은 reference/README.md 15번.
// radiusKm: [적도, 극]. 하우메아는 세 축이 다르다: +x 가 radiusKm[0], z 가 midKm, +y(북극)가 radiusKm[1].
// 질량 10^24 kg, 밀도 g/cm³, 중력 m/s², 탈출 속도 km/s, 자전 일(음수는 역행), 공전 년(위성은 일).
export const BODIES = [
  { id: 'sun', name: L('태양', 'Sun'), parent: null, radiusKm: [695700, 695700], color: '#ffcc66', mass: 1988400, density: 1.408, gravity: 274.0, escape: 617.6, rotationDays: 25.38 },
  { id: 'mercury', name: L('수성', 'Mercury'), parent: 'sun', radiusKm: [2440.53, 2438.26], color: '#a89f94', mass: 0.330103, density: 5.4289, gravity: 3.70, escape: 4.25, rotationDays: 58.6462, orbitYears: 0.2408467 },
  { id: 'venus', name: L('금성', 'Venus'), parent: 'sun', radiusKm: [6051.8, 6051.8], color: '#e6c88a', mass: 4.86731, density: 5.243, gravity: 8.87, escape: 10.36, rotationDays: -243.018, orbitYears: 0.61519726 },
  { id: 'earth', name: L('지구', 'Earth'), parent: 'sun', radiusKm: [6378.1366, 6356.7519], color: '#5b9bff', mass: 5.97217, density: 5.5134, gravity: 9.80, escape: 11.19, rotationDays: 0.99726968, orbitYears: 1.0000174 },
  { id: 'moon', name: L('달', 'Moon'), parent: 'earth', radiusKm: [1737.4, 1737.4], color: '#c8c8c8', mass: 0.07346, density: 3.344, gravity: 1.62, escape: 2.38, rotationDays: 27.3217, orbitDays: 27.3217 },
  { id: 'mars', name: L('화성', 'Mars'), parent: 'sun', radiusKm: [3396.19, 3376.20], color: '#e07a4a', mass: 0.641691, density: 3.9340, gravity: 3.71, escape: 5.03, rotationDays: 1.02595676, orbitYears: 1.8808476 },
  { id: 'jupiter', name: L('목성', 'Jupiter'), parent: 'sun', radiusKm: [71492, 66854], color: '#d9b38c', mass: 1898.125, density: 1.3262, gravity: 24.79, escape: 60.20, rotationDays: 0.41354, orbitYears: 11.862615 },
  { id: 'io', name: L('이오', 'Io'), parent: 'jupiter', radiusKm: [1821.5, 1821.5], color: '#e8d36a', rotationDays: 1.769138, orbitDays: 1.769138 },
  { id: 'europa', name: L('유로파', 'Europa'), parent: 'jupiter', radiusKm: [1560.8, 1560.8], color: '#d8cdb8', rotationDays: 3.551181, orbitDays: 3.551181 },
  { id: 'ganymede', name: L('가니메데', 'Ganymede'), parent: 'jupiter', radiusKm: [2631.2, 2631.2], color: '#a99b88', rotationDays: 7.154553, orbitDays: 7.154553 },
  { id: 'callisto', name: L('칼리스토', 'Callisto'), parent: 'jupiter', radiusKm: [2410.3, 2410.3], color: '#85776a', rotationDays: 16.689018, orbitDays: 16.689018 },
  { id: 'saturn', name: L('토성', 'Saturn'), parent: 'sun', radiusKm: [60268, 54364], color: '#e8d4a0', mass: 568.317, density: 0.6871, gravity: 10.44, escape: 36.09, rotationDays: 0.44401, orbitYears: 29.447498 },
  { id: 'uranus', name: L('천왕성', 'Uranus'), parent: 'sun', radiusKm: [25559, 24973], color: '#9fdfe6', mass: 86.8099, density: 1.270, gravity: 8.87, escape: 21.38, rotationDays: -0.71833, orbitYears: 84.016846 },
  { id: 'neptune', name: L('해왕성', 'Neptune'), parent: 'sun', radiusKm: [24764, 24341], color: '#5a7dff', mass: 102.4092, density: 1.638, gravity: 11.15, escape: 23.56, rotationDays: 0.66526, orbitYears: 164.79132 },
  { id: 'ceres', name: L('세레스', 'Ceres'), kind: 'dwarf', parent: 'sun', radiusKm: [482.1, 445.94], color: '#8d8a86', mass: 0.000938416, density: 2.162, gravity: 0.27, escape: 0.51, rotationDays: 0.37809042, orbitYears: 4.60851 },
  { id: 'pluto', name: L('명왕성', 'Pluto'), kind: 'dwarf', parent: 'sun', radiusKm: [1188.3, 1188.3], color: '#c1b8ae', mass: 0.0130246, density: 1.853, gravity: 0.62, escape: 1.21, rotationDays: -6.3872, orbitYears: 247.92065 },
  { id: 'charon', name: L('카론', 'Charon'), parent: 'pluto', radiusKm: [606, 606], color: '#afb0b1', mass: 0.0015897, density: 1.705, gravity: 0.29, escape: 0.59, rotationDays: 6.387223, orbitDays: 6.387223 },
  { id: 'haumea', name: L('하우메아', 'Haumea'), kind: 'dwarf', parent: 'sun', radiusKm: [1161, 513], midKm: 852, color: '#c1c1c1', mass: 0.003952, density: 1.86, gravity: 0.4146, escape: 0.813, rotationDays: 0.16313921, orbitYears: 284.877 },
  { id: 'makemake', name: L('마케마케', 'Makemake'), kind: 'dwarf', parent: 'sun', radiusKm: [715, 715], color: '#e6c5b8', mass: 0.0031, density: 2.0, gravity: 0.40, escape: 0.76, rotationDays: 0.95110833, orbitYears: 307.325 },
  { id: 'eris', name: L('에리스', 'Eris'), kind: 'dwarf', parent: 'sun', radiusKm: [1163, 1163], color: '#dadde1', mass: 0.016466, density: 2.5, gravity: 0.81, escape: 1.37, rotationDays: 15.785899, orbitYears: 557.117 },
]

// 탐사선 표. 자료가 있는 기간에만 위치가 있어(src/probes.js) BODIES 와 따로 둔다.
// model: public/probes/<model>.glb, reachM: 원점에서 가장 먼 점(m), massKg: 발사 질량(NASA 자료끼리 다르면 [작은 값, 큰 값]), launchMs: 실제 발사 시각.
// events: 주요 사건. ms 는 자료 안의 시각이라 "발사"는 자료가 시작하는 때(발사 15분~1시간 뒤)다. near: 함께 볼 천체, show: 대표 장면(events 의 번호).
// before, after: 자료가 시작하기 전과 끝난 뒤에 옮겨 갈 천체. roughUntilMs: 이때까지는 JPL Horizons 의 안내문이 "rough accuracy" 라고 밝힌 궤적이다.
const at = utc => Date.parse(utc + 'Z')
const event = (name, utc, near) => ({ name, ms: at(utc), near })
export const PROBES = [
  { id: 'voyager1', name: L('보이저 1호', 'Voyager 1'), color: '#7fe0c3', model: 'voyager', reachM: 14.9, massKg: 815, launchMs: at('1977-09-05T12:56'), roughUntilMs: at('1981-01-01T00:00'), show: 2, before: 'earth', after: 'sun', events: [
    event(L('발사', 'Launch'), '1977-09-05T13:59', 'earth'), event(L('목성 통과', 'Jupiter flyby'), '1979-03-05T12:05', 'jupiter'), event(L('토성 통과', 'Saturn flyby'), '1980-11-12T23:46', 'saturn')] },
  { id: 'voyager2', name: L('보이저 2호', 'Voyager 2'), color: '#b6a4ff', model: 'voyager', reachM: 14.9, massKg: 815, launchMs: at('1977-08-20T14:29'), roughUntilMs: at('1989-08-29T00:00'), show: 4, before: 'earth', after: 'sun', events: [
    event(L('발사', 'Launch'), '1977-08-20T15:32', 'earth'), event(L('목성 통과', 'Jupiter flyby'), '1979-07-09T22:29', 'jupiter'), event(L('토성 통과', 'Saturn flyby'), '1981-08-26T03:24', 'saturn'),
    event(L('천왕성 통과', 'Uranus flyby'), '1986-01-24T17:59', 'uranus'), event(L('해왕성 통과', 'Neptune flyby'), '1989-08-25T03:56', 'neptune')] },
  { id: 'pioneer10', name: L('파이어니어 10호', 'Pioneer 10'), color: '#ffb27a', model: 'pioneer', reachM: 6.8, massKg: 258, launchMs: at('1972-03-03T01:49'), show: 1, before: 'earth', after: 'sun', events: [
    event(L('발사', 'Launch'), '1972-03-03T02:05', 'earth'), event(L('목성 통과', 'Jupiter flyby'), '1973-12-04T02:25', 'jupiter')] },
  { id: 'pioneer11', name: L('파이어니어 11호', 'Pioneer 11'), color: '#ff8fa3', model: 'pioneer', reachM: 6.8, massKg: 259, launchMs: at('1973-04-06T02:11'), show: 2, before: 'earth', after: 'sun', events: [
    event(L('발사', 'Launch'), '1973-04-06T02:26', 'earth'), event(L('목성 통과', 'Jupiter flyby'), '1974-12-03T05:21', 'jupiter'), event(L('토성 통과', 'Saturn flyby'), '1979-09-01T16:30', 'saturn')] },
  { id: 'newhorizons', name: L('뉴허라이즌스', 'New Horizons'), color: '#8fd0ff', model: 'newhorizons', reachM: 2.1, massKg: [465, 478], launchMs: at('2006-01-19T19:00'), show: 2, before: 'earth', after: 'sun', events: [
    event(L('발사', 'Launch'), '2006-01-19T19:51', 'earth'), event(L('목성 통과', 'Jupiter flyby'), '2007-02-28T05:44', 'jupiter'), event(L('명왕성 통과', 'Pluto flyby'), '2015-07-14T11:48', 'pluto')] },
  { id: 'cassini', name: L('카시니', 'Cassini'), color: '#f2e08a', model: 'cassini', reachM: 11.3, massKg: 5712, launchMs: at('1997-10-15T08:43'), show: 4, before: 'earth', after: 'saturn', events: [
    event(L('발사', 'Launch'), '1997-10-15T09:27', 'earth'), event(L('첫 금성 통과', 'First Venus flyby'), '1998-04-26T13:45', 'venus'), event(L('지구 통과', 'Earth flyby'), '1999-08-18T03:28', 'earth'),
    event(L('목성 통과', 'Jupiter flyby'), '2000-12-30T10:04', 'jupiter'), event(L('토성 궤도 진입', 'Saturn orbit insertion'), '2004-07-01T02:38', 'saturn'), event(L('대기 진입', 'Atmospheric entry'), '2017-09-15T10:31', 'saturn')] },
  { id: 'juno', name: L('주노', 'Juno'), color: '#9be28a', model: 'juno', reachM: 12.1, massKg: 3625, launchMs: at('2011-08-05T16:25'), show: 2, before: 'earth', after: 'jupiter', events: [
    event(L('발사', 'Launch'), '2011-08-05T17:19', 'earth'), event(L('지구 통과', 'Earth flyby'), '2013-10-09T19:21', 'earth'), event(L('목성 궤도 진입', 'Jupiter orbit insertion'), '2016-07-05T02:47', 'jupiter'),
    event(L('가니메데 통과', 'Ganymede flyby'), '2021-06-07T16:56', 'ganymede'), event(L('유로파 통과', 'Europa flyby'), '2022-09-29T09:36', 'europa'), event(L('이오 통과', 'Io flyby'), '2023-12-30T08:36', 'io')] },
  { id: 'parker', name: L('파커 태양 탐사선', 'Parker Solar Probe'), color: '#ff7a5c', model: 'parker', reachM: 5.1, massKg: [635, 685], launchMs: at('2018-08-12T07:31'), show: 3, before: 'earth', after: 'sun', events: [
    event(L('발사', 'Launch'), '2018-08-12T08:16', 'earth'), event(L('첫 금성 통과', 'First Venus flyby'), '2018-10-03T08:44', 'venus'), event(L('첫 근일점', 'First perihelion'), '2018-11-06T03:28', 'sun'), event(L('22번째 근일점', '22nd perihelion'), '2024-12-24T11:41', 'sun')] },
].map(p => ({ ...p, kind: 'probe' }))
// 혜성 표. 1900~2100년의 궤도 자료(src/comets.js)만 있어 BODIES 와 따로 둔다. sizeKm: 핵의 긴 지름과 짧은 지름, near·far: 태양 거리의 최소와 최대(AU), tilt: 궤도 기울기(도).
// color 는 점과 궤도선의 색이다. 핵은 훨씬 어둡다(src/tail.js). events, show, before, after 는 탐사선과 같다. 근일점의 시각은 궤도 자료에서 구했다.
export const COMETS = [
  { id: 'halley', name: L('핼리 혜성', 'Halley’s Comet'), kind: 'comet', parent: 'sun', radiusKm: [7.45, 4.1], midKm: 4.1, sizeKm: [14.9, 8.2], color: '#8fdccb', rotationDays: 2.2, orbitYears: 76, near: 0.59, far: 35.1, tilt: 162, show: 1, before: 'sun', after: 'sun', events: [
    event(L('1910년 근일점', '1910 perihelion'), '1910-04-20T04:17', 'sun'), event(L('1986년 근일점', '1986 perihelion'), '1986-02-09T11:00', 'sun'), event(L('2061년 근일점', '2061 perihelion'), '2061-07-28T17:15', 'sun')] },
]
// 옛 시대에만 있던 천체. 반지름과 질량은 가설에서 고른 어림값이다(reference/README.md 19번).
export const GONE = [
  { id: 'lost', name: L('다섯째 거대 행성', 'Fifth giant planet'), kind: 'gone', parent: 'sun', radiusKm: [25000, 25000], color: '#b9a3e0', mass: 95.6 },
  { id: 'theia', name: L('테이아', 'Theia'), kind: 'gone', parent: 'earth', radiusKm: [3610, 3610], color: '#9a7c66', mass: 0.776 },
]
export const BODY = Object.fromEntries([...BODIES, ...COMETS, ...PROBES, ...GONE].map(b => [b.id, b]))
// 문장 안에서 부르는 이름. 영어에서는 관사가 붙는 것이 있다
export const nameIn = ({ id, name }) => EN && ['sun', 'moon', 'lost'].includes(id) ? `the ${id === 'lost' ? name.toLowerCase() : name}` : name
// 햇빛을 가려 그림자를 드리울 수 있는 천체: 모행성, 또는 위성들. 카론은 방향이 1~2° 어긋나 식의 때를 맞출 수 없어 뺀다.
// shortcut: 위성끼리 가리는 것은 넣지 않는다, 목성 위성의 상호 식을 보일 때 더한다
export const blockers = id => id === 'sun' || id === 'pluto' || id === 'charon' ? [] : BODIES.filter(b => b.parent === id || b.id !== 'sun' && b.id === BODY[id].parent).map(b => b.id)
// 토성 고리: 텍스처 왼쪽 끝과 오른쪽 끝의 반지름(km). reference/README.md 2번.
export const RING_KM = [69200, 141000]
export const MIN_MS = Date.UTC(1900, 0, 1), MAX_MS = Date.UTC(2100, 0, 1)
