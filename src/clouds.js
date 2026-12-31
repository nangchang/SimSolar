// 지구의 구름. 위성이 찍은 열흘을 되풀이해 흘린다. 프레임을 받고 고르는 일은 flow.js 가 하고, 여기서는 구름층과 그 그림자가 함께 쓰는 셰이더를 둔다.
// 자료는 tools/prepare_clouds.py, 형식은 DESIGN.md "흐름 자료 규약".
import * as THREE from 'three'

// flow.js 가 채우는 값. flowOn 이 0 이거나 flowMix.x 가 1 이면 멈춘 그림만 보인다
export const cloudUniforms = () => ({
  flowA: { value: null }, flowB: { value: null }, flowVel: { value: null }, flowPair: { value: 0 },
  flowMix: { value: new THREE.Vector3(1, 0, 0) }, flowF: { value: 0 }, flowOn: { value: 0 },
})
// 그 자리의 구름의 짙기. 앞뒤 두 그림을 그 사이의 움직임만큼 밀어 섞는다. tools/prepare_clouds.py 의 between 과 같은 식이다
export const CLOUD_GLSL = /* glsl */`
uniform sampler2D flowA, flowB;
uniform highp sampler2DArray flowVel;
uniform vec3 flowMix;
uniform float flowF, flowOn, flowPair;
float cloudAt(sampler2D still, vec2 at) {
  float moving = flowOn * (1. - flowMix.x), c = texture2D(still, at).r * (1. - moving);
  if (moving > 0.) {
    vec2 step_ = texture(flowVel, vec3(at, flowPair)).xy;
    c += flowOn * (flowMix.y * texture2D(flowA, at - flowF * step_).r + flowMix.z * texture2D(flowB, at + (1. - flowF) * step_).r);
  }
  return c;
}
`
// velocity.bin: int8 로 프레임마다 height × width × (동쪽, 북쪽). 정수 q 는 sign(q)·(q/127)²·full 이고, 프레임 한 칸 동안의 이동량(uv)이다
export function readMoves({ width, height, full }, frames, buffer) {
  const q = new Int8Array(buffer), out = new Uint16Array(q.length)
  if (q.length !== 2 * width * height * frames) throw new Error(`구름의 움직임 자료의 크기가 다릅니다 (${q.length})`)
  const table = full.map(top => Uint16Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat(Math.sign(i - 128) * ((i - 128) / 127) ** 2 * top)))
  for (let i = 0; i < q.length; i++) out[i] = table[i & 1][q[i] + 128]
  const t = new THREE.DataArrayTexture(out, width, height, frames)
  t.format = THREE.RGFormat
  t.type = THREE.HalfFloatType
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapS = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}
