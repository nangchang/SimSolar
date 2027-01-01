// 실시간 지구의 글. 조작 화면의 틀은 ../ui.js
import { EN, L, plural } from '../../lang.js'
import { num } from '../../birth/words.js'

const percent = x => `${Math.round(100 * x)}%`
export const EARTH = {
  name: L('지구', 'Earth'),
  views: [['clouds', L('구름', 'Clouds')], ['wind', L('바람', 'Wind')], ['sea', L('해류', 'Currents')]],
  modes: {
    sky: {
      views: ['clouds', 'wind'], rate: 6, rates: [1, 3, 6, 12], rateText: r => L(`${r}시간/초`, `${plural(r, 'hour')}/s`),
      tapped: L('지구를 누르면 그 자리에 태풍이 생깁니다.', 'Tap the globe to create a typhoon there.'),
      intro: L('지구를 누르면 그 자리에 태풍이나 고기압이 생깁니다. 끌면 돌아가고, Enter 키를 누르면 보이는 면의 가운데에 생깁니다.', 'Click the globe to create a typhoon or a high there. Drag to rotate the view, or press Enter to create one at the center of the visible side.'),
      legend: L('만들 것', 'What to create'), turns: [[1, L('태풍', 'Typhoon')], [-1, L('고기압', 'High')]],
      size: { key: 'galeKm', label: L('강한 바람이 부는 지름', 'Width of strong winds'), min: 300, max: 900, step: 50, text: v => `${num(v, 3)} km` },
      hint: L('태풍은 주변 바람에 떠밀려 갑니다. 따뜻한 바다에서 세지고 찬 바다나 육지에서 약해집니다. 고기압은 날씨를 맑게 하고 태풍의 길을 막거나 돌립니다. 적도에서는 태풍이 생기지 않습니다.', 'A typhoon is carried by the winds around it. It strengthens over warm water and weakens over cold water or land. A high clears the sky and can block a typhoon or turn it aside. Typhoons cannot form at the equator.'),
    },
    sea: {
      views: ['sea'], rate: 240, rates: [48, 120, 240, 480, 960], rateText: r => L(`${r / 24}일/초`, `${plural(r / 24, 'day')}/s`),
      tapped: L('바다를 누르면 떠다니는 부표를 뿌립니다.', 'Tap the sea to scatter drifting buoys.'),
      intro: L('바다를 누르면 부표를 뿌려 어디로 흘러가는지 봅니다. 아래에서 바람의 세기를 바꾸면 해류가 달라집니다.', 'Click the sea to scatter buoys and see where they drift. Change the strength of the winds below and the currents will change.'),
      sliders: [
        { key: 'trade', label: L('무역풍(적도 쪽)', 'Trade winds (tropics)'), min: 0, max: 2, step: .1, text: percent },
        { key: 'westerly', label: L('편서풍(중위도)', 'Westerlies (mid-latitudes)'), min: 0, max: 2, step: .1, text: percent },
      ],
      hint: L('무역풍을 50%로 줄이면 몇 달 안에 태평양 동쪽의 따뜻한 물이 두꺼워집니다. 엘니뇨 때와 같은 변화입니다. 주황색은 따뜻한 윗물이 평소보다 두꺼운 곳, 파란색은 얇은 곳입니다. 중위도의 큰 해류는 몇 년에 걸쳐 바뀝니다.', 'Cut the trade winds to 50% and within months the warm water thickens in the eastern Pacific, as it does during El Niño. Orange marks where the warm upper layer is thicker than usual, and blue where it is thinner. The great mid-latitude currents take years to respond.'),
    },
  },
  claims: [
    ['측정', L('하늘은 2025년 9월 21일 6시(UTC)의 바람과 그때 있던 태풍에서 출발합니다. 바다를 끄는 바람은 1990~2019년의 평균입니다.', 'The sky starts from the winds of September 21, 2025, 06:00 UTC, and the typhoons present then. The winds driving the sea are the average for 1990–2019.')],
    ['모형', L('대기는 한 층으로 보고 바람의 소용돌이를, 바다는 따뜻한 윗물 한 층을 이 화면에서 계속 새로 계산합니다. 실제와 견주면 바람은 이틀쯤까지 비슷하고, 해류는 큰 방향이 맞지만 쿠로시오 같은 좁은 해류는 실제보다 느립니다. 예보가 아닙니다.', 'This page keeps computing the swirls of the wind in a single layer of air, and the warm upper layer of the sea. Compared with reality, the winds stay similar for about two days. The currents run in broadly the right directions, but narrow ones such as the Kuroshio are slower than in reality. This is not a forecast.')],
    ['보기용', L('구름의 무늬는 위성 사진을 바람에 실어 보낸 것이고, 태풍의 구름은 모두 태풍 라가사의 사진에서 눈만 잘 보이게 키운 것입니다. 비와 눈, 계절, 낮과 밤은 없습니다. 하늘과 바다는 서로 영향을 주지 않습니다.', 'The cloud patterns are satellite images carried along by the wind, and every typhoon wears a picture of Typhoon Ragasa, with the eye enlarged to make it visible. There is no rain, snow, season, day or night. The sky and the sea do not affect each other.')],
  ],
  credit: L('바람: NOAA GFS, ERA5(코페르니쿠스 기후변화서비스 정보를 고쳐 씀). 구름: NOAA GMGSI. 땅: Solar System Scope(CC BY 4.0). NOAA, 유럽연합 집행위원회, ECMWF는 이 결과를 보증하지 않으며 쓰임에 책임지지 않습니다.', 'Winds: NOAA GFS, and ERA5 (contains modified Copernicus Climate Change Service information 2026). Clouds: NOAA GMGSI. Land: Solar System Scope (CC BY 4.0). NOAA, the European Commission and ECMWF do not endorse the results and are not responsible for any use of them.'),
}
export const SAY = {
  equator: L('적도 가까이에서는 지구 자전의 효과가 약해 태풍이 생기지 않습니다.', 'Too close to the equator: the effect of Earth’s rotation is too weak for a typhoon to form.'),
  pole: L('극지방에는 만들 수 없습니다.', 'You cannot create one in the polar regions.'),
  cold: L('바다가 차거나 육지라 곧 약해집니다.', 'This is land or cold water, so it will soon weaken.'),
  land: L('바다를 눌러 주세요.', 'Please tap the sea.'),
  many: L('더 만들 수 없습니다. 사라지기를 기다리거나 처음부터 다시 해 주세요.', 'No more can be added. Wait for some to fade, or start over.'),
}
// 그 바다에서 부르는 이름
export function kindOf({ lon, lat, v }) {
  if (v < 17) return L('열대저압부', 'Tropical depression')
  if (v < 33) return L('열대폭풍', 'Tropical storm')
  if (lat > 0 && lon > 100) return L('태풍', 'Typhoon')
  return lat > 0 && lon < 20 ? L('허리케인', 'Hurricane') : L('사이클론', 'Cyclone')
}
export const newName = k => L(`새 태풍 ${k}`, `New storm ${k}`)
export const nameOf = s => s.kind === 'high' ? L('고기압', 'High') : s.name ?? (EN ? s.en : s.ko)
export const skyRows = storms => {
  const list = storms.filter(s => s.kind === 'low').sort((a, b) => b.v - a.v).slice(0, 4)
  return list.length ? list.map(s => [nameOf(s), L(`${kindOf(s)} · 초속 ${Math.round(s.v)}m`, `${kindOf(s)} · ${Math.round(s.v)} m/s`)]) : [[L('태풍', 'Typhoons'), L('없음', 'none')]]
}
// east: 동태평양 적도의 윗물이 평소보다 두꺼운 만큼(m)
export const seaRows = ({ east, afloat, ashore }) => [
  [L('태평양 동쪽의 윗물', 'Eastern Pacific upper layer'), `${east < -.5 ? '−' : east > .5 ? '+' : ''}${Math.abs(east).toFixed(0)}\u00a0m`],
  [L('상태', 'State'), east > 8 ? L('엘니뇨와 비슷', 'like El Niño') : east < -6 ? L('라니냐와 비슷', 'like La Niña') : L('평소와 비슷', 'near normal')],
  ...afloat + ashore ? [[L('부표', 'Buoys'), L(`떠다님 ${afloat} · 해안 ${ashore}`, `${afloat} afloat · ${ashore} ashore`)]] : [],
]
