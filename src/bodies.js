// 천체 표. 반지름과 해왕성의 자전은 reference/jpl/pck00011.tpc, 물리량은 reference/jpl/phys_par.html 과 NSSDC(태양, 달).
// radiusKm: [적도, 극]. 질량 10^24 kg, 밀도 g/cm³, 중력 m/s², 탈출 속도 km/s, 자전 일(음수는 역행), 공전 년(위성은 일).
export const BODIES = [
  { id: 'sun', name: '태양', parent: null, radiusKm: [695700, 695700], color: '#ffcc66', mass: 1988400, density: 1.408, gravity: 274.0, escape: 617.6, rotationDays: 25.38 },
  { id: 'mercury', name: '수성', parent: 'sun', radiusKm: [2440.53, 2438.26], color: '#a89f94', mass: 0.330103, density: 5.4289, gravity: 3.70, escape: 4.25, rotationDays: 58.6462, orbitYears: 0.2408467 },
  { id: 'venus', name: '금성', parent: 'sun', radiusKm: [6051.8, 6051.8], color: '#e6c88a', mass: 4.86731, density: 5.243, gravity: 8.87, escape: 10.36, rotationDays: -243.018, orbitYears: 0.61519726 },
  { id: 'earth', name: '지구', parent: 'sun', radiusKm: [6378.1366, 6356.7519], color: '#5b9bff', mass: 5.97217, density: 5.5134, gravity: 9.80, escape: 11.19, rotationDays: 0.99726968, orbitYears: 1.0000174 },
  { id: 'moon', name: '달', parent: 'earth', radiusKm: [1737.4, 1737.4], color: '#c8c8c8', mass: 0.07346, density: 3.344, gravity: 1.62, escape: 2.38, rotationDays: 27.3217, orbitDays: 27.3217 },
  { id: 'mars', name: '화성', parent: 'sun', radiusKm: [3396.19, 3376.20], color: '#e07a4a', mass: 0.641691, density: 3.9340, gravity: 3.71, escape: 5.03, rotationDays: 1.02595676, orbitYears: 1.8808476 },
  { id: 'jupiter', name: '목성', parent: 'sun', radiusKm: [71492, 66854], color: '#d9b38c', mass: 1898.125, density: 1.3262, gravity: 24.79, escape: 60.20, rotationDays: 0.41354, orbitYears: 11.862615 },
  { id: 'io', name: '이오', parent: 'jupiter', radiusKm: [1821.5, 1821.5], color: '#e8d36a', rotationDays: 1.769138, orbitDays: 1.769138 },
  { id: 'europa', name: '유로파', parent: 'jupiter', radiusKm: [1560.8, 1560.8], color: '#d8cdb8', rotationDays: 3.551181, orbitDays: 3.551181 },
  { id: 'ganymede', name: '가니메데', parent: 'jupiter', radiusKm: [2631.2, 2631.2], color: '#a99b88', rotationDays: 7.154553, orbitDays: 7.154553 },
  { id: 'callisto', name: '칼리스토', parent: 'jupiter', radiusKm: [2410.3, 2410.3], color: '#85776a', rotationDays: 16.689018, orbitDays: 16.689018 },
  { id: 'saturn', name: '토성', parent: 'sun', radiusKm: [60268, 54364], color: '#e8d4a0', mass: 568.317, density: 0.6871, gravity: 10.44, escape: 36.09, rotationDays: 0.44401, orbitYears: 29.447498 },
  { id: 'uranus', name: '천왕성', parent: 'sun', radiusKm: [25559, 24973], color: '#9fdfe6', mass: 86.8099, density: 1.270, gravity: 8.87, escape: 21.38, rotationDays: -0.71833, orbitYears: 84.016846 },
  { id: 'neptune', name: '해왕성', parent: 'sun', radiusKm: [24764, 24341], color: '#5a7dff', mass: 102.4092, density: 1.638, gravity: 11.15, escape: 23.56, rotationDays: 0.66526, orbitYears: 164.79132 },
]
export const BODY = Object.fromEntries(BODIES.map(b => [b.id, b]))
// 토성 고리: 텍스처 왼쪽 끝과 오른쪽 끝의 반지름(km). reference/README.md 2번.
export const RING_KM = [69200, 141000]
export const MIN_MS = Date.UTC(1900, 0, 1), MAX_MS = Date.UTC(2100, 0, 1)
