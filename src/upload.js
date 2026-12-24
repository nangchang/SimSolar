// 큰 그림을 주 스레드를 멈추지 않고 읽어 GPU에 올린다. 8192×4096 색 지도 한 장을 그냥 읽어 올리면
// 위아래를 뒤집는 데 30~60ms, 올리는 데 약 180ms 를 멈춘다(M4 크롬에서 잼).
import * as THREE from 'three'

const STRIP = 2 ** 20 // 화면 한 번에 올리는 화소 수. sRGB 는 200만 화소부터 갑자기 느려진다.
// 띠는 거꾸로 된 그림에서 자른 다음 뒤집는다. 자르기만 하면 파이어폭스가 GPU에 올릴 때 자른 자리를 잊어 모든 띠가 첫 띠가 되고, 한 번에 자르며 뒤집으면 사파리가 엉뚱한 자리를 자른다.
const WORKER = `const plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, flip = { ...plain, imageOrientation: 'flipY' }
const cut = async (image, ...rect) => {
  const part = await createImageBitmap(image, ...rect, plain)
  return createImageBitmap(part, flip).finally(() => part.close())
}
const open = async ({ data: { src, strips }, ports: [port] }) => {
  const image = await createImageBitmap(src, strips && src instanceof Blob ? plain : flip)
  if (!strips) return port.postMessage(image, [image])
  const { width, height } = image, rows = Math.min(height, Math.ceil(${STRIP} / width))
  port.onmessage = async ({ data: y }) => {
    if (y === null) return image.close(), port.close()
    const n = Math.min(rows, height - y), strip = await cut(image, 0, height - y - n, width, n).catch(() => null)
    port.postMessage(strip, strip ? [strip] : [])
  }
  port.postMessage({ width, height, rows })
}
onmessage = e => open(e).catch(() => e.ports[0].postMessage(null))`
let worker
let turn = Promise.resolve() // 모든 모듈이 한 줄로 서서 화면 한 번에 한 띠만 올린다

// 위아래를 뒤집은 ImageBitmap. 푸는 일은 크롬이 따로 하지만 뒤집기는 부른 스레드에서 하므로 워커에 맡긴다.
// strips 면 upload 에 줄 것: 달라는 띠만 잘라 준다. 사파리는 ImageBitmap 의 일부만 올려도 전체의 화소를 바꿔서, 자르지 않으면 4096×2048 한 장의 첫 띠에 약 30ms, 다음 띠마다 10ms 를 멈춘다.
export async function loadImage(url, strips = false) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} (${r.status})`)
  return open(await r.blob(), strips).catch(() => { throw new Error(`${url} 을 그림으로 풀지 못했습니다`) })
}
// src: 그림 파일의 Blob 이나 ImageBitmap(워커로 넘어가 더는 쓸 수 없다)
export async function open(src, strips = true) {
  const { port1, port2 } = new MessageChannel()
  worker ??= new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })))
  worker.postMessage({ src, strips }, src instanceof ImageBitmap ? [port2, src] : [port2])
  const answer = () => new Promise(done => { port1.onmessage = e => done(e.data) })
  const image = await answer()
  if (!image) throw new Error('그림을 풀지 못했습니다')
  return strips ? { ...image, read: y => { port1.postMessage(y); return answer() }, close: () => port1.postMessage(null) } : image
}

// tex 는 형식과 필터를 정해 둔 빈 Texture 이거나 같은 크기의 그림을 이미 올린 것. image 는 loadImage(url, true) 의 것이고, 다 올리면 닫는다.
// stale() 이 참이 되면 그만둔다. 떠난 천체의 지도가 줄을 차지해 다음 그림을 늦추지 않게 한다.
// shortcut: WebGL 컨텍스트를 잃으면 빈 그림이 된다, 컨텍스트 복구를 지원할 때 다시 받는다
export async function upload(renderer, tex, image, stale) {
  const { width, height, rows } = image
  if (!tex.version) { // 자리만 잡고 아래에서 채운다
    tex.image = { width, height }
    tex.source.dataReady = false
    tex.flipY = false
    tex.needsUpdate = true
  }
  for (let y = 0, next = image.read(0); y < height; y += rows) {
    const strip = await next
    if (!strip) { image.close(); throw new Error('그림을 띠로 자르지 못했습니다') }
    if (y + rows < height) next = image.read(y + rows) // 이 띠를 올리는 동안 다음 띠를 자른다
    await (turn = turn.then(() => new Promise(requestAnimationFrame)))
    if (stale?.()) break
    tex.mipmapsAutoUpdate = y + rows >= height
    renderer.copyTextureToTexture(new THREE.Texture(strip), tex, null, new THREE.Vector2(0, y))
    strip.close()
  }
  image.close()
}
