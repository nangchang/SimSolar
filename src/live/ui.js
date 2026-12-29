// 실시간 목성과 토성의 조작 화면
import { addSpace } from '../keys.js'
import { EN, L, langLink, plural, setLangLink } from '../lang.js'
import { createMenu, hideButton } from '../menu.js'
import { NARROW, claimHtml, drawPlay, num } from '../birth/words.js'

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
export const elapsedText = hours => EN ? `${hours >= 24 ? `${plural(Math.floor(hours / 24), 'day')} ` : ''}${plural(Math.floor(hours % 24), 'hour')}` : `${hours >= 24 ? `${Math.floor(hours / 24)}일 ` : ''}${Math.floor(hours % 24)}시간`

export function createUI({ root, planet, state, restart }) {
  const about = PLANETS[planet]
  const ui = document.createElement('div')
  ui.className = 'ui live'
  ui.innerHTML = `
<div class="cols"><div class="side"><details class="panel info"><summary><h2>${L('실시간', 'Live')} ${about.name}</h2></summary><div class="body">
  <a class="go" href="./?focus=${planet}">← ${L('지금의 태양계', 'The Solar System today')}</a>
  <nav class="pair" aria-label="${L('행성', 'Planet')}">${Object.entries(PLANETS).map(([id, { name }]) => `<a class="go" href="${id}.html"${id === planet ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
  <p>${L('구름을 누르면 그 자리에 소용돌이가 생깁니다. 끌면 돌아가고, Enter 키를 누르면 보이는 면의 가운데에 생깁니다.', 'Click the clouds to create a vortex there. Drag to rotate the view, or press Enter to create one at the center of the visible side.')}</p>
  <fieldset><legend>${L('도는 방향', 'Spin direction')}</legend><div class="seg">${[[1, L('반시계', 'Counterclockwise')], [-1, L('시계', 'Clockwise')]].map(([v, name]) => `<label><input type="radio" name="spin" value="${v}"${v === state.spin ? ' checked' : ''}>${name}</label>`).join('')}</div></fieldset>
  <label class="slider"><span>${L('지름', 'Diameter')} <b data-el="sizeText"></b></span><input type="range" min="5000" max="20000" step="500" value="${state.sizeKm}" data-el="size"></label>
  <p class="hint">${L(`바람에 실려 떠다니며 서서히 약해져, 열흘이면 세기가 ${about.left}쯤 됩니다.`, `It drifts with the wind and slowly weakens, to about ${about.left} of its strength after ten days.`)}</p>
  <button type="button" data-el="restart">${L('처음부터 다시', 'Start over')}</button>
  ${claims(about).map(claimHtml).join('')}
  <p class="hint">${about.credit}</p>
  ${langLink}
</div></details></div></div>
<section class="panel bar" aria-label="${L('시간 조절', 'Time controls')}">
  <div class="play"><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <p class="passed">${L('흐른 시간', 'Elapsed')} <b data-el="passed"></b></p>
  <label class="speed">${L('빠르기', 'Speed')} <select data-el="rate">${[1, 3, 6, 12, 24].map(r => `<option value="${r}"${r === state.rate ? ' selected' : ''}>${L(`${r}시간/초`, `${plural(r, 'hour')}/s`)}</option>`).join('')}</select></label>
  ${hideButton}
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
  const size = () => { state.sizeKm = +el.size.value; el.sizeText.textContent = L(`${num(state.sizeKm / 1000, 3)}천 km · 지구의 ${num(state.sizeKm / EARTH_KM)}배`, `${num(state.sizeKm, 3)} km · ${num(state.sizeKm / EARTH_KM)}× Earth`) }
  el.size.oninput = size
  size()
  for (const r of ui.querySelectorAll('[name=spin]')) r.onchange = () => { state.spin = +r.value }
  addSpace(toggle, () => false)
  const notice = ui.querySelector('.notice')
  if (narrow.matches) notice.textContent = L('구름을 누르면 그 자리에 소용돌이가 생깁니다.', 'Tap the clouds to create a vortex there.') // 설명이 접혀 있어 보이지 않는다
  let playing = null, passed = null
  return {
    room: createMenu(ui).room,
    made() { notice.textContent = '' },
    update(hours) {
      if (playing !== state.playing) drawPlay(el.play, playing = state.playing)
      const text = elapsedText(hours)
      if (text !== passed) el.passed.textContent = passed = text
    },
  }
}
