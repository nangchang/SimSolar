"""달을 만든 충돌: 입자 유체(SPH) 계산. 자체 중력과 Tillotson 상태방정식을 넣고, 철 핵과 암석 맨틀로 된 두 천체를 탈출 속도로 45° 스치게 부딪친다(Canup 2004 의 표준 모형).
사용: uv run -q --no-project --with numpy --with numba python tools/moon/impact.py [입자 수] [계산할 시간] [결과.npz]
4코어에서 입자 6만 개로 12시간을 계산하는 데 약 40분 걸린다. 결과는 pack.py 가 줄여 public/moon/ 에 넣는다.
단위: 길이는 지구 반지름, 시간은 시간, 질량은 지구 질량."""
import sys, time
import numpy as np
from numba import njit, prange

R_M, HOUR, M_KG = 6.371e6, 3600.0, 5.972e24
V = R_M / HOUR; E = V * V; RHO = M_KG / R_M ** 3; P_ = RHO * E          # 단위 하나가 SI 로 얼마인가
G = 6.6743e-11 * M_KG / R_M ** 3 * HOUR ** 2                             # 19.98
TOTAL, SMALL = 1.0, .13                                                  # 두 천체의 질량의 합, 충돌체의 질량
CORE = .3                                                                # 철 핵의 질량비

# Tillotson 상수(SI): rho0, A, B, u0, 증발이 시작되는 u, 끝나는 u, a, b. alpha = beta = 5.
SI = np.array([[3500, 1.31e11, 4.9e10, 5.5e8, 4.5e6, 1.45e7, .5, 1.4],    # 감람석(맨틀)
               [7800, 1.28e11, 1.05e11, 9.5e6, 2.4e6, 8.67e6, .5, 1.5]]) # 철(핵)
EOS = SI / np.array([RHO, P_, P_, E, E, E, 1, 1])


@njit(fastmath=True)
def pressure(rho, u, k):
    r0, A, B, u0, uiv, ucv, a, b = EOS[k]
    eta = rho / r0; mu = eta - 1
    w = b / (u / (u0 * eta * eta) + 1)
    if eta >= 1 or u <= uiv:
        cold = (a + w) * rho * u + A * mu + (B * mu * mu if eta >= 1 else 0.0)
        return max(cold, 0.0)                                             # 녹은 암석은 당기는 힘을 견디지 못한다
    z = 1 / eta - 1
    hot = a * rho * u + (w * rho * u + A * mu * np.exp(-5 * z)) * np.exp(-5 * z * z)
    if u >= ucv: return max(hot, 0.0)
    cold = (a + w) * rho * u + A * mu
    return max((hot * (u - uiv) + cold * (ucv - u)) / (ucv - uiv), 0.0)


@njit(fastmath=True)
def state(rho, u, k):
    p = pressure(rho, u, k)
    dr = (pressure(rho * 1.001, u, k) - p) / (rho * .001)
    du = (pressure(rho, u * 1.001 + 1e-6, k) - p) / (u * .001 + 1e-6)
    return p, np.sqrt(max(dr + p / (rho * rho) * du, .02 * EOS[k, 1] / EOS[k, 0]))


# ---- 나무: 가장 긴 축의 가운데 값으로 똑같이 둘로 나누어 간다. 마디 k 의 자식은 2k+1, 2k+2 ----
@njit(fastmath=True)
def select(x, idx, lo, hi, mid):
    while hi - lo > 1:
        pivot = x[idx[(lo + hi) // 2]]; i, j = lo, hi - 1
        while i <= j:
            while x[idx[i]] < pivot: i += 1
            while x[idx[j]] > pivot: j -= 1
            if i <= j:
                idx[i], idx[j] = idx[j], idx[i]; i += 1; j -= 1
        if mid <= j: hi = j + 1
        elif mid >= i: lo = i
        else: return


@njit(parallel=True, fastmath=True)
def build(x, m, h, depth, idx, com, box, hmax):
    n = len(m)
    for level in range(depth + 1):
        count = 1 << level
        for q in prange(count):
            lo, hi, k = q * n // count, (q + 1) * n // count, count - 1 + q
            for d in range(3):
                a, b = 1e30, -1e30
                for i in range(lo, hi):
                    v = x[d, idx[i]]
                    a = min(a, v); b = max(b, v)
                box[k, d] = a; box[k, 3 + d] = b
            if level < depth:
                s0, s1, s2 = box[k, 3] - box[k, 0], box[k, 4] - box[k, 1], box[k, 5] - box[k, 2]
                axis = 0 if s0 >= s1 and s0 >= s2 else 1 if s1 >= s2 else 2
                select(x[axis], idx, lo, hi, (2 * q + 1) * n // (2 * count))
            else:
                M = c0 = c1 = c2 = top = 0.0
                for i in range(lo, hi):
                    j = idx[i]
                    M += m[j]; c0 += m[j] * x[0, j]; c1 += m[j] * x[1, j]; c2 += m[j] * x[2, j]; top = max(top, h[j])
                com[k, 0] = c0 / M; com[k, 1] = c1 / M; com[k, 2] = c2 / M; com[k, 3] = M; hmax[k] = top
    for k in range((1 << depth) - 2, -1, -1):
        a, b = 2 * k + 1, 2 * k + 2; M = com[a, 3] + com[b, 3]
        for d in range(3): com[k, d] = (com[a, d] * com[a, 3] + com[b, d] * com[b, 3]) / M
        com[k, 3] = M; hmax[k] = max(hmax[a], hmax[b])


@njit(parallel=True, fastmath=True)
def forces(x, v, m, rho, u, h, mat, depth, idx, com, box, hmax, theta, acc, du, dr, sig):
    n, leaves, first = len(m), 1 << depth, (1 << depth) - 1
    P, c = np.empty(n), np.empty(n)
    for i in prange(n): P[i], c[i] = state(rho[i], u[i], mat[i])
    # 잎의 차례로 늘어놓아 읽는 속도를 높인다
    X = np.empty((n, 13), np.float64)
    for s in prange(n):
        i = idx[s]
        X[s, 0] = x[0, i]; X[s, 1] = x[1, i]; X[s, 2] = x[2, i]; X[s, 3] = v[0, i]; X[s, 4] = v[1, i]; X[s, 5] = v[2, i]
        X[s, 6] = m[i]; X[s, 7] = rho[i]; X[s, 8] = P[i] / (rho[i] * rho[i]); X[s, 9] = c[i]; X[s, 10] = h[i]
    for q in prange(leaves):
        me = first + q; lo, hi = q * n // leaves, (q + 1) * n // leaves
        far, near = np.empty(4096, np.int64), np.empty(4096, np.int64); nf = nn = 0
        stack = np.empty(128, np.int64); stack[0] = 0; top = 1
        while top:
            top -= 1; k = stack[top]
            gap = dist = size = 0.0
            for d in range(3):
                g = max(box[k, d] - box[me, 3 + d], box[me, d] - box[k, 3 + d], 0.0); gap += g * g
                w = max(com[k, d] - box[me, 3 + d], box[me, d] - com[k, d], 0.0); dist += w * w
                size = max(size, box[k, 3 + d] - box[k, d])
            reach = hmax[me] + hmax[k]
            if gap > reach * reach and size * size < theta * theta * dist and nf < 4096: far[nf] = k; nf += 1
            elif k >= first:
                if nn < 4096: near[nn] = k - first; nn += 1
            else: stack[top] = 2 * k + 1; stack[top + 1] = 2 * k + 2; top += 2
        for s in range(lo, hi):
            x0, x1, x2, v0, v1, v2 = X[s, 0], X[s, 1], X[s, 2], X[s, 3], X[s, 4], X[s, 5]
            ri, pi, ci, hi_ = X[s, 7], X[s, 8], X[s, 9], X[s, 10]
            a0 = a1 = a2 = e = r_ = 0.0; fast = ci * 2
            for f in range(nf):
                k = far[f]; d0, d1, d2 = com[k, 0] - x0, com[k, 1] - x1, com[k, 2] - x2
                r2 = d0 * d0 + d1 * d1 + d2 * d2; g = G * com[k, 3] / (r2 * np.sqrt(r2))
                a0 += g * d0; a1 += g * d1; a2 += g * d2
            for f in range(nn):
                b = near[f]
                for t in range(b * n // leaves, (b + 1) * n // leaves):
                    if t == s: continue
                    d0, d1, d2 = x0 - X[t, 0], x1 - X[t, 1], x2 - X[t, 2]
                    r2 = d0 * d0 + d1 * d1 + d2 * d2; hh = .5 * (hi_ + X[t, 10]); soft = r2 + .16 * hh * hh
                    g = G * X[t, 6] / (soft * np.sqrt(soft))
                    a0 -= g * d0; a1 -= g * d1; a2 -= g * d2
                    if r2 >= 4 * hh * hh: continue
                    r = np.sqrt(r2) + 1e-12; y = r / hh
                    dw = (-3 * y + 2.25 * y * y if y < 1 else -.75 * (2 - y) ** 2) / (np.pi * hh ** 4)
                    k = dw / r; w0, w1, w2 = v0 - X[t, 3], v1 - X[t, 4], v2 - X[t, 5]; vr = w0 * d0 + w1 * d1 + w2 * d2
                    visc = 0.0
                    if vr < 0:
                        mu = hh * vr / (r2 + .01 * hh * hh); cc = .5 * (ci + X[t, 9])
                        visc = (-1.5 * cc * mu + 3 * mu * mu) / (.5 * (ri + X[t, 7])); fast = max(fast, ci + X[t, 9] - 3 * vr / r)
                    p = pi + X[t, 8] + visc; mk = X[t, 6] * k
                    a0 -= mk * p * d0; a1 -= mk * p * d1; a2 -= mk * p * d2
                    e += mk * (pi + .5 * visc) * vr; r_ += mk / X[t, 7] * vr
            i = idx[s]
            acc[0, i] = a0; acc[1, i] = a1; acc[2, i] = a2; du[i] = e; dr[i] = r_
            sig[i] = min(.5 * hi_ / fast, .25 * np.sqrt(hi_ / (np.sqrt(a0 * a0 + a1 * a1 + a2 * a2) + 1e-9)))


ETA, H_MAX, U_MIN = 1.2, .16, 1e5 / E


class Sim:
    def __init__(s, x, v, m, rho, u, mat, theta=.6):
        s.x, s.v, s.m, s.rho, s.u, s.mat, s.theta = x, v, m, rho, u, mat.astype(np.int64), theta
        n = len(m); s.depth = max(1, int(np.ceil(np.log2(n / 12)))); nodes = (2 << s.depth) - 1
        s.idx = np.arange(n); s.com, s.box, s.hmax = np.zeros((nodes, 4)), np.zeros((nodes, 6)), np.zeros(nodes)
        s.acc, s.du, s.dr, s.sig, s.t = np.zeros((3, n)), np.zeros(n), np.zeros(n), np.zeros(n), 0.0
        s.force()

    def force(s, v=None):
        h = np.minimum(ETA * np.cbrt(s.m / s.rho), H_MAX)
        build(s.x, s.m, h, s.depth, s.idx, s.com, s.box, s.hmax)
        forces(s.x, s.v if v is None else v, s.m, s.rho, s.u, h, s.mat, s.depth, s.idx, s.com, s.box, s.hmax, s.theta, s.acc, s.du, s.dr, s.sig)

    def step(s, until, damp=0.0):
        dt = min(s.sig.min(), until - s.t)
        half = s.v + .5 * dt * s.acc; s.x += dt * half
        u, rho, du, dr = s.u, s.rho, s.du.copy(), s.dr.copy()
        s.u, s.rho = np.maximum(u + dt * du, U_MIN), rho * np.exp(np.clip(dt * dr, -.2, .2))
        s.force(s.v + dt * s.acc)
        s.v = half + .5 * dt * s.acc
        s.u = np.maximum(u + .5 * dt * (du + s.du), U_MIN)
        s.rho = np.clip(rho * np.exp(np.clip(.5 * dt * (dr + s.dr), -.2, .2)), 1e-5, 2.0)
        if damp: s.v *= np.exp(-dt * damp)
        s.t += dt

    def energy(s):  # 운동 + 내부 (중력은 뺀 값)
        return .5 * (s.m * (s.v ** 2).sum(0)).sum(), (s.m * s.u).sum()


# ---- 처음의 두 천체: 단열로 쌓은 정역학 평형을 풀고, 질량이 같은 입자를 껍질마다 고르게 놓는다 ----
def profile(mass, skin=1.2e6):
    def inward(R, n=4000):
        r, M, rho, u, k, out = R, mass, EOS[0, 0], skin / E, 0, []
        dr = R / n
        while r > dr and M > 0:
            if k == 0 and M <= CORE * mass:                                   # 핵과 맨틀의 경계: 압력을 잇는다
                p = pressure(rho, u, 0); k = 1; u *= .6; a, b = EOS[1, 0], 1.0
                for _ in range(60):
                    c = (a + b) / 2
                    if pressure(c, u, 1) < p: a = c
                    else: b = c
                rho = a
            p, c = state(rho, u, k)
            out.append((r, M, rho, u, k))
            d = G * M * rho / r ** 2 * dr / max(c * c, 1e-9)
            u += p / rho ** 2 * d; M -= 4 * np.pi * r * r * rho * dr; rho += d; r -= dr
        return r, M, np.array(out)
    lo, hi = .3, 1.6
    for _ in range(50):
        R = (lo + hi) / 2; r, M, out = inward(R)
        if M > 0: lo = R
        else: hi = R
    return out[::-1]


def planet(mass, pm, rng):
    t = profile(mass); r, M, rho, u, k = t.T; M = np.maximum.accumulate(np.maximum(M, 0)); X, D, U, K = [], [], [], []
    for kind, (lo, hi) in enumerate([(CORE * mass, mass), (0, CORE * mass)]):
        done = hi
        while done > lo + pm * .5:                                            # 바깥에서 안으로
            outer = np.interp(done, M, r); d = np.cbrt(pm / np.interp(done - pm, M, rho))
            inner = max(outer - d, 0); n = max(1, int(round((done - max(np.interp(inner, r, M), lo)) / pm)))
            if done - n * pm < lo + 3 * pm: n = max(1, int(round((done - lo) / pm)))
            a = np.interp(done - n * pm / 2, M, r) if n > 1 or outer > d else 0.0
            i = np.arange(n) + .5; z = 1 - 2 * i / n; f = np.pi * (1 + 5 ** .5) * i; s = np.sqrt(1 - z * z)
            q, _ = np.linalg.qr(rng.normal(size=(3, 3)))
            X.append(a * q @ np.array([s * np.cos(f), s * np.sin(f), z]))
            D.append(np.full(n, np.interp(a, r[k == (1 if kind else 0)], rho[k == (1 if kind else 0)]))); U.append(np.full(n, np.interp(a, r, u))); K.append(np.full(n, kind))
            done -= n * pm
    X = np.concatenate(X, 1); n = X.shape[1]
    print(f'천체 {mass}: 입자 {n}, 반지름 {r[-1]:.3f}, 가운데 밀도 {rho[0] * RHO:.0f}', flush=True)
    s = Sim(X, np.zeros((3, n)), np.full(n, mass / n), np.concatenate(D), np.concatenate(U), np.concatenate(K))
    u0 = s.u.copy()
    while s.t < 1.5: s.step(1.5, 6.0); s.u = u0.copy()                        # 흔들림이 가라앉을 때까지 누른다
    s.x -= (s.x * s.m).sum(1)[:, None] / s.m.sum()
    print(f'  가라앉힌 뒤 속도 {np.sqrt((s.v ** 2).sum(0).mean()) * V:.0f} m/s, 바깥 반지름 {np.sort(np.sqrt((s.x ** 2).sum(0)))[-n // 50]:.3f}', flush=True)
    return s


def approach(h, touch, mu):  # src/birth/model.js 와 같은 포물선. 닿는 순간은 (touch, 0)
    q = touch / 2; D0 = np.sqrt(touch / q - 1); k = np.sqrt(2 * q ** 3 / mu)
    w = 1.5 * (k * (D0 + D0 ** 3 / 3) - h) / k; s = np.cbrt(w + np.sqrt(w * w + 1)); D = s - 1 / s; nu = 2 * np.arctan(D); r = q * (1 + D * D)
    return np.array([r * np.sin(nu), r * np.cos(nu), 0])


def times(end):  # 부딪칠 때는 촘촘히, 뒤로 갈수록 성기게
    out, t = [], -.4
    while t < end - 1e-6: out.append(t); t += .05 if t < -.051 else .025 if t < .799 else .05 if t < 2.999 else .1 if t < 7.999 else .2
    return np.round(out + [end], 4)


if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 60000; end = float(sys.argv[2]) if len(sys.argv) > 2 else 12; out = sys.argv[3] if len(sys.argv) > 3 else 'impact.npz'
    rng = np.random.default_rng(4567); pm = TOTAL / n; began = time.time()
    big, small = planet(TOTAL - SMALL, pm, rng), planet(SMALL, pm, rng)
    radius = [float(np.sort(np.sqrt((b.x ** 2).sum(0)))[-len(b.m) // 50] + .5 * np.cbrt(b.m[0] / b.rho.min())) for b in (big, small)]
    touch = sum(radius); at = lambda h: approach(h, touch, G * TOTAL); start = -.6
    d, w = at(start), (at(start + 1e-4) - at(start - 1e-4)) / 2e-4
    x = np.concatenate([big.x - SMALL * d[:, None], small.x + (1 - SMALL) * d[:, None]], 1)
    v = np.concatenate([np.repeat(-SMALL * w[:, None], len(big.m), 1), np.repeat((1 - SMALL) * w[:, None], len(small.m), 1)], 1)
    cat = lambda f: np.concatenate([getattr(big, f), getattr(small, f)])
    s = Sim(x, v, cat('m'), cat('rho'), cat('u'), cat('mat')); s.t = start
    body = np.r_[np.zeros(len(big.m), np.int8), np.ones(len(small.m), np.int8)]
    T, frames, steps = times(end), [], 0
    print(f'반지름 {radius}, 충돌 속도 {np.hypot(*w[:2]) * V:.0f} m/s, 프레임 {len(T)}', flush=True)
    for t in T:
        while s.t < t - 1e-9: s.step(t); steps += 1
        frames.append((s.x.astype('f4'), s.v.astype('f4'), s.u.astype('f4'), s.rho.astype('f4')))
        if len(frames) % 10 == 0: print(f'{t:.2f}h 걸음 {steps} 에너지 {s.energy()[0]:.4f} {s.energy()[1]:.4f} 최대 온기 {s.u.max() * E:.2e} {time.time() - began:.0f}s', flush=True)
    np.savez_compressed(out, t=T, x=[f[0] for f in frames], v=[f[1] for f in frames], u=[f[2] for f in frames], rho=[f[3] for f in frames], body=body, mat=s.mat.astype(np.int8), m=s.m, radius=radius)
