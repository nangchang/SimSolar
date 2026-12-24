"""2단계: 계산한 흐름으로 구름 색을 나른다.

속도장 자체를 순환시키므로(자유 소용돌이만 앞부분과 섞는다) 그 속도로 나른 그림도 저절로 순환한다.
구름 무늬는 며칠이면 줄무늬로 늘어나므로 세대를 나눈다. 한 세대의 그림은 가운데 시각에 원본 그대로이고, 앞뒤 시각의 모습은
흐름을 거슬러/따라 옮긴 것이다. 원본에서 떨어진 시간이 짧아 잔결이 남는다. 세대 교체는 흐름을 따라 움직이는 얼룩 단위로 일어난다.
"""
from functools import lru_cache
import numpy as np
from numba import njit, prange
from dynamics import Elliptic, Grid, background, bilin, drift_rad_s, eddy_rates, lin1, vortex_list


class Flow:
    """순환하는 유선함수. frame 단위 시각의 psi 와 한 프레임 이동 지도를 준다."""
    def __init__(s, c, path):
        s.c, s.snaps, s.fix = c, np.load(path, mmap_mode='r'), 0
        s.g = g = Grid(c, s.snaps.shape[2])
        s.U, Qb, F = background(c, g)
        s.el = Elliptic(c, g, F)
        s.ub = (s.U / g.r - drift_rad_s(c)) / g.dlon
        s.T = c['frames'] * c['frame_hours']
        s.nk, s.n = round(c['overlap_days'] * 24 / c['snap_h']), round(s.T / c['snap_h'])
        idx = range(0, s.n, 6)
        s.mean = sum(s.raw(i) for i in idx) / len(idx)
        s.fix = s.round_spots()
        s.mean = s.mean - s.fix
        s.cache = {}
        s.step = lru_cache(20)(s.step_map)

    def raw(s, i):
        return s.snaps[i + s.nk].astype('f4') * np.float32(s.c['psi_unit']) - s.fix

    def round_spots(s):
        """이름 있는 소용돌이 안쪽의 시간 평균 유선에서 타원이 아닌 부분. 이것을 빼면 그림의 타원이 유선과 겹쳐, 돌아도 모양이 변하지 않는다."""
        g, out = s.g, np.zeros_like(s.mean)
        base = -(np.cumsum(s.ub * g.dlon * g.r * g.M) * g.dlat)[:, None]
        for v in s.c['vortices']:
            for lo, k in vortex_list(v):
                A, B = np.array(v.get('look_km', (v['a_km'], v['b_km']))) * 1e3 * k
                e = np.hypot(((g.lon - np.radians(lo) + np.pi) % (2 * np.pi) - np.pi) * g.r[:, None] / A, (g.M * (g.lat - np.radians(v['lat'])))[:, None] / B)
                near = np.nonzero(e < 1.8)
                e, psi = e[near], (s.mean - out + base)[near]
                ring = np.polynomial.Polynomial.fit(e ** 2, psi, 7)  # 타원 고리마다의 평균을 매끄럽게
                t = np.clip((1.7 - e) / .6, 0, 1)
                out[near] += (psi - ring(e ** 2)) * t * t * (3 - 2 * t)
                x = np.array([.2, .5, .8, 1])
                print(v['name'], lo, '한 순환 동안의 회전수(반지름 비 .2 .5 .8 1)', (ring.deriv()(x ** 2) / (A * B) * s.T * 3600 / np.pi).round(1))
        return out

    def snap(s, i):
        i %= s.n
        if i in s.cache: return s.cache[i]
        p, a = s.raw(i), (i - (s.n - s.nk)) / s.nk
        if a > 0:
            th = np.pi / 2 * a * a * (3 - 2 * a)
            p = s.mean + np.float32(np.cos(th)) * (p - s.mean) + np.float32(np.sin(th)) * (s.raw(i - s.n) - s.mean)
        if len(s.cache) > 8: s.cache.pop(next(iter(s.cache)))
        s.cache[i] = p
        return p

    def psi(s, hour):
        x = hour / s.c['snap_h']; i = int(np.floor(x)); f = np.float32(x - i)
        return s.snap(i) * (1 - f) + s.snap(i + 1) * f

    def rates(s, psi):
        x, y = eddy_rates(psi, s.g)
        return x / np.float32(s.g.dlon), y / np.float32(s.g.dlat)

    def step_map(s, frame, sign, sub=8):
        """frame 시각의 격자점이 한 프레임 뒤(+1)나 앞(-1)에 있는 곳까지의 이동량(화소)."""
        h, dt = s.c['frame_hours'], s.c['frame_hours'] * 3600 / sub
        d = np.zeros((2, s.g.ny, s.g.nx), 'f4')
        for k in range(sub):
            x, y = s.rates(s.psi((frame + sign * (k + .5) / sub) * h))
            _march(d, s.ub, x, y, sign * dt)
        return d

    def maps(s, mid, life):
        """mid-life 부터 mid+life 프레임까지, 각 격자점이 mid 시각에 있던(있을) 곳까지의 이동량을 차례로 준다."""
        def add(D, t, sign):
            d = s.step(t, sign)
            o = carry(np.stack([*D, *D], -1), d, np.empty((s.g.ny, s.g.nx, 4), 'f4'))
            return np.stack([o[..., 0], o[..., 1]]) + d
        back = [np.zeros((2, s.g.ny, s.g.nx), 'f4')]
        for t in range(mid - 1, mid - life - 1, -1): back.append(add(back[-1], t, 1))
        D = back[0]
        while back: yield back.pop()
        for t in range(mid + 1, mid + life + 1):
            D = add(D, t, -1)
            yield D

    def mean_step(s, sub=8):
        """시간 평균 흐름을 따라 앞뒤로 반 프레임씩 움직인 거리. 재생 공식이 두 프레임을 가운데서 맞대므로 중심 차분이 맞다."""
        g, dt = s.g, s.c['frame_hours'] * 1800 / sub
        idx = range(0, s.n, 3)
        x, y = s.rates(sum(s.snap(i) for i in idx) / len(idx))
        a, b = np.zeros((2, 2, g.ny, g.nx), 'f4')
        for _ in range(sub): _march(a, s.ub, x, y, dt); _march(b, s.ub, x, y, -dt)
        # 재생 공식은 직선 이동만 할 수 있다. 한 프레임 사이에 궤적이 휘는 곳(대적점 테두리)에서 다 움직이면 무늬가 프레임마다 오그라들므로 줄인다.
        # 기준 bend_px 는 실제 반 프레임을 계산해 재생 결과와 비교해서 정했다.
        bend = np.hypot((a + b)[0] * (g.r / g.r.max())[:, None], (a + b)[1]) / 2 * s.c['width'] / g.nx  # 경도 방향은 실제 길이로: 화소로 재면 극 근처의 이동을 지나치게 줄인다
        return (a - b) / (1 + (bend / s.c['bend_px']) ** 2)


@njit(parallel=True, fastmath=True, cache=True)
def _march(d, ub, x, y, dt):
    ny, nx = x.shape
    for j in prange(ny):
        for i in range(nx):
            X, Y = i + d[0, j, i], j + d[1, j, i]
            mx = X + dt / 2 * (lin1(ub, Y) + bilin(x, Y, X)); my = Y + dt / 2 * bilin(y, Y, X)
            d[0, j, i] += dt * (lin1(ub, my) + bilin(x, my, mx)); d[1, j, i] += dt * bilin(y, my, mx)


@njit(fastmath=True, inline='always')
def quint(t):
    a, b, c, d, e, f = t + 2, t + 1, t, t - 1, t - 2, t - 3
    return (-b * c * d * e * f / 120, a * c * d * e * f / 24, -a * b * d * e * f / 12, a * b * c * e * f / 12, -a * b * c * d * f / 24, a * b * c * d * e / 120)


@njit(parallel=True, fastmath=True, cache=True)
def carry(src, d, out):
    """src[행, 열, 채널]을 이동 지도 d(흐름 격자 화소)로 옮긴다. 5차 보간이라 여러 번 옮겨도 덜 번진다. out 이 더 크면 확대도 한다."""
    H, W, k, z = src.shape[0], src.shape[1], src.shape[0] / d.shape[1], src.shape[0] / out.shape[0]
    for j in prange(out.shape[0]):
        ys = (j + .5) * z - .5; yc = (ys + .5) / k - .5
        for i in range(out.shape[1]):
            xs = (i + .5) * z - .5; xc = (xs + .5) / k - .5
            y, x = ys + k * bilin(d[1], yc, xc), xs + k * bilin(d[0], yc, xc)
            J, I = int(np.floor(y)), int(np.floor(x))
            wy, wx = quint(y - J), quint(x - I)
            s0 = s1 = s2 = s3 = 0.
            for a in range(6):
                jj, sh = J - 2 + a, 0
                if jj < 0: jj, sh = -1 - jj, W // 2
                elif jj >= H: jj, sh = 2 * H - 1 - jj, W // 2
                for b in range(6):
                    w = wy[a] * wx[b]; ii = (I - 2 + b + sh) % W
                    s0 += w * src[jj, ii, 0]; s1 += w * src[jj, ii, 1]; s2 += w * src[jj, ii, 2]; s3 += w * src[jj, ii, 3]
            out[j, i, 0] = s0; out[j, i, 1] = s1; out[j, i, 2] = s2; out[j, i, 3] = s3
    return out


@njit(parallel=True, fastmath=True, cache=True)
def blend(gens, ages, sharp, out):
    """세대별 선호도(얼룩 값 - 가운데 시각에서 떨어진 날수의 제곱)로 한 세대를 고른다."""
    G, (H, W, _) = len(gens), gens[0].shape
    for j in prange(H):
        for i in range(W):
            pm = -1e9
            for n in range(G): pm = max(pm, gens[n][j, i, 3] - ages[n] ** 2)
            s = r = g = b = 0.
            for n in range(G):
                w = np.exp(sharp * (gens[n][j, i, 3] - ages[n] ** 2 - pm))
                s += w; r += w * gens[n][j, i, 0]; g += w * gens[n][j, i, 1]; b += w * gens[n][j, i, 2]
            out[j, i, 0] = r / s; out[j, i, 1] = g / s; out[j, i, 2] = b / s


def sphere_noise(c, nlon, scale_km, rng):
    """구면에서 고르게 보이는 잡음(-정규분포). 격자 잡음을 (1 - L^2 lap)^-1 로 두 번 거른다."""
    g = Grid(c, nlon)
    F = np.float32(1 / (scale_km * 1e3 / 2) ** 2)
    el = Elliptic(c, g, np.full(g.ny, F))
    q = (rng.standard_normal((g.ny, nlon)) / np.sqrt(np.cos(g.lat))[:, None]).astype('f4')
    q = el.solve(el.solve(q * F) * F)
    return (q - q.mean()) / q.std()
