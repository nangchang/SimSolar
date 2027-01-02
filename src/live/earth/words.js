// 실시간 지구의 글. 조작 화면의 틀은 ../ui.js
import { EN, L, plural } from '../../lang.js'
import { num } from '../../birth/words.js'

const signed = (x, d = 0) => `${x < 0 && Math.abs(x) >= .5 / 10 ** d ? '−' : x >= .5 / 10 ** d ? '+' : ''}${Math.abs(x).toFixed(d)}`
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
      sliders: [
        { key: 'nino', label: L('태평양의 상태', 'Pacific state'), min: -2, max: 2, step: .5, text: v => v ? `${v > 0 ? L('엘니뇨', 'El Niño') : L('라니냐', 'La Niña')} ${signed(v, 1)}°C` : L('평소', 'neutral') },
        { key: 'warm', label: L('바다 온도', 'Sea temperature'), min: -3, max: 4, step: .5, text: v => v ? signed(v, 1) + '°C' : L('평소', 'usual') }],
      choices: [
        { key: 'whole', label: L('데우는 곳', 'What is warmed'), list: [[0, L('바다만', 'Sea only')], [1, L('하늘까지', 'Air too')]] },
        { key: 'wild', label: L('태풍이 저절로', 'New typhoons by themselves'), list: [[1, L('생긴다', 'Yes')], [0, L('안 생긴다', 'No')]] },
        { key: 'cradle', label: L('태풍이 생기기 쉬운 곳', 'Where typhoons tend to form'), list: [[0, L('숨기기', 'Hide')], [1, L('보기', 'Show')]] },
        { key: 'day', label: L('햇빛', 'Sunlight'), list: [[0, L('고르게', 'Even')], [1, L('낮과 밤', 'Day and night')]] },
      ],
      hint: L('태풍은 주변 바람에 떠밀려 갑니다. 따뜻한 바다에서 세지고 찬 바다나 육지에서 약해집니다. 고기압은 날씨를 맑게 하고 태풍의 길을 막거나 돌립니다. 적도에서는 태풍이 생기지 않습니다. 바다만 데우면 태풍이 훨씬 세지지만, 온난화처럼 하늘까지 데우면 조금만 세집니다. 엘니뇨 때는 서태평양의 태풍이 더 동남쪽에서 생겨 따뜻한 바다를 오래 지나고, 대서양에서는 덜 생깁니다. 라니냐 때는 반대입니다.', 'A typhoon is carried by the winds around it. It strengthens over warm water and weakens over cold water or land. A high clears the sky and can block a typhoon or turn it aside. Typhoons cannot form at the equator. Warming only the sea makes typhoons much stronger. Warming the air too, as global warming does, makes them only slightly stronger. During El Niño, typhoons in the western Pacific form farther southeast and spend longer over warm water, while fewer storms form in the Atlantic. La Niña does the opposite.'),
    },
    sea: {
      views: ['sea'], rate: 240, rates: [48, 120, 240, 480, 960], rateText: r => L(`${r / 24}일/초`, `${plural(r / 24, 'day')}/s`),
      tapped: L('바다를 누르면 떠다니는 부표를 뿌립니다.', 'Tap the sea to scatter drifting buoys.'),
      intro: L('바다를 누르면 부표를 뿌려 어디로 흘러가는지 봅니다. 아래에서 바람의 세기를 바꾸면 해류가 달라집니다.', 'Click the sea to scatter buoys and see where they drift. Change the strength of the winds below and the currents will change.'),
      sliders: [
        { key: 'trade', label: L('무역풍(적도 쪽)', 'Trade winds (tropics)'), min: 0, max: 2, step: .1, text: percent },
        { key: 'westerly', label: L('편서풍(중위도)', 'Westerlies (mid-latitudes)'), min: 0, max: 2, step: .1, text: percent },
      ],
      choices: [{ key: 'coupled', label: L('바다가 바람을 바꾸나', 'Does the sea change the winds?'), list: [[0, L('아니요', 'No')], [1, L('예(엘니뇨)', 'Yes (El Niño)')]] }],
      hint: L('무역풍을 50%로 줄이면 몇 달 안에 태평양 동쪽의 따뜻한 물이 두꺼워집니다. 엘니뇨 때와 같은 변화입니다. 주황색은 따뜻한 윗물이 평소보다 두꺼운 곳, 파란색은 얇은 곳입니다. 바다가 바람을 바꾸게 하면 엘니뇨와 라니냐가 몇 년마다 저절로 오갑니다.', 'Cut the trade winds to 50% and within months the warm water thickens in the eastern Pacific, as it does during El Niño. Orange marks where the warm upper layer is thicker than usual, and blue where it is thinner. Let the sea change the winds, and El Niño and La Niña come and go by themselves every few years.'),
    },
  },
  claims: [
    ['측정', L('하늘은 2025년 9월 21일 6시(UTC)의 바람과 그때 있던 태풍에서 출발합니다. 바다를 끄는 바람은 1990~2019년의 평균입니다. 엘니뇨와 라니냐 때의 수온, 바람, 습도는 1980~2021년 8~10월에 실제로 달라진 만큼입니다.', 'The sky starts from the winds of September 21, 2025, 06:00 UTC, and the typhoons present then. The winds driving the sea are the average for 1990–2019. The changes in sea temperature, wind and humidity during El Niño and La Niña are those observed in August–October of 1980–2021.')],
    ['모형', L('대기는 한 층으로 보고 바람의 소용돌이를, 바다는 따뜻한 윗물 한 층을 이 화면에서 계속 새로 계산합니다. 실제와 견주면 바람은 이틀쯤까지 비슷하고, 해류는 큰 방향이 맞지만 쿠로시오 같은 좁은 해류는 실제보다 느립니다. 새 태풍은 그런 조건이 맞는 곳에서 확률에 따라 생깁니다. 예보가 아닙니다.', 'This page keeps computing the swirls of the wind in a single layer of air, and the warm upper layer of the sea. Compared with reality, the winds stay similar for about two days. The currents run in broadly the right directions, but narrow ones such as the Kuroshio are slower than in reality. New typhoons appear at random, more often where conditions favor them. This is not a forecast.')],
    ['보기용', L('구름의 무늬는 위성 사진을 바람에 실어 보낸 것이고, 태풍의 구름은 모두 태풍 라가사의 사진에서 눈만 잘 보이게 키운 것입니다. 가까이서 보이는 잔구름과 그늘은 만든 것입니다. 비와 눈, 계절은 없습니다. 해류 보기에서 저절로 오가는 엘니뇨의 주기와 세기는 실제와 비슷하게 맞춘 것입니다.', 'The cloud patterns are satellite images carried along by the wind, and every typhoon wears a picture of Typhoon Ragasa, with the eye enlarged to make it visible. The fine cloud detail and shading seen up close are made up. There is no rain, snow or season. The period and strength of the El Niño that comes and goes in the currents view were tuned to resemble the real one.')],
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
// 해류 보기의 엘니뇨를 구름 보기로 이었을 때
export const takenText = nino => L(`해류 보기의 ${nino > 0 ? '엘니뇨' : '라니냐'}(${signed(nino, 1)}°C)를 이어받았습니다. 태풍이 생기는 자리가 달라집니다.`, `Carried over the ${nino > 0 ? 'El Niño' : 'La Niña'} (${signed(nino, 1)}°C) from the currents view. Typhoons will form in different places.`)
// 그 바다에서 부르는 이름
export function kindOf({ lon, lat, v }) {
  if (v < 17) return L('열대저압부', 'Tropical depression')
  if (v < 33) return L('열대폭풍', 'Tropical storm')
  if (lat > 0 && lon > 100) return L('태풍', 'Typhoon')
  return lat > 0 && lon < 20 ? L('허리케인', 'Hurricane') : L('사이클론', 'Cyclone')
}
// 저절로 생긴 것의 이름. sea 는 births.js 의 seaOf
const SEAS = [L('서태평양', 'W. Pacific'), L('동태평양', 'E. Pacific'), L('대서양', 'Atlantic'), L('인도양', 'Indian'), L('남반구', 'Southern')]
export const wildName = ({ sea, no }) => L(`${SEAS[sea]} ${no}호`, `${SEAS[sea]} ${no}`)
export const newName = k => L(`새 태풍 ${k}`, `New storm ${k}`)
export const nameOf = s => s.kind === 'high' ? L('고기압', 'High') : s.name ?? (EN ? s.en : s.ko)
// limit: 29°C 바다에서 태풍이 오를 수 있는 바람(m/s)
// born: 저절로 생긴 자리들
export const skyRows = (storms, limit, born = []) => {
  const list = storms.filter(s => s.kind === 'low').sort((a, b) => b.v - a.v).slice(0, 4)
  return [...list.length ? list.map(s => [nameOf(s), L(`${kindOf(s)} · 초속 ${Math.round(s.v)}m`, `${kindOf(s)} · ${Math.round(s.v)} m/s`)]) : [[L('태풍', 'Typhoons'), L('없음', 'none')]],
    [L('열대 바다의 한계', 'Limit in the tropics'), L(`초속 ${Math.round(limit)}m`, `${Math.round(limit)} m/s`)], ...bornRows(born)]
}
function bornRows(born) {
  const west = born.filter(s => s.sea === 0), mean = key => Math.round(west.reduce((t, s) => t + s[key], 0) / west.length)
  return [...born.length ? [[L('저절로 생긴 태풍', 'Formed by themselves'), SEAS.map((name, k) => [name, born.filter(s => s.sea === k).length]).filter(([, n]) => n).map(x => x.join(' ')).join(' · ')]] : [],
    ...west.length ? [[L('서태평양의 평균 자리', 'Average place, W. Pacific'), L(`동경 ${mean('lon')}° 북위 ${mean('lat')}°`, `${mean('lat')}°N ${mean('lon')}°E`)]] : []]
}
const NINO = .5 // 엘니뇨와 라니냐를 가르는 수온의 차이(°C)
// warm, east: 동태평양 적도의 수온(°C)과 윗물의 두께(m)가 평소와 다른 만큼
export const seaRows = ({ warm, east, afloat, ashore }) => [
  [L('태평양 동쪽의 수온', 'Eastern Pacific temperature'), `${signed(warm, 1)}°C`],
  [L('따뜻한 윗물의 두께', 'Warm layer thickness'), `${signed(east)} m`],
  [L('상태', 'State'), warm >= NINO ? L('엘니뇨와 비슷', 'like El Niño') : warm <= -NINO ? L('라니냐와 비슷', 'like La Niña') : L('평소와 비슷', 'near normal')],
  ...afloat + ashore ? [[L('부표', 'Buoys'), L(`떠다님 ${afloat} · 해안 ${ashore}`, `${afloat} afloat · ${ashore} ashore`)]] : [],
]
const SPAN = 365 // 그림에 보이는 기록의 수. 열흘마다 하나라 10년이다
// 동태평양 수온의 기록. log: 열흘마다의 값(°C)
export function chartHtml(log) {
  if (log.length < 9) return ''
  const part = log.slice(-SPAN), W = 186, H = 54, x = k => (k / (SPAN - 1) * W).toFixed(1), y = v => (H / 2 - Math.max(-3, Math.min(3, v)) * H / 6).toFixed(1), zero = y(0)
  const area = sign => `M0 ${zero}${part.map((v, k) => `L${x(k)} ${y(sign * v > NINO ? v : sign * NINO)}`).join('')}L${x(part.length - 1)} ${y(sign * NINO)}L0 ${y(sign * NINO)}Z`.replace(`M0 ${zero}`, `M0 ${y(sign * NINO)}`)
  const years = [], first = (log.length - part.length) * 10 / 365
  for (let n = Math.ceil(first + .01); (n - first) * 36.5 < SPAN; n++) years.push(`<path class="tick" d="M${x((n - first) * 36.5)} ${H - 4}v4"/>`)
  return `<figure class="nino"><figcaption>${L('태평양 동쪽의 수온(10년)', 'Eastern Pacific temperature (10 years)')}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${L(`동태평양 수온의 기록. 지금 ${signed(log.at(-1), 1)}도`, `Record of the eastern Pacific temperature. Now ${signed(log.at(-1), 1)} degrees`)}"><path class="warm" d="${area(1)}"/><path class="cold" d="${area(-1)}"/><path class="zero" d="M0 ${zero}H${W}"/>${years.join('')}<path class="line" d="${part.map((v, k) => `${k ? 'L' : 'M'}${x(k)} ${y(v)}`).join('')}"/></svg></figure>`
}
