"""1단계: 관측 풍속을 배경으로 하는 1.5층 준지균 와도 계산. 결과는 자유 소용돌이의 유선함수 스냅샷.

보존량은 q = Qb(위도) + q',  q' = lap(psi) - psi/Ld^2.  평균류는 관측표 그대로이고 q'의 동서 평균은 늘 0이다.
대적점·백색 타원·육각형은 목표 와도로 끌어당기고(nudging), 나머지 소용돌이는 작은 와도 덩어리를 계속 넣어 만든다.
"""
import numpy as np, scipy.fft as sf
from numba import njit, prange, set_num_threads
from scipy.ndimage import gaussian_filter1d
from config import WINDS, DAY

THREADS = 5
set_num_threads(THREADS)


class Grid:
    """남쪽 행부터 세는 화소 중심 격자. 위도는 행성표면위도, 경도는 흐름 좌표(-pi..pi)."""
    def __init__(g, c, nlon):
        g.nx, g.ny = nlon, nlon // 2
        g.dlon, g.dlat = 2 * np.pi / nlon, np.pi / g.ny
        g.lat = -np.pi / 2 + (np.arange(g.ny) + .5) * g.dlat
        g.lon = -np.pi + (np.arange(nlon) + .5) * g.dlon
        g.r, g.M = metric(c, g.lat)
        g.deg = np.degrees(g.lat)


def metric(c, lat):
    a, b = c['radii']
    den = np.sqrt((a * np.cos(lat)) ** 2 + (b * np.sin(lat)) ** 2)
    return a * a / den * np.cos(lat), (a * b) ** 2 / den ** 3  # 자전축까지의 거리, 자오선 곡률 반지름


def wind_table(planet):
    if planet == 'jupiter':
        t = np.array([[float(x) for x in l.split()] for l in open(WINDS + 'jupiter_wfcj_2016-12_zwp.txt') if l[0] != '#'])
        t = t[t[:, 3] > 0]
        return t[:, 0], t[:, 1]
    t = np.genfromtxt(WINDS + 'saturn_contzonal.csv', delimiter=',')
    lat = np.unique(t[:, 1])
    return lat, np.array([t[t[:, 1] == l, 2].mean() for l in lat])


def zonal_wind(c, deg):
    """표를 부드럽게 읽는다. 자료가 끝나는 위도 밖은 8도에 걸쳐 0으로 줄인다(극점까지 자료가 있는 토성 남극은 그대로)."""
    la, u = wind_table(c['name'])
    x = np.arange(-90, 90.01, .05)
    U = gaussian_filter1d(np.interp(x, la, u), c['wind_smooth_deg'] / .05)
    s = np.clip(np.maximum(x - la[-1], la[0] - x) / 8, 0, 1)
    return np.interp(deg, x, U * (1 - s * s * (3 - 2 * s)))


def drift_rad_s(c):
    return np.radians(c['drift_deg_day']) / DAY


@njit(parallel=True, fastmath=True, cache=True)
def _thomas(h, cp, inv, lo):
    ny, nm = h.shape
    nb = 20
    for b in prange(nb):
        s, e = b * nm // nb, (b + 1) * nm // nb
        for m in range(s, e): h[0, m] *= inv[0, m]
        for j in range(1, ny):
            for m in range(s, e): h[j, m] = (h[j, m] - lo[j] * h[j - 1, m]) * inv[j, m]
        for j in range(ny - 2, -1, -1):
            for m in range(s, e): h[j, m] -= cp[j, m] * h[j + 1, m]


class Elliptic:
    """(lap - F) psi = q 를 경도 푸리에, 위도 삼중대각으로 푼다. 동서 평균(m=0)은 버린다."""
    def __init__(e, c, g, F):
        rh = metric(c, -np.pi / 2 + np.arange(g.ny + 1) * g.dlat)
        k = np.abs(rh[0]) / rh[1]; k[0] = k[-1] = 0  # 극점에서는 r=0
        w = 1 / (g.r * g.M * g.dlat ** 2)
        e.lo, e.up = k[:-1] * w, k[1:] * w
        m = np.arange(g.nx // 2 + 1)
        e.di = -(e.lo + e.up + F)[:, None] - (m[None] / g.r[:, None]) ** 2
        cp, inv = np.zeros_like(e.di), np.zeros_like(e.di)
        inv[0] = 1 / e.di[0]; cp[0] = e.up[0] * inv[0]
        for j in range(1, g.ny):
            inv[j] = 1 / (e.di[j] - e.lo[j] * cp[j - 1]); cp[j] = e.up[j] * inv[j]
        e.cp, e.inv, e.nx = cp.astype('f4'), inv.astype('f4'), g.nx

    def solve_hat(e, q):
        h = sf.rfft(q, axis=1, workers=THREADS)
        h[:, 0] = 0
        _thomas(h, e.cp, e.inv, e.lo.astype('f4'))
        return h

    def solve(e, q):
        return sf.irfft(e.solve_hat(q), n=e.nx, axis=1, workers=THREADS)


def eddy_rates(psi, g):
    """유선함수 -> (d경도/dt, d위도/dt) rad/s. 극점 3도 안에서는 0으로 줄여 극점을 가로지르지 않게 한다."""
    t = np.clip((90 - np.abs(g.deg)) / 5 - .2, 0, 1); t = t * t * (3 - 2 * t)
    p = psi * t[:, None].astype('f4')
    x = np.empty_like(p)
    x[1:-1] = p[2:] - p[:-2]; x[0] = p[1] - p[0]; x[-1] = p[-1] - p[-2]
    x *= (-1 / (2 * g.dlat * g.M * g.r))[:, None].astype('f4')
    y = (np.roll(p, -1, 1) - np.roll(p, 1, 1)) * (1 / (2 * g.dlon * g.M * g.r))[:, None].astype('f4')
    return x, y


@njit(fastmath=True, inline='always')
def bilin(f, y, x):
    ny, nx = f.shape
    y = min(max(y, 0.), ny - 1.001); x = x % nx
    j, i = int(y), int(x)
    if i >= nx: i = 0
    fy, fx, k = y - j, x - i, (i + 1 if i + 1 < nx else 0)
    return (1 - fy) * ((1 - fx) * f[j, i] + fx * f[j, k]) + fy * ((1 - fx) * f[j + 1, i] + fx * f[j + 1, k])


@njit(fastmath=True, inline='always')
def lin1(f, y):
    n = len(f); y = min(max(y, 0.), n - 1.001); j = int(y)
    return f[j] + (y - j) * (f[j + 1] - f[j])


@njit(fastmath=True, inline='always')
def cub(t):
    return (-t * (t - 1) * (t - 2) / 6, (t + 1) * (t - 1) * (t - 2) / 2, -(t + 1) * t * (t - 2) / 2, (t + 1) * t * (t - 1) / 6)


@njit(parallel=True, fastmath=True, cache=True)
def _advect(q, Qb, ub, lx, ly, dt, out):
    """반 라그랑주 한 걸음. lx, ly 는 화소/초(중간 시각), ub 는 평균류 화소/초. q+Qb 를 보존한다(Qb 는 정지한 배경)."""
    ny, nx = q.shape
    for j in prange(ny):
        for i in range(nx):
            y, x = j + 0., i + 0.
            for _ in range(2):
                dx = dt * (lin1(ub, y) + bilin(lx, y, x)); dy = dt * bilin(ly, y, x)
                y, x = j - dy / 2, i - dx / 2
            dx = dt * (lin1(ub, y) + bilin(lx, y, x)); dy = dt * bilin(ly, y, x)
            y, x = j - dy, i - dx
            J, I = int(np.floor(y)), int(np.floor(x))
            wy, wx = cub(y - J), cub(x - I)
            s = 0.
            for a in range(4):
                jj, sh = J - 1 + a, 0
                if jj < 0: jj, sh = -1 - jj, nx // 2
                elif jj >= ny: jj, sh = 2 * ny - 1 - jj, nx // 2
                row = 0.
                for b in range(4): row += wx[b] * q[jj, (I - 1 + b + sh) % nx]
                s += wy[a] * row
            out[j, i] = s + bilin(Qb, y, x) - Qb[j, i]


@njit(fastmath=True, cache=True)
def _patches(q, lat, lon, r, M, dlat, P):
    """P: (경도, 위도, 반지름 m, 세기) 가우스 와도 덩어리를 더한다."""
    ny, nx = q.shape
    dlon = 2 * np.pi / nx
    for n in range(len(P)):
        lo, la, s, amp = P[n]
        jc = int((la + np.pi / 2) / dlat)
        hj = int(3 * s / (M[jc] * dlat)) + 1
        for j in range(max(jc - hj, 0), min(jc + hj + 1, ny)):
            dy = M[j] * (lat[j] - la)
            hi = min(int(3 * s / (r[j] * dlon)) + 1, nx // 2 - 1)
            ic = int((lo + np.pi) / dlon)
            for i in range(ic - hi, ic + hi + 1):
                dx = r[j] * (i * dlon + dlon / 2 - np.pi - lo)
                q[j, i % nx] += amp * np.exp(-(dx * dx + dy * dy) / (2 * s * s))


def vortex_list(v):
    """(경도 도, 크기 배율) 목록."""
    return zip(v['lon'], v.get('size', [1.] * len(v['lon'])))


def nudge(q, c, g, dt):
    """이름 있는 소용돌이를 목표 와도로 끌어당긴다."""
    for v in c['vortices']:
        la = np.radians(v['lat'])
        for lo, k in vortex_list(v):
            lo, A, B = np.radians((lo + 180) % 360 - 180), v['a_km'] * 1e3 * k, v['b_km'] * 1e3 * k
            rows = np.nonzero(np.abs(g.M * (g.lat - la)) < 1.9 * B)[0]
            hi = int(1.9 * A / (g.r[rows].min() * g.dlon)) + 1
            ic = int((lo + np.pi) / g.dlon)
            cols = np.arange(ic - hi, ic + hi + 1)
            dx = g.r[rows][:, None] * (cols * g.dlon + g.dlon / 2 - np.pi - lo)[None]
            rho = np.hypot(dx / A, (g.M * (g.lat - la))[rows][:, None] / B)
            w = np.exp(-(rho / 1.35) ** 6) * (1 - np.exp(-dt / v['tau_h'] / 3600))
            tgt = v['q'] * .5 * (1 - np.tanh((rho - 1) / v.get('edge', .18)))
            ix = np.ix_(rows, cols % g.nx)
            q[ix] += (w * (tgt - q[ix])).astype('f4')


def background(c, g):
    """평균류와 배경 와도. 계단 모양(제트 사이는 고르고 동쪽 제트에만 기울기가 몰림)으로 둔다.

    beta 를 그대로 쓰면 소용돌이가 beta*Ld^2(약 15m/s)로 서쪽으로 밀려 제자리에 머물지 못한다. 계단 모양은 목성에서 흔히 쓰는 가정이다.
    """
    U = zonal_wind(c, g.deg)
    zeta = -np.gradient(gaussian_filter1d(U, .5 / 180 * g.ny) * g.r, g.dlat) / (g.r * g.M)
    beta = 2 * c['omega'] * np.cos(g.lat) / g.M
    Qy = np.gradient(zeta, g.dlat) / g.M - c['stair'] * beta
    Qy = np.where(np.abs(g.deg) < 84, np.clip(Qy, 0, c['step_max']), 0)
    F = np.minimum(1, (np.sin(g.lat) / np.sin(np.radians(30))) ** 2) / c['Ld'] ** 2 + 1 / (8 * c['Ld']) ** 2
    return U, np.cumsum(Qy * g.M) * g.dlat, F


def hexagon_lat(c, lat, lon):
    """토성 육각형: 평균 제트의 유선을 정육각형을 따라 남북으로 밀었을 때, 각 점이 원래 놓여 있던 위도(라디안). 정지해 있다."""
    if 'hexagon' not in c: return np.repeat(lat[:, None], len(lon), 1)
    side, shift = hexagon_shape(c, lat, lon)
    return lat[:, None] + side[None] * shift[:, None]


def hexagon_shape(c, lat, lon):
    """hexagon_lat 을 만드는 두 표. 경도마다 변까지 거리의 편차, 위도마다 그것을 남북으로 미는 각(라디안)."""
    h, nx = c['hexagon'], len(lon)
    side = 1 / np.cos(np.radians(np.degrees(lon) % 60 - 30))  # 극 투영에서 정육각형 변까지의 거리
    side = sf.irfft(sf.rfft(side / side.mean() - 1) * np.exp(-(np.arange(nx // 2 + 1) / h['round']) ** 2), n=nx)  # 모서리를 둥글린다
    env = np.exp(-((np.degrees(lat) - h['lat']) / h['width_deg']) ** 4)
    return side, np.radians(90 - h['lat']) * env


def hexagon_table(c, g, U):
    """위도마다의 유선함수. 이것을 hexagon_lat 의 위도에서 읽은 것이 육각형의 유선함수다. 유선이 hexagon_lat 의 등위도선과 겹치고 동서 평균 풍속은 표와 같도록 제트 단면을 되풀이해 맞춘다."""
    lat2, path = hexagon_lat(c, g.lat, g.lon), U.copy()
    for _ in range(5):  # 더 되풀이하면 오차가 오히려 커진다
        table = -np.cumsum(path * g.M) * g.dlat
        psi = np.interp(lat2, g.lat, table)
        path += U + np.gradient(psi.mean(1), g.dlat) / g.M
    return table, psi


def hexagon_psi(c, g, U):
    """육각형 유선함수의 동서 평균에 대한 편차."""
    _, psi = hexagon_table(c, g, U)
    return (psi - psi.mean(1, keepdims=True)).astype('f4')


def run(c, nlon, path, days=None, log=print):
    """-spin 일부터 계산해 -overlap 일부터 순환 끝까지 psi(int16)를 snap_h 시간마다 저장한다."""
    g = Grid(c, nlon)
    U, Qb, F = background(c, g)
    el = Elliptic(c, g, F)
    wd = drift_rad_s(c)
    ub = ((U / g.r - wd) / g.dlon)
    T = c['frames'] * c['frame_hours'] / 24
    dt = c['dt_h'] * 3600.
    rng = np.random.default_rng(c['seed'])
    q = np.zeros((g.ny, g.nx), 'f4')
    fixed = hexagon_psi(c, g, U)
    Qb = np.interp(hexagon_lat(c, g.lat, g.lon), g.lat, Qb).astype('f4')
    n0 = -round((c['spin_days'] + c['overlap_days']) * 24 / c['dt_h'])
    n1 = round((days or T) * 24 / c['dt_h'])
    keep = round(c['snap_h'] / c['dt_h'])
    nk = round(c['overlap_days'] * 24 / c['dt_h'])
    snaps = np.lib.format.open_memmap(path, 'w+', 'i2', ((n1 + nk) // keep + 1, g.ny, g.nx))
    damp = np.exp(-dt / c['drag_days'] / DAY)
    fr, fw = c['forcing'], round(c['forcing']['every_h'] / c['dt_h'])
    band = np.interp(g.deg, *np.array(fr['lat_amp']).T) * np.cos(g.lat)
    cdf = np.cumsum(band); area = cdf[-1] / np.cos(g.lat).sum(); cdf /= cdf[-1]
    lx = ly = None
    out = np.empty_like(q)
    for n in range(n0, n1 + 1):
        day = n * c['dt_h'] / 24
        if n % fw == 0:
            k = rng.poisson(fr['count'] * area)
            P = np.empty((k, 4))
            P[:, 0] = rng.uniform(-np.pi, np.pi, k); P[:, 1] = np.interp(rng.random(k), cdf, g.lat)
            P[:, 2] = 1e3 * np.exp(rng.uniform(*np.log(fr['radius_km']), k))
            P[:, 3] = rng.normal(0, fr['amp'], k)
            for w in fr.get('regions', []):  # 대적점 뒤의 난류 구역 같은 곳에 더 넣는다
                k = rng.poisson(w['count'])
                R = np.column_stack([np.radians(rng.uniform(*w['lon'], k)), np.radians(rng.uniform(*w['lat'], k)),
                                     1e3 * rng.uniform(*w['radius_km'], k), rng.normal(0, w['amp'], k)])
                P = np.vstack([P, R])
            _patches(q, g.lat, g.lon, g.r, g.M, g.dlat, P)
        nudge(q, c, g, dt)
        q -= q.mean(1, keepdims=True)
        psi = el.solve(q) + fixed
        if n >= -nk and (n + nk) % keep == 0:
            snaps[(n + nk) // keep] = np.clip(np.rint(psi / c['psi_unit']), -32767, 32767)
        x, y = eddy_rates(psi, g)
        x /= g.dlon; y /= g.dlat
        if lx is None: lx, ly = x, y
        _advect(q, Qb, ub, 1.5 * x - .5 * lx, 1.5 * y - .5 * ly, dt, out)
        lx, ly = x, y
        q, out = out, q
        q *= damp
        if n % round(120 / c['dt_h']) == 0:
            ue, ve = x * (g.dlon * g.r)[:, None], y * (g.dlat * g.M)[:, None]
            w = np.cos(g.lat)[:, None] / np.cos(g.lat).sum() / g.nx
            log(f'day {day:6.1f}  eddy rms {np.sqrt(((ue**2+ve**2)*w).sum()):5.1f} m/s  max {np.hypot(ue,ve).max():5.1f}  |q| rms {np.sqrt((q**2*w).sum()):.2e}', flush=True)
            if not np.isfinite(q).all(): raise FloatingPointError('발산')
    snaps.flush()
    return g, q
