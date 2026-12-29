// 화면의 언어. 페이지를 열 때 한 번 정하고, 바꿀 때는 ?lang= 을 붙여 다시 연다. 그래서 어느 파일이든 처음부터 정해진 언어로 글을 만들 수 있다.
// 글은 쓰는 자리에 L('한국어', 'English') 로 나란히 적는다. 한쪽을 고치면 다른 쪽도 고친다.
function choose() {
  if (typeof document === 'undefined') return 'ko' // 브라우저 밖(테스트). Node 에도 navigator.language 가 있어 그것으로는 가릴 수 없다
  const known = lang => ['ko', 'en'].includes(lang) && lang, asked = known(new URLSearchParams(location.search).get('lang'))
  try { // 저장소를 막은 브라우저에서는 읽기만 해도 오류가 난다
    if (asked) localStorage.setItem('lang', asked)
    else if (known(localStorage.getItem('lang'))) return localStorage.getItem('lang')
  } catch {}
  return asked || (navigator.language.startsWith('ko') ? 'ko' : 'en')
}
export const LANG = choose(), EN = LANG === 'en'
export const L = (ko, en) => EN ? en : ko
export const plural = (count, word) => `${count} ${word}${`${count}` === '1' ? '' : 's'}` // 영어에서만 쓴다. count 는 다듬은 글이어도 된다

// 같은 화면을 다른 언어로 여는 단추. query: 이어서 보일 장면의 주소 매개변수
const swap = query => { const q = new URLSearchParams(query); q.set('lang', L('en', 'ko')); return `?${q}` }
export const langLink = `<a data-lang lang="${L('en', 'ko')}" href="" title="${L('English', '한국어')}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM2 10h16M10 2c-4.5 5-4.5 11 0 16 4.5-5 4.5-11 0-16z"/></svg><span>${L('English', '한국어')}</span></a>`
// 누르는 때의 장면으로 가게 query() 는 누를 때 묻는다. 화면을 만드는 동안에는 아직 장면이 없다
export function setLangLink(root, query = () => location.search) {
  const a = root.querySelector('[data-lang]')
  a.href = swap(location.search)
  a.addEventListener('click', () => { a.href = swap(query()) })
}

if (typeof document !== 'undefined') {
  document.documentElement.lang = LANG
  if (EN) for (const e of document.querySelectorAll('[data-en]')) e.tagName === 'CANVAS' ? e.setAttribute('aria-label', e.dataset.en) : e.textContent = e.dataset.en // HTML 에 적힌 글
}
