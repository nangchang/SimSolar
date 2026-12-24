# public/sun/ 의 모든 파일을 만든다. 규약은 DESIGN.md "태양 자료 규약", 원자료는 reference/README.md 12번.
# 실행: uv run -q --no-project --with numpy --with scipy --with pillow --with astropy --with numba python tools/prepare_sun.py
import csv, json
from datetime import datetime, timezone
from pathlib import Path
import numba as nb
import numpy as np
from astropy.io import fits
from PIL import Image
from scipy.ndimage import gaussian_filter, label, map_coordinates

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/sun'
nb.set_num_threads(5)


# ── 가시광 지도 ────────────────────────────────────────────────
def visible():
    # 색은 셰이더가 만들고 지도에서는 녹색의 잔무늬만 쓴다. 흑백이면 GPU 메모리가 1/4 이다.
    Image.open(ROOT / 'assets/textures/8k_sun.jpg').getchannel('G').save(OUT / 'visible.jpg', quality=95)


# ── 극자외선 지도 ──────────────────────────────────────────────
# 어둡거나 밝은 세로줄 [시작 열, 끝 열). 왼쪽 끝이 카링턴 0°인 원본의 열 번호.
# 로그 밝기에 열마다 일정한 값이 더해진 것이라(밝기 구간별 어긋남이 같고, 이웃 열과의 상관도 멀쩡한 곳과 같다)
# 그 값을 빼면 관측한 무늬가 그대로 살아난다.
BAD_COLS = {
    '171': [(324, 348), (2283, 2320)],
    '193': [(66, 94), (99, 126), (324, 348), (1303, 1336)],
    '304': [(318, 354), (2283, 2322)],
}
CAP_ROWS = 63  # 북극 쪽에 자료가 없는 행 수


def level(a, x0, x1):
    """열 x0~x1의 밝기 어긋남을 뺀다. 0으로 잘린 화소는 그보다 어둡다는 것만 알므로 양옆 값까지 낮추고 옆의 잔무늬를 얹는다."""
    t = (np.arange(x1 - x0) + 1) / (x1 - x0 + 1)
    part, left, right = a[:, x0:x1], a[:, x0 - 3:x0], a[:, x1:x1 + 3]
    guess = left.mean(1)[:, None] * (1 - t) + right.mean(1)[:, None] * t
    # 어두운 쪽은 0에서 잘렸으므로 밝은 쪽 분위수끼리 비교한다
    q = lambda b: np.percentile(b[CAP_ROWS:], [60, 70, 80, 90], axis=0)
    offset = (q(part) - q(left).mean(1)[:, None] * (1 - t) - q(right).mean(1)[:, None] * t).mean(0)
    tex = np.abs(a - gaussian_filter(a, 12))[:, 2 * x0 - x1:x0]
    darker = (part < 2) * (np.maximum(-offset - guess, 0) + tex)
    a[:, x0:x1] = np.maximum(part - offset - gaussian_filter(darker, 1.5), 0)


def fill_notch(a, x0, x1, y0, y1):
    """빈 네모를 메운다. 바탕은 양옆을 잇고 잔무늬는 왼쪽 옆에서 가져온다."""
    pad, w = 16, x1 - x0
    low = gaussian_filter(a, 8)
    t = (np.arange(w) + .5) / w
    tex = (a - low)[:, x0 - w - pad:x0 - pad]
    fill = low[:, x0 - pad - 1:x0 - pad] * (1 - t) + low[:, x1 + pad:x1 + pad + 1] * t + tex
    k = np.zeros(a.shape)
    k[y0:y1, x0:x1] = 1
    k = np.clip(gaussian_filter(k, 4) * 2, 0, 1)  # 네모 밖으로 번지는 경계
    x = slice(x0 - pad, x1 + pad)
    wide = np.pad(fill, ((0, 0), (pad, pad)), mode='edge')
    a[:, x] = a[:, x] * (1 - k[:, x]) + wide * k[:, x]


def polar(a, empty, reach, patch_x):
    """북극 쪽 reach 행을 다듬는다. 위 empty 행은 자료가 없다.
    극 근처는 비스듬히 관측되어 자료가 경도마다 세로로 늘어져 있고, 구에 입히면 방사형 줄무늬가 된다.
    그래서 경도 방향으로 물리적 폭이 일정하게 흐리고, 빈 곳은 가장자리 값의 조화 연장으로 채운 뒤,
    같은 지도의 중위도 조용한 곳(가로 위치 patch_x)에서 떼어 온 잔무늬를 얹는다."""
    H, W = a.shape
    colat = (np.arange(reach) + .5) * np.pi / H
    w = np.clip((reach - np.arange(reach)) / (reach - empty), 0, 1)
    w = w * w * (3 - 2 * w)
    m = np.arange(W // 2 + 1)
    f = np.fft.rfft(a[:reach], axis=1)
    f *= np.exp(-.5 * (m * (np.radians(2) * w / np.sin(colat))[:, None]) ** 2)
    if empty:
        rho = np.tan(colat / 2)
        f[:empty] = f[empty] * (rho[:empty, None] / rho[empty]) ** m
    base = np.fft.irfft(f, W, axis=1)

    high = a - gaussian_filter(a, 12, mode=('nearest', 'wrap'))
    lon = np.arange(W) * 2 * np.pi / W
    d = np.degrees(colat)[:, None] * H / 180  # 극을 중심으로 편 평면에서의 거리(화소)
    py, px = H * .27 + d * np.cos(lon), patch_x * W + d * np.sin(lon) / np.cos(np.radians(41))
    tex = map_coordinates(high, [py, px], order=1, mode='grid-wrap')
    tex *= high[reach:reach + 40].std() / tex.std()
    a[:reach] = base + tex * np.sqrt(1 - (1 - w[:, None]) ** 2)


def aia(band):
    a = np.asarray(Image.open(ROOT / f'assets/textures/sun/aia_{band}_cr2295.jpg')).astype(float)
    H, W = a.shape
    for x0, x1 in BAD_COLS[band]:
        level(a, x0, x1)
    if band == '193':
        a[:, :14] += np.median(a[CAP_ROWS:, 14:20]) - np.median(a[CAP_ROWS:, :14], axis=0)
        fill_notch(a, 2306, 2348, 1064, 1422)
    a = np.roll(a, W // 2, axis=1)  # 카링턴 0°를 가운데로
    # 가운데는 회전의 처음과 끝이 만나는 곳이라 27일 차이가 난다. 넓은 밝기 차이는 넓게, 잔무늬 차이는 좁게 나눠 잇는다.
    c = W // 2
    step = (a[:, c] - a[:, c - 1])[:, None] / 2
    broad = gaussian_filter(step, (6, 0))
    for d, n in ((broad, 48), (step - broad, 10)):
        ramp = np.linspace(0, 1, n) ** 2
        a[:, c - n:c] += d * ramp
        a[:, c:c + n] -= d * ramp[::-1]
    polar(a, CAP_ROWS, 190, .18)
    polar(a[::-1], 0, 90, .83)
    Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8)).save(OUT / f'aia_{band}.jpg', quality=92)


# ── 자기장: 포텐셜 장(PFSS) ────────────────────────────────────
# 계산 좌표: X = 경도 0°, Y = 동경 90°, Z = 북. 저장할 때 spin 좌표 (X, Z, −Y)로 바꾼다.
LMAX = 85
RSS = 2.5  # 자기력선이 모두 열리는 높이(태양 반지름)
SMOOTH_DEG = 1.0  # 구면조화함수를 LMAX에서 자를 때 생기는 물결을 줄이는 가우시안 폭
POINTS = 64
L_, M_ = np.meshgrid(np.arange(LMAX + 1.), np.arange(LMAX + 1.))  # [m, l]
with np.errstate(all='ignore'):
    REC_A = np.nan_to_num(np.sqrt((4 * L_**2 - 1) / (L_**2 - M_**2)), nan=0, posinf=0)
    REC_B = np.nan_to_num(np.sqrt(((L_ - 1)**2 - M_**2) / (4 * (L_ - 1)**2 - 1)), nan=0)
    REC_D = np.nan_to_num(np.sqrt((L_**2 - M_**2) * (2 * L_ + 1) / (2 * L_ - 1)), nan=0)


@nb.njit(cache=False)
def legendre(ct, st, P):
    """정규화한 버금 르장드르 함수 P[m, l] (∫P²dμ = 1)"""
    pmm = np.sqrt(.5)
    for m in range(LMAX + 1):
        if m:
            pmm *= np.sqrt((2 * m + 1) / (2 * m)) * st
        P[m, m] = pmm
        for l in range(m + 1, LMAX + 1):
            P[m, l] = REC_A[m, l] * (ct * P[m, l - 1] - (REC_B[m, l] * P[m, l - 2] if l > m + 1 else 0))


@nb.njit(cache=False)
def field(p, G, K, P):
    """점 p에서의 자기장(직교좌표). G, K는 r=1에서 Br의 cos·sin 계수[m, l]"""
    r = np.sqrt((p**2).sum())
    ct, rho = p[2] / r, max(np.hypot(p[0], p[1]), 1e-9)
    st, cp, sp = rho / r, p[0] / rho, p[1] / rho
    legendre(ct, st, P)
    fr, ft = np.zeros(LMAX + 1), np.zeros(LMAX + 1)
    for l in range(1, LMAX + 1):
        q, s = (r / RSS) ** (2 * l + 1), RSS ** -(2 * l + 1)
        c = r ** -(l + 2) / (l + 1 + l * s)
        fr[l], ft[l] = c * (l + 1 + l * q), c * (1 - q)
    br = bt = bp = 0.
    cm, sm = 1., 0.
    for m in range(LMAX + 1):
        for l in range(max(m, 1), LMAX + 1):
            a = G[m, l] * cm + K[m, l] * sm
            br += fr[l] * P[m, l] * a
            bt -= ft[l] * (l * ct * P[m, l] - (REC_D[m, l] * P[m, l - 1] if l > m else 0)) / st * a
            bp -= ft[l] * m * P[m, l] / st * (K[m, l] * cm - G[m, l] * sm)
        cm, sm = cm * cp - sm * sp, sm * cp + cm * sp
    h = br * st + bt * ct
    return np.array([h * cp - bp * sp, h * sp + bp * cp, br * ct - bt * st])


@nb.njit(parallel=True, cache=False)
def fields(ps, G, K):
    out = np.empty_like(ps)
    for i in nb.prange(len(ps)):
        out[i] = field(ps[i], G, K, np.zeros((LMAX + 1, LMAX + 1)))
    return out


@nb.njit(parallel=True, cache=False)
def trace(seeds, G, K):
    """r=1의 seeds에서 코로나 쪽으로 자기력선을 따라간다(RK4). 닫힌 선만 길이가 0보다 크다."""
    out, length = np.zeros((len(seeds), POINTS, 3)), np.zeros(len(seeds))
    for i in nb.prange(len(seeds)):
        P = np.zeros((LMAX + 1, LMAX + 1))
        buf = np.empty((4000, 3))
        buf[0] = p = seeds[i]
        sign = np.sign((field(p, G, K, P) * p).sum())

        def dir(q):
            b = field(q, G, K, P)
            return sign * b / np.sqrt((b**2).sum())
        n = 1
        while n < len(buf):
            r = np.sqrt((p**2).sum())
            h = min(.002 + .08 * (r - 1), .04)
            k1 = dir(p); k2 = dir(p + h / 2 * k1); k3 = dir(p + h / 2 * k2); k4 = dir(p + h * k3)
            q = p + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
            rq = np.sqrt((q**2).sum())
            if rq > RSS:
                break
            if rq < 1:
                q = p + (q - p) * (r - 1) / (r - rq)
                buf[n] = q / np.sqrt((q**2).sum())
                n += 1
                s = np.zeros(n)
                for j in range(1, n):
                    s[j] = s[j - 1] + np.sqrt(((buf[j] - buf[j - 1])**2).sum())
                t = np.linspace(0, s[-1], POINTS)
                for c in range(3):
                    out[i, :, c] = np.interp(t, s, buf[:n, c])
                length[i] = s[-1]
                break
            buf[n] = p = q
            n += 1
    return out, length


def lonlat_xyz(lon, mu):
    c = np.sqrt(1 - mu**2)
    return np.stack([c * np.cos(lon), c * np.sin(lon), np.broadcast_to(mu, np.shape(lon))], -1)


def load_br():
    """HMI 지도: 행은 남→북으로 사인 위도가 고르고, 열은 카링턴 경도가 커지는 쪽이다."""
    with fits.open(ROOT / 'reference/sun/hmi.Synoptic_Mr_small.2295.fits') as f:
        h, br = f[0].header, f[0].data.astype(float)
    ny, nx = br.shape
    # 가로축은 카링턴 시간(360×회전 − 경도)
    lon = 360 * h['CAR_ROT'] - (h['CRVAL1'] + (np.arange(nx) + 1 - h['CRPIX1']) * h['CDELT1'])
    mu = h['CRVAL2'] + (np.arange(ny) + 1 - h['CRPIX2']) * h['CDELT2']
    empty = np.isnan(br).any(1)
    assert empty.sum() == 3 and empty[-3:].all() and h['CDELT2'] > 0 and lon[1] > lon[0]
    br[empty] = br[~empty][-10:].mean()  # 북극(위도 80° 이상)은 가장 가까운 위도의 평균
    return br - br.mean(), np.radians(lon), mu  # 화소 면적이 모두 같으므로 평균이 곧 알짜 자속


def harmonics(br, lon, mu):
    """가우스-르장드르 위도 격자로 옮긴 뒤 구면조화 계수를 구한다."""
    x, w = np.polynomial.legendre.leggauss(2 * len(mu))
    grid = np.array([np.interp(x, mu, c) for c in br.T])  # [경도, 위도]
    m = np.arange(LMAX + 1)[:, None]
    dl = lon[1] - lon[0]
    c, s = np.cos(m * lon) @ grid * dl, np.sin(m * lon) @ grid * dl
    P = np.zeros((len(x), LMAX + 1, LMAX + 1))
    for i in range(len(x)):
        legendre(x[i], np.sqrt(1 - x[i]**2), P[i])
    damp = np.exp(-.5 * L_ * (L_ + 1) * np.radians(SMOOTH_DEG)**2) / (np.pi * np.where(M_ == 0, 2, 1))
    G, K = (np.einsum('mi,i,iml->ml', q, w, P) * damp for q in (c, s))
    G[0, 0] = 0
    return G, K


def check_dipole():
    """순수 쌍극자를 해석해와 비교한다. 자기력선 위에서는 자속 함수 sin²θ(2 + (r/Rss)³)/r 이 일정하다."""
    G, K = np.zeros((2, LMAX + 1, LMAX + 1))
    G[0, 1] = 1 / np.sqrt(1.5)  # r=1에서 Br = cosθ
    rng = np.random.default_rng(1)
    p = rng.normal(size=(500, 3))
    p *= rng.uniform(1, RSS, 500)[:, None] / np.linalg.norm(p, axis=1)[:, None]
    r = np.linalg.norm(p, axis=1)[:, None]
    q = (r / RSS)**3
    rhat, ct = p / r, p[:, 2:] / r
    # Bθ·θ̂ sinθ = Bθ(cosθ r̂ − ẑ)
    exact = (ct * (2 + q) * rhat + (1 - q) * (ct * rhat - [0, 0, 1])) / r**3 / (2 + RSS**-3)
    err = np.abs(fields(p, G, K) - exact).max()
    # 약 40°보다 높은 위도에서 나온 선은 열려 있다
    line, length = trace(lonlat_xyz(np.full(5, .3), np.sin(np.radians([5., 10, 20, 30, 38]))), G, K)
    r = np.linalg.norm(line, axis=2)
    psi = (1 - (line[..., 2] / r)**2) * (2 + (r / RSS)**3) / r
    drift = np.ptp(psi, axis=1).max()
    print(f'쌍극자: 해석해와의 최대 차이 {err:.1e}, 자속 함수 변화 {drift:.1e}')
    assert err < 1e-10 and drift < 2e-3 and (length > 0).all()


def loops(rng):
    br, lon, mu = load_br()
    G, K = harmonics(br, lon, mu)
    LON, MU = np.meshgrid(lon, mu)
    surf = lonlat_xyz(LON, MU).reshape(-1, 3)
    model = (fields(surf, G, K) * surf).sum(1)

    def pick(weight, n):
        i = rng.choice(len(surf), n, p=weight / weight.sum())
        return lonlat_xyz(LON.flat[i] + rng.uniform(-.5, .5, n) * (lon[1] - lon[0]),
                          np.clip(MU.flat[i] + rng.uniform(-.5, .5, n) * (mu[1] - mu[0]), -1, 1))

    def closed(seeds):
        line, length = trace(seeds, G, K)
        top = np.linalg.norm(line, axis=2).max(1) - 1
        return line[length > 0], top[length > 0]

    # 활동 영역: |Br|에 비례. 배경의 약한 자기장까지 뽑히지 않게 20 G를 뺀다. 표면에 붙은 짧은 선은 보이지 않아 버린다.
    active, top = closed(pick(np.maximum(np.abs(model) - 20, 0), 5000))
    active = active[top > .008][:1700]
    # 조용한 태양: 고르게 뿌려 높은 고리만 남기고, 그중 적도를 넘는 것을 따로 챙긴다.
    quiet, top = closed(pick(np.ones(len(surf)), 9000))
    quiet = quiet[top > .06]
    cross = (quiet[:, 0, 2] * quiet[:, -1, 2] < 0) & (np.abs(quiet[:, [0, -1], 2]).min(1) > np.sin(np.radians(4)))
    line = np.concatenate([active, quiet[~cross][:550], quiet[cross][:150]])

    feet = line[:, [0, -1]].reshape(-1, 3)
    b = (fields(feet, G, K) * feet).sum(1).reshape(-1, 2)
    keep = b[:, 0] * b[:, 1] < 0
    print(f'고리: 활동 영역 {len(active)}, 조용한 태양 {min((~cross).sum(), 550)}, 적도 횡단 {min(cross.sum(), 150)}, '
          f'양 끝 극성이 반대 {keep.mean():.4f}')
    assert keep.mean() > .99
    line, b = line[keep], np.abs(b[keep]).mean(1)
    data = np.concatenate([line[..., [0, 2, 1]] * [1, 1, -1], np.broadcast_to(b[:, None, None], (*line.shape[:2], 1))], 2)
    data.astype('<f4').tofile(OUT / 'loops.bin')
    # 회전의 중간 시각. 헤더 T_ROT 2025.03.16_03:56:58 TAI(= UTC + 37초)
    epoch = int(datetime(2025, 3, 16, 3, 56, 21, tzinfo=timezone.utc).timestamp() * 1000)
    (OUT / 'loops.json').write_text(json.dumps(dict(count=len(line), points=POINTS, rotation=2295, epochMs=epoch)))


def regions():
    br, lon, mu = load_br()
    a = gaussian_filter(np.abs(br), 3, mode=('nearest', 'wrap'))
    band = np.abs(mu) < np.sin(np.radians(45))
    strong = (a > 40) & band[:, None]
    cut = a[band].max(0).argmin()  # 영역이 지도 끝에서 둘로 나뉘지 않게 가장 조용한 경도에서 자른다
    assert not strong[:, cut].any()
    strong = np.roll(strong, -cut, 1)
    lab, n = label(strong)
    lab = np.roll(lab, cut, 1)
    pixel_cm2 = 4 * np.pi * 6.957e10**2 / br.size
    out = []
    for i in range(1, n + 1):
        y, x = np.nonzero(lab == i)
        w = np.abs(br[y, x])
        p = (lonlat_xyz(lon[x], mu[y]) * w[:, None]).sum(0)
        if w.sum() * pixel_cm2 > 2e21:  # Mx
            out.append(dict(lat=round(float(np.degrees(np.arctan2(p[2], np.hypot(p[0], p[1])))), 1),
                            lon=round(float(np.degrees(np.arctan2(p[1], p[0])) % 360), 1),
                            flux=float(f'{w.sum() * pixel_cm2:.3g}')))
    out.sort(key=lambda r: -r['flux'])
    (OUT / 'regions.json').write_text(json.dumps(out))
    print('활동 영역', len(out))
    assert 10 <= len(out) <= 30


# ── 플레어 ────────────────────────────────────────────────────
MINIMA = [1996.6, 2008.9, 2019.9]  # 태양 활동 극소기(년)
PERIOD = 11.


def location(r):
    """(위도, 경도). 지구를 향한 자오선 기준이고 서쪽이 +."""
    lat, lon = r['flare_loc_swpc_hgs_lat'], r['flare_loc_swpc_hgs_lon']
    # (0, 0) 14건은 모두 활동 영역이 가장자리에 있던 때라 빈 값이다. 위도 45° 밖은 활동 영역이 없는 곳이라 잘못된 값이다.
    if lat and (float(lat), float(lon)) != (0, 0) and abs(float(lat)) <= 45:
        return round(float(lat)), round(float(lon))
    lat, lon = r['flare_loc_xrs_hgs_lat'], r['flare_loc_xrs_hgs_lon']
    if lat and lon:
        return (round(float(lat), 1), round(float(lon), 1)) if abs(float(lat)) <= 45 else (None, None)
    x, y = r['flare_loc_xrs_hpc_x'], r['flare_loc_xrs_hpc_y']
    if x and y:
        # 원반 밖으로 측정된 플레어는 하늘 좌표(초)만 있다. 같은 방향의 가장자리에 놓는다.
        # shortcut: 태양 축 기울기(최대 7.25°) 무시, XRS 위치 오차(약 6°)보다 정밀해야 하면 B0를 넣는다
        lat = float(np.degrees(np.arctan2(float(y), abs(float(x)))))
        if abs(lat) <= 45:
            return round(lat, 1), 90 if float(x) > 0 else -90
    return None, None


def flux_of(r):
    # 세기를 네 자리로 적으면서 올림되어, 버려서 정하는 NOAA 등급보다 0.1 높게 읽히는 것이 있다(X3.3 이 3.400e-4). 끝자리 반만큼 낮춘다.
    base = dict(C=1e-6, M=1e-5, X=1e-4)[r['flare_class'][0]]
    label = lambda v: int(v / base * 10 + 1e-6) / 10  # src/flares.js 의 flareLabel
    v, said = float(r['xrsb_irrad']), float(r['flare_class'][1:])
    if label(v) > said:
        v = float(f'{v - 0.0005 * 10 ** np.floor(np.log10(v)):.5g}')
    assert label(v) == said, r
    return v


def flares():
    ms = lambda s: int(datetime.fromisoformat(s + '+00:00').timestamp() * 1000)
    with open(next((ROOT / 'reference/sun').glob('sci_xrsf-l2-flrpt_geo_*.csv'))) as f:
        rows = list(csv.DictReader(f))
    first, last = ms('1995-01-03 00:00:00'), ms('2026-12-14 00:00:00')  # 파일의 time_coverage
    minute = lambda s: (ms(s) - first) // 60000 if s else None
    col = {k: [] for k in ('startMin', 'peakMin', 'endMin', 'flux', 'lat', 'lon')}
    t = np.empty(len(rows))
    cls = np.array([r['flare_class'][0] for r in rows])
    year = np.array([int(r['time'][:4]) for r in rows])
    rise, decay, missing = np.empty(len(rows)), np.full(len(rows), np.nan), np.zeros(len(rows), bool)
    for i, r in enumerate(rows):
        s, p, e = (minute(r[k]) for k in ('start_time', 'time', 'end_time'))
        assert 0 <= s <= p and (e is None or p <= e) and first + p * 60000 < last
        t[i], rise[i], decay[i] = p, p - s, np.nan if e is None else e - p
        lat, lon = location(r)
        missing[i] = lat is None
        if cls[i] in 'CMX':
            for k, v in zip(col, (s, p, e, flux_of(r), lat, lon)):
                col[k].append(v)

    # 활동 주기 위상(0 = 극소기)별 하루 평균 발생 수. 끝나지 않은 주기와 1996.6년 이전은 길이를 11년으로 본다.
    edge = np.array([MINIMA[0] - PERIOD, *MINIMA, MINIMA[-1] + PERIOD])
    phase = lambda m: np.interp(1995 + (m + 2880) / 525960, edge, np.arange(len(edge))) % 1
    bins = np.arange(12) / 11
    days = np.histogram(phase(np.arange(0, (last - first) / 60000, 1440)), bins)[0]
    years = range(1995, 2027)
    done = ~np.isnan(decay)
    stats = dict(
        years=list(years),
        yearly={c: [int(((cls == c) & (year == y)).sum()) for y in years] for c in 'ABCMX'},
        riseMin={c: float(np.median(rise[(cls == c) & done])) for c in 'BCMX'},
        decayMin={c: float(np.median(decay[(cls == c) & done])) for c in 'BCMX'},
        cycle=dict(minimaYear=MINIMA, periodYears=PERIOD,
                   perDay={c: [float(f'{v:.3g}') for v in np.histogram(phase(t[cls == c]), bins)[0] / days] for c in 'CMX'}))
    text = json.dumps(dict(firstMs=first, lastMs=last, count=len(col['flux']), **col, stats=stats), separators=(',', ':'))
    (OUT / 'flares.json').write_text(text)
    print(f"플레어 {len(col['flux'])}건, {len(text) / 1e6:.2f} MB")
    for a, b in ((1995, 2003), (2004, 2009), (2010, 2016), (2017, 2026)):
        q = (year >= a) & (year <= b)
        print(f'  {a}~{b} 위치 없음:', ', '.join(
            f'{c} {(q & missing & (cls == c)).sum()}/{(q & (cls == c)).sum()}' for c in 'MX'))
    assert len(text) < 2.5e6


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    visible()
    for band in BAD_COLS:
        aia(band)
    flares()
    regions()
    check_dipole()
    loops(np.random.default_rng(2295))
