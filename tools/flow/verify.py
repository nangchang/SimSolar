"""내보낸 프레임을 다시 읽어 검증한다: python verify.py <jupiter|saturn> <그림을 둘 폴더>. 기준을 벗어나면 종료 코드 1."""
import json, sys
import numpy as np
from numba import njit, prange
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from config import OUT, PLANETS
from dynamics import metric, vortex_list, wind_table

name, out = sys.argv[1:3]
c, D = PLANETS[name], OUT + name + '/'
meta = json.load(open(D + 'meta.json'))
W, H, N, hours = meta['width'], meta['height'], meta['frames'], meta['frameHours']
vw, vh = meta['velocity']['width'], meta['velocity']['height']
vel = np.fromfile(D + meta['velocity']['file'], '<f2').reshape(vh, vw, 2).astype('f4')
frame = lambda i: np.asarray(Image.open(f'{D}frame_{i % N:03d}.webp').convert('RGB'), 'f4')[::-1]  # 남쪽 행부터
deg, lon = -90 + (np.arange(H) + .5) * 180 / H, -180 + (np.arange(W) + .5) * 360 / W
r, M = metric(c, np.radians(deg))
ok = True


def check(label, passed, text):
    global ok
    ok &= bool(passed)
    print(('통과 ' if passed else '실패 ') + label + ': ' + text)


def tex(img, x, y):  # GPU 의 선형 보간, 경도 반복
    p = np.concatenate([img[:, -1:], img, img[:, :1]], 1)
    x = (x % W); x = np.where(x > W - .5, x - W, x) + 1
    return np.stack([map_coordinates(p[..., k], [np.clip(y, 0, H - 1), x], order=1, output='f4') for k in range(p.shape[2])], -1)


jj, ii = np.mgrid[0:H, 0:W].astype('f4')
vp = np.concatenate([vel[:, -1:], vel, vel[:, :1]], 1)
yx = [np.clip((jj + .5) / H * vh - .5, 0, vh - 1), (ii + .5) / W * vw - .5 + 1]
du, dv = (map_coordinates(vp[..., k], yx, order=1) * s for k, s in ((0, W), (1, H)))
play = lambda a, b, f, m=1: (1 - f) * tex(a, ii - f * m * du, jj - f * m * dv) + f * tex(b, ii + (1 - f) * m * du, jj + (1 - f) * m * dv)
area = np.cos(np.radians(deg))[:, None]; area = area / area.mean()
rmse = lambda a, b: float(np.sqrt((((a - b) ** 2).mean(-1) * area).mean()))
lum = lambda a: a @ np.array([.3, .59, .11], 'f4')

# 1. 위도별 구름 이동
cc = 0
picks = range(0, N, max(N // 24, 1))
hp = lambda a: a - gaussian_filter1d(a, 60 / 4096 * W, axis=1, mode='wrap')
if name == 'jupiter':  # 제자리에 있는 대적점이 그 위도의 상관을 지배하므로 뺀다
    hp0, keep = hp, 1 - ((np.abs(deg + 21) < 10)[:, None] & (np.abs(lon) < 22)[None]).astype('f4')
    keep = gaussian_filter1d(keep, 1 / 360 * W, axis=1, mode='wrap')
    hp = lambda a: hp0(a) * keep
rest = np.ones((H, W), 'f4')  # 제자리에 있는 다른 타원들. 하루 넘는 간격에서는 구름보다 오래 남아 상관을 지배한다
for v in c['vortices']:
    for lo, k in vortex_list(v):
        rest[np.hypot(((deg - v['lat']) * np.radians(M) / v['b_km'] / 1e3)[:, None], ((lon - lo + 180) % 360 - 180) * np.radians(r / v['a_km'] / 1e3)[:, None]) < 2 * k] = 0
for i in picks:
    A, B = (np.fft.rfft(hp(lum(frame(k))), axis=1) for k in (i, i + 1))
    X = np.conj(A) * B
    cc = cc + X / np.sqrt((np.abs(A) ** 2).sum(1) * (np.abs(B) ** 2).sum(1) + 1e-9)[:, None]
step = .5
la, u = wind_table(name)
lim = 65 if name == 'jupiter' else min(-la[0], la[-1])
centers = np.arange(-lim + step, lim, step)
got, want, peak = [], [], []
for q in centers:
    m = np.abs(deg - q) < step / 2
    k = np.fft.irfft(cc[m].sum(0), n=W) * W / 2 / m.sum() / len(picks)
    rr = np.interp(q, deg, r)
    span = int(600 * hours * 3600 / rr / (2 * np.pi) * W) + 2  # 600m/s 까지 아무 가정 없이 찾는다
    s = np.arange(-min(span, W // 2 - 2), min(span, W // 2 - 2) + 1)
    if W // 2 - 2 < span: continue  # 극 가까이에서는 한 프레임에 반 바퀴를 넘어 방향을 알 수 없다
    n = s[np.argmax(k[s])]
    y0, y1, y2 = k[n - 1], k[n], k[n + 1]
    n = n + .5 * (y0 - y2) / (y0 - 2 * y1 + y2)
    got.append((n / W * 360 / (hours / 24) + meta['driftDegPerDay']) * np.pi / 180 * rr / 86400)
    mm = np.abs(la - q) < step / 2 + .05
    want.append(u[mm].mean() if mm.any() else np.interp(q, la, u)); peak.append(y1)
got, want, peak = map(np.array, (got, want, peak))
good = peak > .3
sl, corr = np.polyfit(want[good], got[good], 1)[0], np.corrcoef(want[good], got[good])[0, 1]
check('구름 이동', .95 <= sl <= 1.05 and corr > .98, f'기울기 {sl:.3f}, 상관 {corr:.4f}, 위도칸 {good.sum()}/{len(got)}, 잔차 rms {np.std((got - want)[good]):.1f}m/s, 상관 봉우리 중앙값 {np.median(peak):.2f}')

# 1-2. 이어서 흐르는지: 간격을 늘려도 바람 표대로 움직이고, 세대가 바뀔 때 무늬가 제 모양으로 되돌아오지 않아야 한다
# 세대마다 같은 지도를 다른 경도로 돌려 심으므로 먼 경도에서는 늘 닮은 무늬가 잡힌다. 그래서 예상한 자리 앞뒤 12도 안에서만 찾는다
S = np.stack([np.fft.rfft(hp(lum(frame(i))) * rest, axis=1)[::2, :W // 4].astype('c8') for i in range(N)])
lags, tops = (2, 4, 6, 8, 12), []
for lag in lags:
    got, want, top = [], [], []
    for q in np.arange(-lim + 1, lim, 1.):
        A = S[:, np.abs(deg[::2] - q) < .5]; B = np.roll(A, -lag, 0)
        z = np.fft.irfft((np.conj(A) * B).sum((0, 1)), n=2 * W) * W / (np.abs(A) ** 2).sum()
        ms, w = np.radians(np.interp(q, deg, r)) / 86400, np.interp(q, la, u)
        d = (np.arange(2 * W) * 180 / W - (w / ms - meta['driftDegPerDay']) * lag * hours / 24 + 180) % 360 - 180
        i = np.argmax(np.where(np.abs(d) < 12, z, -1))
        got.append(w + d[i] * ms / lag / hours * 24); want.append(w); top.append(z[i])
    got, want, top = map(np.array, (got, want, top))
    good = top > .1; tops.append(np.median(top))
    corr = np.corrcoef(want[good], got[good])[0, 1] if good.sum() > 9 else np.nan
    text = f'바람 표와 상관 {corr:.4f}, 잴 수 있는 위도칸 {good.sum()}/{len(good)}, 무늬 상관 중앙값 {tops[-1]:.2f}'
    if lag * hours <= 36: check(f'{lag * hours}시간 간격', corr > .99, text)
    else: print(f'참고 {lag * hours}시간 간격: {text}')  # 구름의 수명보다 길어 재지 못하는 칸이 많다
check('되돌아오지 않음', all(b < a + .02 for a, b in zip(tops, tops[1:])), '간격이 늘 때 무늬 상관 ' + ', '.join(f'{x:.2f}' for x in tops))
del S

# 2. 이음매
raw, warp = [], []
half = lambda i: (tex(frame(i), ii - du / 2, jj - dv / 2), tex(frame(i + 1), ii + du / 2, jj + dv / 2))
idx = sorted(set(range(0, N - 1, max(N // 16, 1))) | {N - 3, N - 2, N - 1})
for i in idx:
    raw.append(rmse(frame(i), frame(i + 1))); warp.append(rmse(*half(i)))
for lab, v in (('그대로', raw), ('속도로 맞춘 뒤', warp)):
    o = np.array(v[:-1])
    check(f'이음매 {lab}', v[-1] < o.max() * 1.1, f'마지막->0번 {v[-1]:.2f}, 보통 이웃 평균 {o.mean():.2f} (최소 {o.min():.2f}, 최대 {o.max():.2f}, {len(o)}쌍)')

# 3. 잔상: 두 칸 떨어진 프레임으로 가운데 프레임을 만들어 실제와 비교
e = []
sharp = lambda a: float(np.sqrt(((np.diff(lum(a), axis=1) ** 2) * area).mean()))
for i in range(0, N, N // 6):
    a, t, b = frame(i), frame(i + 1), frame(i + 2)
    p, q = play(a, b, .5, 2), (a + b) / 2
    e.append((rmse(p, t), rmse(q, t), sharp(p) / sharp(t), sharp(q) / sharp(t)))
e = np.mean(e, 0)
check('잔상', e[0] < .7 * e[1], f'오차 rms 속도 이용 {e[0]:.2f}, 단순 섞기 {e[1]:.2f}; 선명도(가로 기울기, 실제=1) {e[2]:.2f} 대 {e[3]:.2f}')

if name == 'jupiter':  # 가장 눈에 띄는 대적점만 따로
    g, e = c['vortices'][0], []
    near = np.hypot(((deg - g['lat']) * np.radians(M) / g['look_km'][1] / 1e3)[:, None], lon * np.radians(r / g['look_km'][0] / 1e3)[:, None]) < 1.3
    for i in range(0, N, N // 12):
        a, t, b = frame(i), frame(i + 1), frame(i + 2)
        e.append([np.sqrt(((p - t)[near] ** 2).mean()) for p in (play(a, b, .5, 2), (a + b) / 2)])
    e = np.mean(e, 0)
    check('대적점 잔상', e[0] < e[1], f'오차 rms 속도 이용 {e[0]:.2f}, 단순 섞기 {e[1]:.2f}')

# 4. 이름 있는 구조
@njit(parallel=True, fastmath=True)
def piv(F, P, half, k):
    """입자 영상 유속계: 점 P 를 가운데 두고 앞 프레임의 p-s 와 다음 프레임의 p+s 를 맞춘다. 모든 이웃 쌍의 상관을 더한다."""
    N, out = len(F) - 1, np.zeros((len(P), 2 * k + 1, 2 * k + 1))
    for n in prange(len(P)):
        y, x = P[n]
        for a in range(-k, k + 1):
            for b in range(-k, k + 1):
                ab = aa = bb = 0.
                for t in range(N):
                    for i in range(-half, half + 1):
                        for j in range(-half, half + 1):
                            w = np.exp(-2. * (i * i + j * j) / (half * half))
                            u, v = F[t, y - a + i, x - b + j], F[t + 1, y + a + i, x + b + j]
                            ab += w * u * v; aa += w * u * u; bb += w * v * v
                out[n, a + k, b + k] = ab / np.sqrt(aa * bb)
    return out


if name == 'jupiter':
    g = c['vortices'][0]
    la0, (A, B) = g['lat'], np.array(g['look_km']) * 1e3
    row, col = np.nonzero(np.abs(deg - la0) < 11)[0], np.nonzero(np.abs(lon) < 13)[0]
    box = np.array([frame(i)[row[0]:row[-1] + 1, col[0]:col[-1] + 1] for i in range(N + 1)])
    near = np.hypot(((deg[row] - la0) * np.radians(M[row]) / B)[:, None], lon[col] * np.radians(r[row] / A)[:, None])
    red = box[..., 0] - box[..., 2]
    red = (red > (np.median(red[:, near < .8]) + np.median(red[:, (near > 1.15) & (near < 1.4)])) / 2) * (near < 1.2)  # 안팎 색의 가운데값
    cen = np.stack([(red * lon[col]).sum((1, 2)), (red * deg[row][:, None]).sum((1, 2))], 1) / red.sum((1, 2))[:, None]
    check('대적점 위치', np.ptp(cen[:, 0]) < 1, f'붉은 부분의 중심: 흐름 경도 평균 {cen[:, 0].mean():.2f}도, 범위 {np.ptp(cen[:, 0]):.2f}도, 위도 {cen[:, 1].mean():.2f} (범위 {np.ptp(cen[:, 1]):.2f})')
    F = lum(box); F = F - gaussian_filter(F, (0, 12, 12)); F -= F.mean(0)  # 제자리에 있는 무늬는 뺀다
    th, sp = np.linspace(0, 2 * np.pi, 48, endpoint=False), {}
    for rho in (.5, .7, .85, 1.0, 1.15):
        ph = la0 + np.degrees(rho * B * np.sin(th) / np.interp(la0, deg, M)); rr, mm = np.interp(ph, deg, r), np.interp(ph, deg, M)
        P = np.stack([(ph + 90) / 180 * H - .5 - row[0], (np.degrees(rho * A * np.cos(th) / rr) + 180) / 360 * W - .5 - col[0]], 1)
        k = 16; C = piv(F.astype('f4'), np.rint(P).astype('i8'), 6, k)
        ay, ax = np.unravel_index(C.reshape(len(C), -1).argmax(1), C.shape[1:])
        U, V = (ax - k) * 2 * 2 * np.pi / W * rr / hours / 3600, (ay - k) * 2 * np.pi / H * mm / hours / 3600
        t = np.stack([-A * np.sin(th), B * np.cos(th)]); t /= np.hypot(*t)
        sp[rho] = (np.median(U * t[0] + V * t[1]), np.median(C.reshape(len(C), -1).max(1)))
    v = max(sp[.7][0], sp[.85][0], sp[1.0][0])
    check('대적점 회전', 80 <= v <= 120, '반시계(+) 접선 속도 ' + ', '.join(f'rho {k}: {x:.0f}m/s(상관 {q:.2f})' for k, (x, q) in sp.items()))
else:
    h0 = c['hexagon']['lat']
    b, ph = (deg > h0 - 6) & (deg < h0 + 6), []
    for i in range(N):
        f = frame(i)[b]; f = gaussian_filter(f[..., 0] - f[..., 2], (2, 8), mode=('nearest', 'wrap'))  # 육각형 안쪽은 푸르다
        cut = (np.median(f[:20]) + np.median(f[-20:])) / 2
        ph.append(np.fft.rfft(deg[b][np.argmax(f < cut, 0)]) / W * 2)  # 남쪽에서 처음 푸르러지는 위도
    ph = np.array(ph); P = np.abs(ph.mean(0)[1:13])
    ang = np.degrees(np.unwrap(np.angle(ph[:, 6]))) / 6
    slope = np.polyfit(np.arange(N) * hours / 24, ang, 1)[0]
    check('육각형', np.argmax(P) == 5 and P[5] > 3 * np.sort(P)[-2] and abs(slope) < .1 and ang.std() < 1.5, f'경계 위도의 파수별 진폭(도) {np.round(P, 2).tolist()}, 파수 6 의 경도: 하루 {slope:+.3f}도, 흔들림 표준편차 {ang.std():.2f}도, 범위 {np.ptp(ang):.2f}도')

# 5. 빈 곳, 경도 이음매, 극
bad, seam = 1e9, []
for i in range(0, N, N // 8):
    f = frame(i); bad = min(bad, f.max(-1).min())
    e = lum(f).reshape(H // 8, 8, W // 8, 8).mean((1, 3))  # 압축 잡음에 묻히지 않게 8x8 블록끼리 비교
    d = np.abs(np.roll(e, -1, 1) - e).mean(0)
    seam.append((d[-1] / d.mean(), d.max() / d.mean(), np.abs(e[:, 0] - e[:, 40]).mean() / d.mean()))  # 이음매, 다른 경도의 최대, 일부러 어긋낸 경우
check('검은 점', bad > 20, f'가장 어두운 화소의 최대 채널 {bad:.0f}/255')
seam = np.array(seam)
check('경도 ±180도', (seam[:, 0] < 1.1 * seam[:, 1]).all(),  # 다른 경도와 구별되지 않으면 된다
      f'이웃 블록 차이의 평균에 대한 비율 최대 {seam[:, 0].max():.2f} (다른 경도의 최대 {seam[:, 1].max():.2f}, 일부러 끊었을 때 {seam[:, 2].min():.2f} 이상)')


def ortho(f, lat0, lon0=0, n=700, zoom=1.):
    y, x = np.mgrid[1:-1:n * 1j, -1:1:n * 1j] / zoom
    z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1)); a, b0 = np.radians(lat0), np.radians(lon0)
    la = np.arcsin(np.clip(z * np.sin(a) + y * np.cos(a), -1, 1))
    lo = b0 + np.arctan2(x, z * np.cos(a) - y * np.sin(a))
    s = tex(f, (np.degrees(lo) + 180) / 360 * W - .5, (np.degrees(la) + 90) / 180 * H - .5)
    return np.where((x * x + y * y < 1)[..., None], s * np.clip(z, 0, 1)[..., None] ** .35, 0)


f0 = frame(0)
save = lambda a, n: Image.fromarray(np.uint8(np.clip(a, 0, 255))).save(f'{out}/{name}_{n}.png')
save(np.concatenate([np.concatenate([ortho(f0, 90, zoom=z), ortho(f0, -90, zoom=z)], 1) for z in (1, 2.5)]), 'poles')
save(np.concatenate([ortho(f0, -8, 0), ortho(f0, 15, 180)], 1), 'globes')
save(np.concatenate([tex(play(frame(i), frame(i + 1), .5), *np.meshgrid(np.arange(.38 * W, .53 * W), np.arange(.44 * H, .31 * H, -1)))[:, :, :] for i in range(0, 12, 2)]), 'sheet')
sys.exit(0 if ok else 1)
