// public/live/earth.bin 을 푼다. 형식은 DESIGN.md "실시간 지구의 자료 규약"
const KINDS = { i2: Int16Array, u1: Uint8Array }
export function readFields({ fields }, buffer) {
  const out = {}
  let at = 0
  for (const [name, kind, top, zero, size] of fields) {
    const Kind = KINDS[kind], bytes = size * Kind.BYTES_PER_ELEMENT, a = new Kind(buffer.slice(at, at + bytes)) // 두 바이트 값이 홀수 자리에서 시작해도 읽게 잘라 온다
    out[name] = Float32Array.from(a, q => q * top + zero)
    at += bytes
  }
  if (at !== buffer.byteLength) throw new Error(`earth.bin 의 크기가 다릅니다 (${buffer.byteLength})`)
  out.wet = Uint8Array.from(out.wet, x => x > .5 ? 1 : 0)
  return out
}
