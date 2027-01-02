"""실시간 지구(earth.html)의 출발 상태 → public/live/earth.json, earth.bin, earth_clouds_N.webp, earth_storm.webp. 형식은 DESIGN.md "실시간 지구의 자료 규약", 자료와 검증은 reference/README.md 26번.

  uv run -q --no-project --with numpy --with scipy --with eccodes --with numcodecs --with pillow python -I tools/live_earth.py <임시 폴더>
받는 것은 약 0.85GB(GFS 분석, ERA5 평년값)와, 저장하지 않고 흘려 받는 약 6GB(엘니뇨와 라니냐의 해들, tools/live_earth_nino.py). 이미 받은 파일은 건너뛴다. 바다는 150년을 미리 돌려 두므로(tools/live_earth_spin.mjs) 9분쯤 더 걸린다. 구름은 public/flow/earth/ 의 그림에서 따므로 tools/prepare_clouds.py 가 먼저다.
"""
import datetime, glob, json, os, re, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, label, map_coordinates

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = ROOT + '/public/live/'
FIRST = datetime.datetime(2025, 9, 17, tzinfo=datetime.timezone.utc)  # 구름의 첫 프레임
START = datetime.datetime(2025, 9, 21, 6, tzinfo=datetime.timezone.utc)
CHECKS = range(0, 97, 6)  # 검증에 견줄 시각(시간)
GFS = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{0:%Y%m%d}/{0:%H}/atmos/gfs.t{0:%H}z.pgrb2.0p50.f000'
ERA5 = 'https://storage.googleapis.com/weatherbench2/datasets/era5-hourly-climatology/1990-2019_6h_240x121_equiangular_with_poles_conservative.zarr/'
LEVELS = {850: 100, 700: 175, 500: 150, 400: 100, 300: 100, 200: 100}  # 태풍을 미는 바람으로 흔히 쓰는 850~200hPa 평균의 무게
A, UNIT = 6371e3, 1e-5
NX, NY = 512, 256  # 하늘
SX, SOUTH, NORTH, STEP = 360, -72, 66, 1  # 바다
SY = (NORTH - SOUTH) // STEP
# 그때 있던 태풍: 이름, 경도, 위도, 바람(m/s), 격자에 둘 강풍 반지름(km. 진로가 실제와 가장 가까운 값)
STORMS = [('라가사', 'Ragasa', 126.3, 18.3, 71, 300), ('너구리', 'Neoguri', 151.5, 28.0, 54, 300), ('가브리엘', 'Gabrielle', -60.1, 27.1, 28, 200)]
# 구름 그림에서 지울 태풍의 자리(프레임 번호 → 경도, 위도, 반지름 km). 계산 속의 태풍은 실제와 다른 데로 가므로 그림 속의 것을 남기면 둘로 보인다
CLOUDS = [34, 42, 50, 58, 66, 2, 10, 18, 26]  # public/flow/earth 의 프레임. 하루 간격
STAMP, STAMP_KM, STAMP_PX = (40, 123.5, 19.1), 1100, 512  # 새 태풍의 구름: 2025년 9월 22일 0시의 라가사


def fetch(url, span=None):
    for wait in (1, 2, 4, 8, 0):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'Range': 'bytes=%d-%d' % span} if span else {}), timeout=100).read()
        except OSError:
            if not wait: raise
        time.sleep(wait)


def keep(path, make):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + '.part', 'wb') as f: f.write(make())
        os.rename(path + '.part', path)
    return path


def analysis(work, t):  # 그 시각의 바람과 해면 기압
    def make():
        url = GFS.format(t)
        lines = [x for x in fetch(url + '.idx').decode().split('\n') if x]
        at = [int(x.split(':')[1]) for x in lines]
        return b''.join(fetch(url, (at[i], at[i + 1] - 1)) for i, x in enumerate(lines) if re.search(r':(UGRD|VGRD):(850|700|500|400|300|200) mb:anl|:PRMSL:mean sea level:anl|:(UGRD|VGRD):10 m above ground:anl', x))
    return keep(f'{work}/gfs/{t:%Y%m%d%H}.grib2', make)


def normal(work, name, chunk):  # ERA5 평년값의 한 조각
    return keep(f'{work}/era/{name}_{chunk}', lambda: fetch(f'{ERA5}{name}/{chunk}'))


def grid(f, lat, lon):  # 북위 90° 부터, 경도 0° 부터인 격자를 읽는다
    step = 180 / (f.shape[0] - 1)
    return map_coordinates(f, np.meshgrid((90 - lat) / step, (lon % 360) / step, indexing='ij'), order=1, mode='grid-wrap')


def curl(u, v):  # 회전(1/s)
    ny, nx = u.shape
    lat = np.radians(90 - np.arange(ny) * 180 / (ny - 1))
    cos, d = np.cos(lat)[:, None], np.pi / (ny - 1)
    z = (np.roll(v, -1, 1) - np.roll(v, 1, 1)) * nx / (4 * np.pi)
    z[1:-1] -= ((u * cos)[:-2] - (u * cos)[2:]) / (2 * d)
    z /= A * np.maximum(cos, 1e-6)
    z[0], z[-1] = z[1].mean(), z[-2].mean()
    return z


def wind(path):  # 850~200hPa 평균 바람의 회전
    import eccodes
    s = {'u': 0, 'v': 0}
    with open(path, 'rb') as f:
        while (g := eccodes.codes_grib_new_from_file(f)) is not None:
            name = eccodes.codes_get(g, 'shortName')
            if name in s: s[name] = s[name] + eccodes.codes_get_values(g).reshape(361, 720) * LEVELS[eccodes.codes_get(g, 'level')] / sum(LEVELS.values())
            eccodes.codes_release(g)
    return curl(s['u'], s['v']) / UNIT


def ocean(lat, lon, step):  # 칸마다 바다의 몫
    Image.MAX_IMAGE_PIXELS = None
    spec = np.asarray(Image.open(ROOT + '/public/textures/earth_spec.jpg').convert('L')) > 100
    h, w = spec.shape
    c = np.pad(spec.astype('f8'), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    y0, y1 = (np.round((90 - lat - s * step / 2) / 180 * h).astype(int) for s in (1, -1))
    x0, x1 = (np.round((lon + 180 + s * step / 2) / 360 * w).astype(int) for s in (-1, 1))
    return (c[y1][:, x1] - c[y0][:, x1] - c[y1][:, x0] + c[y0][:, x0]) / np.outer(y1 - y0, x1 - x0)


def far(la, lo, a, o):  # km
    la, lo, a, o = (np.radians(x) for x in (la, lo, a, o))
    return 2 * A / 1e3 * np.arcsin(np.sqrt(np.clip(np.sin((la - a) / 2) ** 2 + np.cos(la) * np.cos(a) * np.sin((lo - o) / 2) ** 2, 0, 1)))


def follow(work, lat, lon, times, reach):  # 기압이 가장 낮은 곳을 따라간다. reach: 한 걸음에 갈 수 있는 거리(km)
    import eccodes
    la, lo = np.meshgrid(90 - np.arange(361) / 2, (np.arange(720) / 2 + 180) % 360 - 180, indexing='ij')
    path = []
    for t in times:
        with open(analysis(work, t), 'rb') as f:
            while (g := eccodes.codes_grib_new_from_file(f)) is not None:
                if eccodes.codes_get(g, 'shortName') == 'prmsl': p = eccodes.codes_get_values(g).reshape(361, 720)
                eccodes.codes_release(g)
        p = np.where(far(la, lo, lat, lon) < (reach if path else 400), p, 1e9)
        i = np.unravel_index(p.argmin(), p.shape)
        lat, lon = float(la[i]), float(lo[i])
        path.append((lat, lon))
    return path


def pictures(work):
    found = {}  # 프레임마다 지울 태풍의 자리
    for _, _, lon, lat, _, _ in STORMS:
        for days in (range(34, 72, 8), range(34, -1, -8)):
            for k, at in zip(days, follow(work, lat, lon, [FIRST + datetime.timedelta(hours=3 * k) for k in days], 900)): found.setdefault(k, set()).add(at)
    read = lambda k: np.asarray(Image.open(f'{ROOT}/public/flow/earth/frame_{k:03d}.webp').convert('L').resize((2048, 1024), Image.BOX), 'f4')
    la, lo = np.meshgrid(90 - (np.arange(1024) + .5) * 180 / 1024, (np.arange(2048) + .5) * 360 / 2048 - 180, indexing='ij')
    images = {k: read(k) for k in CLOUDS}
    near = {k: np.min([far(la, lo, *s) for s in found[k]], 0) for k in CLOUDS}  # 가장 가까운 태풍까지(km)
    for n, k in enumerate(CLOUDS):
        out = images[k].copy()
        for a, o in found[k]:
            d = far(la, lo, a, o)
            other = max((j for j in CLOUDS if j != k), key=lambda j: near[j][d < 1100].min())  # 그 자리에 태풍이 없던 날
            out += np.clip((1300 - d) / 400, 0, 1) * (images[other] - out)
        Image.fromarray(np.uint8(np.round(out))).save(f'{OUT}earth_clouds_{n}.webp', quality=75, method=6)
    k, lon, lat = STAMP
    g = (np.arange(STAMP_PX) + .5) / STAMP_PX * 2 - 1
    full = np.asarray(Image.open(f'{ROOT}/public/flow/earth/frame_{k:03d}.webp').convert('L'), 'f4')
    for _ in range(2):  # 한 번 오려 눈을 찾고, 눈을 한가운데에 두고 다시 오린다
        y = lat - g[:, None] * STAMP_KM / 111.2
        x = lon + g[None] * STAMP_KM / 111.2 / np.cos(np.radians(y))
        cut = map_coordinates(full, [np.broadcast_to((90 - y) / 180 * 1536 - .5, x.shape), (x + 180) / 360 * 3072 - .5], order=1)
        mid = slice(STAMP_PX // 2 - 50, STAMP_PX // 2 + 50)
        i, j = np.unravel_index(gaussian_filter(cut, 3)[mid, mid].argmin(), (100, 100))
        lat, lon = float(y[i + STAMP_PX // 2 - 50, 0]), float(x[i + STAMP_PX // 2 - 50, j + STAMP_PX // 2 - 50])
    Image.fromarray(np.uint8(cut)).save(OUT + 'earth_storm.webp', quality=80, method=6)


def main(work):
    import numcodecs
    names, parts = ['10m_u_component_of_wind', '10m_v_component_of_wind', '10m_wind_speed', 'sea_surface_temperature'], [f'0.{k}.0.0' for k in range(13)]
    winds = [(f'{c}_component_of_wind', f'0.8.{k}.0.0') for c in 'uv' for k in (1, 2, 3)]  # 8번 조각: 8월 28일부터 30일
    with ThreadPoolExecutor(8) as pool:
        meta = keep(f'{work}/era/.zmetadata', lambda: fetch(ERA5 + '.zmetadata'))
        list(pool.map(lambda a: normal(work, *a), [(n, p) for n in names for p in parts] + winds))
        list(pool.map(lambda k: analysis(work, FIRST + datetime.timedelta(hours=3 * k)), CLOUDS))
        list(pool.map(lambda h: analysis(work, START + datetime.timedelta(hours=h)), CHECKS))
    meta = json.load(open(meta))['metadata']

    def block(name, chunk):
        z = meta[name + '/.zarray']
        return np.frombuffer(numcodecs.get_codec(z['compressor']).decode(open(normal(work, name, chunk), 'rb').read()), z['dtype']).reshape(z['chunks'])
    flip = lambda a: a.T[::-1]  # (경도, 남쪽부터) → (북쪽부터, 경도)

    lat, lon = (np.arange(NY) + .5) * 180 / NY - 90, (np.arange(NX) + .5) * 360 / NX - 180
    first = grid(wind(analysis(work, START)), lat, lon)
    at = [50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 850, 925, 1000]
    u, v = (sum(LEVELS[p] / sum(LEVELS.values()) * flip(block(f'{c}_component_of_wind', f'0.8.{at.index(p) // 3}.0.0')[:, :, at.index(p) % 3].mean((0, 1))) for p in LEVELS) for c in 'uv')
    usual = grid(curl(u, v) / UNIT, lat, lon)
    warm = flip(block(names[3], '0.8.0.0').mean((0, 1))) - 273.15
    near = distance_transform_edt(np.isnan(warm), return_distances=False, return_indices=True)
    warm = grid(warm[tuple(near)], lat, lon)
    land = 1 - ocean(lat, lon, 180 / NY)

    def year(name):
        s = n = 0
        for k, p in enumerate(parts):
            a = block(name, p)[:, :366 - 30 * k]
            s, n = s + a.astype('f8').sum((0, 1)), n + a.shape[0] * a.shape[1]
        return flip(s / n)
    sl, so = SOUTH + (np.arange(SY) + .5) * STEP, (np.arange(SX) + .5) * STEP - 180
    u, v, w = (year(n) for n in names[:3])
    pull = 1.22 * np.where(w < 11, 1.2, .49 + .065 * w) * 1e-3 * w  # Large & Pond(1981)
    tx, ty = grid(pull * u, sl, so), grid(pull * v, sl, so)
    wet = ocean(sl, so, STEP) > .5
    spots = label(np.hstack([wet, wet]))[0]
    big = np.bincount(spots.ravel())[1:].argmax() + 1  # 이어진 한 바다만. 카스피해 따위는 뺀다
    wet = (spots[:, :SX] == big) | (spots[:, SX:] == big)

    pictures(work)
    head = dict(startMs=int(START.timestamp() * 1e3), air=dict(nx=NX, ny=NY), sea=dict(nx=SX, ny=SY, south=SOUTH, step=STEP),
        storms=[dict(ko=k, en=e, lon=o, lat=a, v=v, km=r) for k, e, o, a, v, r in STORMS], clouds=len(CLOUDS), stampKm=STAMP_KM)
    fields, body = [], b''
    def put(name, a, kind):  # 값 = 정수 × 배 + 처음
        nonlocal body
        top, zero = (np.abs(a).max() / 32767, 0) if kind == 'i2' else ((a.max() - a.min()) / 255 or 1, a.min())
        fields.append([name, kind, float(top), float(zero), int(a.size)])
        body += np.round((a - zero) / top).astype('<' + kind).tobytes()
    for name, a, kind in (('start', first, 'i2'), ('climate', usual, 'i2'), ('tx', tx, 'i2'), ('ty', ty, 'i2')): put(name, a, kind)
    np.concatenate([tx.ravel(), ty.ravel()]).astype('<f4').tofile(work + '/pull.bin')
    wet.astype('u1').tofile(work + '/wet.bin')
    json.dump(head['sea'], open(work + '/sea.json', 'w'))
    subprocess.run(['node', ROOT + '/tools/live_earth_spin.mjs', work], check=True)
    for name, a in zip('huv', np.fromfile(work + '/spin.bin', '<f4').reshape(3, -1)): put(name, a, 'i2')
    for name, a in (('sst', warm), ('land', land), ('wet', wet.astype('f8'))): put(name, a, 'u1')
    sys.path.insert(0, ROOT + '/tools')  # -I 는 이 폴더를 빼놓는다
    import live_earth_nino as pacific
    changes, births = pacific.nino(work, fetch, keep)
    for name, a in changes.items(): put(name, a, 'i2')
    put('births', births, 'u1')
    head['nino'] = dict(nx=pacific.NX, ny=pacific.NY, index=pacific.INDEX, top=round(float(np.quantile(births[2][births[2] > 0], .99)), 2))  # top: 그릴 때 가장 짙게 할 값
    head['fields'] = fields
    json.dump(head, open(OUT + 'earth.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    open(OUT + 'earth.bin', 'wb').write(body)
    np.stack([grid(wind(analysis(work, START + datetime.timedelta(hours=h))), lat, lon) for h in CHECKS if h % 24 == 0]).astype('<f4').tofile(work + '/later.bin')  # tools/live_earth_check.mjs 가 견준다
    json.dump([follow(work, s[3], s[2], [START + datetime.timedelta(hours=h) for h in CHECKS], 500) for s in STORMS], open(work + '/paths.json', 'w'))
    print(f'{len(body) / 1e6:.1f} MB', {os.path.basename(f): os.path.getsize(f) for f in sorted(glob.glob(OUT + 'earth*'))})


if __name__ == '__main__': main(sys.argv[1])
