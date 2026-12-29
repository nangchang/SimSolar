// 탄생 모드의 조작 화면. 장 고르기, 설명과 근거의 종류, 지금 값, 시간 막대.
import { addSpace } from '../keys.js'
import { L, langLink, plural, setLangLink } from '../lang.js'
import { createMenu, hideButton } from '../menu.js'
import { NOW, SUN_BORN } from './model.js'
import { SOURCES, STORY, allHtml } from './text.js'
import { NARROW, ageText, claimHtml, drawPlay, num, rowsHtml, sinceText, ticksHtml, yearsText } from './words.js'

const fromNow = t => { const left = (NOW - t) / 100; return left < .005 ? L('지금', 'Today') : L(`지금부터 약 ${num(left, 3)}억 년 전`, `about ${yearsText(left * 1e8)} ago`) }

export function createUI({ root, state, line, head, run, seek, allRuns }) {
  const chapters = line.parts.filter(p => p.name), runs = head.made.tries.rocky[0], ui = document.createElement('div'), rocks = chapters.find(p => p.id === 'rocks').name
  ui.className = 'ui birth'
  if (run > 1) document.title += ` ${run}/${runs}` // 좁은 화면에서 목록을 접어도 몇 번 결과인지 보이게 제목에도 적는다
  ui.innerHTML = `
<div class="cols">
  <div class="side"><details class="panel list"><summary><h2>${document.title}</h2></summary><nav class="body" aria-label="${L('장 고르기', 'Choose a chapter')}"><a class="go" href="./">← ${L('지금의 태양계', 'The Solar System today')}</a>
    <ol>${chapters.map((p, k) => `<li><button type="button" data-chapter="${k}">${k + 1}. ${p.name}</button></li>`).join('')}</ol>
    <h3>${L('안쪽 행성의 다른 결과', 'Other results')}</h3>
    <p class="hint">${L(`안쪽 행성은 처음 자리를 바꿔 ${runs}번 계산했습니다. 지금은 ${run}번 결과입니다${run === 1 ? '(실제와 가장 닮은 것)' : ''}.`,
    `The inner planets were simulated ${runs} times from different starting positions. This is result ${run}${run === 1 ? ' (the closest match to reality)' : ''}.`)}</p>
    <a class="go" href="?run=${run % runs + 1}">${L('다른 결과 보기', 'See another result')} (${run}/${runs})</a>
    <button type="button" class="go" data-el="all">${L(`${runs}가지 결과 한눈에 보기`, `Compare all ${runs} results`)}</button>
    ${langLink}</nav></details></div>
  <div class="side"><details class="panel info"><summary><h2 data-el="name"></h2></summary><div class="body">
    <dl data-el="facts"></dl><div data-el="text"></div></div></details></div>
</div>
<section class="panel bar" aria-label="${L('시간 조절', 'Time controls')}">
  <div class="play"><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <div class="reel"><p><b data-el="age"></b><span data-el="ago"></span></p>
    <div class="track">${ticksHtml(chapters)}<input type="range" min="0" max="10000" step="20" data-el="place" aria-label="${L('시각', 'Time')}"></div>
    <div class="even" title="${L('고른 눈금으로 본 46억 년', '4.6 billion years on an even scale')}"><i data-el="even"></i></div></div>
  <label class="speed">${L('빠르기', 'Speed')} <select data-el="speed">${[.5, 1, 2, 4].map(x => `<option value="${x}"${x === 1 ? ' selected' : ''}>${x}${L('배', '×')}</option>`).join('')}</select></label>
  <button type="button" class="plain" data-el="credits">${L('근거', 'Sources')}</button>
  ${hideButton}
</section>
<dialog aria-labelledby="sources-title" closedby="any"><form method="dialog"><h2 id="sources-title">${L('근거와 만든 방법', 'Sources and methods')}</h2><button>${L('닫기', 'Close')}</button></form>${SOURCES(head)}</dialog>
<dialog aria-labelledby="all-title" closedby="any"><form method="dialog"><h2 id="all-title">${L(`${runs}가지 결과의 안쪽 행성`, `Inner planets in all ${runs} results`)}</h2><button>${L('닫기', 'Close')}</button></form>
  <p>${L(`원의 자리는 태양까지의 거리이고, 넓이는 무게입니다. 줄을 누르면 그 결과를 ‘${rocks}’ 장부터 봅니다.`, `Each circle’s position is its distance from the Sun, and its area is its mass. Select a row to watch that result from the chapter “${rocks}”.`)}</p>
  <div data-el="runs"></div>
  <p class="hint">${L(`처음 자리만 바꿔 ${runs}번 계산했습니다. 1번은 그 가운데 지금의 태양계와 가장 닮은 것을 골라 앞에 둔 것입니다. 맞춘 조건은 행성의 수와 간격, 무게, 궤도의 모양이 지금과 닮았는지 보는 여섯 가지 가운데 맞은 수입니다. ${runs}번으로는 이런 태양계가 생길 확률을 말할 수 없습니다. 거대 행성의 움직임은 모든 결과가 같습니다.`,
    `The simulation was run ${runs} times, changing only the starting positions. Result #1 is the one most like today’s Solar System, placed first. “Criteria met” counts how many of the six criteria a result meets; they check whether the number, spacing, masses and orbit shapes of the planets resemble today’s. ${runs} runs are not enough to say how likely a Solar System like ours is. The giant planets move the same way in every result.`)}</p></dialog>`
  root.replaceChildren(ui)
  setLangLink(ui)
  const all = sel => [...ui.querySelectorAll(sel)], el = Object.fromEntries(all('[data-el]').map(e => [e.dataset.el, e])), [sources, compare] = all('dialog')
  const narrow = matchMedia(NARROW)
  const layout = () => { for (const p of all('details')) p.open = !narrow.matches, p.name = narrow.matches ? 'sheet' : '' }
  layout()
  narrow.addEventListener('change', layout)

  const toggle = () => { if (!state.playing && state.s >= 1) state.s = 0; state.playing = !state.playing }
  el.play.onclick = toggle
  el.place.oninput = () => { state.playing = false; seek(el.place.value / 10000) }
  el.speed.onchange = () => { state.speed = +el.speed.value }
  el.credits.onclick = () => sources.showModal()
  el.all.onclick = async () => {
    compare.showModal()
    if (el.runs.querySelector('li')) return
    el.runs.textContent = L('결과를 받는 중입니다.', 'Loading the results.')
    try { el.runs.innerHTML = allHtml((await allRuns()).map(({ final, made }) => ({ final, close: made.rocky.close })), run) }
    catch (e) { console.error('다른 결과', e); el.runs.textContent = L('결과를 받지 못했습니다. 창을 닫고 다시 눌러 보세요.', 'The results could not be loaded. Close this window and try again.') }
  }
  for (const b of all('[data-chapter]')) b.onclick = () => {
    seek(chapters[b.dataset.chapter].s0 + 1e-6)
    state.playing = true
    if (narrow.matches) b.closest('details').open = false
  }
  addSpace(toggle, () => sources.open || compare.open)

  let drawn = -Infinity, at = null, chapter = null, playing = null
  const earths = x => L(`지구의 ${num(x)}배`, `${num(x)}× Earth`)
  const rows = f => rowsHtml([
    [L('태양과 원반의 질량', 'Mass of Sun and disk'), f.mass < 1 && L(`지금 태양의 ${num(f.mass * 100)}%`, `${num(f.mass * 100)}% of today’s Sun`)],
    [L('태양의 밝기', 'Sun’s brightness'), f.part.scene !== 'moon' && f.t >= SUN_BORN && L(`지금의 ${num(f.star.L)}배`, `${num(f.star.L)}× today`)],
    [L('태양의 표면 온도', 'Sun’s surface temp.'), f.part.scene !== 'moon' && f.t >= SUN_BORN && `${num(f.star.T, 3)} K`],
    [L('태양의 반지름', 'Sun’s radius'), f.part.scene !== 'moon' && f.t >= SUN_BORN && L(`지금의 ${num(f.star.R)}배`, `${num(f.star.R)}× today`)],
    [L('원반의 기체', 'Gas in the disk'), f.gas > 0 && L(`목성의 ${num(f.gas * 1047.6)}배`, `${num(f.gas * 1047.6)}× Jupiter`)],
    [L('태양으로 떨어지는 기체', 'Gas falling onto the Sun'), f.accretion > 0 && L(`100만 년에 목성 ${num(f.accretion * 1e6 * 1047.6)}개`, `${plural(num(f.accretion * 1e6 * 1047.6), 'Jupiter')} per million years`)],
    [L('눈선까지', 'Distance to snow line'), f.snow > 0 && `${num(f.snow)} AU`],
    [L('목성의 질량', 'Jupiter’s mass'), f.t > .02 && f.jupiter < 317 && earths(f.jupiter)],
    [L('안쪽의 천체', 'Inner bodies'), f.live > 0 && f.t > .1 && `${f.live}${L('개', '')}`],
    [L('그중 가장 무거운 것', 'Heaviest of these'), f.live > 0 && f.t > .1 && earths(f.biggest)],
    [L('남은 바깥 미행성', 'Outer planetesimals left'), f.icy > 0 && f.t >= 5 && L(`처음의 ${num(f.icy * 100)}%`, `${num(f.icy * 100)}% of the original`)],
    [L('충돌체의 질량', 'Impactor’s mass'), f.part.scene === 'moon' && earths(head.moon.impactor)],
    [L('부딪친 빠르기', 'Impact speed'), f.part.scene === 'moon' && L(`탈출 속도의 ${num(head.moon.speed)}배`, `${num(head.moon.speed)}× escape velocity`)],
  ].filter(r => r[1]))

  return {
    room: createMenu(ui).room,
    update(f) {
      if (playing !== state.playing) {
        playing = state.playing
        drawPlay(el.play, playing)
      }
      const now = performance.now()
      if (now - drawn < 100 || state.s === at) return // 멈춘 동안 다시 쓰면 고른 글이 풀린다
      drawn = now; at = state.s
      const k = chapters.findLastIndex(p => state.s >= p.s0), age = f.part.scene === 'moon' ? sinceText((f.t - head.moon.t) * 8766e6) : ageText(f.t)
      if (k !== chapter) {
        chapter = k
        for (const b of all('[data-chapter]')) b.setAttribute('aria-current', +b.dataset.chapter === k)
        el.name.textContent = chapters[k].name
        el.text.innerHTML = STORY[chapters[k].id](head, run).map(claimHtml).join('')
        el.text.closest('.body').scrollTop = 0
      }
      el.facts.innerHTML = rows(f)
      el.age.textContent = age
      el.ago.textContent = fromNow(f.t)
      el.place.setAttribute('aria-valuetext', `${age}, ${chapters[k].name}`)
      if (document.activeElement !== el.place || state.playing) el.place.value = Math.round(state.s * 10000)
      el.even.style.width = `${Math.max(0, f.t) / NOW * 100}%`
    },
  }
}
