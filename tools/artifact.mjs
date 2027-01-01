// 빌드한 dist/ 를 공개 아티팩트(claude.ai)에 올릴 모양으로 그 자리에서 바꾼다. 게시는 하지 않는다.
// 사용: npm run build && node tools/artifact.mjs [폴더]
// 섬네일 thumb.jpg 는 아티팩트에만 있으므로, 올릴 때 지우지 않는다.
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2] ?? join(import.meta.dirname, '../dist')
const SHIM = `<script>/* 공개 링크로는 .bin 과 .glb 가 전달되지 않아, 같은 내용을 담은 .json 을 받아 푼다 */{const f=fetch.bind(window);window.fetch=async(u,o)=>{const p=String(u.url??u);if(!/\\.(bin|glb)$/.test(p))return f(u,o);const r=await f(p+'.json');if(!r.ok)return r;const s=atob(await r.json()),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return new Response(b)}}</script>\n  `
const HEAD = `<title>Solar System Simulator</title>
  <meta name="claude:search" content="Interactive 3D Solar System simulator in English and Korean. Pick a date and time to see where the Sun, planets, moons, dwarf planets and spacecraft are. Follow any of them, fly freely, or jump to eclipses and solar flares. Watch the Solar System form and see its far future, and click the clouds of a live Jupiter or Saturn to make vortices, or a live Sun to make sunspots. Dark space view with moving clouds, rings and spacecraft paths. Also known as a planetarium, orrery or space explorer.">
  <link rel="artifact-thumbnail" href="thumb.jpg">`
const HIDE = `  <style>[data-el=share] { display: none }</style><!-- 아티팩트는 주소의 물음표 뒤를 페이지에 넘기지 않아 장면 주소를 쓸 수 없다 -->\n</head>`
// 첫 a 를 b 로 바꾼다. 없으면(이미 바꿨거나 HTML 이 달라졌으면) 멈춘다
const swap = (text, a, b) => { if (!text.includes(a)) throw new Error(`찾지 못함: ${a}`); return text.replace(a, () => b) }

const pages = ['index', 'birth', 'earth', 'jupiter', 'saturn', 'sun'].map(name => {
  const file = join(dir, `${name}.html`), text = swap(readFileSync(file, 'utf8'), '<script type="module"', `${SHIM}<script type="module"`) // 받는 코드보다 먼저 돌게
  return [file, name === 'index' ? swap(swap(text, '<title data-en="Solar System Simulator">태양계 시뮬레이터</title>', HEAD), '</head>', HIDE) : text]
})
for (const [file, text] of pages) writeFileSync(file, text)
for (const name of readdirSync(dir, { recursive: true }).filter(f => /\.(bin|glb)$/.test(f))) {
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(readFileSync(join(dir, name), 'base64')))
  unlinkSync(join(dir, name))
}
