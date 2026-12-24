// npm test 로는 볼 수 없는 동작을 브라우저에서 확인한다: 탐사선의 초점, 기다림, 실패, 사건 단추, 날짜 칸. 20초쯤 걸린다.
// 사용: 개발 서버를 켜 두고 node tools/check.mjs [주소]
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PROBES } from '../src/bodies.js'

const BASE = process.argv[2] ?? 'http://localhost:5173/'
const HELP = `const { state, view } = __sim, $ = q => document.querySelector(q), press = q => $(q).click(), notice = () => $('.ui .notice').textContent
  const frames = async n => { while (n--) await new Promise(requestAnimationFrame) }, now = () => ({ focus: state.focusId, view: state.view, playing: state.playing, notice: notice() })`
// 이름에 name 이 든 자료를 처음 받으려 할 때 js 부터 한다. js 가 던지면 받기에 실패한다.
const onFetch = (name, js) => `const real = fetch; let first = true
  window.fetch = async (u, o) => { if (first && String(u.url ?? u).includes('${name}')) { first = false; while (!window.__sim) await new Promise(r => setTimeout(r, 20)); ${HELP}; ${js} } return real(u, o) }`
// 주소를 열고 js 의 결과를 받는다. before: 페이지가 시작하기 전에 할 일
function open(query, js, before = '', errors = false) {
  const { stdout, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, 'shot.mjs'), BASE + query, join(tmpdir(), 'simsolar-check.png'),
    '--eval', `(async () => { ${HELP}; ${js} })()`, '--before', before], { encoding: 'utf8' })
  assert.equal(!!stderr, errors, stderr || '콘솔 오류가 나야 한다')
  return JSON.parse(stdout)
}

test('궤적을 받는 동안 다른 천체를 고르면 탐사선으로 끌려가지 않는다', () => {
  const s = open('?t=2010-01-01T00:00Z&rate=0', 'return now()', onFetch('tracks.bin', `press('[data-body=cassini]'); press('[data-body=mars]')`))
  assert.deepEqual(s, { focus: 'mars', view: 'free', playing: false, notice: '' })
})
test('주소의 시점은 주소로 부른 탐사선에만 쓴다', () => {
  assert.equal(open('?focus=cassini&view=surface&t=2010-01-01T00:00Z&rate=0', 'return now()').view, 'surface')
  const s = open('?focus=mars&view=surface&t=2010-01-01T00:00Z&rate=0', 'return now()', onFetch('tracks.bin', `press('[data-el=surface]'); press('[data-body=cassini]')`))
  assert.deepEqual([s.focus, s.view], ['cassini', 'free'])
})
test('궤적을 못 받으면 탐사선 단추만 꺼진다', () => {
  const s = open('?focus=juno&rate=0', `await frames(20); press('[data-body=pluto]'); await frames(3); return { ...now(), off: document.querySelectorAll('[data-body]:disabled').length }`,
    onFetch('tracks.bin', `throw new Error('시험')`), true)
  assert.deepEqual([s.focus, s.off], ['pluto', PROBES.length])
})
test('모형을 못 받으면 알리고, 다시 고르면 다시 받는다', () => {
  const s = open('?focus=juno&t=2020-01-01T00:00Z&rate=0', 'return { ...now(), again: await view.loadModel(state.focusId) }', onFetch('juno.glb', `throw new Error('시험')`), true)
  assert.ok(s.focus === 'juno' && s.notice.includes('점으로') && s.again, JSON.stringify(s))
})
test('날짜 칸: 치는 도중의 값이 기간 밖이어도 탐사선을 놓치지 않고, 칸을 떠나면 그 시각으로 간다', () => {
  const s = open('?focus=cassini&t=2010-12-25T03:00Z&rate=0', `const d = $('[data-el=date]'), out = []; d.focus()
    const type = async v => { d.value = v; d.dispatchEvent(new Event('input')); await frames(3); out.push([state.focusId, new Date(state.timeMs).getFullYear()]) } // 화면 없는 크롬에서는 focus() 와 blur() 가 이벤트를 내지 않는다
    await type('2017-12-25T12:00'); await type('2017-03-25T12:00'); await type('2018-03-25T12:00'); d.dispatchEvent(new Event('blur')); await frames(3)
    return [...out, [state.focusId, new Date(state.timeMs).getFullYear()], notice()]`)
  assert.deepEqual(s.slice(0, 4), [['cassini', 2010], ['cassini', 2017], ['cassini', 2017], ['saturn', 2018]])
  assert.match(s[4], /토성 쪽으로/)
})
test('재생하다 자료의 끝을 지나면 가까운 천체로 옮긴다', () => {
  assert.equal(open('?focus=cassini&t=2017-08-25T00:00Z&rate=2629800', `for (let i = 0; i < 300 && state.focusId === 'cassini'; i++) await frames(1); await frames(3); return now()`).focus, 'saturn')
})
test('사건을 떠나면 손대지 않은 설정은 되돌린다', () => {
  const s = open('?t=2010-06-01T00:00Z', `const out = [], look = () => out.push([state.focusId, state.rate, state.sizeScale, state.playing]), event = k => press('[data-event="' + k + '"]')
    press('[data-body=juno]'); await frames(3); event(5); look(); press('[data-body=juno]'); look(); press('[data-body=earth]'); look()
    press('[data-body=juno]'); await frames(3); event(3); state.set({ rate: 60, playing: true }); press('[data-el=overview]'); look()
    return out`)
  assert.deepEqual(s, [['juno', 1, 100, false], ['juno', 1, 100, false], ['earth', 3600, 600, true], ['sun', 60, 600, true]])
})
test('사건 단추: 시간을 멈추고, 함께 볼 천체가 패널에 가리지 않은 곳에 보이며 10초 재생해도 남는다', t => {
  const list = PROBES.flatMap(({ id, events }) => events.map((e, k) => [id, k, e.near, e.name]))
  const seen = open('', `const { camera } = view, V = camera.position.constructor, W = innerWidth, H = innerHeight, out = []
    const area = near => {
      const { group, spin } = view.bodies.get(near), to = group.position.clone().sub(camera.position), far = to.lengthSq() - spin.scale.x ** 2; let hit = 0
      for (let y = 5; y < H; y += 10) for (let x = 5; x < W; x += 10) {
        const along = new V(2 * x / W - 1, 1 - 2 * y / H, 0.5).unproject(camera).sub(camera.position).normalize().dot(to)
        if (along > 0 && along * along > far && !state.covered.some(r => x > r.left && x < r.right && y > r.top && y < r.bottom)) hit++
      }
      return 100 * hit / (W * H / 100)
    }
    for (const [id, k, near] of ${JSON.stringify(list)}) {
      state.set({ playing: true, rate: 3600, sizeScale: 600 }); __sim.actions.probeEvent(id, k); await frames(3)
      const row = [area(near), state.playing, state.sizeScale, notice()]
      state.timeMs += 10e3 * state.rate; __sim.draw()
      out.push([...row, state.focusId === id ? area(near) : null]) // 카시니의 대기 진입은 6초 만에 자료가 끝난다
    }
    return out`, `matchMedia = q => ({ matches: q.includes('reduced-motion'), addEventListener() {} })`) // 날아가지 않고 바로 도착한다
  list.forEach(([id, , , name], i) => assert.ok(seen[i][0] > 5 && !seen[i][1] && seen[i][2] === 100 && seen[i][3].includes('재생을 누르면') && (id === 'cassini' && name === '대기 진입' || seen[i][4] > 3), `${id} ${name}: ${seen[i]}`))
  t.diagnostic(`화면에서 차지하는 넓이: ${Math.min(...seen.map(s => s[0])).toFixed(1)}~${Math.max(...seen.map(s => s[0])).toFixed(1)}%`)
})
