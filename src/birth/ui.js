// 탄생 모드의 조작 화면. 장 고르기, 설명과 근거의 종류, 지금 값, 시간 막대.
import { NOW, SUN_BORN } from './model.js'
import { SOURCES, STORY } from './text.js'

const num = (x, d = 2) => x.toLocaleString('ko', { maximumSignificantDigits: d, useGrouping: false })
export const KIND = { 측정: '시료나 관측으로 잰 값', 모형: '물리 모형으로 계산한 값', 가설: '연구자마다 생각이 다른 것', 보기용: '보기 쉽게 정하거나 만든 것' }
export const yearsText = years => years >= 1e8 ? `${num(years / 1e8, 3)}억 년` : years >= 1e4 ? `${num(years / 1e4, 3)}만 년` : `${num(Math.round(years), 2)}년`
export function ageText(t) { // t: 백만 년(CAI = 0)
  const years = Math.abs(t) * 1e6, text = yearsText(years)
  return years < 50 ? '첫 고체가 굳은 때' : t < 0 ? `첫 고체가 굳기 ${text} 전` : `첫 고체가 굳은 뒤 ${text}`
}
export function sinceText(hours) {
  const h = Math.abs(hours), text = h < 1 ? `${Math.round(h * 60)}분` : h < 48 ? `${num(h)}시간` : h < 24 * 60 ? `${num(h / 24)}일` : h < 24 * 700 ? `${num(h / 24 / 30.4)}달` : h < 8766e4 ? `${num(h / 8766)}년` : `${num(h / 8766e4)}만 년`
  return hours < 0 ? `충돌 ${text} 전` : `충돌 뒤 ${text}`
}
const fromNow = t => { const left = (NOW - t) / 100; return left < .005 ? '지금' : `지금부터 약 ${num(left, 3)}억 년 전` }

export function createUI({ root, state, line, head, run, seek }) {
  const chapters = line.parts.filter(p => p.name), runs = head.made.tries.rocky[0], ui = document.createElement('div')
  ui.className = 'ui birth'
  if (run > 1) document.title = `태양계의 탄생 ${run}/${runs}` // 좁은 화면에서 목록을 접어도 몇 번 결과인지 보이게 제목에도 적는다
  ui.innerHTML = `
<div class="cols">
  <div class="side"><details class="panel list"><summary><h2>${document.title}</h2></summary><nav class="body" aria-label="장 고르기"><a class="go" href="./">← 지금의 태양계</a>
    <a class="go" href="?run=${run % runs + 1}">다른 결과 보기 (${run}/${runs})</a>
    <ol>${chapters.map((p, k) => `<li><button type="button" data-chapter="${k}">${k + 1}. ${p.name}</button></li>`).join('')}</ol>
    <p class="hint">안쪽 행성은 처음 자리를 바꿔 ${runs}번 계산했습니다. 지금은 ${run}번 결과입니다${run === 1 ? '(실제와 가장 닮은 것)' : ''}.</p></nav></details></div>
  <div class="side"><details class="panel info"><summary><h2 data-el="name"></h2></summary><div class="body">
    <dl data-el="facts"></dl><div data-el="text"></div></div></details></div>
</div>
<section class="panel bar" aria-label="시간 조절">
  <div class="play"><button type="button" class="round" data-el="play"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg></button></div>
  <div class="reel"><p><b data-el="age"></b><span data-el="ago"></span></p>
    <div class="track">${chapters.slice(1).map(p => `<i style="left:calc(8px + (100% - 16px) * ${p.s0.toFixed(5)})"></i>`).join('')}<input type="range" min="0" max="10000" step="20" data-el="place" aria-label="시각"></div>
    <div class="even" title="고른 눈금으로 본 46억 년"><i data-el="even"></i></div></div>
  <label class="speed">빠르기 <select data-el="speed"><option value=".5">0.5배</option><option value="1" selected>1배</option><option value="2">2배</option><option value="4">4배</option></select></label>
  <button type="button" class="plain" data-el="credits">근거</button>
</section>
<dialog aria-labelledby="sources-title" closedby="any"><form method="dialog"><h2 id="sources-title">근거와 만든 방법</h2><button>닫기</button></form>${SOURCES(head)}</dialog>`
  root.replaceChildren(ui)
  const all = sel => [...ui.querySelectorAll(sel)], el = Object.fromEntries(all('[data-el]').map(e => [e.dataset.el, e])), dialog = ui.querySelector('dialog')
  const narrow = matchMedia('(max-width: 719.98px), (max-width: 1000px) and (orientation: portrait)')
  const layout = () => { for (const p of all('details')) p.open = !narrow.matches, p.name = narrow.matches ? 'sheet' : '' }
  layout()
  narrow.addEventListener('change', layout)

  const toggle = () => { if (!state.playing && state.s >= 1) state.s = 0; state.playing = !state.playing }
  el.play.onclick = toggle
  el.place.oninput = () => { state.playing = false; seek(el.place.value / 10000) }
  el.speed.onchange = () => { state.speed = +el.speed.value }
  el.credits.onclick = () => dialog.showModal()
  for (const b of all('[data-chapter]')) b.onclick = () => {
    seek(chapters[b.dataset.chapter].s0 + 1e-6)
    state.playing = true
    if (narrow.matches) b.closest('details').open = false
  }
  let byPointer = false
  addEventListener('pointerdown', () => { byPointer = true }, true)
  addEventListener('keydown', e => {
    if (e.key === 'Tab') byPointer = false
    if (e.key !== ' ' || dialog.open || e.target.closest('select') || (!byPointer && e.target.closest('button,summary,a'))) return
    e.preventDefault()
    if (!e.repeat) toggle()
  })

  let drawn = -Infinity, at = null, chapter = null, playing = null
  const rows = f => [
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
  ].filter(r => r[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')

  return {
    update(f) {
      if (playing !== state.playing) {
        playing = state.playing
        el.play.setAttribute('aria-label', playing ? '일시정지' : '재생')
        el.play.title = `${playing ? '일시정지' : '재생'} (스페이스)`
        el.play.querySelector('path').setAttribute('d', playing ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M6 3l11 7-11 7z')
      }
      const now = performance.now()
      if (now - drawn < 100 || state.s === at) return // 멈춘 동안 다시 쓰면 고른 글이 풀린다
      drawn = now; at = state.s
      const k = chapters.findLastIndex(p => state.s >= p.s0), age = f.part.scene === 'moon' ? sinceText((f.t - head.moon.t) * 8766e6) : ageText(f.t)
      if (k !== chapter) {
        chapter = k
        for (const b of all('[data-chapter]')) b.setAttribute('aria-current', +b.dataset.chapter === k)
        el.name.textContent = chapters[k].name
        el.text.innerHTML = STORY[chapters[k].id](head, run).map(([kind, text]) => `<p class="claim"><abbr class="${kind}" title="${KIND[kind]}">${kind}</abbr>${text}</p>`).join('')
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
