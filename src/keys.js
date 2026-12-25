// 본 화면과 탄생 화면이 함께 쓰는 키보드 조작.
// 3차원 화면: 화살표로 돌리고 더하기와 빼기로 확대한다.
export function addKeys(canvas, controls) {
  // 크롬은 누른 뒤에 키를 치면 :focus-visible 을 참으로 바꾼다. 초점 테두리는 Tab 으로 들어왔을 때만 그린다(style.css). 창만 바뀐 blur 는 뺀다.
  canvas.addEventListener('pointerdown', () => canvas.classList.add('pressed'))
  canvas.addEventListener('blur', () => { if (document.activeElement !== canvas) canvas.classList.remove('pressed') })
  const turn = (left, up) => { controls.rotateLeft(left * 0.15 * controls.rotateSpeed); controls.rotateUp(up * 0.15 * controls.rotateSpeed) }
  const KEYS = {
    ArrowLeft: () => turn(1, 0), ArrowRight: () => turn(-1, 0), ArrowUp: () => turn(0, 1), ArrowDown: () => turn(0, -1),
    '+': () => controls.dollyIn(0.85), '=': () => controls.dollyIn(0.85), '-': () => controls.dollyOut(0.85),
  }
  canvas.addEventListener('keydown', e => {
    if (!KEYS[e.key] || !controls.enabled || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    KEYS[e.key]()
  })
}
// 스페이스로 재생하고 멈춘다. busy(): 대화창이 열려 있는가
// 키보드로 옮겨 간 단추에서는 스페이스가 그 단추를 누른다. 마우스로 누른 단추에 초점이 남아 있으면 재생/일시정지로 쓴다.
// (:focus-visible 로는 구별할 수 없다. 크롬은 키를 누르는 순간 참으로 바꾼다.)
export function addSpace(toggle, busy) {
  let byPointer = false
  addEventListener('pointerdown', () => { byPointer = true }, true)
  addEventListener('keydown', e => {
    if (e.key === 'Tab') byPointer = false
    if (e.key !== ' ' || busy() || e.target.closest('input:not([type=range],[type=checkbox],[type=radio]),textarea,select')) return
    if (!byPointer && e.target.matches('button,summary,a,[type=checkbox],[type=radio]')) return
    e.preventDefault()
    if (!e.repeat) toggle()
  })
}
