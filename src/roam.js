// 자유 비행의 조작: W A S D 로 움직이고 E Q 로 오르내리고, 끌거나 화살표로 둘러보고, 휠이나 +/− 로 빠르기를 바꾼다. 카메라는 scene.js 의 roam() 이 놓는다.
import { Euler, MathUtils, Vector3 } from 'three'

// e.code 로 읽는다. 한글 입력 상태에서 W 의 e.key 는 'ㅈ' 이다.
const MOVE = { KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] }
const LOOK = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } // 1초에 도는 각(라디안): 왼쪽, 위
const FASTER = { '+': 1.25, '=': 1.25, '-': 0.8 }
const { clamp } = MathUtils

// 함께 움직일 천체: 표면이 가장 가까운 것. list: [{ id, gap }], now: 지금 함께 가는 천체.
// 태양은 멀리서도 고른다. 지금 천체는 조금 더 붙들어, 두 천체의 가운데에서 이리저리 바뀌지 않게 한다.
export function anchorOf(list, now) {
  const far = ({ id, gap }) => gap * (id === 'sun' ? 0.3 : 1) * (id === now ? 0.7 : 1)
  return list.reduce((a, b) => far(b) < far(a) ? b : a).id
}
// dt초 동안 갈 거리. 가장 가까운 표면까지의 거리 gap 에 비례해 멀리서는 빠르고 가까이서는 느리다. gap 을 넘지 않아 천체를 뚫고 지나가지 않는다.
export const stride = (gap, speed, dt) => gap * (1 - Math.exp(-speed * dt))

// radPerPx(): 화면 1px 에 비치는 각. 끌면 잡은 자리가 손을 따라온다.
export function createPilot({ canvas, state, radPerPx }) {
  const held = new Set(), look = new Euler(0, 0, 0, 'YXZ'), on = () => state.view === 'roam'
  let grab = null
  const turn = (left, up) => { look.y += left; look.x = clamp(look.x + up, -Math.PI / 2, Math.PI / 2) }
  const faster = k => state.set({ roamSpeed: clamp(state.roamSpeed * k, 0.1, 10) })

  addEventListener('keydown', e => {
    if (e.key === 'Meta') held.clear() // 맥에서는 command 를 누른 동안 뗀 키의 keyup 이 오지 않는다
    const onView = e.target === canvas || e.target === document.body, k = onView && FASTER[e.key] // 화살표와 +/− 는 슬라이더와 목록도 쓴다
    if (!on() || !(MOVE[e.code] || k || onView && LOOK[e.code]) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target.closest('dialog,select,textarea,input:not([type=range],[type=checkbox],[type=radio])')) return
    e.preventDefault()
    if (k) faster(k)
    else held.add(e.code)
  })
  addEventListener('keyup', e => held.delete(e.code))
  addEventListener('blur', () => held.clear())
  canvas.addEventListener('wheel', e => {
    if (!on()) return
    e.preventDefault()
    faster(Math.exp(-0.002 * e.deltaY))
  }, { passive: false })
  canvas.addEventListener('pointerdown', e => {
    if (!on() || !e.isPrimary || e.button !== 0) return
    grab = [e.clientX, e.clientY]
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', e => {
    if (!grab || !e.isPrimary) return
    turn((e.clientX - grab[0]) * radPerPx(), (e.clientY - grab[1]) * radPerPx())
    grab = [e.clientX, e.clientY]
  })
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => { if (e.isPrimary) grab = null })

  return {
    get moving() { return on() && held.size > 0 },
    // 자세 quat 를 보던 채로 시작한다. 남는 기울기(라디안)를 돌려준다.
    start(quat) {
      held.clear()
      look.setFromQuaternion(quat)
      const roll = look.z
      look.z = 0
      return roll
    },
    step(rig, gap, dt) {
      for (const code of held) if (LOOK[code]) turn(...LOOK[code].map(a => a * dt))
      const way = new Vector3()
      for (const code of held) if (MOVE[code]) way.add(new Vector3(...MOVE[code]))
      rig.quaternion.setFromEuler(look)
      rig.position.add(way.normalize().applyQuaternion(rig.quaternion).multiplyScalar(stride(gap, state.roamSpeed, dt)))
    },
  }
}
