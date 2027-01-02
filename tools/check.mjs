// npm test 로는 볼 수 없는 동작을 브라우저에서 확인한다: 탐사선의 초점, 기다림, 실패, 사건 단추, 날짜 칸, 카메라, 메뉴, 장면 주소, 볼거리와 사건 목록, 핼리 혜성, 나비 그림, 자유 비행, 식과 위성의 그림자, 먼 미래와 옛 시대, 태양계의 탄생, 실시간 지구, 목성, 토성, 태양. --test-name-pattern 으로 네 묶음쯤 나눠 함께 돌리면 1분 반쯤 걸린다.
// 사용: 개발 서버를 켜 두고 node tools/check.mjs [주소]
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BODY, PROBES } from '../src/bodies.js'

const BASE = process.argv[2] ?? 'http://localhost:5173/'
const HELP = `const { state, view } = window.__sim ?? window.__birth ?? {}, $ = q => document.querySelector(q), press = q => $(q).click(), notice = () => $('.ui .notice').textContent
  const frames = async n => { while (n--) await new Promise(requestAnimationFrame) }, now = () => ({ focus: state.focusId, view: state.view, playing: state.playing, notice: notice() })`
// 이름에 name 이 든 자료를 처음 받으려 할 때 js 부터 한다. js 가 던지면 받기에 실패한다.
const onFetch = (name, js) => `const real = fetch; let first = true
  window.fetch = async (u, o) => { if (first && String(u.url ?? u).includes('${name}')) { first = false; while (!window.__sim) await new Promise(r => setTimeout(r, 20)); ${HELP}; ${js} } return real(u, o) }`
// 페이지가 시작하기 전에 할 일
const FLY = 'matchMedia = () => ({ matches: false, addEventListener() {} })' // 움직임 줄이기를 켠 컴퓨터에서도 날아가게
const STILL = `matchMedia = q => ({ matches: q.includes('reduced-motion'), addEventListener() {} })` // 날아가지 않고 바로 도착하게
const KEEP = 'const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { return get.call(this, k, { ...o, preserveDrawingBuffer: true }) }' // 그린 그림을 나중에 읽을 수 있게
// 고해상도 별 지도는 준비된 뒤에 갈아 끼워진다. 그 앞뒤로 별이 조금 달라 보이므로, 그림을 견주려면 끼워질 때까지 기다린다
const SHARP = `const sky = view.scene.children.find(o => o.renderOrder === -1).material; for (let i = 0; i < 200 && sky.map.image.width < 8192; i++) await new Promise(r => setTimeout(r, 50))`
// 지금의 지구는 옛 시대나 먼 미래에 다녀오면 구름의 프레임을 다시 받는다. 그동안은 멈춘 그림이므로, 그림을 견주려면 다 나타날 때까지 기다린다
const CLOUDS = `const clouds = async (id, ms) => { for (let i = 0; i < 400 && id === 'earth' && ms > Date.UTC(1900, 0, 1) && ms < Date.UTC(2100, 0, 1) && !(view.cloudFlow.flowMix.value.x < .001 && view.cloudFlow.flowOn.value === 1); i++) await frames(1) }`
// 주소를 열고 js 의 결과를 받는다. before: 페이지가 시작하기 전에 할 일. 한국어 문구를 견주므로, 주소에 lang 이 없으면 컴퓨터의 언어와 상관없이 한국어로 연다
function open(query, js, before = '', errors = false, size = '1280x720') {
  const { stdout, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, 'shot.mjs'), BASE + query, join(tmpdir(), 'simsolar-check.png'), '--size', size,
    '--eval', `(async () => { ${HELP}; ${js} })()`, '--before', `localStorage.setItem('lang', 'ko'); ${before}`], { encoding: 'utf8' })
  assert.equal(!!stderr, errors, stderr || '콘솔 오류가 나야 한다')
  return JSON.parse(stdout)
}

test('궤적을 받는 동안 다른 천체를 고르면 탐사선으로 끌려가지 않는다', () => {
  const s = open('?t=2010-01-01T00:00Z&rate=0', 'return now()', onFetch('tracks.bin', `press('[data-body=cassini]'); press('[data-body=mars]')`))
  assert.deepEqual(s, { focus: 'mars', view: 'free', playing: false, notice: '' })
})
test('주소의 시점은 주소로 부른 탐사선에만 쓴다', () => {
  assert.equal(open('?focus=cassini&view=surface&t=2010-01-01T00:00Z&rate=0', 'return now()').view, 'surface')
  const s = open('?focus=mars&view=surface&t=2010-01-01T00:00Z&rate=0', 'return now()', onFetch('tracks.bin', `press('[data-el=free]'); press('[data-body=cassini]')`))
  assert.deepEqual([s.focus, s.view], ['cassini', 'free'])
})
test('장면 주소: 복사한 주소를 열면 화면 모양이 달라도 같은 때, 같은 설정, 같은 구도다', () => {
  const LOOK = `const look = () => { const { x, y, z } = view.camera.position, r = view.controls.minDistance / Math.min(1, innerWidth / innerHeight), { timeMs, focusId, view: v, rate, playing, sizeScale, distPower, sunBand } = state
    return { at: [x / r, y / r, z / r], set: [timeMs, focusId, v, rate, playing, sizeScale, distPower, sunBand] } }`
  const made = open('?t=2010-06-01T00:00Z', `${LOOK}; const out = [], rig = view.controls.object.position, copy = async far => { const was = rig.length(); rig.set(1, .4, -2).setLength(was * far); await frames(3); press('[data-el=share]'); await frames(1); out.push([window.copied, look()]) }
    press('[data-body=mars]'); state.set({ sizeScale: 40, distPower: .8, playing: false, rate: 60 }); await frames(3); await copy(1.7)
    press('[data-body=jupiter]'); press('[data-el=surface]'); state.set({ rate: -86400 }); await frames(3); await copy(.8)
    press('[data-body=juno]'); await frames(3); press('[data-event="4"]'); await frames(3); await copy(1.5)
    press('[data-body=sun]'); state.set({ sunBand: '304', playing: false }); await frames(3); await copy(1)
    press('[data-past="0"]'); state.set({ playing: false }); await frames(3); await copy(1.3)
    navigator.clipboard.writeText = async () => { throw new Error('막힘') }; let asked; window.prompt = (_, url) => { asked = url }; press('[data-el=share]'); await frames(1)
    return [...out, asked === window.copied]`, `${STILL}; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async url => { window.copied = url } } })`, false, '560x900')
  assert.equal(made.pop(), true) // 클립보드가 막히면 주소를 보여 준다
  for (const [k, [url, was]] of made.entries()) {
    const got = open(new URL(url).search, `${LOOK}; await frames(3); return look()`, STILL, false, k % 2 ? '400x860' : '1280x720'), far = Math.hypot(...was.at)
    assert.ok(Math.hypot(...got.at.map((v, i) => v - was.at[i])) < .002 * far, `${url} ${JSON.stringify([got.at, was.at])}`)
    assert.ok(Math.abs(got.set[0] - was.set[0]) < 6e4, url) // 옛 시대의 시각은 16초 간격이다
    assert.deepEqual(got.set.slice(1), was.set.slice(1), url)
  }
})
test('장면 주소: 자료를 받는 동안에는 시간을 세워 두고, 손대면 바로 흐른다', () => {
  const s = open('?focus=saturn&view=surface&rate=21600&cam=0,80,2.6', 'return [...window.gone, state.playing]', onFetch('tracks.bin', `const t = [state.timeMs]; await frames(20); t.push(state.timeMs)
    press('[data-el=play]'); press('[data-el=play]'); await frames(20); t.push(state.timeMs); window.gone = [t[1] - t[0], t[2] - t[1] > 0]`))
  assert.deepEqual(s, [0, true, true])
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
test('띠로 잘라 받은 그림을 이으면 통째로 받은 것과 같다', () => { // 크롬에서만 본다. 브라우저마다 다르게 틀리므로 upload.js 를 고치면 파이어폭스와 사파리에서도 볼 것
  const s = open('?focus=mars&rate=0', `const { STRIP, loadImage, open } = await import('/src/upload.js'), url = '/flow/jupiter/frame_000.webp', whole = await loadImage(url)
    const { width, height } = whole, px = (image, y, n) => { const g = new OffscreenCanvas(width, n).getContext('2d'); g.drawImage(image, 0, -y); return new Uint32Array(g.getImageData(0, 0, width, n).data.buffer) }
    const wrong = async image => { let bad = 0; for (let y = 0; y < height; y += image.rows) { const strip = await image.read(y), a = px(strip, 0, strip.height), b = px(whole, y, strip.height); bad += a.some((v, i) => v !== b[i]) } return bad }
    return [height, await wrong(await loadImage(url, STRIP)), await wrong(await open(await createImageBitmap(whole)))]`)
  assert.deepEqual(s, [2048, 0, 0])
})
test('재생하다 자료의 끝을 지나면 가까운 천체로 옮긴다', () => {
  assert.equal(open('?focus=cassini&t=2017-08-25T00:00Z&rate=0', `state.set({ rate: 2629800, playing: true }); for (let i = 0; i < 300 && state.focusId === 'cassini'; i++) await frames(1); await frames(3); return now()`).focus, 'saturn')
})
test('핼리 혜성: 가까우면 꼬리를, 멀면 핵을 담고, 크기 배율이 꼬리를 보는 거리를 바꾸지 않으며, 다른 시대에서 고르면 1986년으로 간다', () => {
  const s = open('?focus=halley&t=2026-01-01T00:00Z&play=0', `const out = [], far = () => view.controls.object.position.length() / view.controls.minDistance, look = async () => { await frames(4); out.push([state.focusId, new Date(state.timeMs).getUTCFullYear(), state.rate, far() > 500]) }
    await look(); press('[data-event="1"]'); await look(); const was = view.controls.object.position.length(); state.set({ sizeScale: 1 }); await frames(4); state.set({ sizeScale: 2000 }); await frames(4); out.push(Math.abs(view.controls.object.position.length() / was - 1) < .01)
    press('[data-body=earth]'); await look(); for (const q of ['[data-past="3"]', '[data-ahead="0"]']) { press(q); await frames(3); press('[data-body=halley]'); await look(); out.push(notice().includes('1900~2100년')) }
    state.set({ timeMs: Date.UTC(2099, 11, 1), rate: 2629800, playing: true }); for (let i = 0; i < 300 && state.focusId === 'halley'; i++) await frames(1); return [...out, state.focusId]`, STILL)
  const near = ['halley', 1986, 86400, true]
  assert.deepEqual(s, [['halley', 2026, 3600, false], near, true, ['earth', 1986, 3600, false], near, true, near, true, 'sun'])
})
test('핼리 혜성: 핵을 같은 크기로 보면 실제 비율과 600배에서 분출이 비슷하고, 시각을 되돌리면 같은 모습이다', () => {
  const s = open('?focus=halley&t=1986-02-09T11:00Z&cam=196,49,5&size=1&dist=1&rate=0&ui=0', `
    const { renderer, scene, camera, bodies } = view, gl = renderer.getContext(), ms = state.timeMs
    const jets = bodies.get('halley').group.children.find(o => o.material?.uniforms?.uOuter)
    const read = () => {
      renderer.render(scene, camera)
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, a = new Uint8Array(w * h * 4)
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a)
      return a
    }
    const count = (sizeScale, timeMs) => {
      state.set({ sizeScale, timeMs }); __sim.draw()
      if (!jets.visible) return 0
      const on = read(); jets.visible = false; const off = read(); jets.visible = true
      return on.reduce((n, v, i) => n + (i % 4 === 1 && v - off[i] > 8), 0)
    }
    return [count(1, ms), count(600, ms), count(600, Date.UTC(2026, 0)), count(600, ms)]`, STILL)
  assert.ok(s[0] > 100 && Math.abs(s[0] / s[1] - 1) < 0.05 && !s[2] && s[1] === s[3], JSON.stringify(s))
})
test('사건을 떠나면 손대지 않은 설정은 되돌린다', () => {
  const s = open('?t=2010-06-01T00:00Z', `const out = [], look = () => out.push([state.focusId, state.rate, state.sizeScale, state.playing]), event = k => press('[data-event="' + k + '"]')
    press('[data-body=juno]'); await frames(3); event(5); look(); press('[data-body=juno]'); look(); press('[data-body=earth]'); look()
    press('[data-body=juno]'); await frames(3); event(3); state.set({ rate: 60, playing: true }); press('[data-el=overview]'); look()
    state.set({ rate: 3600 }); press('[data-body=jupiter]'); press('[data-el=surface]'); look(); press('[data-mission=juno][data-k="2"]'); look(); press('[data-body=saturn]'); look(); press('[data-body=earth]'); look() // 표면 시점이 구름을 보이려고 올린 속도는 원래 속도가 아니다
    const near = () => { press('[data-mission=juno][data-k="2"]'); press('[data-el=roam]'); state.set({ focusId: 'jupiter' }); press('[data-el=surface]') }
    near(); look(); press('[data-body=saturn]'); look(); press('[data-body=earth]'); look(); near(); state.set({ rate: 60 }); press('[data-body=saturn]'); look() // 자유 비행으로 목성에 다가가면 사건을 떠나지 않은 채 초점만 바뀐다
    return out`)
  assert.deepEqual(s, [['juno', 1, 100, false], ['juno', 1, 100, false], ['earth', 3600, 600, true], ['sun', 60, 600, true],
    ['jupiter', 21600, 600, true], ['juno', 10, 100, false], ['saturn', 21600, 600, true], ['earth', 3600, 600, true],
    ['jupiter', 21600, 100, false], ['saturn', 21600, 600, true], ['earth', 3600, 600, true], ['saturn', 60, 600, true]])
})
test('볼거리와 사건: 탐사선의 사건은 궤적을 받은 뒤에 켜지고 옛 시대에서 눌러도 그 장면으로 가며, 볼거리의 주소에는 쓸 수 있는 값만 있다', () => {
  const s = open('?past=2000&focus=earth', `press('[data-el=jump]'); press('[data-mission=newhorizons][data-k="2"]'); await frames(5)
    return { ...now(), off: window.off, open: $('dialog.jump').open, ms: state.timeMs, links: [...document.querySelectorAll('.jump a[href^="?"]')].map(a => a.search) }`,
    onFetch('tracks.bin', `await frames(15); window.off = document.querySelectorAll('[data-mission]:disabled').length`))
  const { events } = PROBES.find(b => b.id === 'newhorizons')
  assert.deepEqual([s.off, s.open, s.focus, s.playing, s.ms], [PROBES.flatMap(b => b.events).length, false, 'newhorizons', false, events[2].ms])
  for (const link of s.links) {
    const { focus, cam, t = '2026-01-01', ...rest } = Object.fromEntries(new URLSearchParams(link))
    const ok = { view: /^surface$/, rate: /^\d+$/, play: /^0$/, size: /^1$/, dist: /^1$/, band: /^171$/, currents: /^1$/, tides: /^1$/ }
    assert.ok(BODY[focus] && /^\d+,-?[0-8]?\d,[\d.]+$/.test(cam) && Date.parse(t) && Object.entries(rest).every(([k, v]) => ok[k]?.test(v)), link)
  }
})
test('해류: 켜면 표면 시점과 10일/초로 지구만 보이고, 날짜를 건너뛰었다 돌아와도 같은 그림이며, 끄면 되돌아온다', () => {
  const s = open('?focus=earth&t=2026-07-15T00:00Z&rate=3600&play=0&cam=60,5,2.4', `const { canvas = view.renderer.domElement } = view, sky = view.scene.children.find(o => o.renderOrder === -1)
    const settle = async () => { await frames(4); while (!view.currents.ready) await frames(1); await frames(2) }
    const shot = () => { const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }), g = c.getContext('2d'); window.__sim.draw(); g.drawImage(canvas, canvas.width / 2 - 200, canvas.height / 2 - 150, 400, 300, 0, 0, 400, 300); return g.getImageData(0, 0, 400, 300).data }
    const apart = (a, b) => a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > 8), 0), look = () => [state.view, state.rate, sky.visible, view.bodies.get('moon').group.visible, state.ocean]
    const out = { looks: [look()] }, ms = state.timeMs
    press('[data-el=currents]'); await settle(); out.looks.push(look()); out.link = new URLSearchParams(__sim.actions.sceneQuery()).get('currents')
    const a = shot(); __sim.actions.setTime(ms + 200 * 864e5); await settle(); const b = shot(); __sim.actions.setTime(ms); await settle(); const c = shot()
    out.moved = apart(a, b); out.back = apart(a, c)
    press('[data-body=jupiter]'); await frames(3); out.looks.push(look()); press('[data-body=earth]'); await frames(3); out.looks.push(look())
    state.set({ rate: 31557600, playing: true }); await new Promise(r => setTimeout(r, 300)); await frames(3); out.fast = $('[data-el=oceanStill]').textContent; state.set({ rate: 864000, playing: false })
    press('[data-eclipse=solar][data-dir="1"]'); await frames(3); out.looks.push(look()); return out`, `${KEEP}; ${STILL}`)
  assert.deepEqual(s.looks, [['free', 3600, true, true, ''], ['surface', 864000, false, false, 'currents'], ['surface', 21600, true, true, 'currents'], ['surface', 864000, false, false, 'currents'], ['free', 600, true, true, '']])
  assert.equal(s.link, '1')
  assert.ok(s.moved > 500 && s.back === 0, JSON.stringify([s.moved, s.back]))
  assert.match(s.fast, /너무 빨라/)
})
test('해류: 자료를 못 받으면 그렇게 적고 나머지는 그대로다', () => {
  const s = open('?focus=earth&rate=0&currents=1&view=surface', `await new Promise(r => setTimeout(r, 400)); await frames(3); return { ...now(), text: $('[data-el=oceanStill]').textContent }`, onFetch('earth.bin', `throw new Error('끊김')`), true)
  assert.equal(s.focus, 'earth')
  assert.match(s.text, /읽지 못했습니다/)
})
test('지구의 구름: 찍은 날에는 그날의 구름이라고 적고, 시간이 가면 움직이며, 다른 날에는 되풀이라고 적고, 너무 빠르면 멈춘 그림이 된다', () => {
  const s = open('?focus=earth&t=2025-09-21T00:00Z&view=surface&rate=3600&play=0&cam=128,18,2.4', `const { canvas = view.renderer.domElement } = view, mix = () => view.cloudFlow.flowOn.value * (1 - view.cloudFlow.flowMix.value.x), note = async () => { await new Promise(r => setTimeout(r, 300)); await frames(3); return [$('[data-el=flowNote]').hidden, $('[data-el=flowNote]').textContent, $('[data-el=frozen]').textContent] }
    const settle = async () => { for (let i = 0; i < 400 && mix() < .999; i++) await frames(1) }
    const shot = () => { const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }), g = c.getContext('2d'); window.__sim.draw(); g.drawImage(canvas, canvas.width / 2 - 200, canvas.height / 2 - 150, 400, 300, 0, 0, 400, 300); return g.getImageData(0, 0, 400, 300).data }
    const apart = (a, b) => a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > 8), 0), ms = state.timeMs, out = {}
    await settle(); out.mix = mix(); out.real = await note(); const a = shot(); __sim.actions.setTime(ms + 6 * 36e5); await settle(); out.moved = apart(a, shot())
    __sim.actions.setTime(ms + 240 * 36e5); await settle(); out.repeat = apart(a, shot()); out.later = await note()
    state.set({ rate: 86400, playing: true }); out.fast = await note(); out.still = mix(); return out`, `${KEEP}; ${STILL}`)
  assert.ok(s.mix > .99 && s.moved > 30000 && s.repeat === 0 && s.still === 0, JSON.stringify([s.mix, s.moved, s.repeat, s.still]))
  assert.match(s.real[1], /이 날짜에 찍은 실제 구름/)
  assert.match(s.later[1], /되풀이/)
  assert.ok(!s.real[0] && !s.later[0] && s.fast[0] && /멈춘 그림/.test(s.fast[2]), JSON.stringify(s.fast))
})
test('조석: 켜면 물의 높이가 칠해지고, 해류와 번갈아 켜지며, 반나절 뒤에는 달라졌다가 돌아오면 같은 그림이고, 자료를 못 받으면 그렇게 적는다', () => {
  const s = open('?focus=earth&view=surface&t=2026-03-04T06:00Z&rate=864000&play=0&cam=124,35,1.6', `const { canvas = view.renderer.domElement } = view, wait = async layer => { while (!layer.ready) await frames(1); await frames(3) }
    const shot = () => { const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }), g = c.getContext('2d'); window.__sim.draw(); g.drawImage(canvas, canvas.width / 2 - 200, canvas.height / 2 - 150, 400, 300, 0, 0, 400, 300); return g.getImageData(0, 0, 400, 300).data }
    const apart = (a, b) => a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > 8), 0), look = () => [state.ocean, state.view, state.rate, $('[data-el=currents]').checked, $('[data-el=tides]').checked], out = { looks: [] }, ms = state.timeMs
    press('[data-el=tides]'); await wait(view.tides); out.looks.push(look()); out.link = new URLSearchParams(__sim.actions.sceneQuery()).get('tides'); out.swing = Math.abs(view.tides.at(126.2, 37.3, ms + 3 * 36e5)[0] - view.tides.at(126.2, 37.3, ms - 3 * 36e5)[0])
    const a = shot(); __sim.actions.setTime(ms + 6 * 36e5); await frames(2); const b = shot(); __sim.actions.setTime(ms); await frames(2); out.moved = apart(a, b); out.back = apart(a, shot())
    await new Promise(r => setTimeout(r, 200)); await frames(2); out.spring = $('[data-el=spring]').textContent
    press('[data-el=currents]'); await wait(view.currents); out.looks.push(look()); press('[data-el=tides]'); await frames(3); out.looks.push(look()); out.again = apart(a, shot())
    state.set({ rate: 864000, playing: true }); await new Promise(r => setTimeout(r, 300)); await frames(3); out.fast = $('[data-el=oceanStill]').textContent
    press('[data-el=tides]'); await frames(2); out.looks.push(look()[0]); return out`, `${KEEP}; ${STILL}`)
  assert.deepEqual(s.looks, [['tides', 'surface', 3600, false, true], ['currents', 'surface', 864000, true, false], ['tides', 'surface', 3600, false, true], ''])
  assert.equal(s.link, '1')
  assert.ok(s.swing > 3 && s.moved > 20000 && s.back === 0 && s.again === 0, JSON.stringify([s.swing, s.moved, s.back, s.again]))
  assert.match(s.spring, /사리입니다/)
  assert.match(s.fast, /너무 빨라/)
  const f = open('?focus=earth&rate=0&tides=1&view=surface', `await new Promise(r => setTimeout(r, 400)); await frames(3); return $('[data-el=oceanStill]').textContent`, onFetch('earth.bin', `throw new Error('끊김')`), true)
  assert.match(f, /조석 자료를 읽지 못했습니다/)
})
test('다른 화면으로 가는 단추: 실시간 시뮬레이션은 지구, 목성, 토성, 태양에서만, 태양계의 탄생은 옛 시대에서만 정보 창에 나온다', () => {
  const s = open('?focus=mars&rate=0', `const shown = async () => { await new Promise(r => setTimeout(r, 200)); await frames(3); return [...document.querySelectorAll('.info .go')].filter(a => a.offsetParent).map(a => a.getAttribute('href')).join() }, out = [await shown()]
    for (const id of ['earth', 'jupiter', 'saturn', 'sun', 'io']) { press('[data-body=' + id + ']'); out.push(await shown()) }
    press('[data-body=jupiter]'); for (const q of ['[data-past="14"]', '[data-ahead="0"]']) { press(q); press('[data-body=jupiter]'); out.push(await shown()) }
    return out`, STILL)
  assert.deepEqual(s, ['', 'earth.html', 'jupiter.html', 'saturn.html', 'sun.html', '', 'birth.html', ''])
})
test('빠르게 재생하거나 날아가도 카메라가 다른 천체 속에 들지 않고, 화면이 홱 돌지 않는다', () => {
  const s = open('?rate=0', `const { camera, bodies, controls: { object: rig } } = view, H = 3600e3, R = id => bodies.get(id).spin.scale.x, at = id => bodies.get(id).group.position, out = []
    let T = performance.now(); performance.now = () => T
    const step = (n, rate) => { // 1/60초씩 n번. near: 다른 천체의 중심까지 가장 가까운 거리(반지름의 배수), turn: 한 프레임에 가장 크게 돈 각, hid: 초점이 가려진 프레임
      const row = { near: 99, turn: 0, hid: 0 }
      while (n--) {
        const last = camera.quaternion.clone(), eye = camera.position; T += 1000 / 60; state.timeMs += rate / 60; __sim.draw()
        for (const id of bodies.keys()) if (id !== state.focusId && bodies.get(id).group.visible) {
          row.near = Math.min(row.near, eye.distanceTo(at(id)) / R(id))
          if (at(id).distanceTo(eye.clone().multiplyScalar(Math.min(1, Math.max(0, at(id).dot(eye) / eye.lengthSq())))) < R(id)) row.hid++
        }
        row.turn = Math.max(row.turn, 57.3 * camera.quaternion.angleTo(last))
      }
      return row
    }
    const see = (id, vw, t) => { state.timeMs = Date.parse(t); state.set({ view: vw }); view.lookAt(id); step(100, 0) }
    const row = (name, { near, turn }, ok = true) => out.push([name, near, turn, ok])
    see('parker', 'free', '2025-03-20T00:00Z'); rig.position.setLength(2 * R('sun')); row('태양이 함께 보이게 물러난 파커', step(300, 24 * H))
    see('io', 'free', '2026-01-01T00:00Z'); rig.position.setLength(1.7 * R('jupiter')); const io = step(600, 4 * H); row('목성이 덮치는 이오', io, !io.hid)
    see('charon', 'free', '2026-12-21T00:00Z'); rig.position.setFromSphericalCoords(1.9 * R('pluto'), Math.PI - 1e-6, 1.5); step(1, 0)
    const pole = step(300, 6 * H); step(300, 0); row('명왕성이 극을 덮는 카론, 멈추면 바로 선다', pole, camera.quaternion.angleTo(rig.quaternion) < 0.01)
    see('juno', 'free', '2025-05-07T00:30Z'); row('적도 반지름 안까지 드는 주노', { ...step(300, H), near: 99 })
    see('jupiter', 'free', '2026-01-01T00:00Z'); view.lookAt('io'); row('목성에서 이오로', step(90, 24 * H))
    see('saturn', 'free', '2017-09-15T10:31Z'); rig.position.applyAxisAngle(rig.up, 2.6).setY(rig.position.length()); step(1, 0); view.lookAt('cassini'); row('토성을 위에서 보다가 바짝 붙은 카시니로', step(90, 0))
    see('juno', 'free', '2025-05-07T03:00Z'); const off = camera.position.clone().sub(at('jupiter')); view.lookAt('earth'); step(1, 0)
    row('목성에 바짝 붙은 주노에서 떠나는 첫 프레임', { near: 99, turn: 0 }, camera.position.clone().sub(at('jupiter')).distanceTo(off) < 0.01 * R('jupiter'))
    see('io', 'surface', '2026-12-27T00:00Z'); rig.position.setLength(R('jupiter')); const { near } = step(60, 21.2 * H); state.set({ view: 'free' }); step(100, 0)
    row('이오의 표면 시점에서 비켜선 뒤에도 자유 시점은 낮 쪽', { near, turn: 0 }, camera.position.dot(at('sun')) > 0)
    see('earth', 'free', '2026-03-05T14:24Z'); view.lookAt('moon'); step(36, 0); state.set({ sizeScale: 1, distPower: 1 }); row('달로 날아가는 중에 실제 비율로', step(80, 0))
    return out`, FLY)
  for (const [name, near, turn, ok] of s) assert.ok(near > 1 && turn < 12 && ok, `${name}: ${near} ${turn} ${ok}`)
})
test('자유 비행: 보던 자리에서 시작해 천체를 뚫지 않고, 초점이 바뀌거나 사라져도 자리가 이어지며, 천체를 누르면 끝난다', () => {
  const s = open('?focus=earth&t=2026-03-01T00:00Z&rate=0&size=1&dist=1', `const { camera, bodies } = view, out = {}, canvas = $('#view'), { toMs, line } = await import('/src/past/clock.js')
    let T = performance.now(); const real = performance.now.bind(performance); performance.now = () => T
    const R = id => bodies.get(id).spin.scale.x, at = id => bodies.get(id).group.position, spot = () => camera.position.clone().sub(at('sun'))
    const key = (type, code, key = code) => canvas.dispatchEvent(new KeyboardEvent('key' + type, { code, key, bubbles: true }))
    const gap = () => Math.min(...[...bodies].filter(([, b]) => b.group.visible).map(([, b]) => camera.position.distanceTo(b.group.position) - b.spin.scale.x))
    const step = (n, rate = 0) => { // near: 표면에 가장 가까웠을 때(반지름의 배수), jump: 한 프레임에 태양에 대해 움직인 거리(그때 표면까지의 거리의 배수), seen: 거쳐 간 초점
      const row = { near: 99, jump: 0, turn: 0, seen: [] }
      while (n--) {
        const last = spot(), room = gap(), q = camera.quaternion.clone(); T += 1000 / 60; state.timeMs += rate / 60; __sim.draw()
        for (const [, b] of bodies) if (b.group.visible) row.near = Math.min(row.near, camera.position.distanceTo(b.group.position) / b.spin.scale.x)
        row.jump = Math.max(row.jump, spot().distanceTo(last) / room); row.turn = Math.max(row.turn, 57.3 * camera.quaternion.angleTo(q))
        if (row.seen.at(-1) !== state.focusId) row.seen.push(state.focusId)
      }
      return row
    }
    step(100); const from = camera.position.clone(), pose = camera.quaternion.clone()
    press('[data-el=roam]'); step(1); out.start = [state.view, from.distanceTo(camera.position) / from.length(), camera.quaternion.angleTo(pose), $('[data-el=roam]').checked]
    const wheel = d => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: d, cancelable: true })); wheel(-9999); out.speed = [state.roamSpeed, $('[data-el=roamText]').textContent]
    key('down', 'KeyW', 'ㅈ'); out.moving = view.moving; out.down = step(300); key('up', 'KeyW', 'ㅈ'); out.still = [view.moving, step(30).jump]
    key('down', 'KeyS'); out.away = step(400); key('up', 'KeyS')
    view.lookAt('mars'); out.left = state.view; step(100); state.set({ view: 'roam' }); step(1); const mars = camera.position.clone(); out.ride = [step(300, 3600e3), camera.position.distanceTo(mars) / mars.length()]
    state.set({ view: 'free' }); out.back = step(100); state.set({ view: 'roam' }); step(1)
    canvas.setPointerCapture = () => {} // 만들어 낸 포인터는 잡을 수 없다
    const point = (type, x, y) => canvas.dispatchEvent(new PointerEvent('pointer' + type, { clientX: x, clientY: y, isPrimary: true, button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1, bubbles: true }))
    const screen = () => { const p = at('mars').clone().project(camera); return [(p.x + 1) * innerWidth / 2, (1 - p.y) * innerHeight / 2] }
    const [x, y] = screen(); point('down', 640, 360); point('move', 700, 330); point('up', 700, 330); step(1); const [x2, y2] = screen(); out.drag = [x2 - x, y2 - y]
    point('down', x2, y2); point('up', x2, y2); out.click = [state.view, state.focusId]; step(100)
    view.lookAt('moon'); state.timeMs = toMs(100); step(100); state.set({ view: 'roam' }); step(2); const there = spot(); state.timeMs = toMs(30); step(3); out.gone = [state.view, state.focusId, spot().distanceTo(there) / there.length(), notice()]
    state.timeMs = toMs(line.timeAt(line.parts.find(p => p.id === 'moon').s0 - 1e-5)); step(2); performance.now = real; state.set({ playing: true, rate: 1 }); await frames(30); state.set({ playing: false }); out.impact = [state.view, state.timeMs > toMs(line.timeAt(line.parts.find(p => p.id === 'moon').s0))]
    performance.now = () => T; state.timeMs = Date.UTC(2026, 2, 1); __sim.actions.focus('voyager1'); state.set({ sizeScale: 1 }); step(100); view.controls.object.position.setLength(2.9 * at('sun').length()); step(2) // 태양계가 다 보이게 물러난 보이저에서 켜도 끌려가지 않는다
    const wide = spot(); state.set({ view: 'roam' }); step(4); out.wide = [state.focusId, spot().distanceTo(wide) / wide.length()]; performance.now = real
    key('down', 'KeyD'); await new Promise(r => setTimeout(r, 2500)); const { render } = view.renderer.info, n = render.frame; await frames(10); out.drawn = render.frame - n; dispatchEvent(new Event('blur')); out.blur = view.moving
    return out`, FLY)
  const say = JSON.stringify(s)
  assert.ok(s.start[0] === 'roam' && s.start[1] < 1e-9 && s.start[2] < 1e-3 && s.start[3], say)
  assert.deepEqual([s.speed, s.moving, s.still[0], s.left, s.click], [[10, '지금 10배'], true, false, 'free', ['free', 'mars']], say)
  assert.ok(s.still[1] < 1e-12, say) // 소수 계산의 끝자리만큼은 다를 수 있다
  assert.ok(s.down.near >= 1.0499 && s.down.near < 1.06 && s.down.jump < 1, say)
  assert.ok(s.away.jump < 1 && s.away.near >= 1.0499 && s.away.seen[0] === 'earth' && s.away.seen.at(-1) === 'sun', say)
  assert.ok(s.ride[1] < 1e-6 && s.ride[0].seen.join() === 'mars' && s.back.turn < 12, say)
  assert.ok(Math.abs(s.drag[0] - 60) < 4 && Math.abs(s.drag[1] + 30) < 4, say) // 잡은 자리가 손을 따라온다
  assert.ok(s.gone[0] === 'roam' && s.gone[1] !== 'moon' && !s.gone[3], say)
  assert.ok(s.wide[0] === 'sun' && s.wide[1] < 1e-9, say)
  assert.deepEqual([s.impact, s.drawn >= 9, s.blur], [['roam', true], true, false], say)
})
test('빠르게 재생하다 다른 천체로 날아가는 동안에는 시간이 천천히 흐르고, 도착하면 고른 속도로 돌아온다', () => {
  for (const rate of [1200, -30 * 86400]) {
    const s = open(`?focus=jupiter&t=2026-01-01T00:00Z&rate=${rate}`, `press('[data-body=io]'); await frames(4) // 누른 뒤 첫 프레임은 아직 떠나기 전이라 그대로 흐른다
      const pace = async go => { const ms = state.timeMs, t = performance.now(); await go(); return (state.timeMs - ms) / (performance.now() - t) }
      const flying = view.flying, slow = await pace(async () => { while (view.flying) await frames(1); }), fast = await pace(() => frames(30))
      press('[data-body=io]'); await frames(3); return { flying, slow, fast, rate: state.rate, again: view.flying }`, FLY)
    assert.ok(s.flying && s.rate === rate && s.fast / rate > 0.5, JSON.stringify(s))
    assert.ok(s.slow / Math.sign(rate) > 0 && Math.abs(s.slow) < 0.2 * Math.abs(rate), JSON.stringify(s))
    if (rate === 1200) assert.ok(!s.again, '보고 있던 천체를 다시 골랐는데 또 날아간다')
  }
})
test('다음 플레어를 잇달아 골라도 카메라는 고른 플레어를 바라본다', () => {
  // 앞은 자전한 만큼 되돌아와 화면에서는 제자리인 플레어, 뒤는 빨리 두 번 눌러 처음 자리와 거의 같은 곳으로 가는 플레어
  for (const [query, gaps] of [['?focus=sun&view=surface&t=1995-01-24T10:00Z&rate=0', [1700, 1700]], ['?focus=sun&t=2024-12-10T06:30Z&rate=0', [1700, 120, 1700]]]) {
    const off = open(query, `let to; const look = view.lookAt; view.lookAt = (id, dir, r) => { to = dir.clone(); return look(id, dir, r) }
      for (const gap of ${JSON.stringify(gaps)}) { press('[data-flare="1"][data-min="0.00001"]'); const t = performance.now(); while (performance.now() - t < gap) await frames(1) }
      return view.camera.position.angleTo(to) * 180 / Math.PI`, FLY)
    assert.ok(off < 0.5, `${query}: ${off}°`)
  }
})
test('나비 그림의 점을 누르면 그 플레어로 간다', () => {
  const s = open('?focus=sun&t=2010-01-01T00:00Z', `const { timeline } = await import('/src/butterfly.js'), { chart } = window.__sim.flares, canvas = $('.wings canvas'), box = canvas.getBoundingClientRect()
    const top = chart.spots.reduce((a, b) => b.flux > a.flux ? b : a), at = { clientX: box.left + timeline(chart, box.width)(top.ms), clientY: box.top + 80 - 62 * top.lat / 45 }
    canvas.dispatchEvent(new PointerEvent('pointermove', at)); const text = $('[data-el=wingsText]').textContent; canvas.dispatchEvent(new MouseEvent('click', at)); await new Promise(r => setTimeout(r, 300))
    const late = state.timeMs - top.ms; Object.defineProperty(window, 'devicePixelRatio', { value: 2 }); await new Promise(r => setTimeout(r, 300)) // 배율이 다른 모니터로 옮기면 다시 그린다
    return { late, sharp: canvas.width / canvas.clientWidth, rate: state.rate, band: state.sunBand, text, first: $('[data-el=flares] b').textContent }`)
  assert.ok(s.late >= 0 && s.late < 12e4 && s.sharp === 2 && s.rate === 60 && s.band === '171' && s.text.startsWith(s.first), JSON.stringify(s))
})
test('가로로 든 작은 전화기: 알림이 떠도 사라져도 열린 서랍의 내용은 제자리에 있다', () => {
  const s = open('?focus=earth&t=2099-12-31T00:00Z&rate=0', `const body = $('.list .body'), at = () => Math.round($('[data-body=mars]').getBoundingClientRect().top), out = [], until = async on => { while (!!notice() !== on) await frames(1) }
    const look = async () => { await frames(2); out.push([at(), Math.round(body.getBoundingClientRect().top)]) }
    press('.list summary'); await look(); state.set({ playing: true, rate: 86400 * 30 }); await until(true); await look(); await until(false); await look()
    press('.list summary'); press('.list summary'); await look(); return out`, '', false, '640x280')
  const [before, during, after, again] = s, still = a => Math.abs(a[0] - before[0]) <= 1
  assert.ok(s.every(still) && during[1] > 66 && after[1] === during[1] && again[1] === before[1] && before[1] < 30, JSON.stringify(s))
})
test('메뉴: 천체는 메뉴가 비워 둔 자리의 가운데에 있고, 숨기면 화면 가운데로 온다', () => {
  for (const size of ['390x844', '844x390', '1280x720']) {
    const s = open('?focus=earth&rate=0', `const at = async () => { await new Promise(r => setTimeout(r, 400)); await frames(3); const p = view.bodies.get('earth').group.position.clone().project(view.camera), x = (p.x + 1) * innerWidth / 2, y = (1 - p.y) * innerHeight / 2
      return { x, y, clear: document.elementFromPoint(x, y).id, picked: view.pick(x, y), says: $('.hide').textContent, spot: JSON.stringify($('.hide').getBoundingClientRect()), dock: getComputedStyle($('.dock')).visibility } }
      const out = [await at()]; $('.info').open = true; out.push(await at()); press('.hide'); out.push(await at()); press('.hide'); out.push(await at()); return out`, "const real = matchMedia; matchMedia = q => q.includes('reduced-motion') ? { matches: true, addEventListener() {} } : real.call(window, q)", false, size), [w, h] = size.split('x')
    assert.ok(s.every(p => p.clear === 'view' && p.picked === 'earth'), JSON.stringify(s))
    assert.ok(Math.abs(s[2].x - w / 2) < 1 && Math.abs(s[2].y - h / 2) < 1 && s[2].dock === 'hidden', JSON.stringify(s))
    assert.ok(Math.hypot(s[3].x - s[1].x, s[3].y - s[1].y) < 1 && s[3].dock === 'visible', JSON.stringify(s))
    assert.deepEqual([s[1].says, s[2].says, s[3].says], ['메뉴 숨기기', '메뉴 보이기', '메뉴 숨기기'])
    assert.equal(s[2].spot, s[1].spot) // 되돌리는 단추가 누른 자리에 그대로 있다
  }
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
    return out`, STILL) // 날아가지 않고 바로 도착한다
  list.forEach(([id, , , name], i) => assert.ok(seen[i][0] > 5 && !seen[i][1] && seen[i][2] === 100 && seen[i][3].includes('재생을 누르면') && (id === 'cassini' && name === '대기 진입' || seen[i][4] > 3), `${id} ${name}: ${seen[i]}`))
  t.diagnostic(`화면에서 차지하는 넓이: ${Math.min(...seen.map(s => s[0])).toFixed(1)}~${Math.max(...seen.map(s => s[0])).toFixed(1)}%`)
})
// 그림자를 껐다 켜서 견준다. dark(): 화면의 화소마다 그림자 때문에 줄어든 밝기의 몫(0~1, 어두운 바탕은 -1). pair(): 켠 화면과 끈 화면
const SHADE = `const { renderer, scene, camera, bodies } = view, gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight
  const { Vector3 } = await import('/node_modules/.vite/deps/three.js'), { latLonToVec } = await import('/src/geo.js'), by = id => renderer.properties.get(bodies.get(id).mesh.material).uniforms.uShBy.value
  const read = () => { renderer.render(scene, camera); const a = new Uint8Array(4 * W * H); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return a }
  const pair = id => { __sim.draw(); const on = read(), keep = by(id).map(b => b.w); by(id).forEach(b => { b.w = 0 }); const off = read(); by(id).forEach((b, k) => { b.w = keep[k] }); return [on, off] }
  const dark = (id, [on, off] = pair(id)) => Float32Array.from({ length: W * H }, (_, i) => { const a = on[4 * i + 1], b = off[4 * i + 1]; return b > 40 ? 1 - a / b : -1 })
  const settle = async (id, dir) => { view.lookAt(id, dir, dir && 5); __sim.draw(); await frames(3) }`
test('일식: 본그림자가 NASA 가 적은 곳을 덮고, 고른 조명에서도 보이며, 지구 반대편에는 나오지 않는다', () => {
  const s = open('?focus=earth&t=2024-04-08T18:17:18Z&rate=0&size=1&dist=1', `${SHADE}; const out = [], { spin } = bodies.get('earth')
    for (const look of ['free', 'surface']) { state.set({ view: look }); __sim.draw()
      for (const side of [1, -1]) { const spot = latLonToVec(25 + 17.2 / 60, -(104 + 8.3 / 60)).multiplyScalar(side); await settle('earth', spot.clone().applyQuaternion(spin.quaternion))
        const d = dark('earth'), p = spot.clone().multiplyScalar(spin.scale.x).applyQuaternion(spin.quaternion).project(camera), all = [...d.keys()].filter(i => d[i] > .9), mean = f => all.reduce((a, i) => a + f(i), 0) / all.length
        out.push([look, side, all.length, mean(i => i % W + .5) - (p.x + 1) * W / 2, mean(i => Math.floor(i / W) + .5) - (p.y + 1) * H / 2, d.reduce((m, v) => m + (v > .05), 0), d.reduce((m, v) => m + (v > .5), 0)]) } }
    return out`, STILL)
  for (const [look, side, n, dx, dy, wide, half] of s) side > 0 ? assert.ok(n > 5 && n < 400 && Math.hypot(dx, dy) < 2 && wide > 5000 && half > 1500, JSON.stringify(s)) : assert.ok(n === 0 && wide < 50, JSON.stringify(s)) // 1px 는 약 37km
})
test('위성의 그림자: 목성에 세 개가 함께 지고, 목성 뒤로 간 위성과 지구 그림자에 든 달이 제 몫만큼 어두워지며, 식이 없을 때와 옛 시대에는 없다', () => {
  const s = open('?focus=jupiter&t=2015-01-24T06:00Z&rate=0', `${SHADE}; const out = {}, { toMs } = await import('/src/past/clock.js'), sunward = id => bodies.get('sun').group.position.clone().sub(bodies.get(id).group.position)
    const spots = d => { let n = 0; const left = new Set([...d.keys()].filter(i => d[i] > .5)); for (const i of left) { n++; const go = [i]; left.delete(i); while (go.length) { const k = go.pop(); for (const j of [k - 1, k + 1, k - W, k + W, k - W - 1, k - W + 1, k + W - 1, k + W + 1]) if (left.delete(j)) go.push(j) } } return n }
    const share = d => d.reduce((m, v) => m + (v > .5), 0) / d.reduce((m, v) => m + (v > -1), 0), see = async (id, t) => { state.timeMs = Date.parse(t); __sim.draw(); await settle(id, sunward(id)); return dark(id) }
    out.three = spots(await see('jupiter', '2015-01-24T06:00Z')); out.none = share(await see('jupiter', '2015-01-24T12:00Z'))
    const { shadeKm, positionKm } = await import('/src/ephemeris.js'), behind = t => { const m = shadeKm('io', 'jupiter', t), s = positionKm('io', t), r = Math.hypot(...s), a = -m.reduce((q, x, i) => q + x * s[i] / r, 0); return a > 0 && Math.hypot(...m.map((x, i) => x + a * s[i] / r)) < 6e4 }
    let t = Date.parse('2026-03-01T00:00Z'); while (!behind(t)) t += 6e5; const iso = x => new Date(x).toISOString(); out.io = share(await see('io', iso(t))); out.lit = share(await see('io', iso(t + 6 * 36e5)))
    out.half = share(await see('callisto', '2022-08-27T14:40Z')) // 납작한 목성의 그림자 끝에 걸린다. 목성을 구로 보면 다 가린다
    out.moon = [share(await see('moon', '2025-03-14T06:59Z')), share(await see('moon', '2025-03-14T00:00Z')), share(await see('moon', '2025-03-14T05:00Z'))]
    await see('moon', '2025-03-14T06:59Z'); const mid = 4 * (W * (H >> 1) + (W >> 1)); out.red = [...pair('moon')[0].slice(mid, mid + 3)]
    out.plain = []; for (const id of ['moon', 'earth', 'europa', 'jupiter']) { state.timeMs = Date.parse('2026-06-22T00:00Z'); __sim.draw(); await settle(id, sunward(id).applyAxisAngle(new Vector3(0, 1, 0), 1.6)); const [a, b] = pair(id); out.plain.push(a.reduce((m, v, i) => m + (Math.abs(v - b[i]) > 2), 0)) } // 식이 없으면 명암 경계까지 그림자를 끈 것과 같다
    out.on = by('earth')[0].w; state.timeMs = toMs(4000); await settle('earth'); __sim.draw(); out.past = by('earth')[0].w; state.timeMs = Date.parse('2024-04-08T18:17Z'); __sim.draw(); out.back = by('earth')[0].w
    return out`, STILL)
  assert.deepEqual([s.three, s.none, s.lit, s.moon[1], s.past], [3, 0, 0, 0, 0], JSON.stringify(s))
  assert.ok(s.io > .95 && s.moon[0] > .98 && s.back > 0.2, JSON.stringify(s))
  assert.ok(s.half > .3 && s.half < .7 && s.moon[2] > .18 && s.moon[2] < .2 && s.red[0] > 2 * s.red[1] && s.red[1] > s.red[2], JSON.stringify(s)) // 지구의 대기를 빼면 .17
  assert.deepEqual(s.plain, [0, 0, 0, 0])
})
test('일식과 월식 단추: 최대인 때로 가서 멈추고, 그림자 쪽에서 실제 크기로 보이며, 떠나면 되돌린다', () => {
  const s = open('?focus=earth&t=2024-10-10T00:00Z&rate=3600', `const out = [], look = () => out.push([state.focusId, new Date(state.timeMs).toISOString().slice(0, 13), state.playing, state.rate, state.sizeScale, notice()]), go = async (kind, dir) => { press('[data-eclipse=' + kind + '][data-dir="' + dir + '"]'); await frames(3); look() }
    const { shadowSpot } = await import('/src/eclipses.js'), seen = [], angle = () => { const [x, y, z] = shadowSpot(state.timeMs), e = view.camera.position; return 57.3 * Math.acos((e.x * x + e.y * z - e.z * y) / e.length()) }
    await go('solar', 1); seen.push(angle()); await go('solar', 1); seen.push(angle()); await go('solar', -1); await go('lunar', -1); await go('lunar', 1); press('[data-body=mars]'); await frames(3); look()
    return { out, seen, hidden: $('[data-el=eclipses]').hidden }`, STILL)
  const T = 600, note = '이 최대인 때입니다.'
  assert.deepEqual(s.out.map(o => o.slice(0, 5)), [['earth', '2025-03-29T10', false, T, 1], ['earth', '2025-09-21T19', false, T, 1], ['earth', '2025-03-29T10', false, T, 1], ['moon', '2025-03-14T06', false, T, 1], ['moon', '2025-09-07T18', false, T, 1], ['mars', '2025-09-07T18', true, 3600, 600]], JSON.stringify(s))
  assert.ok(s.out[0][5] === `부분일식${note} 천체를 실제 크기로 바꿨습니다. 재생을 누르면 그림자가 움직입니다.` && s.out[3][5].startsWith(`개기월식${note}`) && s.hidden && s.seen.every(a => a < 35), JSON.stringify(s))
})
test('일식과 월식을 보다가 옛 시대로 가도 크기 배율이 돌아온다', () => {
  const s = open('?focus=earth&t=2024-10-10T00:00Z', `const out = [], { EVENTS } = await import('/src/past/text.js'), { PAST } = await import('/src/era.js'), moon = PAST.line.parts.find(p => p.id === 'moon')
    for (const kind of ['solar', 'lunar']) for (const go of [() => __sim.actions.era(moon, PAST), ...EVENTS.filter(e => e.focus === 'earth' || e.focus === 'moon').map(e => () => __sim.actions.farEvent(e, PAST))]) {
      __sim.actions.setTime(Date.parse('2024-10-10T00:00Z')); __sim.actions.nextEclipse(kind, 1); await frames(2); const near = state.sizeScale; go(); await frames(2); out.push(near + '>' + state.sizeScale) }
    return [out.length > 3, [...new Set(out)]]`, STILL)
  assert.deepEqual(s, [true, ['1>600']])
})
test('옛 시대: 재생으로 1900년을 앞뒤로 지나고, 시대를 고르거나 아직 없는 천체를 고르면 그때로 간다', () => {
  const s = open('?focus=earth&t=1900-01-01T00:00:03Z&rate=0', `const out = {}, until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await frames(1); await frames(8); return ok() }, old = () => state.timeMs < Date.UTC(1900, 0, 1)
    const look = () => [state.focusId, old(), !$('[data-el=age]').hidden, $('[data-el=date]').hidden, $('[data-el=sure]').textContent, notice()]
    state.set({ rate: -86400, playing: true }); out.back = [await until(() => old()), ...look()]; state.set({ rate: 86400 }); out.on = [await until(() => !old()), ...look()]
    const { era, ages } = Object.fromEntries([...document.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e]))
    era.value = 0; era.dispatchEvent(new Event('change')); await frames(12); out.cloud = [...look(), $('[data-body=earth]').className, state.playing]
    press('[data-body=moon]'); await frames(12); out.moon = [...look(), $('[data-el=claims]').textContent.length > 50]
    ages.value = 500; ages.dispatchEvent(new Event('input')); await frames(12); out.gone = look()
    press('[data-body=cassini]'); await frames(12); out.probe = look()
    ages.value = 9990; ages.dispatchEvent(new Event('input')); await frames(12); out.late = [...look(), $('.age').textContent]
    ages.value = 10000; ages.dispatchEvent(new Event('input')); await frames(12); out.now = [Math.abs(state.timeMs - Date.now()) < 5000, ...look()]
    return out`)
  assert.deepEqual(s.back.slice(0, 6), [true, 'earth', true, true, true, '이론'], JSON.stringify(s))
  assert.match(s.back[6], /옛 시대입니다/)
  assert.deepEqual(s.on.slice(0, 6), [true, 'earth', false, false, false, '실제 위치'], JSON.stringify(s))
  assert.match(s.on[6], /^1900년입니다/)
  assert.deepEqual([...s.cloud.slice(0, 5), ...s.cloud.slice(6)], ['sun', true, true, true, '가설', 'unborn', true], JSON.stringify(s))
  assert.ok(s.moon[0] === 'moon' && s.moon[1] && s.moon[5].includes('처음 모습') && s.moon[6], JSON.stringify(s))
  assert.ok(s.gone[0] === 'sun' && s.gone[5].includes('아직 생기지 않은 때'), JSON.stringify(s)) // 달도 지구도 없던 때
  assert.ok(s.probe[0] === 'cassini' && !s.probe[1], JSON.stringify(s))
  assert.ok(s.late[1] && s.late[4] === '이론', JSON.stringify(s))
  assert.deepEqual(s.now.slice(0, 3), [true, s.late[0], false], JSON.stringify(s))
})
test('옛 시대: 주요 사건을 고르면 목록이 닫히고, 그 무렵으로 가서 앞으로 재생한다', () => {
  const s = open('?t=2010-01-01T00:00Z&rate=-3600', `const out = {}, { EVENTS } = await import('/src/past/text.js'), { myr } = await import('/src/past/clock.js'), key = () => dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    press('[data-body=cassini]'); await frames(4); state.set({ playing: true })
    press('.view summary'); press('[data-el=jump]'); await frames(2); key(); out.open = [$('dialog.jump').open, state.playing] // 목록이 열려 있으면 스페이스는 재생을 멈추지 않는다
    out.wrong = []
    for (const [k, e] of EVENTS.entries()) {
      if (k) state.set({ rate: -3600, playing: false }), press('[data-el=jump]')
      press('[data-past="' + k + '"]'); await frames(3)
      const t = myr(state.timeMs), ok = !$('dialog.jump').open && state.focusId === e.focus && state.playing && state.rate > 0 && (e.lead <= 0 ? t >= e.t : t < e.t) && notice().endsWith(': ' + e.name) && Number.isFinite(view.camera.position.length())
      if (!ok) out.wrong.push([e.name, t, state.focusId, notice()])
    }
    out.sheets = document.querySelectorAll('details[open]').length
    return out`, '', false, '375x667')
  assert.deepEqual(s, { open: [true, true], wrong: [], sheets: 0 }, JSON.stringify(s))
})
test('옛 시대: 막대의 맨 앞도 보이고, 날아가는 동안 천체가 생겨도 화면이 끊기지 않으며, 시대 이름과 멈춤이 어긋나지 않는다', () => {
  const s = open('?past=-0.17&rate=0', `const out = {}, el = Object.fromEntries([...document.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e])), { toMs, myr, line } = await import('/src/past/clock.js')
    const wait = async ms => { const t = performance.now(); while (performance.now() - t < ms) await frames(1) }
    out.first = [Number.isFinite(view.camera.near), view.renderer.info.render.calls > 1, document.querySelector('[data-body=sun]').className, el.then.textContent]
    state.timeMs = toMs(.6); await frames(3); state.set({ playing: true, rate: 1 }); press('[data-body=uranus]'); await frames(2); out.born = myr(state.timeMs); out.nan = 0 // 천왕성으로 날아가는 동안 해왕성이 생긴다
    for (let i = 0; view.flying && i < 300; i++) { await frames(1); if (!Number.isFinite(view.camera.position.length())) out.nan++ }
    out.till = myr(state.timeMs)
    el.era.focus(); el.era.value = 2; el.era.dispatchEvent(new Event('change')); state.timeMs = toMs(200); await wait(300); out.era = [el.era.value, el.claims.querySelector('h3').textContent, el.era.selectedOptions[0].textContent]
    press('[data-el=now]'); await wait(300); out.now = el.era.value
    press('[data-body=cassini]'); await wait(300); el.ages.value = 7000; el.ages.dispatchEvent(new Event('input')); await wait(300); out.scrub = [state.playing, state.sizeScale, state.focusId]
    state.timeMs = toMs(30); state.set({ rate: -3600, playing: true }); press('[data-body=moon]'); await wait(2600); out.back = [state.focusId, state.rate]
    press('[data-body=lost]'); await wait(300); out.lost = [state.focusId, el.name.textContent, el.then.textContent.includes('화면 속 크기')]
    state.set({ playing: false }); state.timeMs = toMs(60); press('[data-body=theia]'); await wait(1600); state.timeMs = toMs(60 + 3 / 8766e6); await wait(1600) // 테이아가 사라지면 충돌이 보이는 쪽으로 간다
    out.hit = [state.focusId, view.camera.position.clone().normalize().toArray().map(x => +x.toFixed(1))]
    state.timeMs = toMs(30); press('[data-body=earth]'); await wait(1600); state.timeMs = toMs(line.timeAt(line.parts.find(p => p.id === 'moon').s0 - .5 / line.total)) // 지구를 고른 채 충돌에 닿아도 보이는 쪽으로 간다
    state.set({ playing: true, rate: 1 }); await wait(2600); state.set({ playing: false }); out.ride = [state.focusId, view.camera.position.clone().normalize().toArray().map(x => +x.toFixed(1))]
    state.timeMs = toMs(.5); await frames(2); out.newborn = view.bodies.get('earth').spin.visible // 막 생긴 순간에도 보인다
    return out`, FLY)
  assert.deepEqual(s.first, [true, true, '', ''], JSON.stringify(s))
  assert.ok(s.nan === 0 && s.born < 1.3 && s.till > 1.3, JSON.stringify(s))
  assert.ok(s.era[1] === s.era[2] && s.era[0] !== '2' && s.now === 'now', JSON.stringify(s))
  assert.deepEqual([s.scrub, s.back, s.lost], [[false, 600, 'earth'], ['moon', 3600], ['lost', '다섯째 거대 행성', true]], JSON.stringify(s))
  assert.deepEqual([s.hit, s.ride, s.newborn], [['earth', [0.8, 0.6, -0.1]], ['earth', [0.8, 0.6, -0.1]], true], JSON.stringify(s))
})
test('옛 시대: 앞에서 오든 뒤에서 오든 같은 시각이면 같은 그림이고, 다녀와도 지금 화면은 그대로다', () => {
  const s = open('?focus=earth&t=2026-03-01T00:00Z&rate=0', `${SHARP}; ${CLOUDS}; const { START_MS, toMs } = await import('/src/past/clock.js')
    const shot = async (id, ms) => { state.timeMs = ms; __sim.draw(); view.lookAt(id); __sim.draw(); await frames(2); await clouds(id, ms); __sim.draw()
      const c = new OffscreenCanvas(480, 270).getContext('2d'); c.drawImage($('#view'), 0, 0, 480, 270); return c.getImageData(0, 0, 480, 270).data }
    const list = [['earth', Date.UTC(2026, 2, 1)], ['sun', toMs(-.1)], ['jupiter', toMs(4.5)], ['neptune', toMs(20)], ['earth', toMs(60 + 1e-8)], ['earth', toMs(61)], ['earth', toMs(3880)], ['saturn', toMs(4500)]]
    const first = []; for (const [id, ms] of list) first.push(await shot(id, ms))
    const off = [], lit = first.map(a => a.reduce((m, v, i) => m + (i % 4 < 3 && v > 30), 0))
    for (let k = list.length - 1; k >= 0; k--) { const b = await shot(...list[k]); off.unshift(first[k].reduce((m, v, i) => m + (Math.abs(v - b[i]) > 8), 0) / b.length) }
    return { off, lit }`, `${STILL}; ${KEEP}`)
  s.off.forEach((d, k) => assert.ok(d < 0.002 && s.lit[k] > 300, `${k + 1}번째 장면: ${d}, ${s.lit[k]}`))
})
test('옛 시대: 처음부터 재생해도 카메라가 다른 천체 속에 들지 않고, 화면이 홱 돌지 않는다', () => {
  const s = open('?past=0.6&rate=0', `const { camera, bodies } = view, { line, toMs } = await import('/src/past/clock.js'), out = []
    let T = performance.now(); performance.now = () => T; state.set({ playing: false })
    for (const [id, from, to] of [['earth', .6, 30], ['io', 4.02, 11.5], ['moon', 60.0001, 1000], ['pluto', 3.6, 45]]) {
      state.timeMs = toMs(from); view.lookAt(id); for (let k = 0; k < 30; k++) T += 100, __sim.draw()
      let near = 99, turn = 0, last = camera.quaternion.clone()
      for (let p = line.placeOf(from); p < line.placeOf(to); p += 1 / 20 / line.total) {
        T += 50; state.timeMs = toMs(line.timeAt(p)); __sim.draw()
        for (const [o, b] of bodies) if (o !== id && b.group.visible) near = Math.min(near, camera.position.distanceTo(b.group.position) / b.spin.scale.x)
        turn = Math.max(turn, 57.3 * camera.quaternion.angleTo(last)); last = camera.quaternion.clone()
      }
      out.push([id, state.focusId, near, turn])
    }
    return out`, FLY)
  for (const [id, focus, near, turn] of s) assert.ok(id === focus && near > 1 && turn < 12, `${id}: ${focus} ${near} ${turn}`)
})
test('먼 미래: 재생으로 2100년을 앞뒤로 지나고, 막대의 가운데는 지금이며, 사라진 천체를 고르면 사라지기 전으로 가고, 끝에서 멈춘다', () => {
  const s = open('?focus=earth&t=2099-12-31T23:59:57Z&rate=0', `const out = {}, { AHEAD } = await import('/src/era.js'), el = Object.fromEntries([...document.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e]))
    const until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await frames(1); await frames(8); return ok() }, far = () => state.timeMs > AHEAD.edge, look = () => [state.focusId, far(), !el.age.hidden, el.date.hidden, el.sure.textContent, notice()]
    const slide = async v => { el.ages.value = v; el.ages.dispatchEvent(new Event('input')); await frames(12) }
    state.set({ rate: 86400, playing: true }); out.on = [await until(far), ...look()]; state.set({ rate: -86400 }); out.back = [await until(() => !far()), ...look()]
    el.era.value = 'f3'; el.era.dispatchEvent(new Event('change')); await frames(12); out.giant = [...look(), el.era.selectedOptions[0].textContent === el.claims.querySelector('h3').textContent, state.playing]
    state.timeMs = AHEAD.toMs(9000); await frames(12); press('[data-body=earth]'); await frames(12); out.earth = [...look(), AHEAD.t(state.timeMs)]
    await slide(17000); out.eaten = look()
    await slide(10060); out.now = [Math.abs(state.timeMs - Date.now()) < 5000, el.era.value]
    state.timeMs = AHEAD.toMs(9.99e8); state.set({ rate: 3600, playing: true }); out.end = [await until(() => !state.playing), AHEAD.t(state.timeMs), notice()]
    return out`)
  assert.deepEqual(s.on.slice(0, 6), [true, 'earth', true, true, true, '예측'], JSON.stringify(s))
  assert.match(s.on[6], /먼 미래입니다/)
  assert.deepEqual(s.back.slice(0, 6), [true, 'earth', false, false, false, '실제 위치'], JSON.stringify(s))
  assert.match(s.back[6], /^2100년입니다/)
  assert.deepEqual([...s.giant.slice(0, 5), ...s.giant.slice(6)], ['sun', true, true, true, '예측', true, true], JSON.stringify(s))
  assert.ok(s.earth[0] === 'earth' && s.earth[5].includes('마지막 모습') && s.earth[6] > 7580 && s.earth[6] < 7589.5, JSON.stringify(s))
  assert.ok(s.eaten[0] === 'sun' && s.eaten[5].includes('태양에 삼켜졌습니다'), JSON.stringify(s))
  assert.deepEqual([s.now, s.end.slice(0, 2)], [[true, 'now'], [true, 1e9]], JSON.stringify(s))
})
test('먼 미래: 주요 사건을 고르면 그 무렵으로 가서 앞으로 재생한다', () => {
  const s = open('?t=2010-01-01T00:00Z&rate=-3600', `const { EVENTS } = await import('/src/future/text.js'), { AHEAD } = await import('/src/era.js'), wrong = []
    for (const [k, e] of EVENTS.entries()) {
      state.set({ rate: -3600, playing: false }); press('[data-el=jump]'); press('[data-ahead="' + k + '"]'); await frames(3)
      const t = AHEAD.t(state.timeMs), ok = !$('dialog.jump').open && state.focusId === e.focus && state.playing && state.rate > 0 && t >= 0 && t < e.t && notice().endsWith(': ' + e.name) && Number.isFinite(view.camera.position.length())
      if (!ok) wrong.push([e.name, t, state.focusId, notice()])
    }
    return wrong`, '', false, '375x667')
  assert.deepEqual(s, [])
})
test('먼 미래: 앞에서 오든 뒤에서 오든 같은 시각이면 같은 그림이고, 다녀와도 지금과 옛 화면은 그대로다', () => {
  const s = open('?focus=earth&t=2026-03-01T00:00Z&rate=0', `${SHARP}; ${CLOUDS}; const { AHEAD, PAST } = await import('/src/era.js'), at = AHEAD.toMs
    const shot = async (id, ms) => { state.timeMs = ms; __sim.draw(); view.lookAt(id); __sim.draw(); await frames(2); await clouds(id, ms); __sim.draw()
      const c = new OffscreenCanvas(480, 270).getContext('2d'); c.drawImage($('#view'), 0, 0, 480, 270); return c.getImageData(0, 0, 480, 270).data }
    await shot('jupiter', at(1)); await new Promise(r => setTimeout(r, 2500)) // 지구 뒤에 보이는 목성의 그림을 먼저 받아 둔다
    const list = [['earth', Date.UTC(2026, 2, 1)], ['saturn', PAST.toMs(4500)], ['saturn', at(100)], ['earth', at(1800)], ['sun', at(7589.8)], ['jupiter', at(7600)], ['sun', at(7720.01)], ['jupiter', at(4.2e4)], ['sun', at(5e4)]]
    const first = []; for (const [id, ms] of list) first.push(await shot(id, ms))
    const off = [], lit = first.map(a => a.reduce((m, v, i) => m + (i % 4 < 3 && v > 30), 0))
    for (let k = list.length - 1; k >= 0; k--) { const b = await shot(...list[k]); off.unshift(first[k].reduce((m, v, i) => m + (Math.abs(v - b[i]) > 8), 0) / b.length) }
    return { off, lit }`, `${STILL}; ${KEEP}`)
  s.off.forEach((d, k) => assert.ok(d < 0.002 && s.lit[k] > 300, `${k + 1}번째 장면: ${d}, ${s.lit[k]}`))
})
test('먼 미래: 재생하는 동안 카메라가 다른 천체 속에 들지 않고, 화면이 홱 돌지 않는다', () => {
  const s = open('?future=1&rate=0', `const { camera, bodies } = view, { line, toMs } = await import('/src/future/clock.js'), out = []
    let T = performance.now(); performance.now = () => T; state.set({ playing: false })
    for (const [id, from, to] of [['earth', 7575, 7587.5], ['mars', 7580, 7600], ['jupiter', 7710, 7730], ['io', 3.6e4, 9.7e4], ['neptune', 3.4e4, 38400], ['sun', 7586, 7592], ['sun', 7719.8, 7720.05]]) {
      state.timeMs = toMs(from); view.lookAt(id); for (let k = 0; k < 30; k++) T += 100, __sim.draw()
      let near = 99, turn = 0, where = 0, last = camera.quaternion.clone()
      for (let p = line.placeOf(from); p < line.placeOf(to); p += 1 / 20 / line.total) {
        T += 50; state.timeMs = toMs(line.timeAt(p)); __sim.draw()
        for (const [o, b] of bodies) if (o !== id && b.group.visible) { const d = camera.position.distanceTo(b.group.position) / b.spin.scale.x; if (d < near) near = d, where = [o, line.timeAt(p)] }
        turn = Math.max(turn, 57.3 * camera.quaternion.angleTo(last)); last = camera.quaternion.clone()
      }
      out.push([id, state.focusId, near, turn, where])
    }
    return out`, FLY, false, '640x360')
  for (const [id, focus, near, turn, where] of s) assert.ok(id === focus && near > 1 && turn < 12, `${id}: ${focus} ${near} ${turn} ${where}`)
})
test('탄생 모드: 장마다 이름과 설명이 맞고, 앞뒤로 오가도 같은 시각이면 같은 그림이다', () => {
  const s = open('birth.html?t=0', `const out = []
    const shot = async at => { state.playing = false; state.s = at; await frames(3); await new Promise(r => setTimeout(r, 120)); await frames(1)
      const c = new OffscreenCanvas(320, 180).getContext('2d'); c.drawImage($('#view'), 0, 0, 320, 180); return c.getImageData(0, 0, 320, 180).data }
    const buttons = [...document.querySelectorAll('[data-chapter]')], first = []
    for (const b of buttons) { b.click(); const at = state.s + 0.02; first.push([at, await shot(at)]); out.push([b.textContent.slice(3), $('[data-el=name]').textContent, document.querySelectorAll('.claim').length, first.at(-1)[1].reduce((m, v, i) => m + (i % 4 < 3 && v > 30), 0)]) }
    const off = []
    for (const [at, a] of first.reverse()) { const b = await shot(at); off.push(a.reduce((m, v, i) => m + (Math.abs(v - b[i]) > 12), 0) / a.length) }
    return { out, off }`, KEEP)
  assert.equal(s.out.length, 8)
  for (const [button, title, claims, lit] of s.out) assert.ok(button.trim() === title && claims >= 2 && lit > 100, JSON.stringify([button, title, claims, lit]))
  s.off.forEach((d, k) => assert.ok(d < 0.002, `뒤에서 ${k + 1}번째 장: ${d}`))
})
test('탄생 모드: 스페이스로 멈추고 이어지며, 끝에서 다시 누르면 처음부터 재생한다', () => {
  const s = open('birth.html', `const out = [state.playing]
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); out.push(state.playing); const at = state.s; await frames(5); out.push(state.s === at)
    state.s = 1; await frames(2); $('[data-el=play]').click(); await frames(3); return [...out, state.playing, state.s < 0.1]`, FLY)
  assert.deepEqual(s, [true, false, true, true, true])
})
test('두 화면 모두 화살표와 더하기 키로 돌리고 확대하며, 탄생 화면은 멈추면 거의 그리지 않는다', () => {
  const body = `const v = window.__birth ?? view, c = v.controls, type = key => $('#view').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })), at = () => [c.getAzimuthalAngle(), c.getDistance()], a = at()
    type('ArrowLeft'); await frames(40); const b = at(); type('+'); await frames(40); const d = at()
    await new Promise(r => setTimeout(r, 2500)); const { render } = v.renderer.info, n = render.frame; await new Promise(r => setTimeout(r, 1000)); return [b[0] - a[0], d[1] / b[1], render.frame - n]`
  for (const page of ['?', 'birth.html?t=2']) {
    const [turned, zoom, frames] = open(page, body)
    assert.ok(Math.abs(turned) > 0.05 && zoom < 0.95, `${page}: ${turned}, ${zoom}`)
    if (page !== '?') assert.ok(frames < 10, `멈춘 동안 1초에 ${frames}번 그렸다`)
  }
})
test('탄생 모드: 다른 결과를 고르면 달라지는 장부터 재생하고, 끝까지 넘기면 처음 결과로 돌아온다', () => {
  const look = `await frames(3); return [new URLSearchParams(location.search).get('run'), $('.go[href*=run]').getAttribute('href'), $('.hint').textContent.match(/지금은 (\\d+)번/)[1], $('[data-el=name]').textContent, state.playing, __birth.head.made.rocky.seed]`
  const out = ['', '?run=1', '?run=2', '?run=12', '?run=13', '?run=x', '?run=3&t=2'].map(q => open('birth.html' + q, look, FLY))
  assert.deepEqual(out.map(o => o.slice(0, 5)), [[null, '?run=2', '1', '구름이 무너지다', true], ['1', '?run=2', '1', '부딪쳐 자라는 땅', true], ['2', '?run=3', '2', '부딪쳐 자라는 땅', true], ['12', '?run=1', '12', '부딪쳐 자라는 땅', true],
    ['13', '?run=2', '1', '구름이 무너지다', true], ['x', '?run=2', '1', '구름이 무너지다', true], ['3', '?run=4', '3', '원반과 거대 행성', false]])
  assert.equal(new Set(out.map(o => o[5])).size, 4)
})
test('탄생 모드: 결과를 한눈에 보는 창은 자료를 못 받으면 알리고 다시 받으며, 실제와 결과의 가로축이 같고, 어느 결과를 보든 1번 줄은 1번이다', () => {
  const s = open('birth.html?run=7', `const wait = async ok => { for (let i = 0; i < 100 && !ok(); i++) await new Promise(r => setTimeout(r, 50)) }, runs = $('[data-el=runs]')
    press('[data-el=all]'); await wait(() => runs.textContent.includes('못')); const failed = runs.textContent; runs.closest('dialog').close()
    press('[data-el=all]'); await wait(() => runs.querySelector('li')); const box = q => { const { left, width } = $(q).getBoundingClientRect(); return [left, width] }
    const { playing } = state; document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    return { failed, rows: runs.querySelectorAll('a').length, now: runs.querySelector('[aria-current]').getAttribute('href'), first: runs.querySelector('a').ariaLabel, axes: [box('.runs p .orbit'), box('.runs li .orbit')], tall: Math.max(...[...document.querySelectorAll('.orbit small')].map(e => e.offsetHeight)), same: playing === state.playing }`,
    `const real = fetch; let bad = true; window.fetch = async (u, o) => { if (bad && String(u.url ?? u).includes('run12.json')) { bad = false; throw new Error('시험') } return real(u, o) }`, true, '390x844')
  assert.ok(s.tall < 20 && s.failed.includes('받지 못했습니다') && s.rows === 12 && s.now === '?run=7' && s.first.includes('0.565 AU') && s.same, JSON.stringify(s))
  assert.deepEqual(s.axes[0], s.axes[1])
})
test('탄생 모드: 태양에 떨어지는 천체는 태양에 닿고, 늦게 합쳐지는 천체는 거꾸로 돌지 않고 상대를 만난다', () => {
  // 그린 공의 자리를 읽는다. 행성은 살아 있는 안쪽 천체가 뒤쪽에 차례로 든다
  const track = `const { system, line, renderer } = __birth, total = line.total, real = renderer.render.bind(renderer), out = []; let mesh
    renderer.render = (s, c) => { mesh = s.children[0].children.find(o => o.isInstancedMesh); real(s, c) }; state.playing = false
    const where = async (sec, id) => { state.s = sec / total; await frames(2); const t = line.timeAt(state.s), live = system.rocky.filter(b => t <= b.stop), k = 16 * (mesh.count - live.length + live.findIndex(b => b.id === id)); return [...mesh.instanceMatrix.array.slice(k + 12, k + 15)] }
    for (const b of system.rocky.filter(PICK)) { const path = []; for (let k = 55; k > 0; k -= 3) path.push(await where(b.meet - k / 60, b.id)); out.push({ path, mate: b.mate ? await where(b.meet - 1 / 60, b.mate.id) : [0, 0, 0] }) }
    return out`
  const near = ({ path, mate }) => Math.hypot(...path.at(-1).map((q, k) => q - mate[k])), falls = open('birth.html?run=12', track.replace('PICK', 'b => b.end?.sun')), late = open('birth.html?run=3', track.replace('PICK', 'b => b.mate && b.stop > __birth.head.moon.t'))
  assert.deepEqual([falls.length, late.length], [2, 1])
  for (const f of [...falls, ...late]) assert.ok(near(f) < .1, `마지막 간격 ${near(f)}`)
  const turn = late[0].path.map(q => Math.atan2(-q[2], q[0])).map((x, k, all) => k ? Math.atan2(Math.sin(x - all[k - 1]), Math.cos(x - all[k - 1])) : 0)
  assert.ok(Math.min(...turn) > -.01, `거꾸로 돈다: ${turn}`)
})
test('받는 순서: 궤적이 오류도 없이 멈춰도 나머지 지도를 받고, 위성을 열면 그 행성의 구름은 기다리지 않는다', () => {
  const urls = open('?focus=io', 'return window.__urls', `const real = fetch, urls = window.__urls = []; window.fetch = (u, o) => { u = String(u.url ?? u); urls.push(u); return u.includes('tracks.bin') ? new Promise(() => {}) : real(u, o) }
    const wait = setInterval(() => { if (urls.some(u => u.includes('neptune.jpg'))) { clearInterval(wait); window.__ready = true } }, 50)`)
  const at = name => urls.findIndex(u => u.includes(name))
  assert.ok(at('io.jpg') < at('neptune.jpg') && at('flow/jupiter/meta') >= 0 && at('flow/jupiter/meta') < at('neptune.jpg'), urls.join())
  assert.ok(at('flow/saturn/meta') < 0 || at('flow/saturn/meta') > at('neptune.jpg'), urls.join())
})
test('탄생 모드: 계산 자료를 못 받으면 알린다', () => {
  assert.match(open('birth.html', `return $('.notice').textContent`, `fetch = async () => new Response('', { status: 404 }); const wait = setInterval(() => { if (document.querySelector('[role=alert]')) { clearInterval(wait); window.__ready = true } }, 50)`, true), /자료를 읽지 못했습니다/)
})
for (const [planet, name] of [['jupiter', '목성'], ['saturn', '토성']]) test(`실시간 ${name}: 흐르고, 누른 자리에 고른 방향의 소용돌이가 생기고, 끌면 생기지 않고, 처음부터 다시 하면 사라진다`, () => {
  const s = open(`${planet}.html`, `const { fluid, renderer, head, clouds } = __live, { nx, ny } = head, c = $('#view'), a = new Float32Array(2 * nx * ny)
    const look = () => { renderer.readRenderTargetPixels(fluid.state[0], 0, 0, nx, ny, a); let white = 0, spin = 0; for (let i = 0; i < a.length; i += 2) if (a[i + 1] > .9) white++, spin += a[i]; return [white > 0, Math.sign(Math.round(spin))] }
    const at = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, isPrimary: true, button: 0, pointerId: 1, bubbles: true })), tap = (x, y, to = x) => { at('pointerdown', x, y); at('pointerup', to, y) }
    c.setPointerCapture = c.releasePointerCapture = () => {}
    const from = fluid.steps; await frames(90); const flows = fluid.steps > from, out = [look()]
    press('[data-el=play]'); await frames(2)
    tap(700, 300, 760); out.push(look()); tap(1200, 60); out.push(look()); tap(700, 300); out.push(look()); fluid.step(); out.push(look()) // 만들던 다음 걸음에도 들어간다
    press('[data-el=restart]'); press('[name=spin][value="-1"]'); out.push(look()); c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); out.push(look())
    await frames(3); return { flows, out, passed: $('[data-el=passed]').textContent, notice: notice(), name: $('h2').textContent, here: $('nav [aria-current]').textContent, back: $('.go').getAttribute('href') }`)
  assert.deepEqual(s, { name: `실시간 ${name}`, here: name, back: `./?focus=${planet}`, flows: true, out: [[false, 0], [false, 0], [false, 0], [true, 1], [true, 1], [false, 0], [true, -1]], passed: '0시간', notice: '' })
})
test('실시간 태양: 흐르고, 누른 자리에 고른 극성의 흑점 무리가 생기고, 끌면 생기지 않고, 처음부터 다시 하면 사라지고, 자기장 화면으로 바뀐다', () => {
  const s = open('sun.html', `const { flux, head, state: live } = __live, { nx, ny } = head, c = $('#view'); c.setPointerCapture = c.releasePointerCapture = () => {}
    const at = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, isPrimary: true, button: 0, pointerId: 1, bubbles: true })), tap = (x, y, to = x) => { at('pointerdown', x, y); at('pointerup', to, y) }
    const was = flux.field().slice(); await frames(60); const flows = flux.field().some((v, k) => v !== was[k]); press('[data-el=play]'); press('[data-el=restart]'); await frames(2)
    const base = flux.field().slice(), look = () => { let hi = 0, lo = 0, a = 0, b = 0; flux.field().forEach((v, k) => { const d = v - base[k]; if (d > hi) hi = d, a = k % nx; if (d < lo) lo = d, b = k % nx }); return hi > 500 && lo < -500 ? Math.sign(a - b) : 0 } // 1: + 극이 서쪽(경도가 큰 쪽)
    const out = [look()]; __live.camera.position.set(0, .9, -3).setLength(3); await frames(4) // 동경 90°, 북위 17°
    tap(760, 330, 820); out.push(look()); tap(1270, 20); out.push(look()); c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); out.push(look()); press('[data-el=restart]'); out.push(look())
    press('[name=spin][value="-1"]'); c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); out.push(look()); press('[name=view][value=magnetic]'); await frames(3)
    return { flows, out, view: live.view, passed: $('[data-el=passed]').textContent, notice: notice(), name: $('h2').textContent, here: $('nav [aria-current]').textContent, back: $('.go').getAttribute('href'), rows: $('[data-el=facts]').children.length }`)
  assert.deepEqual(s, { flows: true, out: [0, 0, 0, 1, 0, -1], view: 'magnetic', passed: '0시간', notice: '', name: '실시간 태양', here: '태양', back: './?focus=sun', rows: 3 })
})
test('실시간 지구: 흐르고, 누른 자리에 태풍이나 고기압이 생기고, 적도와 끌기에서는 생기지 않고, 해류에서는 부표를 뿌리고 무역풍을 줄이면 엘니뇨처럼 된다', () => {
  const s = open('earth.html', `const { air, sea, state: live, skyStep, camera } = __live, c = $('#view'), out = []; c.setPointerCapture = c.releasePointerCapture = () => {}
    const at = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, isPrimary: true, button: 0, pointerId: 1, bubbles: true })), tap = (x, y, to = x) => { at('pointerdown', x, y); at('pointerup', to, y) }
    const enter = () => c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })), look = () => out.push(air.storms.map(s => s.kind === 'low' ? 'L' : 'H').join('')), face = async (lat, lon) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; camera.position.set(3 * Math.cos(a) * Math.cos(b), 3 * Math.sin(a), -3 * Math.cos(a) * Math.sin(b)); await frames(4) }
    await new Promise(r => setTimeout(r, 1500)); const flows = air.steps > 0; press('[data-el=play]'); press('[name=wild][value="0"]'); press('[data-el=restart]'); await frames(2); look()
    tap(700, 300, 760); look(); await face(2, 170); enter(); look(); const equator = notice(); await face(17, 170); enter(); look(); const s0 = air.storms.at(-1), born = [Math.round(s0.lat), Math.round(s0.lon), s0.v]
    press('[name=spin][value="-1"]'); await face(30, 175); enter(); look(); const names = [...document.querySelectorAll('.names div')].filter(e => e.style.visibility === 'visible').length > 1, rows = $('[data-el=facts]').children.length
    const pick = (key, v) => press('[name=' + key + '][value="' + v + '"]'), set = (key, v) => { const e = $('[data-key=' + key + ']'); e.value = v; e.dispatchEvent(new Event('input')) }, limit = () => parseInt([...$('[data-el=facts]').children].map(e => e.textContent).find(t => t.startsWith('열대 바다')).match(/초속 (\\d+)/)[1])
    await frames(2); const limits = [limit()]; set('warm', 2); await frames(2); limits.push(limit()); pick('whole', 1); await frames(2); limits.push(limit()); set('warm', 0); pick('whole', 0)
    pick('day', 1); await new Promise(r => setTimeout(r, 1500)); const night = [live.rate, __live.look.night.value > .9]; pick('day', 0); live.rate = 6; pick('cradle', 1); await new Promise(r => setTimeout(r, 1500)); const { births } = __live, spread = () => births.map.reduce((a, x) => a + x, 0), wild = [births.all.length, spread()]; set('nino', 2); wild[1] = spread() !== wild[1]; pick('wild', 1); for (let n = 0; n < 480 && !births.all.length; n++) skyStep(); await frames(2); wild.push(births.all.length, $('[data-el=facts]').textContent.includes('저절로 생긴 태풍'), air.storms.some(s => / 1호$/.test(s.name ?? ''))); pick('wild', 0); pick('cradle', 0); set('nino', 0); air.storms.length = 0; air.storms.push(s0)
    for (let n = 0; n < 48; n++) skyStep(); const west = s0.lon < 169 || s0.lon > 175, grown = s0.v > 36; press('[data-el=restart]'); look()
    press('[name=view][value=sea]'); await frames(3); const rate = live.rate; await face(0, -140); enter(); const buoys = __live.floats.length, x0 = __live.floats.reduce((a, f) => a + f[0], 0) / buoys
    const slider = $('[data-key=trade]'); slider.value = .5; slider.dispatchEvent(new Event('input')); while (sea.days < 120) sea.step(); await frames(3); const chart = !!$('.nino svg'); pick('coupled', 1); const loop = [sea.coupled, live.rate]; const warm = $('[data-el=facts]').textContent
    sea.warm = 1.3; press('[name=view][value=clouds]'); await frames(2); const taken = [live.nino, air.nino, notice().includes('엘니뇨')]; set('nino', 0); press('[name=view][value=sea]'); await frames(2)
    press('[data-el=restart]'); await frames(3); press('[name=view][value=wind]'); await frames(3)
    return { wild, taken, limits, night, chart, loop, flows, out, equator: equator.includes('적도'), born, names, rows, west, grown, rate, buoys, warm: warm.includes('엘니뇨와 비슷'), sea: sea.days, left: __live.floats.length, back: live.rate, passed: $('[data-el=passed]').textContent, notice: notice(), name: $('h2').textContent, here: $('nav [aria-current]').textContent, home: $('.go').getAttribute('href') }`)
  assert.deepEqual(s, { wild: [0, true, 1, true, true], taken: [1.5, 1.5, true], limits: [75, 90, 77], night: [1, true], chart: true, loop: [true, 960], flows: true, out: ['LLL', 'LLL', 'LLL', 'LLLL', 'LLLLH', 'LLL'], equator: true, born: [17, 170, 35], names: true, rows: 5, west: true, grown: true, rate: 240, buoys: 80, warm: true, sea: 0, left: 0, back: 6, passed: '0시간', notice: '', name: '실시간 지구', here: '지구', home: './?focus=earth' })
})
test('실시간 목성: 계산할 수 없는 기기와 받지 못한 자료를 알린다', () => {
  const wait = `const wait = setInterval(() => { if (document.querySelector('[role=alert]')) { clearInterval(wait); window.__ready = true } }, 50)`
  assert.match(open('jupiter.html', `return $('.notice').textContent`, `const real = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { return n === 'EXT_color_buffer_float' ? null : real.call(this, n) }; ${wait}`, true), /실시간 계산을 할 수 없습니다/)
  assert.match(open('jupiter.html', `return $('.notice').textContent`, `fetch = async () => new Response('', { status: 404 }); ${wait}`, true), /읽지 못했습니다/)
})
test('영어: 여섯 화면에 한글이 남지 않고, 언어를 바꿔도 장면이 그대로다', () => {
  const LEFT = `const left = root => [...root.querySelectorAll('*')].filter(e => !e.closest('[lang=ko],script,style')).flatMap(e => [...[...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data), ...['title', 'aria-label', 'aria-valuetext'].map(k => e.getAttribute(k) ?? '')]).filter(t => /[가-힣]/.test(t)), found = new Set(), look = () => left(document).forEach(t => found.add(t))`
  const s = open('?focus=mars&t=2010-06-01T00:00Z&size=40&play=0&lang=en', `${LEFT}; look()
    for (const b of document.querySelectorAll('[data-body]:not(:disabled)')) { b.click(); await frames(8); look() }
    for (const q of ['[data-past="6"]', '[data-ahead="6"]']) { press(q); await frames(8); look() }
    press('[data-body=mars]'); __sim.actions.setTime(Date.UTC(2010, 5)); state.set({ sizeScale: 40, playing: false }); await frames(8)
    const a = $('[data-lang]'); a.addEventListener('click', e => e.preventDefault()); a.click(); return { left: [...found], href: a.getAttribute('href'), lang: document.documentElement.lang }`, STILL)
  const q = new URLSearchParams(s.href)
  assert.deepEqual([s.left, s.lang, q.get('lang'), q.get('focus'), q.get('size'), q.get('t')], [[], 'en', 'ko', 'mars', '40', '2010-06-01T00:00:00.000Z'])
  for (const page of ['birth.html?run=7&t=4000&lang=en', 'birth.html?t=60&lang=en', 'earth.html?play=0&lang=en', 'earth.html?play=0&view=sea&lang=en', 'jupiter.html?play=0&lang=en', 'saturn.html?play=0&lang=en', 'sun.html?play=0&lang=en']) assert.deepEqual(open(page, `${LEFT}; await frames(8); look(); return [...found]`), [], page)
})
