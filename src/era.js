// 실제 위치를 계산하는 1900~2100년의 바깥: 옛 시대(src/past/)와 먼 미래(src/future/). 둘은 이름이 같은 함수를 낸다. 시각은 저마다의 t 로 받는다.
import { MAX_MS, MIN_MS } from './bodies.js'
import * as pastClock from './past/clock.js'
import * as past from './past/history.js'
import * as aheadClock from './future/clock.js'
import * as ahead from './future/history.js'

// t(ms): 그 시대의 시각, edge: 실제 위치와 맞닿는 때
export const PAST = { ...past, id: 'past', edge: MIN_MS, line: pastClock.line, secondsAt: pastClock.secondsAt, t: pastClock.myr, toMs: pastClock.toMs, advance: pastClock.advance }
export const AHEAD = { ...ahead, id: 'ahead', edge: MAX_MS, line: aheadClock.line, secondsAt: aheadClock.secondsAt, t: aheadClock.ahead, toMs: aheadClock.toMs, advance: aheadClock.advance }
export const eraOf = ms => ms < MIN_MS ? PAST : ms > MAX_MS ? AHEAD : null
export const isNow = ms => ms >= MIN_MS && ms <= MAX_MS
