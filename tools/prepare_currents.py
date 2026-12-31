"""지구 표층 해류의 계절 평균: 표류 부이 관측 → public/currents/earth.bin, earth.json

사용: uv run -q --no-project --with numpy --with scipy --with pillow --with numcodecs python -I tools/prepare_currents.py <임시 폴더>
임시 폴더에 원자료 2.8GB를 받고(이미 받은 것은 건너뛴다) 부이의 하루 평균을 daily.npy 로 남긴다. 받기 말고 약 20초.
자료, 방법, 검증은 reference/README.md 23번, 파일 형식은 DESIGN.md "해류 자료 규약".
--check 를 붙이면 떼어 둔 해로 검증한다(약 10초 더).
"""
import json, os, sys, time, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..')) + '/'
SOURCE = 'https://noaa-oar-hourly-gdp-pds.s3.amazonaws.com/latest/gdp-v2.01.1.zarr/'
FIELDS = ['rowsize', 'drogue_status', 'time', 'lon', 'lat', 've', 'vn']
DAY, YEAR = 86400., 365.2425


def fetch(work):
    os.makedirs(work, exist_ok=True)
    path = work + '/meta.json'
    if not os.path.exists(path):
        urllib.request.urlretrieve(SOURCE + '.zmetadata', path)
    meta = json.load(open(path))['metadata']
    jobs = []
    for name in FIELDS:
        os.makedirs(f'{work}/{name}', exist_ok=True)
        a = meta[name + '/.zarray']
        jobs += [f'{name}/{k}' for k in range(-(-a['shape'][0] // a['chunks'][0]))]

    def get(job):
        path = f'{work}/{job}'
        for wait in (1, 2, 4, 8, 0):
            if os.path.exists(path):
                return
            try:
                with urllib.request.urlopen(SOURCE + job, timeout=60) as r, open(path + '.part', 'wb') as f:
                    f.write(r.read())
                os.rename(path + '.part', path)
            except OSError:
                if not wait:
                    raise
                time.sleep(wait)
    with ThreadPoolExecutor(16) as pool:
        list(pool.map(get, jobs))
    return meta


def read(work, meta, name, k):
    from numcodecs import Blosc
    a = meta[name + '/.zarray']
    size, chunk = a['shape'][0], a['chunks'][0]
    return np.frombuffer(Blosc().decode(open(f'{work}/{name}/{k}', 'rb').read()), a['dtype'])[:min(chunk, size - k * chunk)]


def daily_chunk(args):
    """한 덩이의 시간별 관측 → 부이마다 하루에 한 줄: 날(1970년부터), 경도, 위도, 동쪽, 북쪽 속도(m/s), 닻이 달렸는지."""
    work, meta, k, ends = args
    t, lon, lat, u, v = (read(work, meta, n, k) for n in FIELDS[2:])
    chunk = meta['time/.zarray']['chunks'][0]
    at = k * chunk + np.arange(len(t))
    wide = meta['drogue_status/.zarray']['chunks'][0]
    drogue = np.concatenate([read(work, meta, 'drogue_status', j) for j in range(at[0] // wide, at[-1] // wide + 1)])[at - at[0] // wide * wide]
    ok = np.isfinite(lon + lat + u + v + t) & (np.abs(u) < 5) & (np.abs(v) < 5) & (np.abs(lat) <= 90)
    t, lon, lat, u, v, drogue, at = (x[ok] for x in (t, lon, lat, u, v, drogue, at))
    if not len(t):
        return np.zeros((0, 6))
    key = np.stack([np.searchsorted(ends, at, 'right'), np.floor(t / DAY), drogue])
    start = np.flatnonzero(np.r_[True, (np.diff(key) != 0).any(0)])
    count = np.diff(np.r_[start, len(t)])
    mid = start + count // 2
    mean = lambda x: np.add.reduceat(x.astype(float), start) / count
    out = np.stack([mean(t) / DAY, (lon[mid] + 180) % 360 - 180, lat[mid], mean(u), mean(v), drogue[start]], 1)
    return out[count >= 18]  # 하루가 거의 차야 조석과 관성 진동이 평균에서 빠진다


def daily(work, meta):
    path = work + '/daily.npy'
    if not os.path.exists(path):
        ends = np.cumsum(read(work, meta, 'rowsize', 0))
        a = meta['time/.zarray']
        with ProcessPoolExecutor() as pool:
            rows = list(pool.map(daily_chunk, [(work, meta, k, ends) for k in range(-(-a['shape'][0] // a['chunks'][0]))], chunksize=8))
        np.save(path, np.concatenate(rows))
    return np.load(path)


# ---- 격자에 맞추기 ----
NX, NY = 1440, 720                      # 0.25°. 행은 남쪽부터, 열은 180°W 부터
SCALES = [3, 1.2, .6, .35]              # 가우스 창의 표준편차(도). 넓은 창부터 맞추고 남은 것을 좁은 창으로 다시 맞춘다
RIDGE = np.array([80, 400, 400, 800, 800.])  # 관측이 이 날수보다 적으면 0(더 넓은 창의 값) 쪽으로 당긴다. 평균, 1년, 반년 성분. 떼어 둔 해의 관측을 가장 잘 맞히는 값으로 골랐다(crossval)
LEAST = 20                              # 표준편차 1.2° 창 안의 관측이 이 날수보다 적은 곳은 비운다
NORTH = 80                              # 이보다 북쪽의 부이는 얼음에 실려 간다
LAT = (np.arange(NY) + .5) * 180 / NY - 90


def basis(day):
    """그해의 어느 때인가: 1, 1년 주기의 cos·sin, 반년 주기의 cos·sin. day 는 1970-01-01 부터의 날수. src/currents.js 의 식과 같다."""
    a = 2 * np.pi * day / YEAR
    return np.stack([np.ones_like(a), np.cos(a), np.sin(a), np.cos(2 * a), np.sin(2 * a)], -1)


def blur(x, sigma):
    """봉우리가 1인 가우스 창으로 더한다. 창의 너비는 km 로 같아서, 동서로는 위도가 높을수록 칸을 많이 덮는다."""
    from scipy.ndimage import gaussian_filter1d
    cell = 180 / NY
    y = gaussian_filter1d(x, sigma / cell, axis=0, mode='constant') * (sigma / cell * np.sqrt(2 * np.pi))
    wide = np.minimum(sigma / cell / np.cos(np.radians(LAT)), NX / 8)[:, None]
    f = np.fft.rfftfreq(NX)[None]
    return np.fft.irfft(np.fft.rfft(y, axis=1) * np.exp(-2 * (np.pi * f * wide) ** 2) * (wide * np.sqrt(2 * np.pi)), NX, axis=1)


def fit(rows):
    """하루 평균들 → 계수 (NY, NX, 2, 5) 와 1.2° 창 안의 관측 날수 (NY, NX)"""
    cell = np.minimum((rows[:, 2] + 90) * NY / 180, NY - 1).astype(int) * NX + ((rows[:, 1] + 180) * NX / 360).astype(int) % NX
    b = basis(rows[:, 0])
    total = lambda w: np.bincount(cell, w, NX * NY).reshape(NY, NX)
    a = np.zeros((NY, NX, 5, 5))
    for i in range(5):
        for j in range(i, 5):
            a[..., i, j] = a[..., j, i] = total(b[:, i] * b[:, j])
    y = np.stack([np.stack([total(b[:, i] * rows[:, 3 + c]) for i in range(5)], -1) for c in range(2)], -2)
    x = np.zeros((NY, NX, 2, 5))
    for sigma in SCALES:
        left = y - np.einsum('...ij,...cj->...ci', a, x)  # 지금까지 맞춘 것으로 설명되지 않은 몫
        with ThreadPoolExecutor() as pool:
            soft = list(pool.map(lambda m: blur(m, sigma), [*np.moveaxis(a.reshape(NY, NX, 25), -1, 0), *np.moveaxis(left.reshape(NY, NX, 10), -1, 0)]))
        normal = np.stack(soft[:25], -1).reshape(NY, NX, 1, 5, 5) + np.diag(RIDGE)
        x += np.linalg.solve(normal, np.stack(soft[25:], -1).reshape(NY, NX, 2, 5, 1))[..., 0]
        if sigma == 1.2:
            days = soft[0]
    return x, days


def crossval(rows):
    """네 해마다 한 해를 떼어 두고 나머지로 맞춘 값이 그해의 하루 평균을 얼마나 맞히는가: 남은 분산(m²/s²)"""
    held = (rows[:, 0] // YEAR).astype(int) % 4 == 1
    x, _ = fit(rows[~held])
    r = rows[held]
    q = x[((r[:, 2] + 90) * NY / 180).astype(int), ((r[:, 1] + 180) * NX / 360).astype(int) % NX]
    b = basis(r[:, 0])
    left = lambda n: ((r[:, 3:5] - np.einsum('nci,ni->nc', q[..., :n], b[:, :n])) ** 2).sum(1).mean()
    print(f'떼어 둔 해: 관측 {left(0):.4f}, 평균을 빼면 {left(1):.4f}, 계절까지 빼면 {left(5):.4f}')


# ---- 파일로 ----
FULL = 2.                               # 정수 127 의 속력(m/s). 느린 곳이 뭉개지지 않게 제곱근으로 담는다
pack = lambda v: np.round(np.sign(v) * np.sqrt(np.abs(v) / FULL) * 127).astype(np.int8)


def sea():
    """칸의 절반 넘게 바다인가. 지구의 반사 지도에서 바다가 흰색이다."""
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    a = Image.open(ROOT + 'assets/textures/8k_earth_specular_map.tif').convert('L').resize((NX, NY), Image.BOX)
    return np.asarray(a)[::-1] > 127


def main(work):
    rows = daily(work, fetch(work))
    rows = rows[rows[:, 5] > 0]  # 닻을 잃은 부이는 바람에 떠밀린다
    x, days = fit(rows)
    good = sea() & (days > LEAST) & (LAT[:, None] < NORTH)
    mean, season = x[..., 0], x[..., 1:]
    assert np.abs(x[good]).max() < FULL
    m = pack(np.clip(mean, -FULL, FULL))
    m[~good] = -128
    n = good.reshape(NY // 2, 2, NX // 2, 2).sum((1, 3))[..., None, None]  # 계절 성분은 0.5° 칸마다, 바다인 칸만의 평균
    s = np.where(good[..., None, None], season, 0).reshape(NY // 2, 2, NX // 2, 2, 2, 4).sum((1, 3)) / np.maximum(n, 1)
    out = ROOT + 'public/currents/'
    os.makedirs(out, exist_ok=True)
    with open(out + 'earth.bin', 'wb') as f:
        f.write(m.tobytes() + pack(s).tobytes())
    first, last = (int(1970 + d / YEAR) for d in (rows[:, 0].min(), rows[:, 0].max()))
    json.dump(dict(nx=NX, ny=NY, full=FULL, yearDays=YEAR, years=[first, last], days=len(rows)), open(out + 'earth.json', 'w'))

    # 알려진 해류와 견준다: 방향과 세기의 범위(m/s). 값의 출처는 reference/README.md 23번
    at = lambda lat, lon, month: x[int((lat + 90) * 4), int((lon + 180) * 4)] @ basis(np.array((month - .5) / 12 * YEAR))
    for name, lat, lon, month, turn, low, high in [
            ('플로리다 해류', 26, -79.7, 7, 90, .9, 2), ('쿠로시오(시코쿠 남쪽)', 32.5, 134, 4, 20, .4, 1.5), ('아굴라스 해류', -33.3, 28.7, 1, 225, .4, 1.6),
            ('소말리아 해류, 여름', 8, 51.5, 7, 50, .5, 2), ('소말리아 해류, 겨울', 5, 49.5, 1, 225, .2, 1.5), ('북적도 반류', 6, -140, 10, 0, .15, .8), ('남적도 해류', 1.5, -120, 10, 180, .3, 1.2)]:
        u, v = at(lat, lon, month)
        angle = np.degrees(np.arctan2(v, u))
        print(f'{name}: {np.hypot(u, v):.2f} m/s, 동쪽에서 반시계로 {angle:.0f}°')
        assert low < np.hypot(u, v) < high and abs((angle - turn + 180) % 360 - 180) < 45, name
    print(f'{first}~{last}년 {len(rows):,}일, 바다의 {(good.sum(1) * np.cos(np.radians(LAT))).sum() / (sea().sum(1) * np.cos(np.radians(LAT))).sum():.0%}, 가장 빠른 평균 {np.hypot(*np.moveaxis(mean[good], -1, 0)).max():.2f} m/s, {os.path.getsize(out + "earth.bin") / 1e6:.1f} MB')
    if '--check' in sys.argv:
        crossval(rows)


if __name__ == '__main__':
    main(sys.argv[1])
