// 두 화면의 글이 함께 쓰는 숫자, 때, 근거의 종류와 HTML 조각. 탄생 모드의 설명(text.js)까지 본 화면으로 딸려 가지 않게 따로 둔다.
import { EN, L, LANG, plural } from '../lang.js'

const formats = {} // toLocaleString 은 부를 때마다 형식을 새로 만들어 느리다
export const num = (x, d = 2) => (formats[d] ??= new Intl.NumberFormat(LANG, { maximumSignificantDigits: d, useGrouping: EN })).format(x)
// 근거의 종류: [화면에 적는 이름, 뜻]. 열쇠는 글(text.js)과 모양(style.css)이 함께 쓰므로 언어가 달라도 한국어 그대로다
export const KIND = {
  측정: [L('측정', 'Measured'), L('시료나 관측으로 잰 값', 'Measured from samples or observations')],
  모형: [L('모형', 'Model'), L('물리 모형으로 계산한 값', 'Calculated with a physical model')],
  가설: [L('가설', 'Hypothesis'), L('연구자마다 생각이 다른 것', 'Researchers disagree')],
  보기용: [L('보기용', 'Illustrative'), L('보기 쉽게 정하거나 만든 것', 'Chosen or made up for display')],
}
const yearsEn = years => {
  const y = years < 1e4 ? years : Number(years.toPrecision(3)), [size, word] = [[1e15, 'quadrillion '], [1e12, 'trillion '], [1e9, 'billion '], [1e6, 'million ']].find(([s]) => y >= s) ?? [1, '']
  return size > 1 ? `${num(y / size, 3)} ${word}years` : plural(num(Math.round(y), y < 1e4 ? 2 : 3), 'year')
}
export const yearsText = years => EN ? yearsEn(years) : years >= 1e12 ? `${num(years / 1e12, 3)}조 년` : years >= 1e8 ? `${num(years / 1e8, 3)}억 년` : years >= 1e4 ? `${num(years / 1e4, 3)}만 년` : `${num(Math.round(years), 2)}년`
export function ageText(t) { // t: 백만 년(CAI = 0)
  const years = Math.abs(t) * 1e6, text = yearsText(years)
  if (EN) return years < 50 ? 'When the first solids formed' : `${text} ${t < 0 ? 'before' : 'after'} the first solids`
  return years < 50 ? '첫 고체가 굳은 때' : t < 0 ? `첫 고체가 굳기 ${text} 전` : `첫 고체가 굳은 뒤 ${text}`
}
export function sinceText(hours) {
  const h = Math.abs(hours)
  if (EN) {
    const text = h < 1 ? plural(Math.round(h * 60), 'minute') : h < 48 ? plural(num(h), 'hour') : h < 24 * 60 ? plural(num(h / 24), 'day') : h < 24 * 700 ? plural(num(h / 24 / 30.4), 'month') : yearsEn(h / 8766)
    return `${text} ${hours < 0 ? 'before' : 'after'} the impact`
  }
  const text = h < 1 ? `${Math.round(h * 60)}분` : h < 48 ? `${num(h)}시간` : h < 24 * 60 ? `${num(h / 24)}일` : h < 24 * 700 ? `${num(h / 24 / 30.4)}달` : h < 8766e4 ? `${num(h / 8766)}년` : `${num(h / 8766e4)}만 년`
  return hours < 0 ? `충돌 ${text} 전` : `충돌 뒤 ${text}`
}
// ---- HTML 조각. 모양은 style.css 에 있다 ----
export const NARROW = '(max-width: 719.98px), (max-width: 1000px) and (orientation: portrait)' // 패널이 서랍이 되는 화면. style.css 와 같은 조건
export const badge = kind => `<abbr class="${kind}" title="${KIND[kind][1]}">${KIND[kind][0]}</abbr>`
export const claimHtml = ([kind, text]) => `<p class="claim">${badge(kind)}${text}</p>`
export const rowsHtml = rows => rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
export const ticksHtml = parts => parts.slice(1).map(p => `<i style="left:calc(8px + (100% - 16px) * ${p.s0.toFixed(5)})"></i>`).join('') // 시간 막대에서 장이 바뀌는 자리
export function drawPlay(button, playing) {
  const name = playing ? L('일시정지', 'Pause') : L('재생', 'Play')
  button.setAttribute('aria-label', name)
  button.title = `${name} (${L('스페이스', 'Space')})`
  button.querySelector('path').setAttribute('d', playing ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M6 3l11 7-11 7z')
}
