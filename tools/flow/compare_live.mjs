// 브라우저의 계산(src/live/fluid.js)을 파이썬의 기준(live.py 가 만든 ref_<행성>.bin)과 견준다. 개발 서버를 켜 두고: node tools/flow/compare_live.mjs <jupiter 또는 saturn> <임시 폴더> [주소]
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const [planet, dir, base = 'http://localhost:5173/'] = process.argv.slice(2), STEPS = 48
const { nx, ny } = JSON.parse(readFileSync(join(import.meta.dirname, `../../public/live/${planet}.json`)))
const js = `(() => {
  const { renderer, fluid } = __live, n = ${nx * ny}
  fluid.reset()
  const read = (t, twin) => { // twin: 유선함수는 두 위도를 한 줄에 묶어 두었다
    const a = new Float32Array(2 * n), o = new Float32Array(n); renderer.readRenderTargetPixels(t, 0, 0, ${nx}, twin ? ${ny / 2} : ${ny}, a); for (let i = 0; i < n; i++) { const j = Math.floor(i / ${nx}); o[i] = twin ? a[2 * ((j >> 1) * ${nx} + i % ${nx}) + j % 2] : a[2 * i] }
    let s = ''; const b = new Uint8Array(o.buffer); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s) }
  const both = () => [read(fluid.state[0]), read(fluid.psi[0], true)], out = both()
  for (let k = 0; k < ${STEPS}; k++) fluid.step([], true)
  return [...out, ...both()]
})()`
const r = spawnSync(process.execPath, [join(import.meta.dirname, '../shot.mjs'), `${base}${planet}.html?play=0`, join(dir, `compare_${planet}.png`), '--eval', js], { encoding: 'utf8', maxBuffer: 1e9 })
if (r.stderr) console.error(r.stderr)
const got = JSON.parse(r.stdout).map(s => new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer)), file = readFileSync(join(dir, `ref_${planet}.bin`)), n = nx * ny
const ref = k => new Float32Array(file.buffer, file.byteOffset + 4 * n * k, n)
// 넓이로 무게를 준 상대 오차. 유선함수는 이웃 칸과의 차이(곧 속도)로 견주고, 와도는 동서 평균을 빼고 견준다
const error = (a, b, from = 0) => { let d = 0, s = 0; for (let j = from; j < ny; j++) { const w = Math.cos((j + .5) / ny * Math.PI - Math.PI / 2); for (let i = 0; i < nx; i++) d += w * (a(i, j) - b(i, j)) ** 2, s += w * b(i, j) ** 2 } return Math.sqrt(d / s) }
const field = f => (i, j) => f[j * nx + (i + nx) % nx], east = f => (i, j) => field(f)(i + 1, j) - field(f)(i - 1, j), north = f => (i, j) => j && j < ny - 1 ? field(f)(i, j + 1) - field(f)(i, j - 1) : 0
const level = f => { const m = Array.from({ length: ny }, (_, j) => f.subarray(j * nx, j * nx + nx).reduce((a, b) => a + b, 0) / nx); return (i, j) => f[j * nx + i] - m[j] }
let bad = false
for (const [k, when] of [[0, '처음'], [2, `${STEPS}걸음 뒤`]]) {
  const e = { 와도: error(level(got[k]), level(ref(k))), '남북 속도': error(east(got[k + 1]), east(ref(k + 1))), '동서 속도': error(north(got[k + 1]), north(ref(k + 1))) }
  if (planet === 'saturn') e['북위 65° 위의 와도'] = error(level(got[k]), level(ref(k)), Math.round(155 / 180 * ny)) // 좁아서 전체 오차에 묻히는 육각형 둘레
  console.log(when, Object.entries(e).map(([a, b]) => `${a} ${(b * 100).toFixed(3)}%`).join(', '))
  bad ||= Object.values(e).some(x => !(x < .03))
}
process.exitCode = bad ? 1 : 0
