// 탄생 모드의 시간. t: 가장 오래된 고체(CAI)가 굳은 때를 0 으로 센 백만 년. s: 시간 막대의 자리(0~1).
// 장마다 걸리는 시간(초)과 눈금이 다르다. bend 가 0 이면 고르게, 크면 앞쪽을 천천히 보여 준다(로그에 가까운 눈금).
export function createTimeline(chapters) {
  const total = chapters.reduce((sum, c) => sum + c.seconds, 0)
  let at = 0
  const parts = chapters.map(c => ({ ...c, s0: at / total, s1: (at += c.seconds) / total }))
  parts.at(-1).s1 = 1
  const curve = (x, k) => k ? Math.expm1(k * x) / Math.expm1(k) : x
  const uncurve = (y, k) => k ? Math.log1p(y * Math.expm1(k)) / k : y
  const clamp = x => Math.min(1, Math.max(0, x))
  const partAt = s => parts.find(p => s < p.s1) ?? parts.at(-1)
  return {
    parts, total, partAt,
    timeAt(s) { const p = partAt(s); return p.from + (p.to - p.from) * curve(clamp((s - p.s0) / (p.s1 - p.s0)), p.bend ?? 0) },
    placeOf(t) {
      const p = parts.find(p => t < p.to) ?? parts.at(-1)
      return p.s0 + (p.s1 - p.s0) * uncurve(clamp((t - p.from) / (p.to - p.from)), p.bend ?? 0)
    },
  }
}
