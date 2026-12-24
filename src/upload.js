// 큰 그림을 주 스레드를 멈추지 않고 읽어 GPU에 올린다. 8192×4096 색 지도 한 장을 그냥 읽어 올리면
// 위아래를 뒤집는 데 30~60ms, 올리는 데 약 180ms 를 멈춘다(M4 크롬에서 잼).
import * as THREE from 'three'

const STRIP = 2 ** 20 // 화면 한 번에 올리는 화소 수. sRGB 는 200만 화소부터 갑자기 느려진다.
const DECODER = `onmessage = async ({ data, ports: [port] }) => {
  const image = await createImageBitmap(data, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => null)
  port.postMessage(image, image ? [image] : [])
}`
let worker
let turn = Promise.resolve() // 모든 모듈이 한 줄로 서서 화면 한 번에 한 띠만 올린다

// 위아래를 뒤집은 ImageBitmap. 푸는 일은 크롬이 따로 하지만 뒤집기는 부른 스레드에서 하므로 워커에 맡긴다.
export async function loadImage(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} (${r.status})`)
  const blob = await r.blob(), { port1, port2 } = new MessageChannel()
  worker ??= new Worker(URL.createObjectURL(new Blob([DECODER], { type: 'text/javascript' })))
  worker.postMessage(blob, [port2])
  const image = await new Promise(done => { port1.onmessage = e => done(e.data) })
  if (!image) throw new Error(`${url} 을 그림으로 풀지 못했습니다`)
  return image
}

// tex 는 형식과 필터를 정해 둔 빈 Texture 이거나 같은 크기의 그림을 이미 올린 것. 다 올리면 image 를 닫는다.
// stale() 이 참이 되면 그만둔다. 떠난 천체의 지도가 줄을 차지해 다음 그림을 늦추지 않게 한다.
// shortcut: WebGL 컨텍스트를 잃으면 빈 그림이 된다, 컨텍스트 복구를 지원할 때 다시 받는다
export async function upload(renderer, tex, image, stale) {
  const { width, height } = image, src = new THREE.Texture(image), rows = Math.ceil(STRIP / width)
  if (!tex.version) { // 자리만 잡고 아래에서 채운다
    tex.image = { width, height }
    tex.source.dataReady = false
    tex.flipY = false
    tex.needsUpdate = true
  }
  for (let y = 0; y < height; y += rows) {
    tex.mipmapsAutoUpdate = y + rows >= height
    await (turn = turn.then(() => new Promise(requestAnimationFrame)))
    if (stale?.()) break
    renderer.copyTextureToTexture(src, tex, new THREE.Box2(new THREE.Vector2(0, y), new THREE.Vector2(width, Math.min(height, y + rows))), new THREE.Vector2(0, y))
  }
  image.close()
}
