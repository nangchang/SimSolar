// 실시간 목성, 토성, 태양, 지구의 조작 화면
import { addSpace } from '../keys.js'
import { EN, L, plural, setLangLink } from '../lang.js'
import { appTools, createMenu } from '../menu.js'
import { EARTH } from './earth/words.js'
import { NARROW, claimHtml, drawPlay, num, rowsHtml } from '../birth/words.js'

const EARTH_KM = 12742
const PLANETS = {
  jupiter: { name: L('목성', 'Jupiter'), left: L('절반', 'half'), winds: L('허블 우주망원경', 'the Hubble Space Telescope'), held: L('대적점과 이름 있는 타원은', 'The Great Red Spot and the named ovals'),
    credit: L('풍속: Tollefson 외(2017), 구름: Solar System Scope, NASA/ESA HST OPAL(A. Simon). 모두 CC BY 4.0이고 고쳐 썼습니다.', 'Winds: Tollefson et al. (2017). Clouds: Solar System Scope, NASA/ESA HST OPAL (A. Simon). All CC BY 4.0, modified.') },
  saturn: { name: L('토성', 'Saturn'), left: L('4분의 1', 'a quarter'), winds: L('카시니 탐사선', 'the Cassini spacecraft'), held: L('북극의 육각형과 이름 있는 타원은', 'The north polar hexagon and the named ovals'),
    credit: L('풍속: García-Melendo 외(2011, NASA PDS), 구름: Solar System Scope, NASA/ESA HST OPAL(A. Simon). 구름은 CC BY 4.0이고 고쳐 썼습니다.', 'Winds: García-Melendo et al. (2011, NASA PDS). Clouds: Solar System Scope, NASA/ESA HST OPAL (A. Simon). The clouds are CC BY 4.0, modified.') },
}
const claims = ({ name, winds, held }) => [
  ['모형', L(`구름층의 소용돌이를 이 화면에서 계속 새로 계산합니다. ${winds}으로 잰 풍속 위에서 푸는 2차원 모형이라, 위아래로 솟는 구름은 없습니다.`,
    `The vortices in the cloud layer are computed live on this page. It is a two-dimensional model running on wind speeds measured with ${winds}, so no clouds rise or sink.`)],
  ['보기용', L(`특정한 날짜의 ${name}이 아니며 시간을 되돌릴 수 없습니다. ${held} 제자리에 붙들어 둡니다. 구름의 무늬는 흐르다 뭉개지지 않게 하루마다 미리 만들어 둔 그림으로 조금씩 갈아 주고, 가까이서 보이는 가는 결도 그 그림에서 따왔습니다. 새 소용돌이에 섞은 흰 구름은 알아보기 쉽게 넣은 것입니다.`,
    `This is not ${name} on any particular date, and time cannot be reversed. ${held} are held in place. To keep the cloud patterns from smearing as they flow, they are gradually refreshed each day from images made in advance, and the fine texture seen up close comes from the same images. The white cloud mixed into a new vortex is there to make it easy to spot.`)],
]
const SUN = {
  name: L('태양', 'Sun'), tapped: L('표면을 누르면 그 자리에 흑점 무리가 생깁니다.', 'Tap the surface to create a sunspot group there.'),
  intro: L('표면을 누르면 그 자리에 흑점 무리가 생깁니다. 끌면 돌아가고, Enter 키를 누르면 보이는 면의 가운데에 생깁니다.', 'Click the surface to create a sunspot group there. Drag to rotate the view, or press Enter to create one at the center of the visible side.'),
  views: [['visible', L('가시광', 'Visible light')], ['magnetic', L('자기장', 'Magnetic field')]],
  legend: L('새 무리의 극성', 'Polarity of the new group'), turns: [[1, L('보통', 'Usual')], [-1, L('거꾸로', 'Reversed')]],
  rows: f => sunRows(f),
  size: { key: 'sizeKm', text: v => sizeText(v, `${num(v / 1e4, 3)}만`), label: L('폭', 'Width'), min: 40000, max: 160000, step: 5000 },
  hint: L('흑점은 며칠에서 몇 주 만에 흩어지고, 남은 자기장은 몇 년에 걸쳐 극으로 옮겨 갑니다. 자기장 화면에서 금색은 나오는 쪽(+), 파란색은 들어가는 쪽(−)입니다. 적도 가까이에 거꾸로 된 무리를 만들면 극에 쌓이는 자기장이 조금 약해집니다.', 'Sunspots break up in days to weeks, and the field they leave behind drifts to the poles over years. In the magnetic view, gold is field coming out (+) and blue is field going in (−). A reversed group near the equator slightly weakens the field that builds up at the poles.'),
  rates: [6, 24, 48, 120, 360, 720], rateText: r => r < 24 ? L(`${r}시간/초`, `${plural(r, 'hour')}/s`) : L(`${r / 24}일/초`, `${plural(r / 24, 'day')}/s`),
  claims: [
    ['측정', L('2025년 3월에 SDO 위성이 잰 자기장 지도에서 출발합니다.', 'It starts from a map of the magnetic field measured by the SDO spacecraft in March 2025.')],
    ['모형', L('그 뒤로는 자기장이 자전에 끌려 늘어지고, 대류에 흩어지고, 극으로 흘러가는 것을 이 화면에서 계속 새로 계산합니다. 새 흑점 무리는 11년 주기의 평균 통계에 맞춰 아무 데나 생깁니다. 실제로 앞으로 생길 흑점의 예보가 아닙니다.', 'From there, this page keeps computing how rotation stretches the field, convection scatters it and a slow flow carries it to the poles. New sunspot groups appear at random, following the average statistics of the 11-year cycle. This is not a forecast of real sunspots.')],
    ['보기용', L('흑점과 밝은 무늬의 잔모양, 자기장 화면의 그물 무늬는 자기장의 세기에 맞춰 만든 것이고, 가까이서 보이는 쌀알무늬는 움직이지 않는 그림입니다. 표면과 함께 도는 자리에서 보므로 태양이 도는 것은 보이지 않습니다. 플레어와 자기 고리는 여기서 계산하지 않습니다.', 'The fine shapes of the spots and bright patches, and the mesh in the magnetic view, are made up to match the field strength. The granules seen up close are a still pattern. You are watching from a spot that turns with the surface, so the rotation itself is not visible. Flares and magnetic loops are not computed here.')],
  ],
  credit: L('출발 자기장: NASA/SDO와 HMI 과학팀. 계산값: Jiang 외(2011).', 'Starting field: courtesy of NASA/SDO and the HMI science team. Model values: Jiang et al. (2011).'),
}
const sizeText = (v, korean) => L(`${korean} km · 지구의 ${num(v / EARTH_KM)}배`, `${num(v, 3)} km · ${num(v / EARTH_KM)}× Earth`)
const gauss = b => `${b < 0 ? '−' : '+'}${Math.abs(b).toFixed(1)} G`
export const sunRows = ({ cycle, north, south }) => [
  [L('활동 주기', 'Solar cycle'), L(`${25 + Math.floor(cycle)}주기 ${Math.floor(cycle % 1 * 11) + 1}년째`, `Cycle ${25 + Math.floor(cycle)}, year ${Math.floor(cycle % 1 * 11) + 1}`)],
  [L('북극의 자기장', 'North polar field'), gauss(north)], [L('남극의 자기장', 'South polar field'), gauss(south)],
]
const planetAbout = p => ({
  ...p, tapped: L('구름을 누르면 그 자리에 소용돌이가 생깁니다.', 'Tap the clouds to create a vortex there.'),
  intro: L('구름을 누르면 그 자리에 소용돌이가 생깁니다. 끌면 돌아가고, Enter 키를 누르면 보이는 면의 가운데에 생깁니다.', 'Click the clouds to create a vortex there. Drag to rotate the view, or press Enter to create one at the center of the visible side.'),
  legend: L('도는 방향', 'Spin direction'), turns: [[1, L('반시계', 'Counterclockwise')], [-1, L('시계', 'Clockwise')]],
  size: { key: 'sizeKm', text: v => sizeText(v, `${num(v / 1000, 3)}천`), label: L('지름', 'Diameter'), min: 5000, max: 20000, step: 500 },
  hint: L(`바람에 실려 떠다니며 서서히 약해져, 열흘이면 세기가 ${p.left}쯤 됩니다.`, `It drifts with the wind and slowly weakens, to about ${p.left} of its strength after ten days.`),
  rates: [1, 3, 6, 12, 24], rateText: r => L(`${r}시간/초`, `${plural(r, 'hour')}/s`), claims: claims(p),
})
const ALL = { sun: SUN, earth: EARTH, jupiter: planetAbout(PLANETS.jupiter), saturn: planetAbout(PLANETS.saturn) }
export const elapsedText = hours => hours >= 24 * 365.25 ? yearsAndDays(hours / 24) : EN ? `${hours >= 24 ? `${plural(Math.floor(hours / 24), 'day')} ` : ''}${plural(Math.floor(hours % 24), 'hour')}` : `${hours >= 24 ? `${Math.floor(hours / 24)}일 ` : ''}${Math.floor(hours % 24)}시간`

function yearsAndDays(days) { const years = Math.floor(days / 365.25), rest = Math.floor(days - years * 365.25); return EN ? `${plural(years, 'year')} ${plural(rest, 'day')}` : `${years}년 ${rest}일` }

// change(key): modes 의 sliders 나 choices 를 바꿨다. 조작이 다른 보기로 넘어가면 'view'
export function createUI({ root, planet, state, restart, change }) {
  const about = ALL[planet], modes = Object.values(about.modes ?? { one: about }), modeNow = () => modes.find(m => !about.modes || m.views.includes(state.view)), slider = ({ key, label, min, max, step }) => `<label class="slider"><span>${label} <b data-text="${key}"></b></span><input type="range" min="${min}" max="${max}" step="${step}" value="${state[key]}" data-key="${key}"></label>`, seg = (name, list, now) => `<div class="seg">${list.map(([v, text]) => `<label><input type="radio" name="${name}" value="${v}"${v === now ? ' checked' : ''}>${text}</label>`).join('')}</div>`
  const ui = document.createElement('div')
  ui.className = 'ui live'
  ui.innerHTML = `
<div class="cols"><div class="side"><details class="panel info"><summary><h2>${L('실시간', 'Live')} ${about.name}</h2></summary><div class="body">
  <a class="go" href="./?focus=${planet}">← ${L('지금의 태양계', 'The Solar System today')}</a>
  <nav class="bodies" aria-label="${L('천체', 'Body')}">${Object.entries(ALL).map(([id, { name }]) => `<a class="go" href="${id}.html"${id === planet ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
  ${modes.map(m => `<p data-mode>${m.intro}</p>`).join('')}
  ${about.views ? `<fieldset><legend>${L('보기', 'View')}</legend>${seg('view', about.views, state.view)}</fieldset>` : ''}
  ${modes.map(m => `<div data-mode>${m.legend ? `<fieldset><legend>${m.legend}</legend>${seg('spin', m.turns, state.spin)}</fieldset>` : ''}${[m.size, ...m.sliders ?? []].filter(Boolean).map(slider).join('')}${(m.choices ?? []).map(c => `<fieldset><legend>${c.label}</legend>${seg(c.key, c.list, state[c.key])}</fieldset>`).join('')}</div>`).join('')}
  <dl data-el="facts"></dl><div data-el="more"></div>
  <button type="button" data-el="restart">${L('처음부터 다시', 'Start over')}</button>
  ${modes.map(m => `<p class="hint" data-mode>${m.hint}</p>`).join('')}
  ${about.claims.map(claimHtml).join('')}
  <p class="hint">${about.credit}</p>
</div></details></div></div>
<section class="panel bar" aria-label="${L('시간 조절', 'Time controls')}">
  <div class="play"><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <p class="passed">${L('흐른 시간', 'Elapsed')} <b data-el="passed"></b></p>
  <label class="speed">${L('빠르기', 'Speed')} <select data-el="rate"></select></label>
  ${appTools}
</section>
<p class="notice" role="status"></p>`
  root.replaceChildren(ui)
  setLangLink(ui)
  const el = Object.fromEntries([...ui.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e])), panel = ui.querySelector('details'), narrow = matchMedia(NARROW)
  const layout = () => { panel.open = !narrow.matches }
  layout()
  narrow.addEventListener('change', layout)
  const toggle = () => { state.playing = !state.playing }
  el.play.onclick = toggle
  el.rate.onchange = () => { state.rate = +el.rate.value }
  el.restart.onclick = restart
  const shows = {}
  for (const { key, text } of modes.flatMap(m => [m.size, ...m.sliders ?? []]).filter(Boolean)) {
    const input = ui.querySelector(`[data-key=${key}]`), show = () => { ui.querySelector(`[data-text=${key}]`).textContent = text(state[key] = +input.value) }
    input.oninput = () => { show(); change?.(key) }
    shows[key] = show
    show()
  }
  for (const { key } of modes.flatMap(m => m.choices ?? [])) for (const r of ui.querySelectorAll(`[name=${key}]`)) r.onchange = () => { state[key] = +r.value; change?.(key) }
  for (const r of ui.querySelectorAll('[name=spin]')) r.onchange = () => { state.spin = +r.value }
  for (const r of ui.querySelectorAll('[name=view]')) r.onchange = () => { state.view = r.value; enter() }
  addSpace(toggle, () => false)
  const notice = ui.querySelector('.notice')
  let playing = null, passed = null, shown = '', extra = '', mode = null, timer = 0
  const rates = new Map(modes.map(m => [m, about.modes ? m.rate : state.rate])) // 하늘과 바다는 고른 빠르기를 따로 기억한다
  function enter() { // 보기가 바뀌었다
    const m = modeNow()
    if (m === mode) return
    const first = !mode
    if (mode) rates.set(mode, state.rate)
    mode = m
    state.rate = rates.get(m)
    el.rate.innerHTML = m.rates.map(r => `<option value="${r}"${r === state.rate ? ' selected' : ''}>${m.rateText(r)}</option>`).join('')
    ui.querySelectorAll('[data-mode]').forEach((e, k) => { e.hidden = modes[k % modes.length] !== m }) // 설명, 조작, 도움말이 보기의 차례대로 놓여 있다
    clearTimeout(timer)
    notice.textContent = narrow.matches ? m.tapped : '' // 설명이 접혀 있어 보이지 않는다
    if (!first) change?.('view')
  }
  enter()
  return {
    room: createMenu(ui).room,
    made() { clearTimeout(timer); notice.textContent = '' },
    say(text) { clearTimeout(timer); notice.textContent = text; timer = setTimeout(() => { notice.textContent = '' }, 5000) },
    slide(key, v) { ui.querySelector(`[data-key=${key}]`).value = v; shows[key]() }, // 막대를 옮긴다
    pace(rate) { state.rate = +(el.rate.value = rate) }, // 빠르기를 바꾼다
    update(hours, facts, html = '') { // facts: 태양의 주기와 극 자기장, 또는 이름과 값의 목록. html: 그 아래의 그림
      if (playing !== state.playing) drawPlay(el.play, playing = state.playing)
      const text = elapsedText(hours >= 720 && mode.rate > 24 ? 24 * Math.floor(hours / 24) : hours)
      if (text !== passed) el.passed.textContent = passed = text
      const rows = facts ? rowsHtml(about.rows?.(facts) ?? facts) : ''
      if (rows !== shown) el.facts.innerHTML = shown = rows
      if (html !== extra) el.more.innerHTML = extra = html
    },
  }
}
