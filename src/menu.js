// 여섯 화면이 함께 쓴다: 언어와 메뉴 숨기기 단추와, 메뉴가 비워 둔 자리의 가운데에 천체를 두는 카메라.
import { NARROW } from './birth/words.js'
import { L, langLink } from './lang.js'

export const appTools = `<div class="app">${langLink}<button type="button" class="hide"><svg viewBox="0 0 20 20" aria-hidden="true"><path/></svg><span></span></button></div>` // 앱 전체에 대한 것: 언어와 메뉴 숨기기. 시간 막대 안에 둔다. 자리는 style.css

// 단추를 잇는다. room(): 메뉴가 비워 둔 자리(px 사각형). hidden: 메뉴를 숨겼는가
export function createMenu(ui, onChange = () => {}) {
  const button = ui.querySelector('.hide'), dock = ui.querySelector(':scope > .panel'), cols = ui.querySelector('.cols'), narrow = matchMedia(NARROW)
  let hidden = false
  const show = () => {
    ui.classList.toggle('bare', hidden)
    button.title = button.querySelector('span').textContent = hidden ? L('메뉴 보이기', 'Show menus') : L('메뉴 숨기기', 'Hide menus')
    button.setAttribute('aria-label', button.title)
    button.querySelector('path').setAttribute('d', hidden ? 'M3 5h14M3 10h14M3 15h14' : 'M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5-8-5.5-8-5.5zM10 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM3.5 16.5l13-13')
  }
  show()
  button.onclick = () => { hidden = !hidden; show(); onChange() }
  return {
    get hidden() { return hidden },
    room() {
      const room = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      if (hidden) return room
      room.bottom = dock.getBoundingClientRect().top
      if (narrow.matches) { // 서랍은 막대 위에 쌓인다
        for (const e of [cols, ...ui.querySelectorAll('details[open] > .body')]) room.bottom = Math.min(room.bottom, e.getBoundingClientRect().top)
        return room
      }
      for (const p of ui.querySelectorAll('.side > details[open]')) { // 창의 높이는 천체마다 달라서, 열려 있으면 그쪽 기둥을 통째로 비운다
        const { left, right } = p.getBoundingClientRect()
        if (left + right < innerWidth) room.left = Math.max(room.left, right)
        else room.right = Math.min(room.right, left)
      }
      return room
    },
  }
}

// 천체를 둘 자리. 남은 자리가 아주 좁아도 천체가 화면 밖으로 잘리지 않게, 가장자리에서 짧은 변의 1/4 은 떨어진다.
export function centerOf(room, width, height) {
  const edge = Math.min(width, height) / 4, mid = (a, b, size) => Math.min(size - edge, Math.max(edge, (a + b) / 2))
  return room ? [mid(room.left, room.right, width), mid(room.top, room.bottom, height)] : [width / 2, height / 2]
}
// aim(camera, room, width, height): 카메라가 보는 점을 그 자리에 비치게 하고 그 자리를 [x, y] 로 돌려준다. 방향과 거리는 그대로다.
// 메뉴를 여닫으면 미끄러져 가고, 처음이거나 화면 크기가 바뀌었으면 바로 옮긴다.
export function createAim(glide) {
  let x = 0, y = 0, at = 0, size = ''
  return (camera, room, width, height) => {
    const now = performance.now(), [cx, cy] = centerOf(room, width, height), key = `${width},${height}`
    const jump = !glide || size !== key || Math.hypot(cx - x, cy - y) < 0.5, k = jump ? 1 : 1 - Math.exp((at - now) / 120)
    x += (cx - x) * k; y += (cy - y) * k
    at = now; size = key
    camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height)
    return [x, y]
  }
}
