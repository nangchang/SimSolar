# 실행: uv run -q --no-project --with numpy --with pillow --with scipy python tools/prepare_textures.py [이름 ...]
# assets/ 의 원본 지도를 DESIGN.md "텍스처 규약"에 맞춰 public/textures/ 에 쓴다. 이름을 주면 그것만 다시 만든다.
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_opening, binary_propagation, distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter, minimum_filter, spline_filter

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
SRC, HEIGHT, OUT = ROOT / 'assets/textures', ROOT / 'assets/height', ROOT / 'public/textures'

# 원본마다 다른 방향은 전부 이 표에 있다. 이름: (파일, 가운데 동경, 추가 처리)
#   centric: 세로축이 행성중심위도
#   fill: 극지방 빈 곳(검정) 메움. 뒤의 숫자는 빈 곳을 칠해 둔 또 다른 값(유로파 북극은 161로 평평하다)
#   solid: 넓게 이어진 빈 곳만 메움(세레스는 크레이터 그림자에도 값이 0인 곳이 있다)
#   linear: 색이 아니라 값(물 마스크, 구름 알파)
# 토성: 북극 육각형 경계가 원본에서 78.15°(파수 6)로, 행성표면위도 값(78.1°)과 같아 그대로 쓴다.
# 목성: 대적점 붉은 중심이 원본 −20.8°, 허블(행성표면위도) −23.7°다. 행성중심위도라면 −21.0°이므로 바꿔서 쓴다.
#   40° 위쪽은 그려 넣은 무늬이고 흰 소용돌이 줄(원본 −41.5°, 허블 −40.5°)이 이미 행성표면위도에 가까워 33~43°에서 변환을 거둔다.
# shortcut: 화성·지구 색 지도와 화성 고도(행성중심위도)는 바꾸지 않는다. 화성은 최대 0.34°(4096 폭에서 4화소), 표면 좌표를 정밀하게 쓸 때 바꾼다.
MAPS = {
    'mercury': ('8k_mercury.jpg', 0, ''),
    'venus': ('4k_venus_atmosphere.jpg', 0, ''),
    'earth': ('8k_earth_daymap.jpg', 0, ''),
    'earth_night': ('8k_earth_nightmap.jpg', 0, ''),
    'earth_clouds': ('8k_earth_clouds.jpg', 0, 'linear'),
    'earth_spec': ('8k_earth_specular_map.tif', 0, 'linear'),
    'moon': ('8k_moon.jpg', 0, ''),
    'mars': ('8k_mars.jpg', 0, ''),
    'jupiter': ('8k_jupiter.jpg', 0, 'centric'),
    'saturn': ('8k_saturn.jpg', 0, ''),
    'uranus': ('2k_uranus.jpg', 0, ''),
    'neptune': ('2k_neptune.jpg', 0, ''),
    'io': ('moons/8k_io.jpg', 0, ''),
    'europa': ('moons/8k_europa.jpg', 180, 'fill 161'),
    'ganymede': ('moons/8k_ganymede.jpg', 180, 'fill'),
    'callisto': ('moons/8k_callisto.jpg', 180, 'fill'),
    'ceres': ('dwarfs/8k_ceres.jpg', 180, 'centric solid fill'),
    'haumea': ('dwarfs/4k_haumea_fictional.jpg', 0, ''),
    'makemake': ('dwarfs/4k_makemake_fictional.jpg', 0, ''),
    'eris': ('dwarfs/4k_eris_fictional.jpg', 0, ''),
}
# centric 에 쓰는 극/적도 비. src/bodies.js 의 반지름과 같아야 한다.
RATIO = {'jupiter': 66854 / 71492, 'ceres': 445.94 / 482.1}
# 평균 밝기를 바꾸는 배수 g: 선형 값 v → g·v / (1 + (g − 1)·v). 어두운 곳은 g배, 흰 곳은 그대로다.
# 칼리스토: 원본의 평균 밝기(선형 0.05)가 달(0.32)의 1/6 이라 햇빛 쪽도 거의 검게 보인다. 가장 어두운 위성으로 남을 만큼만 밝힌다(눈으로 맞춘 값).
# 왜소행성: 평균이 반사율 순서(에리스 0.96 > 마케마케 0.81 > 하우메아 0.51 > 세레스 0.09)를 따르게 한다. 세레스는 칼리스토 바로 아래.
GAIN = {'callisto': 3, 'ceres': 0.39, 'haumea': 3, 'makemake': 4, 'eris': 5}
# 뉴허라이즌스 지도. 이름: (가운데 동경, 맞출 평균 반사율). 흑백 지도에 저해상도 색 지도의 색조를 입힌다.
# 평균은 Buratti 외(2017)의 수직 반사율(명왕성 크툴루 0.1~0.2, 스푸트니크 평원 0.8~1.0, 카론 대부분 0.4~0.6)에 맞춘 값이다.
NEW_HORIZONS = {'pluto': (180, 0.5), 'charon': (0, 0.44)}
# 이름: (파일, 가운데 동경, 값→m, 기준 반지름 m, 과장 배율). 실제 경사는 화면에서 거의 평평해 보여 과장한다.
# 지구 원본은 이미 약 1.6~2.2배(히말라야·안데스 앞면을 적분해 실제 높이와 비교) 과장되어 있어 그대로 쓴다.
HEIGHTS = {
    'moon_normal': ('moon_ldem_16_uint.tif', 0, 0.5, 1737.4e3, 1.5),
    'mars_normal': ('mars_megt90n000eb.img', 180, 1, 3396.0e3, 3),
    'mercury_normal': ('mercury_dem_8k_int16.tif', 180, 0.5, 2439.4e3, 2.5),
}

x = np.arange(256) / 255
TO_LINEAR = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055) * 255


def u8(a):
    return np.clip(np.rint(a), 0, 255).astype(np.uint8)


def box(a, k):
    H, W, C = a.shape
    return a.reshape(H // k, k, W // k, k, C).mean((1, 3))


def shrink(a, k, linear=False):
    if k == 1:
        return a
    return u8(box(a.astype(np.float32), k)) if linear else u8(to_srgb(box(TO_LINEAR[a], k)))


def write(name, base, hi=None, **jpeg):
    for suffix, a in (('', base), ('_hi', hi)):
        path = OUT / f'{name}{suffix}.jpg'
        if a is None:
            path.unlink(missing_ok=True)
        else:
            Image.fromarray(a.squeeze()).save(path, **({'quality': 90, 'optimize': True} | jpeg))


def sample(a, y, x, order=3):
    a = np.pad(a, ((0, 0), (8, 8), (0, 0)), 'wrap').astype(np.float32)
    return np.stack([map_coordinates(a[..., c], [y, x + 8], order=order, mode='nearest') for c in range(a.shape[2])], -1)


def fractal(v, rng):
    # 3차원 격자 잡음을 단위 구 위에서 읽어 극에서도 줄무늬가 생기지 않는다.
    cube = spline_filter(rng.standard_normal((64, 64, 64)), mode='grid-wrap')
    return sum(map_coordinates(cube, [c * 2.0 ** o + 13 * o for c in v], mode='grid-wrap', prefilter=False) for o in range(3, 10))


def fill_caps(a, flat, solid):
    # 빈 극지방: 극 방위 투영에서 주변 평균으로 이어 붙이고 약한 잡음을 얹는다(관측이 아니라 만들어 낸 부분).
    H, W, C = a.shape
    out, rng, n = a.astype(np.float32), np.random.default_rng(1), int(70 * H / 180)
    yy, xx = np.mgrid[:n, :n] - (n - 1) / 2
    r, lon = np.hypot(xx, yy), np.arctan2(yy, xx)
    colat = r * np.pi / H
    for south in (False, True):
        cap = out[::-1] if south else out
        p = sample(cap, r - 0.5, (lon / (2 * np.pi) + 0.5) * W - 0.5, order=1)
        gap = p.max(-1) < 8
        if flat:
            q = p[..., 0]
            gap |= binary_opening((abs(q - flat) < 1.5) & (maximum_filter(q, 9) - minimum_filter(q, 9) < 2.5), iterations=7)
        if solid:
            gap = binary_propagation(binary_opening(gap, iterations=15), mask=gap)
        gap = distance_transform_edt(~gap) < 12  # 경계의 JPEG 번짐까지 버린다
        if gap.sum() < 1000:
            continue
        m = (~gap).astype(np.float32)
        low = np.zeros_like(p)
        for s in (250, 100, 40, 15):
            g = gaussian_filter(m, s)
            near = gaussian_filter(p * m[..., None], (s, s, 0)) / np.maximum(g, 1e-6)[..., None]
            low += (near - low) * (np.clip(2 * g, 0, 1)[..., None] if s < 250 else 1)
        noise = fractal([np.sin(colat) * np.cos(lon), np.sin(colat) * np.sin(lon), np.cos(colat)], rng)
        fill = low + (noise / noise.std() * 0.5 * (p - low)[~gap].std(0).mean())[..., None]
        w = np.clip(distance_transform_edt(~gap) / 40, 0, 1)
        w = (w * w * (3 - 2 * w))[..., None]
        rows = n // 2 - 2
        rr, ll = np.mgrid[:rows, :W] + 0.5
        ll = (ll / W - 0.5) * 2 * np.pi
        at = [(n - 1) / 2 + rr * np.sin(ll), (n - 1) / 2 + rr * np.cos(ll)]
        w, fill = (np.stack([map_coordinates(q[..., c], at, order=1) for c in range(q.shape[2])], -1) for q in (w, fill))
        cap[:rows] = cap[:rows] * w + fill * (1 - w)  # cap 은 out 의 뷰
    return u8(out)


def color_map(name):
    file, center, how = MAPS[name]
    a = np.array(Image.open(SRC / file))
    a = a[..., None] if a.ndim == 2 else a[..., :1] if how == 'linear' else a
    H, W, _ = a.shape
    a = np.roll(a, W * center // 360, 1)
    if 'centric' in how:
        g = np.pi / 2 - (np.arange(H) + 0.5) / H * np.pi
        w = np.clip((43 - np.degrees(abs(g))) / 10, 0, 1) if name == 'jupiter' else 1
        src = g + w * w * (3 - 2 * w) * (np.arctan(RATIO[name] ** 2 * np.tan(g)) - g)
        a = u8(sample(a, *np.broadcast_arrays(((np.pi / 2 - src) / np.pi * H - 0.5)[:, None], np.arange(W))))
    if 'fill' in how:
        a = fill_caps(a, int(how.split('fill')[1] or 0), 'solid' in how)
    if name in GAIN:
        g, v = GAIN[name], TO_LINEAR[a]
        a = u8(to_srgb(g * v / (1 + (g - 1) * v)))
    k = W // 2048
    write(name, shrink(a, k, how == 'linear'), a if k > 1 else None)


def new_horizons(name):
    # 흑백 원본의 값은 sRGB 가 아니라 반사율을 직선으로 늘인 것이라, 색 지도(반사율)와 견주어 직선으로 되돌린다.
    center, mean = NEW_HORIZONS[name]
    dn, c = (np.array(Image.open(SRC / f'dwarfs/{f}')) for f in (f'8k_{name}.jpg', f'2k_{name}_color.png'))
    dn, c = (np.roll(a, a.shape[1] * center // 360, 1) for a in (dn, c))
    (H, W), h = dn.shape, len(c)
    blur = lambda v, s: np.stack([gaussian_filter(q, s, mode='wrap') for q in np.moveaxis(np.atleast_3d(v), -1, 0)], -1)
    up = lambda v: sample(v, *np.broadcast_arrays(((np.arange(H) + 0.5) * h / H - 0.5)[:, None], (np.arange(W) + 0.5) * h / H - 0.5), order=1)
    inside = lambda m: distance_transform_edt(np.pad(m, ((0, 0), (99, 99)), 'wrap'))[:, 99:-99]
    rgb, seen, area = TO_LINEAR[c[..., :3]], c[..., 3] == 255, np.broadcast_to(coslat(h), c.shape[:2])
    colored = (seen & (c[..., :3].min(-1) > 0)).astype(np.float32)[..., None]
    light = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)[:, None]
    low, core = box(dn[..., None].astype(np.float32), H // h), inside(colored[..., 0] > 0) > 12
    slope, base = np.polyfit(blur(low, 3)[core][:, 0], blur(light, 3)[core][:, 0], 1)
    gain = mean / np.average((base + slope * low)[seen][:, 0], weights=area[seen])
    # 색 지도가 비어 있는 곳은 먼 이웃의 색조로 잇는다.
    near, far = (blur(rgb * colored, s) / np.maximum(blur(light * colored, s), 1e-12) for s in (3, 100))
    tint = far + (near - far) * np.clip(2 * blur(colored, 3), 0, 1)
    # 관측되지 않은 남쪽: 경계에서 5° 안의 평균색 하나로 두고, 관측한 쪽 4° 안에서만 서서히 섞는다.
    d = inside(seen) * 180 / h
    edge = seen & (d < 5)
    flat = np.average((gain * (base + slope * low) * tint)[edge], axis=0, weights=area[edge])
    w = np.clip((d - 0.4) / 4, 0, 1)
    w = up((w * w * (3 - 2 * w))[..., None])
    a = u8(to_srgb(flat + (gain * (base + slope * dn[..., None]) * up(tint) - flat) * w))
    write(name, shrink(a, W // 2048), a)


def coslat(H):
    return np.sin((np.arange(H) + 0.5) / H * np.pi)[:, None]


def zonal_spectrum(a):
    # 고위도 화소는 동서로 촘촘하다. 가로 파수를 cos(위도)배로 줄여 실제 해상도를 고르게 하면 극에서도 경사가 튀지 않는다.
    # 한 바퀴 돌면 제자리이므로 동서 경사의 평균(파수 0)은 항상 0이다. 도함수 쪽에서 지운다.
    H, W = a.shape
    F, k = np.fft.rfft(a.astype(np.float32), axis=1), np.arange(W // 2 + 1)
    return F / (1 + (k / (W / 2 * coslat(H))) ** 8), k


def write_normal(name, east, north):
    # 경사(높이/거리)를 줄인 뒤에 정규화한다. +R 동쪽, +G 북쪽, RGB = 0.5 + 0.5n.
    maps = []
    for w in (2048, 4096):
        s = [np.array(Image.fromarray(c.astype(np.float32)).resize((w, w // 2), Image.BOX)) for c in (east, north)]
        n = np.stack([-s[0], -s[1], np.ones_like(s[0])], -1)
        maps.append(u8(127.5 + 127.5 * n / np.linalg.norm(n, axis=-1, keepdims=True)))
    write(name, *maps, quality=92, subsampling=0)


def relief(name, h, e):
    # createBodyGeometry 의 꼭짓점 순서. 법선 지도와 같은 배율로, 반지름의 백만분율을 저장한다.
    H, W = h.shape
    if name == 'moon_normal':
        h -= 10000
    h = gaussian_filter(h, H / 384, mode=('nearest', 'wrap'))
    y, x = np.mgrid[0:H:129j, 0:W:257j]
    z = map_coordinates(h, [np.clip(y - .5, 0, H - 1), x - .5], order=1, mode='grid-wrap')
    z[[0, -1]] = z[[0, -1], :-1].mean(axis=1, keepdims=True)
    z = np.rint(z * e * 1e6)
    assert np.abs(z).max() < 32768
    z.astype('<i2').tofile(OUT / name.replace('_normal', '_relief.bin'))


def height_normal(name):
    file, center, scale, radius, exaggeration = HEIGHTS[name]
    path = HEIGHT / file
    h = np.fromfile(path, '>i2').reshape(2880, 5760) if path.suffix == '.img' else np.array(Image.open(path))
    assert h.min() > -32768, f'{file}: 자료 없음 값이 있다'
    H, W = h.shape
    h = np.roll(h, W * center // 360, 1) * scale
    e = exaggeration / radius
    relief(name, h.astype(np.float32), e)
    F, k = zonal_spectrum(h)
    east = np.fft.irfft(1j * k * F, W, axis=1) / coslat(H) * e
    north = -np.gradient(np.fft.irfft(F, W, axis=1), np.pi / H, axis=0) * e
    write_normal(name, east, north)


def earth_normal(name):
    # 원본은 (x, y, 1)×127+128 이고 G 가 아래쪽 +(히말라야·알프스·캅카스의 남쪽 비탈이 G>128)라 뒤집는다.
    # R 은 이미 동쪽 +(안데스 서쪽 비탈이 R<128)지만 cos(위도)로 나누지 않은 화소 기준 경사다.
    a = np.array(Image.open(SRC / '8k_earth_normal_map.tif')).astype(np.float32)
    H, W, _ = a.shape
    F, k = zonal_spectrum((128 - a[..., 0]) / 127)
    write_normal(name, np.fft.irfft(F * (k > 0), W, axis=1) / coslat(H), (a[..., 1] - 128) / 127)


def ring(name):
    # 가로가 반지름이라 세로는 4줄이면 된다. 줄마다 다른 것은 잡음이라 중앙값을 쓴다.
    a = np.median(np.array(Image.open(SRC / '8k_saturn_ring_alpha.png')), axis=0)
    ok = np.flatnonzero(a[:, 3] >= 4)  # 투명한 화소의 흰색이 보간할 때 번지지 않게 이웃 색으로 바꾼다
    a[:, :3] = np.stack([np.interp(np.arange(len(a)), ok, a[ok, c]) for c in range(3)], -1)
    # 원본은 옅은 곳(C 고리, 카시니 간극)이 보라색이다. 밝기만 쓰고 색은 가장 짙은 B 고리의 평균색으로 맞춘다.
    tint = a[a[:, 3] > 230, :3].mean(0)
    a[:, :3] = a[:, :3].mean(1, keepdims=True) * tint / tint.mean()
    small = a.reshape(-1, 4, 4)
    alpha = small[..., 3:].sum(1)
    rgb = np.where(alpha > 0, (small[..., :3] * small[..., 3:]).sum(1) / np.maximum(alpha, 1), small[..., :3].mean(1))
    for suffix, r in (('', np.hstack([rgb, alpha / 4])), ('_hi', a)):
        Image.fromarray(np.repeat(u8(r)[None], 4, 0)).save(OUT / f'{name}{suffix}.png', optimize=True)


EQ_TO_GAL = np.array([[-0.0548755604, -0.8734370902, -0.4838350155],
                      [0.4941094279, -0.4448296300, 0.7469822445],
                      [-0.8676661490, -0.1980763734, 0.4559837762]])
OBLIQUITY = np.radians(23.4392911)
ECL_TO_EQ = np.array([[1, 0, 0], [0, np.cos(OBLIQUITY), -np.sin(OBLIQUITY)], [0, np.sin(OBLIQUITY), np.cos(OBLIQUITY)]])


def stars(name):
    # 원본: 은하 좌표, 가운데가 은하 중심, 은하 남극이 위, 은경은 오른쪽으로 감소.
    a = np.array(Image.open(SRC / '8k_stars_milky_way.jpg')).astype(np.float32)
    H, W, _ = a.shape
    pad = [spline_filter(np.pad(a[..., c], ((0, 0), (8, 8)), 'wrap'), output=np.float32, mode='nearest') for c in range(3)]
    M = EQ_TO_GAL @ ECL_TO_EQ

    def rows(y0, n=128, ss=2):
        el = np.pi / 2 - (np.arange(y0 * ss, (y0 + n) * ss) + 0.5) / (H * ss) * np.pi
        th = ((np.arange(W * ss) + 0.5) / (W * ss) - 0.5) * 2 * np.pi
        c = np.cos(el)[:, None]
        scene = np.stack([c * np.cos(th), np.broadcast_to(np.sin(el)[:, None], (len(el), len(th))), c * np.sin(th)])
        gal = np.tensordot(M, np.stack([scene[0], -scene[2], scene[1]]), 1)
        at = [(0.5 + np.arcsin(np.clip(gal[2], -1, 1)) / np.pi) * H - 0.5,
              (0.5 - np.arctan2(gal[1], gal[0]) / (2 * np.pi)) * W - 0.5 + 8]
        s = np.stack([map_coordinates(p, at, mode='nearest', prefilter=False, output=np.float32) for p in pad], -1)
        return box(TO_LINEAR[u8(s)], ss)

    with ThreadPoolExecutor(4) as pool:
        lin = np.concatenate(list(pool.map(rows, range(0, H, 128))))
    write(name, u8(to_srgb(box(lin, 2))), u8(to_srgb(lin)), quality=92, subsampling=0)


JOBS = ({n: color_map for n in MAPS} | {n: new_horizons for n in NEW_HORIZONS} | {n: height_normal for n in HEIGHTS}
        | {'earth_normal': earth_normal, 'ring': ring, 'stars': stars})


def scene_uv(ra, dec):
    r, d = np.radians([ra, dec])
    e = ECL_TO_EQ.T @ [np.cos(d) * np.cos(r), np.cos(d) * np.sin(r), np.sin(d)]
    return 0.5 + np.arctan2(-e[1], e[0]) / (2 * np.pi), 0.5 - np.arcsin(e[2]) / np.pi


def check():
    # 쓴 파일을 다시 열어 크기와 방향을 확인하고 manifest.json 을 쓴다.
    manifest = {}
    for name in JOBS:
        size = {}
        for suffix in ('', '_hi'):
            path = OUT / f'{name}{suffix}.{"png" if name == "ring" else "jpg"}'
            if path.exists() or not suffix:
                with Image.open(path) as im:
                    im.load()
                    size[suffix] = list(im.size)
        manifest[name] = {'size': size[''], 'hi': size.get('_hi')}
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=1) + '\n')

    def region(name, lat0, lat1, lon0, lon1):
        a = np.array(Image.open(OUT / f'{name}.jpg')).astype(float)
        H, W = a.shape[:2]
        return a[int((90 - lat1) / 180 * H):int((90 - lat0) / 180 * H), int((lon0 + 180) / 360 * W):int((lon1 + 180) / 360 * W)].mean((0, 1))

    assert region('earth_spec', -5, 5, -150, -120) > 250 and region('earth_spec', 20, 26, 5, 20) < 5
    assert region('earth_normal', 27, 28.3, 84, 88)[1] < 126 < 130 < region('earth_normal', 36.1, 36.6, 50.5, 53)[1]
    assert region('earth_normal', -24, -18, -70.3, -69)[0] < 126
    for name, lat, lon, rad in (('moon_normal', -43.3, -11.4, 1.5), ('mars_normal', -42.4, 70.5, 17)):  # 티코, 헬라스: 서쪽 벽은 동쪽을 본다
        c = rad / np.cos(np.radians(lat))
        assert region(name, lat - rad / 3, lat + rad / 3, lon - c, lon)[0] > region(name, lat - rad / 3, lat + rad / 3, lon, lon + c)[0], name
        assert region(name, lat, lat + rad, lon - c / 3, lon + c / 3)[1] < region(name, lat - rad, lat, lon - c / 3, lon + c / 3)[1], name
    # 세레스 오카토르(행성중심 20.0°, 표면 23.1°), 명왕성 스푸트니크 평원과 크툴루, 카론의 붉은 북극
    assert region('ceres', 22.5, 23.7, -121.2, -119.7) > 180 > 120 > region('ceres', 19.4, 20.6, -121.2, -119.7)
    assert region('pluto', 10, 35, 170, 180).min() > 200 > 150 > region('pluto', -12, 0, 100, 130).max()
    pole, belt = (region('charon', lat, lat + 10, -180, 180) for lat in (80, 10))
    assert pole[0] / pole[2] > 1.1 > 1.02 > belt[0] / belt[2]
    sky = np.array(Image.open(OUT / 'stars.jpg').convert('L'))
    for ra, dec in ((101.287, -16.716), (279.234, 38.784), (247.352, -26.432), (78.634, -8.202)):  # 시리우스, 베가, 안타레스, 리겔
        u, v = scene_uv(ra, dec)
        spot = lambda u: sky[int(v * 2048) - 3:int(v * 2048) + 4, int(u * 4096) - 3:int(u * 4096) + 4].max()
        assert spot(u) > 90 and spot(1 - u) < 60, ('stars', ra, dec, spot(u), spot(1 - u))

    files = sorted(OUT.glob('*.*'), key=lambda p: -p.stat().st_size)
    print(f'파일 {len(files)}개, 합계 {sum(p.stat().st_size for p in files) / 1e6:.1f}MB')
    for p in files[:10]:
        print(f'  {p.name} {p.stat().st_size / 1e6:.2f}MB')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or JOBS:
        JOBS[name](name)
        print(name, flush=True)
    check()
