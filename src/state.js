// 앱 상태 한 곳. set 은 바뀐 값만 알린다. 매 프레임 바뀌는 timeMs 는 main.js 가 직접 고치고 알리지 않는다.
export function createState(initial) {
  const subs = new Set(), s = { ...initial }
  s.set = patch => {
    const changed = Object.keys(patch).filter(k => s[k] !== patch[k])
    if (!changed.length) return
    Object.assign(s, patch)
    for (const f of subs) f(changed)
  }
  s.subscribe = f => { subs.add(f) }
  return s
}
export const DEFAULTS = {
  timeMs: 0, rate: 3600, playing: true, // rate: 실제 1초에 흐르는 시뮬레이션 초(음수는 거꾸로)
  pace: 1, // 옛 시대의 배속. 방향은 rate 의 부호를 따른다
  focusId: 'sun', view: 'free', // 'free' | 'surface'(천체와 함께 도는 카메라 + 고른 조명) | 'roam'(자유 비행)
  roamSpeed: 1, // 자유 비행의 빠르기(0.1~10배)
  sizeScale: 1, distPower: 1, // 크기 배율(1=실제), 거리 압축 지수(1=실제, 작을수록 압축)
  showOrbits: true, showLabels: true,
  showCurrents: false, // 지구의 해류(currents.js). 초점이 지구일 때만 그린다
  sunBand: 'visible', // 'visible' | '171' | '193' | '304'
  covered: [], // 화면에서 패널이 가린 자리(px 사각형). timeMs 처럼 ui.js 가 직접 고치고 알리지 않는다.
  room: null, // 메뉴가 비워 둔 자리(px 사각형, menu.js). 그 가운데에 천체를 둔다. null 이면 화면 전체. covered 처럼 고친다
}

export const hasFlow = id => id === 'jupiter' || id === 'saturn'
export const FLOW_RATE = 6 * 3600, CURRENT_RATE = 10 * 86400
// 표면 시점에서 지금 보는 흐름이 잘 보이는 속도. 흐르는 것이 없으면 0
export const surfaceRate = ({ view, focusId, showCurrents }) => view !== 'surface' ? 0 : hasFlow(focusId) ? FLOW_RATE : focusId === 'earth' && showCurrents ? CURRENT_RATE : 0
// 표면 시점으로 목성·토성의 구름이나 지구의 해류를 보는 동안만 흐름이 보이는 속도로 올린다. 떠날 때까지 손대지 않았으면 되돌린다.
export function boostRate(state) {
  let goal = surfaceRate(state), before = 0 // before: 올리기 전의 속도. 올리지 않았거나 그 뒤에 손댔으면 0
  state.subscribe(() => {
    const size = Math.abs(state.rate), sign = Math.sign(state.rate), next = surfaceRate(state)
    if (goal === next) {
      if (size !== goal) before = 0
      return
    }
    const own = before || size // 흐름에서 흐름으로 옮겨 가도 처음의 속도를 기억한다
    goal = next
    before = own < goal ? own : 0
    const rate = before ? goal : own
    if (rate !== size) state.set({ rate: sign * rate })
  })
}
