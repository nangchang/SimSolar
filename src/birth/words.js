// 두 화면의 글이 함께 쓰는 숫자, 때, 근거의 종류와 HTML 조각. 탄생 모드의 설명(text.js)까지 본 화면으로 딸려 가지 않게 따로 둔다.
const formats = {} // toLocaleString 은 부를 때마다 형식을 새로 만들어 느리다
export const num = (x, d = 2) => (formats[d] ??= new Intl.NumberFormat('ko', { maximumSignificantDigits: d, useGrouping: false })).format(x)
export const KIND = { 측정: '시료나 관측으로 잰 값', 모형: '물리 모형으로 계산한 값', 가설: '연구자마다 생각이 다른 것', 보기용: '보기 쉽게 정하거나 만든 것' }
export const yearsText = years => years >= 1e12 ? `${num(years / 1e12, 3)}조 년` : years >= 1e8 ? `${num(years / 1e8, 3)}억 년` : years >= 1e4 ? `${num(years / 1e4, 3)}만 년` : `${num(Math.round(years), 2)}년`
export function ageText(t) { // t: 백만 년(CAI = 0)
  const years = Math.abs(t) * 1e6, text = yearsText(years)
  return years < 50 ? '첫 고체가 굳은 때' : t < 0 ? `첫 고체가 굳기 ${text} 전` : `첫 고체가 굳은 뒤 ${text}`
}
export function sinceText(hours) {
  const h = Math.abs(hours), text = h < 1 ? `${Math.round(h * 60)}분` : h < 48 ? `${num(h)}시간` : h < 24 * 60 ? `${num(h / 24)}일` : h < 24 * 700 ? `${num(h / 24 / 30.4)}달` : h < 8766e4 ? `${num(h / 8766)}년` : `${num(h / 8766e4)}만 년`
  return hours < 0 ? `충돌 ${text} 전` : `충돌 뒤 ${text}`
}
// ---- HTML 조각. 모양은 style.css 에 있다 ----
export const NARROW = '(max-width: 719.98px), (max-width: 1000px) and (orientation: portrait)' // 패널이 서랍이 되는 화면. style.css 와 같은 조건
export const badge = kind => `<abbr class="${kind}" title="${KIND[kind]}">${kind}</abbr>`
export const claimHtml = ([kind, text]) => `<p class="claim">${badge(kind)}${text}</p>`
export const rowsHtml = rows => rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
export const ticksHtml = parts => parts.slice(1).map(p => `<i style="left:calc(8px + (100% - 16px) * ${p.s0.toFixed(5)})"></i>`).join('') // 시간 막대에서 장이 바뀌는 자리
export function drawPlay(button, playing) {
  button.setAttribute('aria-label', playing ? '일시정지' : '재생')
  button.title = `${playing ? '일시정지' : '재생'} (스페이스)`
  button.querySelector('path').setAttribute('d', playing ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M6 3l11 7-11 7z')
}
