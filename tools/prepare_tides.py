"""지구의 조석: NOAA STOFS-2D-Global 의 수위와 유속 → public/tides/earth.bin, earth.json

사용: uv run -q --no-project --with numpy --with scipy --with h5py --with fsspec --with aiohttp python -I tools/prepare_tides.py <임시 폴더>
한 해에 고르게 흩은 64시각만 골라 읽는다(약 13GB 를 받고 10분쯤 걸린다. 격자에 쓸 자리만 남겨 약 0.5GB 를 임시 폴더에 둔다). 이미 받은 시각은 건너뛴다.
자료, 방법, 검증은 reference/README.md 24번, 파일 형식은 DESIGN.md "조석 자료 규약".
"""
import datetime, json, os, sys, time, zlib
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..')) + '/'
SOURCE = 'https://noaa-gestofs-pds.s3.amazonaws.com/stofs_2d_glo.{0:%Y%m%d}/stofs_2d_glo.t00z.fields.{1}.nc'
NX, NY = 1440, 720  # 읽어 두는 격자(0.25°). 행은 남쪽부터, 열은 180°W 부터
TIMES = 64

# ---- 분조 ----
# 위상 = n·15°·(UTC 시각) + a·s + b·h + c·p + 더함. s, h, p, N 은 달과 태양의 평균 황경, 달의 근지점, 달의 승교점. src/tides.js 의 표와 같다
CONSTITUENTS = {'M2': (2, -2, 2, 0, 0), 'S2': (2, 0, 0, 0, 0), 'N2': (2, -3, 2, 1, 0), 'K2': (2, 0, 2, 0, 0),
                'K1': (1, 0, 1, 0, 90), 'O1': (1, -2, 1, 0, 270), 'P1': (1, 0, -1, 0, 270), 'Q1': (1, -3, 1, 1, 270)}


def factors(unix):
    """분조마다 f·exp(i(V+u)): (때, 분조). 수위 = 평균 + Σ Re(conj(진폭) · 이것). 교점 보정은 Schureman 의 식."""
    unix = np.atleast_1d(np.asarray(unix, float))
    d = unix / 86400 - 10957.5
    s, h, p = 218.3164477 + 13.17639648 * d, 280.46646 + .98564736 * d, 83.3532465 + .11140353 * d
    n = np.radians(125.04452 - .05295377 * d)
    c, c2, z, z2 = np.cos(n), np.cos(2 * n), np.sin(n), np.sin(2 * n)
    m2, one = (1 - .0373 * c, -2.14 * z), (np.ones_like(n), 0 * n)
    o1 = (1.0089 + .1871 * c - .0147 * c2, 10.8 * z - 1.34 * z2)
    nodal = dict(M2=m2, N2=m2, S2=one, P1=one, O1=o1, Q1=o1, K1=(1.006 + .115 * c - .0088 * c2, -8.86 * z + .68 * z2), K2=(1.0241 + .2863 * c + .0083 * c2, -17.74 * z + .68 * z2))
    return np.stack([nodal[k][0] * np.exp(1j * np.radians(a[0] * 360 * (unix / 86400 % 1) + a[1] * s + a[2] * h + a[3] * p + a[4] + nodal[k][1])) for k, a in CONSTITUENTS.items()], -1)


def design(unix):
    e = factors(unix)
    return np.concatenate([np.ones((len(e), 1)), e.real, e.imag], 1)


def moments():
    """2025년을 64로 나눈 날마다, 여덟 분조가 가장 잘 갈리게 고른 시각"""
    rng, start = np.random.default_rng(1), datetime.datetime(2025, 1, 2, tzinfo=datetime.timezone.utc)
    days = [start + datetime.timedelta(days=round(k * 362 / TIMES)) for k in range(TIMES)]
    best = min((rng.integers(1, 25, TIMES) for _ in range(400)), key=lambda hours: np.linalg.cond(design([d.timestamp() + 3600 * h for d, h in zip(days, hours)])))
    return [(d, int(h)) for d, h in zip(days, best)]


# ---- 받기 ----
def remote(url):
    import fsspec, h5py
    fs = fsspec.filesystem('https', client_kwargs=dict(trust_env=True))
    return h5py.File(fs.open(url, block_size=2 ** 20, cache_type='blockcache', cache_options=dict(maxblocks=64)), 'r')


def fetch(url, start, size):
    import urllib.request
    for wait in (1, 2, 4, 8, 16, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'Range': f'bytes={start}-{start + size - 1}'}), timeout=60) as r:
                data = r.read()
            if len(data) == size:
                return data
        except OSError:
            if not wait:
                raise
        time.sleep(wait)
    raise OSError(url)


def slab(url, name, row=None):
    """압축된 덩어리를 자리만 알아내 나란히 받아 푼다. h5py 로 읽으면 한 줄로 받아 느리다."""
    with remote(url) as f:
        v = f[name]
        n, step = v.shape[-1], v.chunks[-1]
        spots = [v.id.get_chunk_info_by_coord((k,) if row is None else (row, k)) for k in range(0, n, step)]
        kind, shuffle = v.dtype, v.shuffle

    def part(c):
        raw = zlib.decompress(fetch(url, c.byte_offset, c.size))
        if shuffle:
            raw = np.frombuffer(raw, np.uint8).reshape(kind.itemsize, -1).T.tobytes()
        return np.frombuffer(raw, kind)
    with ThreadPoolExecutor(8) as pool:
        return np.concatenate(list(pool.map(part, spots)))[:n]


def choose(work, url):
    """0.25° 칸마다 한가운데에 가장 가까운 물속의 마디. 칸 안에 없으면 -1"""
    path = work + '/nodes.npz'
    if not os.path.exists(path):
        from scipy.spatial import cKDTree
        x, y, depth = (slab(url, n) for n in ('x', 'y', 'depth'))
        wet = np.flatnonzero(depth > 4)
        to = lambda lon, lat: np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], -1)
        lat, lon = np.meshgrid((np.arange(NY) + .5) * 180 / NY - 90, (np.arange(NX) + .5) * 360 / NX - 180, indexing='ij')
        away, near = cKDTree(to(np.radians(x[wet]), np.radians(y[wet]))).query(to(np.radians(lon), np.radians(lat)).reshape(-1, 3), workers=-1)
        node = np.where(away.reshape(NY, NX) < np.radians(180 / NY) * .6, wet[near].reshape(NY, NX), -1)
        np.savez(path, node=node, depth=np.where(node < 0, 0, depth[node]))
    return np.load(path)


def snapshot(args):
    work, (day, hour), node = args
    path = f'{work}/{day:%Y%m%d}.npy'
    if not os.path.exists(path):
        out = []
        for kind, name in (('htp', 'zeta'), ('cwl.vel', 'u-vel'), ('cwl.vel', 'v-vel')):
            url = SOURCE.format(day, kind)
            with remote(url) as f:
                t = f['time'][:]
                base = f['time'].attrs['base_date']
                base = datetime.datetime.fromisoformat((base.decode() if isinstance(base, bytes) else str(base))[:19]).replace(tzinfo=datetime.timezone.utc).timestamp()
                row = int(np.argmin(np.abs(t + base - day.timestamp() - 3600 * hour)))
                assert abs(t[row] + base - day.timestamp() - 3600 * hour) < 1 and f[name].shape[1] == 12785004
            v = slab(url, name, row)[node].astype(np.float32)
            out.append(np.where(v < -99, np.nan, v))
        np.save(path + '.part.npy', np.stack(out))
        os.rename(path + '.part.npy', path)
    return path


def load(work):
    os.makedirs(work, exist_ok=True)
    when = moments()
    grid = choose(work, SOURCE.format(when[0][0], 'htp'))
    node = grid['node'][grid['node'] >= 0]
    with ProcessPoolExecutor(4) as pool:
        paths = []
        for path in pool.map(snapshot, [(work, w, node) for w in when]):
            paths.append(path)
            print(len(paths), os.path.basename(path), f'{time.process_time():.0f}s', flush=True)
    return np.array([d.timestamp() + 3600 * h for d, h in when]), grid, np.stack([np.load(p) for p in paths])


# ---- 맞추기 ----
KEEP = ['M2', 'S2', 'N2', 'K1', 'O1']  # 파일에 담는 분조. 나머지 셋은 주기가 가까운 분조에서 미룬다
FROM = {'K2': 'S2', 'P1': 'K1', 'Q1': 'O1'}


def fit(when, data):
    """data: (때, 값 셋, 마디) → 복소 진폭 (분조, 값 셋, 마디). 물이 빠지는 때가 있는 마디는 NaN"""
    a = np.linalg.pinv(design(when))
    x = np.tensordot(a, data, 1)
    n = len(CONSTITUENTS)
    return x[1:1 + n] + 1j * x[1 + n:]


def coarse(node, c):
    """0.25° 마디의 값을 0.5° 칸으로 평균한다"""
    full = np.full((*c.shape[:-1], NY, NX), np.nan, np.complex64)
    full[..., node >= 0] = c
    full = full.reshape(*c.shape[:-1], NY // 2, 2, NX // 2, 2)
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        return np.nanmean(full, axis=(-3, -1))


def pack(c, full):
    parts = np.stack([c.real, c.imag], -1)
    return (np.sign(parts) * np.round(127 * np.sqrt(np.minimum(1, np.abs(parts) / full)))).astype(np.int8)


def main():
    work = sys.argv[1]
    when, grid, data = load(work)
    names = list(CONSTITUENTS)
    if '--check' in sys.argv:  # 여덟 때마다 하나를 떼어 두고 맞힌다
        test = np.arange(len(when)) % 8 == 0
        c = fit(when[~test], data[~test])
        guess = np.stack([np.real(np.tensordot(np.conj(e), c, 1)) for e in factors(when[test])])
        for k, unit in enumerate(('수위 m', '동쪽 m/s', '북쪽 m/s')):
            real = data[test][:, k] - np.nanmean(data[:, k], 0)
            print(unit, '떼어 둔 때의 RMS', round(float(np.sqrt(np.nanmean(real ** 2))), 4), '→', round(float(np.sqrt(np.nanmean((real - guess[:, k]) ** 2))), 4))
    c = fit(when, data)
    good = np.isfinite(c).all((0, 1)) & (np.abs(c[:, 1:]).max((0, 1)) < 4) & (np.abs(c[:, 0]).max(0) < 8)
    print('버린 마디', int((~good).sum()), '/', good.size)
    # 남의 몫에서 미루는 분조의 비: 모든 바다를 고르게 보고 맞춘다
    ratio = {}
    area = np.cos(np.radians((np.nonzero(grid['node'] >= 0)[0] + .5) * 180 / NY - 90))
    for a, b in FROM.items():
        x, y = c[names.index(a), 0][good], c[names.index(b), 0][good]
        r = np.sum(area[good] * x * np.conj(y)) / np.sum(area[good] * abs(y) ** 2)
        ratio[a] = [b, round(float(abs(r)), 4), round(float(np.degrees(np.angle(r))), 1)]
    print('미루는 비(분조, 크기, 지각의 차이)', ratio)
    c[:, :, ~good] = np.nan
    c = coarse(grid['node'], c[[names.index(k) for k in KEEP]])  # (분조, 값, 행, 열)
    sea = np.isfinite(c[0, 0])
    c = c[:, :, sea]
    full = [[round(float(np.ceil(100 * max(np.abs(c[k, v].real).max(), np.abs(c[k, v].imag).max())) / 100), 2) for v in (0, 1, 2)] for k in range(len(KEEP))]
    os.makedirs(ROOT + 'public/tides', exist_ok=True)
    with open(ROOT + 'public/tides/earth.bin', 'wb') as f:
        f.write(np.packbits(sea, bitorder='little').tobytes())
        for k in range(len(KEEP)):
            for v in range(3):
                f.write(pack(c[k, v], full[k][v]).T.tobytes())  # 실수부를 모두, 이어서 허수부를 모두
    head = dict(nx=NX // 2, ny=NY // 2, cells=int(sea.sum()), constituents=KEEP, full=full, infer=ratio)
    json.dump(head, open(ROOT + 'public/tides/earth.json', 'w'), ensure_ascii=False)
    print(head, os.path.getsize(ROOT + 'public/tides/earth.bin'))

    # 검조소의 관측과 견준다: 분조의 진폭과 그리니치 지각. 자세한 견줌은 reference/README.md
    index = np.cumsum(sea).reshape(sea.shape) - 1
    for name, lat, lon, k, size, lag in GAUGES:
        z = c[KEEP.index(k), 0, index[int((lat + 90) * 2), int((lon + 180) * 2)]]
        g = np.degrees(np.angle(z)) % 360
        print(f'{name}: {k} {abs(z):.2f} m, {g:.0f}° (관측 {size:.2f} m, {lag}°)')
        assert abs(abs(z) / size - 1) < .25 and abs((g - lag + 180) % 360 - 180) < 25, name


GAUGES = [('보스턴', 42.3, -70.7, 'M2', 1.37, 109), ('샌프란시스코', 37.7, -122.8, 'M2', .58, 208), ('샌프란시스코', 37.7, -122.8, 'K1', .37, 225), ('호놀룰루', 21.2, -157.9, 'M2', .17, 59),
          ('브레스트', 48.3, -4.7, 'M2', 2.05, 109), ('다윈', -12.3, 130.7, 'M2', 1.85, 249), ('브룸', -17.9, 122, 'M2', 2.38, 66), ('나하', 26.2, 127.6, 'M2', .57, 303)]

if __name__ == '__main__':
    main()
