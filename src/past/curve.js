// 줄 사이를 넘치거나 멈칫거리지 않는 곡선으로 잇는다(Fritsch·Carlson 의 단조 3차식). 옛 시대와 먼 미래가 함께 쓴다.
// x: 커지는 가로축, y: 줄마다의 값 배열 → (s) => 값 배열. 양 끝 밖에서는 끝의 값이다.
export function curve(x, y) {
  const n = x.length
  const slope = y.map((row, k) => row.map((_, c) => {
    if (k === 0 || k === n - 1) return 0
    const l = (y[k][c] - y[k - 1][c]) / (x[k] - x[k - 1]), r = (y[k + 1][c] - y[k][c]) / (x[k + 1] - x[k])
    return l * r > 0 ? 2 * l * r / (l + r) : 0
  }))
  return s => {
    const k = Math.max(0, x.findLastIndex(v => s >= v))
    return k === n - 1 || s <= x[0] ? y[k] : y[k].map((p, c) => {
      const h = x[k + 1] - x[k], u = (s - x[k]) / h, v = 1 - u
      return p * v * v * (1 + 2 * u) + y[k + 1][c] * u * u * (3 - 2 * u) + h * u * v * (slope[k][c] * v - slope[k + 1][c] * u)
    })
  }
}
