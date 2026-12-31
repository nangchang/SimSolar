"""지구의 구름: NOAA GMGSI 의 적외선 합성과 GFS 의 구름 분석 → public/flow/earth/frame_NNN.webp, velocity.bin, meta.json

사용: uv run -q --no-project --with numpy --with scipy --with h5py --with pillow --with opencv-python-headless --with eccodes python -I tools/prepare_clouds.py <임시 폴더> [--check]
처음에 약 0.9GB 를 받는다. 이미 받은 시각은 건너뛴다. 자료, 방법, 검증은 reference/README.md 25번, 파일 형식은 DESIGN.md "흐름 자료 규약".
"""
import datetime, json, os, re, sys, time, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'public', 'flow', 'earth')) + '/'
START, FRAMES, HOURS = datetime.datetime(2025, 9, 17, tzinfo=datetime.timezone.utc), 80, 3  # 열흘. 태풍 라가사와 허리케인 가브리엘이 함께 있던 때
SEAM = 8  # 끝의 이만큼은 시작하기 전날의 구름으로 바꿔 가며 처음에 잇는다
NX, NY = 3072, 1536
VX, VY = 192, 96  # 움직임의 격자
SATELLITE = 'https://noaa-gmgsi-pds.s3.amazonaws.com/'
ANALYSIS = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{0:%Y%m%d}/{0:%H}/atmos/gfs.t{0:%H}z.pgrb2.0p25.f{1:03d}'
FIELDS = r':(TMP:surface|[LMH]CDC:(low|middle|high) cloud layer):(anl|\d+ hour fcst):'
LAT, LON = 90 - (np.arange(NY) + .5) * 180 / NY, (np.arange(NX) + .5) * 360 / NX - 180  # 행은 북쪽부터(그림 파일의 차례)


# ---- 받기 ----
def fetch(url, start=None, end=None):
    for wait in (1, 2, 4, 8, 0):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={} if start is None else {'Range': f'bytes={start}-{end}'}), timeout=60).read()
        except OSError:
            if not wait:
                raise
        time.sleep(wait)


def download(work, t):
    path = f'{work}/{t:%Y%m%d%H}'
    if not os.path.exists(path + '.nc'):
        key = re.search('<Key>([^<]*)', fetch(f'{SATELLITE}?list-type=2&prefix=GMGSI_LW/{t:%Y/%m/%d/%H}/').decode())[1]
        with open(path + '.part', 'wb') as f:
            f.write(fetch(SATELLITE + key))
        os.rename(path + '.part', path + '.nc')
    if not os.path.exists(path + '.grib2'):
        lead = t.hour % 6  # 분석은 여섯 시간마다 있다. 그 사이는 바로 앞 분석에서 몇 시간 내다본 것
        url = ANALYSIS.format(t - datetime.timedelta(hours=lead), lead)
        lines = [x for x in fetch(url + '.idx').decode().split('\n') if x]
        at = [int(x.split(':')[1]) for x in lines]
        parts = [fetch(url, at[i], at[i + 1] - 1) for i, x in enumerate(lines) if re.search(FIELDS, x + ':')]
        assert len(parts) == 4, (url, len(parts))
        with open(path + '.part', 'wb') as f:
            f.write(b''.join(parts))
        os.rename(path + '.part', path + '.grib2')


# ---- 구름의 짙기 ----
def grid(field, y, x):
    from scipy.ndimage import map_coordinates
    return map_coordinates(field, np.meshgrid(y, x, indexing='ij'), order=1, mode='grid-wrap')


def look(args):
    """그 시각에 위성이 본 온도가 지표보다 얼마나 차가운가(K), 위성을 믿는 몫, 기상 분석의 구름, 지표 온도를 임시 폴더에 적는다"""
    work, t = args
    import eccodes, h5py
    from scipy.ndimage import gaussian_filter, minimum_filter
    path = f'{work}/{t:%Y%m%d%H}'
    model = {}
    with open(path + '.grib2', 'rb') as f:
        while (g := eccodes.codes_grib_new_from_file(f)) is not None:
            model[eccodes.codes_get(g, 'shortName')] = grid(np.roll(eccodes.codes_get_values(g).reshape(721, 1440), 720, 1), (90 - LAT) * 4, (LON + 180) * 4).astype(np.float32)
            eccodes.codes_release(g)
    with h5py.File(path + '.nc') as f:
        count, bad, lat, lon = f['data'][0], f['dqf'][0], f['lat'][:, 0], f['lon'][0]
    first = int(np.argmin(lon))
    count, bad, lon = np.roll(count, -first, 1), np.roll(bad, -first, 1), np.roll(lon, -first)
    kelvin = np.where(count > 176, 418 - count, 330 - count / 2)  # 적외선 영상의 표준 눈금
    seen = (count > 0) & (count < 250) & ((bad == 0) | (bad == -128))
    y, x = np.interp(-LAT, -lat, np.arange(len(lat))), np.interp(LON, lon, np.arange(len(lon)))
    top = grid(gaussian_filter(kelvin.astype(np.float32), .6, mode=('nearest', 'wrap')), y, x)
    # 위성이 비스듬히 보거나 자료가 빠진 곳은 기상 분석의 하층·중층·상층 구름으로 메운다
    low, middle, high = (gaussian_filter(model[k] / 100, 2.5, mode=('nearest', 'wrap')) for k in ('lcc', 'mcc', 'hcc'))
    guess = 1 - (1 - .35 * low) * (1 - .4 * middle) * (1 - .5 * high)
    # 빠진 구역의 가장자리에서 안쪽으로 물러나며 섞는다
    h, w = (n // 5 for n in seen.shape)
    trust = seen.reshape(h, 5, w, 5).min((1, 3)).astype(np.float32)
    trust = grid(gaussian_filter(minimum_filter(trust, 13, mode=('nearest', 'wrap')), 3, mode=('nearest', 'wrap')), np.clip((y - 2) / 5, 0, h - 1), (x - 2) / 5)
    trust = trust * np.clip((68 - np.abs(LAT)) / 8, 0, 1)[:, None]
    np.save(path + '.npy', np.stack([model['t'] - top, trust, guess, model['t']]).astype(np.float16))


def excess(args):
    """하루 가운데 이 시각에 맑은 땅이 모형의 지표보다 차갑게 보이는 만큼(K). 한낮의 사막은 20K 가까이 어긋나 구름처럼 보인다.
    같은 시각의 열하루 가운데 가장 덜 차가운 날을 맑은 날로 본다. 바다는 늘 흐린 곳이 있고 지표 온도가 정확하므로 그대로 둔다."""
    work, hour = args
    least = np.full((NY, NX), 99, np.float32)
    for k in range(-SEAM, FRAMES):
        t = START + datetime.timedelta(hours=HOURS * k)
        if t.hour == hour:
            colder, trust, _, _ = np.load(f'{work}/{t:%Y%m%d%H}.npy', mmap_mode='r')
            least = np.where(trust > .95, np.minimum(least, colder), least)
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(np.clip(np.where(least > 90, 0, least) - CLEAR, 0, 20), 2, mode=('nearest', 'wrap'))


CLEAR = 5  # 맑은 곳에서도 수증기 때문에 4~5K 차갑게 보인다


def cloud(work, t, bias, land):
    """구름의 짙기 0~1"""
    colder, trust, guess, _ = np.load(f'{work}/{t:%Y%m%d%H}.npy').astype(np.float32)
    x = t.hour / HOURS
    k, f = int(x), x % 1
    hot = land * ((1 - f) * bias[k] + f * bias[(k + 1) % len(bias)])
    return trust * (1 - np.exp(-np.maximum(0, colder - CLEAR - hot) / 22)) + (1 - trust) * guess


# ---- 두 그림 사이의 움직임 ----
def motion(a, b):
    """a 의 구름이 b 까지 옮겨 간 만큼 (VY, VX, 2): 동쪽, 북쪽(지도의 가로세로를 1로 잰 것)"""
    import cv2
    w, h, pad = 1024, 512, 96
    small = [cv2.resize(x, (w, h), interpolation=cv2.INTER_AREA) for x in (a, b)]
    small = [np.uint8(255 * np.pad(x, ((0, 0), (pad, pad)), 'wrap')) for x in small]
    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow.setFinestScale(1)
    f = flow.calc(small[0], small[1], None)
    f = cv2.GaussianBlur(f, (0, 0), 3)[:, pad:-pad]
    f = cv2.resize(f, (VX, VY), interpolation=cv2.INTER_AREA)
    lat = np.abs(90 - (np.arange(VY) + .5) * 180 / VY)
    f *= np.clip((82 - lat) / 10, 0, 1)[:, None, None]  # 극에서는 지도가 늘어나 움직임을 믿을 수 없다
    return np.stack([f[..., 0] / w, -f[..., 1] / h], -1)


def between(a, b, v, f):
    """src/clouds.js 의 셰이더와 같은 식: 두 그림을 움직임만큼 밀어 섞는다"""
    import cv2
    v = cv2.resize(np.pad(v, ((0, 0), (1, 1), (0, 0)), 'wrap').astype(np.float32), None, fx=NX / VX, fy=NX / VX, interpolation=cv2.INTER_LINEAR)[:, NX // VX:-(NX // VX)]
    y, x = np.meshgrid(np.arange(NY, dtype=np.float32), np.arange(NX, dtype=np.float32), indexing='ij')
    pull = lambda p, k: cv2.remap(np.pad(p, ((0, 0), (256, 256)), 'wrap'), x + 256 + k * v[..., 0] * NX, y - k * v[..., 1] * NY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return (1 - f) * pull(a, -f) + f * pull(b, 1 - f)


def main():
    from PIL import Image
    work = sys.argv[1]
    os.makedirs(work, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    at = lambda k: START + datetime.timedelta(hours=HOURS * k)
    times = [at(k) for k in range(-SEAM, FRAMES)]
    tests = [at(k) + datetime.timedelta(hours=h) for k in range(4, FRAMES - SEAM, 12) for h in (1, 2)] if '--check' in sys.argv else []
    with ThreadPoolExecutor(12) as pool:
        list(pool.map(lambda t: download(work, t), times + tests))
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(look, [(work, t) for t in times + tests]))
        bias = list(pool.map(excess, [(work, h) for h in range(0, 24, HOURS)]))
        ground = [np.load(f'{work}/{t:%Y%m%d%H}.npy', mmap_mode='r')[3] for t in times[:16]]
        land = np.clip((np.max(ground, 0) - np.min(ground, 0) - 2) / 3, 0, 1).astype(np.float32)  # 이틀 동안 지표 온도가 바뀌면 땅이다. 바다는 거의 그대로다
        with ThreadPoolExecutor(4) as threads:
            real = dict(zip(times + tests, threads.map(lambda t: cloud(work, t, bias, land), times + tests)))
        frames = []
        for k in range(FRAMES):
            w = max(0, (k - (FRAMES - SEAM) + 1) / (SEAM + 1))
            frames.append(real[at(k)] if not w else (1 - w) * real[at(k)] + w * real[at(k - FRAMES)])
        moves = np.stack(list(pool.map(motion, frames, frames[1:] + frames[:1])))
    if tests:
        area = np.cos(np.radians(LAT))[:, None] * (np.abs(LAT) < 60)[:, None]
        rms = lambda e: float(np.sqrt((area * e ** 2).sum() / area.sum() / NX))
        got = {'움직여 섞은 것': [], '그냥 섞은 것': [], '가까운 그림 그대로': []}
        for t in tests:
            x = (t - START).total_seconds() / 3600 / HOURS
            k, f = int(x), x % 1
            for name, guess in zip(got, (between(frames[k], frames[k + 1], moves[k], f), (1 - f) * frames[k] + f * frames[k + 1], frames[round(x)])):
                got[name].append(rms(guess - real[t]))
        print('사이의 시각을 맞힌 RMS', {k: round(float(np.mean(v)), 4) for k, v in got.items()}, '구름의 변동', round(rms(real[tests[0]] - (area * real[tests[0]]).sum() / area.sum() / NX), 4))
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda k: Image.fromarray(np.uint8(np.round(255 * frames[k]))).save(f'{OUT}frame_{k:03d}.webp', quality=50, method=4), range(FRAMES)))
    full = [float(np.ceil(1000 * np.abs(moves[..., k]).max()) / 1000) for k in (0, 1)]
    q = np.sign(moves) * np.round(127 * np.sqrt(np.abs(moves) / full))
    q.astype(np.int8)[:, ::-1].tofile(OUT + 'velocity.bin')
    meta = dict(width=NX, height=NY, frames=FRAMES, frameHours=HOURS, epochMs=int(START.timestamp() * 1000), lon0Deg=0, driftDegPerDay=0,
                velocity=dict(file='velocity.bin', width=VX, height=VY, full=full), credit='NOAA GMGSI(적외선 합성), NOAA GFS')
    json.dump(meta, open(OUT + 'meta.json', 'w'), ensure_ascii=False)
    size = [os.path.getsize(f'{OUT}frame_{k:03d}.webp') for k in range(FRAMES)]
    print(meta, '그림', round(sum(size) / 1e6, 1), 'MB, 가장 큰 것', max(size), '짙기의 평균', round(float(np.average(np.mean(frames, (0, 2)), weights=np.cos(np.radians(LAT)))), 3))


if __name__ == '__main__':
    main()
