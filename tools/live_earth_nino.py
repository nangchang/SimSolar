"""엘니뇨와 라니냐 때 태풍의 환경이 어떻게 달라지는가. tools/live_earth.py 가 부른다. 방법과 검증은 reference/README.md 26번.

ERA5 1980~2021년의 8~10월 평균을 해마다 만들고, 동태평양 수온(150~90°W, 5°S~5°N, 추세를 뺀 값) 1°C마다의 변화를 회귀로 구한다.
약 6GB를 흘려 받고 해마다의 평균만 <임시 폴더>/nino/ 에 남긴다(여기서 1분 안쪽).
"""
import datetime, json, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.ndimage import distance_transform_edt, map_coordinates

BASE = 'https://storage.googleapis.com/weatherbench2/datasets/era5/'
WINDS, WATER = BASE + '1959-2022-6h-64x32_equiangular_conservative.zarr/', BASE + '1959-2022-6h-240x121_equiangular_with_poles_conservative.zarr/'
NAMES = dict(u='u_component_of_wind', v='v_component_of_wind', q='specific_humidity', t='temperature', sst='sea_surface_temperature')
YEARS = np.arange(1980, 2022)
P = [50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 850, 925, 1000]
NX, NY, INDEX = 120, 60, [-2, -1, 0, 1, 2]  # 담는 격자(3°)와, 지도를 담는 지수(°C)
A, SPIN = 6371e3, 2 * 7.2921e-5


def seasons(work, fetch, keep):
    import numcodecs
    meta = {k: json.load(open(keep(f'{work}/nino/{k}.json', lambda: fetch(url + '.zmetadata'))))['metadata'] for k, url in (('winds', WINDS), ('water', WATER))}
    day = lambda y, m: (datetime.date(y, m, 1) - datetime.date(1959, 1, 1)).days * 4

    def block(url, z, name, chunk): return np.frombuffer(numcodecs.get_codec(z['compressor']).decode(fetch(f'{url}{name}/{chunk}')), z['dtype']).reshape(z['chunks'])

    def one(job):
        year, key = job
        path, name, a, b = f'{work}/nino/{key}_{year}.npy', NAMES[key], day(year, 8), day(year, 11)
        if os.path.exists(path): return
        if key == 'sst': mean = np.mean([block(WATER, meta['water'][name + '/.zarray'], name, f'{t // 8}.0.0').mean(0) for t in range(a, b, 40)], 0)  # 열흘마다
        else:
            s = n = 0
            for c in range(a // 100, (b - 1) // 100 + 1):
                i, j = max(a, 100 * c) - 100 * c, min(b, 100 * c + 100) - 100 * c
                if j - i >= 50: s, n = s + block(WINDS, meta['winds'][name + '/.zarray'], name, f'{c}.0.0.0')[i:j].sum(0, 'f8'), n + j - i
            mean = s / n
        np.save(path, mean.astype('f4'))
    with ThreadPoolExecutor(8) as pool: list(pool.map(one, [(y, k) for y in YEARS for k in NAMES]))
    return {k: np.stack([np.load(f'{work}/nino/{k}_{y}.npy') for y in YEARS]).astype('f8') for k in NAMES}


def limit(sst): return 28.2 + 55.8 * np.exp(.1813 * (sst - 30))  # src/live/earth/air.js 의 limitOf


def nino(work, fetch, keep):
    f, t, at = seasons(work, fetch, keep), (YEARS - YEARS.mean()) / 10, P.index
    la, lo = np.linspace(-90, 90, 121), np.arange(240) * 1.5
    sst = f['sst'] - 273.15
    index = np.nanmean(sst[:, (lo >= 210) & (lo <= 270)][:, :, np.abs(la) <= 5], (1, 2))
    index -= np.polyval(np.polyfit(t, index, 1), t)

    def each(x):  # 평년값과 지수 1°C마다의 변화
        k = np.linalg.lstsq(np.stack([np.ones(len(t)), t, index], 1), x.reshape(len(t), -1), rcond=None)[0]
        return k[0].reshape(x.shape[1:]), k[2].reshape(x.shape[1:])
    fine = lambda a: map_coordinates(a, np.meshgrid(lo / 5.625, (la + 87.1875) / 5.625, indexing='ij'), order=1, mode='grid-wrap')
    u, v, temp, q = f['u'], f['v'], f['t'][:, at(600)], f['q'][:, at(600)]
    damp = 100 * q * 6e4 / (.622 + .378 * q) / (611.2 * np.exp(17.67 * (temp - 273.15) / (temp - 29.65)))  # 600hPa 상대습도(%)
    weight = {850: 100, 700: 175, 500: 150, 400: 100, 300: 100, 200: 100}
    deep = lambda w: sum(k / 725 * w[:, at(p)] for p, k in weight.items())
    F = {k: [fine(a) for a in each(x)] for k, x in dict(su=u[:, at(200)] - u[:, at(850)], sv=v[:, at(200)] - v[:, at(850)], rh=damp, u8=u[:, at(850)], v8=v[:, at(850)], ud=deep(u), vd=deep(v)).items()}
    sea, cos, d = ~np.isnan(sst).any(0), np.cos(np.radians(la)), np.radians(1.5)
    s0, s1 = each(np.nan_to_num(sst))
    hot = sea * cos * (np.abs(la) <= 20)
    rise = s1 - (s1 * hot).sum() / hot.sum()  # 열대 평균보다 더 더워진 몫. 이것이 태풍의 한계를 바꾼다
    near = distance_transform_edt(~sea, return_distances=False, return_indices=True)
    curl = lambda a, b: ((np.roll(b, -1, 0) - np.roll(b, 1, 0)) / (2 * d) - np.gradient(a * cos, d, axis=1)) / (A * np.maximum(cos, .02))

    def births(x):  # 태풍이 생기기 쉬운 정도: Emanuel & Nolan(2004)의 지수
        g = lambda k: F[k][0] + x * F[k][1]
        spin = 1e5 * np.abs(curl(g('u8'), g('v8')) + SPIN * np.sin(np.radians(la)))
        top = np.maximum(0, limit(s0) + 7.5 * x * rise) * np.clip((s0 + x * s1 - 24) / 2.5, 0, 1)
        return np.where(sea & (np.abs(la) >= 4) & (np.abs(la) < 36), spin ** 1.5 * (np.clip(g('rh'), 0, 100) / 50) ** 3 * (top / 70) ** 3 * (1 + .1 * np.hypot(g('su'), g('sv'))) ** -2, 0)

    y, x = (np.arange(NY) + .5) * 180 / NY - 90, (np.arange(NX) + .5) * 360 / NX - 180
    def coarse(a):  # (경도, 위도) 1.5° → 행은 남쪽부터, 열은 -180°부터인 3°
        s = 0
        for i in (-.75, .75):
            for j in (-.75, .75): s = s + map_coordinates(a, np.meshgrid(((x + i) % 360) / 1.5, (y + j + 90) / 1.5, indexing='ij'), order=1, mode='grid-wrap') / 4
        return s.T
    return dict(shearU=coarse(F['su'][0]), shearV=coarse(F['sv'][0]), ninoShearU=coarse(F['su'][1]), ninoShearV=coarse(F['sv'][1]), ninoSst=coarse(rise[tuple(near)]), ninoCurl=coarse(1e5 * curl(F['ud'][1], F['vd'][1]))), np.stack([coarse(births(k)) for k in INDEX])
