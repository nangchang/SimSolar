// 영어로 연 화면의 글: 한글이 남거나 값이 빠진 곳이 없는지 모든 시대와 천체에서 훑는다. 언어는 불러올 때 정해지므로 브라우저인 척한 다음에 불러온다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

globalThis.location = { search: '?lang=en' }
globalThis.document = { documentElement: {}, querySelectorAll: () => [] }
Object.defineProperty(globalThis, 'localStorage', { value: { setItem() {}, getItem: () => null } })
const load = path => import(`../src/${path}`)
const [{ ABOUT }, { BODIES, BODY, COMETS, GONE, PROBES }, ui, words, birth, { combine }, { nextEclipse }, { orbitOf }, { elapsedText, sunRows }, { AHEAD, PAST }] =
  await Promise.all(['about.js', 'bodies.js', 'ui.js', 'birth/words.js', 'birth/text.js', 'birth/orbits.js', 'eclipses.js', 'ephemeris.js', 'live/ui.js', 'era.js'].map(load))
const ERAS = [[PAST, await load('past/text.js')], [AHEAD, await load('future/text.js')]]

const clean = (...texts) => { for (const text of texts.flat(Infinity)) assert.ok(typeof text === 'string' && text && !/[ㄱ-ㆎ가-힣]|undefined|NaN|null|\[object| {2}/.test(text.replace(/ class="[^"]*"/g, '').replace(/\n */g, '\n')), text) }
const said = claims => claims.map(([kind, text]) => { assert.ok(kind in words.KIND, kind); return text })

test('영어: 이름, 단위, 정보 창', () => {
  clean(Object.values(BODY).flatMap(b => [b.name, ...(b.events ?? []).map(e => e.name)]), Object.keys(words.KIND).map(words.badge), Object.values(ABOUT))
  clean(ui.RATES.flatMap(r => [ui.rateLabel(r), ui.rateLabel(-r)]), [...BODIES, ...GONE].flatMap(ui.bodyRows), PROBES.flatMap(ui.probeRows), COMETS.flatMap(ui.cometRows))
  clean(['solar', 'lunar'].map(kind => nextEclipse(kind, Date.UTC(2026, 0), 1).name), [0, 1, 25, 77, 9000].map(elapsedText), sunRows({ cycle: .48, north: -1.2, south: 3 }).flat())
  const span = { startMs: Date.UTC(1997, 9, 15), endMs: Date.UTC(2017, 8, 15), forecastMs: Date.UTC(1992, 3, 24) }
  clean(Object.values(BODY).flatMap(b => [0, Date.UTC(2030, 0)].flatMap(ms => [1, 600].flatMap(size => ui.notes(b, ms, size, b.kind === 'probe' ? span : null)))), [...PROBES, ...COMETS].map(b => ui.spanText(b, span)))
})
test('영어: 실시간 지구의 태풍과 바다', async () => {
  const w = await load('live/earth/words.js'), at = (lon, lat, v) => ({ kind: 'low', ko: '라가사', en: 'Ragasa', lon, lat, v })
  assert.deepEqual([at(140, 20, 60), at(-60, 27, 40), at(60, -15, 40), at(140, 20, 20), at(140, 20, 13)].map(w.kindOf), ['Typhoon', 'Hurricane', 'Cyclone', 'Tropical storm', 'Tropical depression'])
  clean(Object.values(w.SAY), [-1, 1].map(w.takenText), w.newName(1), w.skyRows([], 75).flat(), w.skyRows([at(140, 20, 60)], 75, [0, 1, 2, 3, 4].map(sea => ({ sea, lon: 140, lat: 15 }))).flat(), [0, 1, 2, 3, 4].map(sea => w.wildName({ sea, no: 2 })), [-1, 0, 1].map(warm => w.seaRows({ warm, east: 9 * warm, afloat: 3, ashore: 1 })), w.chartHtml(Array.from({ length: 500 }, (_, k) => 2 * Math.sin(k / 20))).replace(/<path[^>]*>/g, ''), w.nameOf({ kind: 'high' }))
  clean(Object.values(w.EARTH.modes).flatMap(m => [m.intro, m.tapped, m.hint, m.rates.map(m.rateText), [m.size, ...m.sliders ?? []].filter(Boolean).map(s => [s.label, s.text(s.max), s.text(0), s.text(s.min)]), (m.choices ?? []).map(c => [c.label, c.list.map(([, t]) => t)])]), said(w.EARTH.claims), w.EARTH.credit)
})
test('영어: 큰 수는 만·억·조가 아니라 million·billion·trillion 으로 센다', () => {
  assert.deepEqual([1, 1000, 25000, 1.5e5, 6e7, 1.6e8, 4.567e9, 1e14, 1e15].map(words.yearsText),
    ['1 year', '1,000 years', '25,000 years', '150,000 years', '60 million years', '160 million years', '4.57 billion years', '100 trillion years', '1 quadrillion years'])
  assert.equal(words.yearsText(9.999e8), '1 billion years') // 반올림이 단위를 넘는다
  assert.deepEqual([-2, .5, 1, 72, 8766e6].map(words.sinceText), ['2 hours before the impact', '30 minutes after the impact', '1 hour after the impact', '3 days after the impact', '1 million years after the impact'])
})
test('영어: 옛 시대와 먼 미래', () => {
  for (const [era, text] of ERAS) {
    clean(era.line.parts.filter(p => p.name).map(p => [p.name, said(text.STORY[p.id])]), said(Object.values(text.COMMON)), Object.values(text.SURE).map(([name, , why]) => [name, why]), text.EVENTS.map(e => e.name))
    for (let s = 0; s <= 1; s += .004) {
      const t = era.line.timeAt(s)
      clean((text.whenText ?? text.agoText)(t), text.momentText(t), text.flowText(t, 1), Object.values(text.CLAIMS).map(claims => said(claims(t))))
      for (const { id } of [...BODIES, ...GONE]) if (era.exists(id, t)) clean(text.factsAt(id, t, id !== 'sun' && id !== 'theia' && orbitOf(id, era.toMs(t))))
    }
  }
  clean(['earth', 'neptune'].map(ERAS[1][1].goneText))
})
test('영어: 탄생 화면의 모든 결과', () => {
  const file = name => JSON.parse(readFileSync(new URL(`../public/birth/${name}.json`, import.meta.url))), first = file('system')
  const heads = [first, ...Array.from({ length: first.made.tries.rocky[0] - 1 }, (_, k) => combine(first, file(`run${k + 2}`)))]
  heads.forEach((head, k) => clean(Object.values(birth.STORY).map(story => said(story(head, k + 1)))))
  clean(birth.SOURCES(first), birth.allHtml(heads.map(({ final, made }) => ({ final, close: made.rocky.close })), 3))
})
