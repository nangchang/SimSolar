// 탄생 모드의 조작 화면. 장 고르기, 설명과 근거의 종류, 지금 값, 시간 막대.
import { addSpace } from '../keys.js'
import { NOW, SUN_BORN } from './model.js'
import { SOURCES, STORY, allHtml } from './text.js'
import { NARROW, ageText, claimHtml, drawPlay, num, rowsHtml, sinceText, ticksHtml } from './words.js'

const fromNow = t => { const left = (NOW - t) / 100; return left < .005 ? '지금' : `지금부터 약 ${num(left, 3)}억 년 전` }

export function createUI({ root, state, line, head, run, seek, allRuns }) {
  const chapters = line.parts.filter(p => p.name), runs = head.made.tries.rocky[0], ui = document.createElement('div')
  ui.className = 'ui birth'
  if (run > 1) document.title = `태양계의 탄생 ${run}/${runs}` // 좁은 화면에서 목록을 접어도 몇 번 결과인지 보이게 제목에도 적는다
  ui.innerHTML = `
<div class="cols">
  <div class="side"><details class="panel list"><summary><h2>${document.title}</h2></summary><nav class="body" aria-label="장 고르기"><a class="go" href="./">← 지금의 태양계</a>
    <a class="go" href="?run=${run % runs + 1}">다른 결과 보기 (${run}/${runs})</a>
    <button type="button" class="go" data-el="all">${runs}가지 결과 한눈에 보기</button>
    <ol>${chapters.map((p, k) => `<li><button type="button" data-chapter="${k}">${k + 1}. ${p.name}</button></li>`).join('')}</ol>
    <p class="hint">안쪽 행성은 처음 자리를 바꿔 ${runs}번 계산했습니다. 지금은 ${run}번 결과입니다${run === 1 ? '(실제와 가장 닮은 것)' : ''}.</p></nav></details></div>
  <div class="side"><details class="panel info"><summary><h2 data-el="name"></h2></summary><div class="body">
    <dl data-el="facts"></dl><div data-el="text"></div></div></details></div>
</div>
<section class="panel bar" aria-label="시간 조절">
  <div class="play"><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <div class="reel"><p><b data-el="age"></b><span data-el="ago"></span></p>
    <div class="track">${ticksHtml(chapters)}<input type="range" min="0" max="10000" step="20" data-el="place" aria-label="시각"></div>
    <div class="even" title="고른 눈금으로 본 46억 년"><i data-el="even"></i></div></div>
  <label class="speed">빠르기 <select data-el="speed"><option value=".5">0.5배</option><option value="1" selected>1배</option><option value="2">2배</option><option value="4">4배</option></select></label>
  <button type="button" class="plain" data-el="credits">근거</button>
</section>
<dialog aria-labelledby="sources-title" closedby="any"><form method="dialog"><h2 id="sources-title">근거와 만든 방법</h2><button>닫기</button></form>${SOURCES(head)}</dialog>
<dialog aria-labelledby="all-title" closedby="any"><form method="dialog"><h2 id="all-title">${runs}가지 결과의 안쪽 행성</h2><button>닫기</button></form>
  <p>원의 자리는 태양까지의 거리이고, 넓이는 무게입니다. 줄을 누르면 그 결과를 ‘${chapters.find(p => p.id === 'rocks').name}’ 장부터 봅니다.</p>
  <div data-el="runs"></div>
  <p class="hint">처음 자리만 바꿔 ${runs}번 계산했습니다. 1번은 그 가운데 지금의 태양계와 가장 닮은 것을 골라 앞에 둔 것입니다. 맞춘 조건은 행성의 수와 간격, 무게, 궤도의 모양이 지금과 닮았는지 보는 여섯 가지 가운데 맞은 수입니다. ${runs}번으로는 이런 태양계가 생길 확률을 말할 수 없습니다. 거대 행성의 움직임은 모든 결과가 같습니다.</p></dialog>`
  root.replaceChildren(ui)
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
    el.runs.textContent = '결과를 받는 중입니다.'
    try { el.runs.innerHTML = allHtml((await allRuns()).map(({ final, made }) => ({ final, close: made.rocky.close })), run) }
    catch (e) { console.error('다른 결과', e); el.runs.textContent = '결과를 받지 못했습니다. 창을 닫고 다시 눌러 보세요.' }
  }
  for (const b of all('[data-chapter]')) b.onclick = () => {
    seek(chapters[b.dataset.chapter].s0 + 1e-6)
    state.playing = true
    if (narrow.matches) b.closest('details').open = false
  }
  addSpace(toggle, () => sources.open || compare.open)

  let drawn = -Infinity, at = null, chapter = null, playing = null
  const rows = f => rowsHtml([
    ['태양과 원반의 질량', f.mass < 1 && `지금 태양의 ${num(f.mass * 100)}%`],
    ['태양의 밝기', f.part.scene !== 'moon' && f.t >= SUN_BORN && `지금의 ${num(f.star.L)}배`],
    ['태양의 표면 온도', f.part.scene !== 'moon' && f.t >= SUN_BORN && `${num(f.star.T, 3)} K`],
    ['태양의 반지름', f.part.scene !== 'moon' && f.t >= SUN_BORN && `지금의 ${num(f.star.R)}배`],
    ['원반의 기체', f.gas > 0 && `목성의 ${num(f.gas * 1047.6)}배`],
    ['태양으로 떨어지는 기체', f.accretion > 0 && `100만 년에 목성 ${num(f.accretion * 1e6 * 1047.6)}개`],
    ['눈선까지', f.snow > 0 && `${num(f.snow)} AU`],
    ['목성의 질량', f.t > .02 && f.jupiter < 317 && `지구의 ${num(f.jupiter)}배`],
    ['안쪽의 천체', f.live > 0 && f.t > .1 && `${f.live}개`],
    ['그중 가장 무거운 것', f.live > 0 && f.t > .1 && `지구의 ${num(f.biggest)}배`],
    ['남은 바깥 미행성', f.icy > 0 && f.t >= 5 && `처음의 ${num(f.icy * 100)}%`],
    ['충돌체의 질량', f.part.scene === 'moon' && `지구의 ${num(head.moon.impactor)}배`],
    ['부딪친 빠르기', f.part.scene === 'moon' && `탈출 속도의 ${num(head.moon.speed)}배`],
  ].filter(r => r[1]))

  return {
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
