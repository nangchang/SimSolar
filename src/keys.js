// 3차원 화면의 키보드 조작: 화살표로 돌리고 더하기와 빼기로 확대한다. 본 화면과 탄생 화면이 함께 쓴다.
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
