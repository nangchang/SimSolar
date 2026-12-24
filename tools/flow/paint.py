"""세대마다 심는 구름 그림: 실제 지도(8k 텍스처와 허블 OPAL)를 세대마다 다른 경도로 돌려 놓고, 대적점과 그 뒤 난류, 이름 있는 타원은 제자리에 놓는다."""
import numpy as np
from PIL import Image
from scipy.special import erf
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates, median_filter
from config import TEX
from dynamics import hexagon_lat, metric, vortex_list
from tracer import carry, sphere_noise

Image.MAX_IMAGE_PIXELS = None
OPAL = TEX + 'opal/hlsp_opal_hst_wfc3-uvis_%s_f395n-f502n-f631n_v1_globalmap.tif'


def load(p):  # 남쪽 행부터, float32
    return np.asarray(Image.open(p).convert('RGB'), 'f4')[::-1]


def centric(c, deg):
    a, b = c['radii']
    return np.degrees(np.arctan(np.tan(np.radians(deg)) * (b / a) ** 2))


def sample_at(img, deg, lon):
    """img(남쪽부터, 가운데 경도 0)를 같은 모양의 위도, 경도 배열(도)에서 읽는다."""
    H, W = img.shape[:2]
    return np.stack([map_coordinates(img[..., k], [(deg + 90) / 180 * H - .5, (lon + 180) / 360 * W - .5], order=3, prefilter=False, mode='nearest', output='f4') for k in range(img.shape[2])], -1)


def sample(img, deg, lon):
    """img(남쪽부터, 왼쪽 끝 경도 0)를 위도 deg(H), 경도 lon(W, 도)에서 읽는다."""
    H, W = img.shape[:2]
    y = np.clip((deg + 90) / 180 * H - .5, 0, H - 1)
    x = (lon % 360) / 360 * W - .5
    pad = np.concatenate([img[:, -4:], img, img[:, :4]], 1)
    yy, xx = np.broadcast_arrays(y[:, None], x[None] + 4)
    return np.stack([map_coordinates(pad[..., k], [yy, xx], order=1, mode='nearest', output='f4') for k in range(img.shape[2])], -1)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Painter:
    def __init__(s, c, W):
        s.c, s.W, s.H = c, W, W // 2
        s.deg = -90 + (np.arange(s.H) + .5) * 180 / s.H
        s.lon = -180 + (np.arange(W) + .5) * 360 / W
        r, M = metric(c, np.radians(s.deg))
        s.kx, s.ky = r * np.pi / 180e3, M * np.pi / 180e3  # 1도의 km
        s.G = round(c['frames'] * c['frame_hours'] / 24 / c['gen_days'])
        getattr(s, 'src_' + c['name'])()

    def noise(s, km, rng):
        return s.enlarge(sphere_noise(s.c, s.W // 4, km, rng)[..., None])[..., 0]

    def enlarge(s, a):  # 덩어리로 늘리면 세대가 만나는 자리에 계단이 보인다
        a = np.concatenate([a, np.zeros((*a.shape[:2], 4 - a.shape[2]), 'f4')], -1).astype('f4')
        return carry(a, np.zeros((2, 8, 16), 'f4'), np.empty((s.H, s.W, 4), 'f4'))

    def even(s, img):
        """경도로 길게 이어지는 색 차이를 줄인다: 두 지도를 이은 자리나 세대가 바뀐 자리가 색 토막으로 보이지 않게."""
        return img - .8 * gaussian_filter(img - img.mean(1, keepdims=True), (s.H / 180, s.W / 24, 0), mode=('nearest', 'wrap', 'nearest'))

    def join(s, a, b, m):
        """a 를 m 만큼, b 를 나머지에 쓴다. 잔결의 세기(밝기와 색 따로)를 위도마다 둘의 가운데로 맞춘다: 다르면 또렷한 토막이 흘러 다니는 것처럼 보인다."""
        def split(x, w):
            low = gaussian_filter(x, (s.H / 180, s.W / 240, 0), mode=('nearest', 'wrap', 'nearest'))
            l = ((x - low) @ np.array([.3, .59, .11], 'f4'))[..., None]; w = w + 1e-3
            return low, *((d, gaussian_filter1d((d ** 2 * w).sum((1, 2)) / w.sum((1, 2)), s.H / 180) ** .5) for d in (l, x - low - l))
        (out, *A), (low, *B) = split(a, m), split(b, 1 - m)
        out, both = out * m + low * (1 - m), m.max(1)[:, 0]
        for (p, i), (q, j) in zip(A, B):
            g = ((j / i) ** (.5 * both))[:, None, None]
            out += p * g * m + q / g * (1 - m)
        return out

    def turn(s, img, n, k=0):
        """n 번째 세대만큼 돌린 지도. 이웃 세대에는 멀리 떨어진 다른 구름이 온다. 같은 구름을 다시 심으면 흐르던 무늬가 세대마다 제 모양으로 되돌아간다."""
        return np.roll(img, round(n * s.c['turn'][k] % 1 * s.W), 1)

    def base(s, n):
        return s.turn(s.src, n) * (1 - s.wake_w) + getattr(s, 'wake_' + s.c['name'])(n) * s.wake_w

    def wake_jupiter(s, n):
        return s.turn(s.wake, n, 1)

    def wake_saturn(s, n):
        """육각형 안의 구름. 먼저 돌리고 나서 육각형에 맞춘다: 거꾸로 하면 60도의 배수로만 돌릴 수 있어 같은 그림이 곧 제자리로 돌아온다."""
        out, i = np.zeros_like(s.under), s.deg > 77
        out[i] = sample_at(s.turn(s.cap, n, 1), s.hexed[i], np.broadcast_to(s.lon, s.hexed[i].shape)) - s.under[i]
        return out

    def link(s, fl, per):
        """큰 구름은 세대가 바뀌어도 흐름을 따라 이어지게 한다: 앞 세대의 흐린 무늬를 keep 만큼 물려받고, 새 그림의 것은 진폭이 그대로이게 줄인다."""
        keep, deg, k = s.c['keep'], s.c['keep_deg'], s.W // 1024
        blur = lambda a: gaussian_filter(a, (deg / 180 * 512, 1.5 * deg / 360 * 1024, 0), mode=('nearest', 'wrap', 'nearest'))
        old, s.more, pad = 0, {}, np.zeros((512, 1024, 1), 'f4')
        small = lambda a: a.reshape(512, k, 1024, k, 3).mean((1, 3))
        mean = blur(small(s.src.mean(1, keepdims=True) * (1 - s.wake_w) + s.wake.mean(1, keepdims=True) * s.wake_w + np.zeros((1, s.W, 1), 'f4')))  # 세대마다 같은 부분은 물려받으면 쌓이므로 뺀다
        for n in range(-s.G, s.G):  # 한 바퀴 앞에서 시작하면 물려받은 것이 처음과 상관없어져 순환이 맞는다
            img = small(s.base(n % s.G))
            more = keep * old + ((1 - keep ** 2) ** .5 - 1) * (blur(img) - mean)
            s.more[n % s.G] = more
            *_, D = fl.maps(n * per, per)
            old = blur(carry(np.concatenate([img + more, pad], -1).astype('f4'), D, np.empty((512, 1024, 4), 'f4'))[..., :3]) - mean

    def heal(s, img, spots, busy=0):
        """타원(경도, 위도, 반지름 km 둘)을 같은 위도에서 둘레가 가장 닮은 곳으로 덮는다. busy 는 가져오면 안 되는 곳."""
        busy, img = busy + sum(smooth(s.rho(*p), 2, 1.6) for p in spots), img.copy()
        for p in spots:
            e = s.rho(*p); i = np.nonzero(e.min(1) < 2)[0]; i = slice(i[0], i[-1] + 1)
            m, t = smooth(e[i], 1.9, 1.4), img[i, ::8]
            cost = lambda k: (((np.roll(t, k // 8, 1) - t) ** 2).sum(-1) * (m * (1 - m))[:, ::8]).sum() + 1e6 * (np.roll(busy[i], k, 1) * m)[:, ::8].sum()
            by = min(range(s.W // 32, s.W * 31 // 32, 8), key=cost)
            img[i] += (np.roll(img[i], by, 1) - img[i]) * m[..., None].astype('f4')
        return img

    def tone(s, img, valid):
        """다른 지도의 무늬를 기준 지도(8k 텍스처)의 색으로 옮긴다: 밝기 편차를 그 위도의 색-밝기 관계에 통과시킨다."""
        f = lambda a: gaussian_filter1d(a, 1.2 / 180 * s.H, axis=0)
        L = np.array([.3, .59, .11], 'f4')
        d0, d = s.src0 - s.src0.mean(1, keepdims=True), img - img.mean(1, keepdims=True)
        l0, l = d0 @ L, d @ L
        slope = f((d0 * l0[..., None]).mean(1)) / f((l0 ** 2).mean(1) + .1)[:, None]
        gain = np.clip(f(l0.std(1)) / f(l.std(1) + .1), .3, 1.8)[:, None, None]
        out = s.zonal[:, None] + gain * (l[..., None] * slope[:, None] + .3 * (d - l[..., None]))
        w = smooth(np.abs(s.deg), valid, valid - 6)[:, None, None]
        return (out * w + s.src0 * (1 - w)).astype('f4')

    def src_jupiter(s):
        c = s.c
        # 8k 지도의 위도는 저위도에서는 행성중심위도에, 40도 위에서는 행성표면위도에 가깝다(허블 지도와 비교해 정함)
        t = s.deg + .75 * smooth(np.abs(s.deg), 42, 26) * (centric(c, s.deg) - s.deg)
        tex, G8 = load(TEX + '8k_jupiter.jpg'), 134.5
        opal, GO = load(OPAL % 'jupiter-2025a'), c['grs_east_lon']
        a = sample(tex, t, s.lon + G8)  # 두 지도 모두 대적점이 경도 0에 오게 돌린다
        b = sample(opal, s.deg, s.lon + GO)
        s.scene = a
        # 대적점과 그 뒤 난류는 제자리에만 다시 그리므로 원본에서는 같은 위도의 다른 경도로 덮는다
        w = (smooth(s.lon, -80, -55) * smooth(s.lon, 24, 13))[None] * (smooth(s.deg, -33, -29.5) * smooth(s.deg, -6, -9))[:, None]
        hide = lambda x: (x + (np.roll(x, -round(116 / 360 * s.W), 1) - x) * w[..., None]).astype('f4')
        # 서로 반대로 흐르는 두 띠의 경계에 걸린 타원은 찢기므로 지운다
        a = hide(s.heal(a, [(30, -22.4, 4300, 3300), (46, -20.6, 4300, 2300), (82, -20.8, 4300, 2300), (119, -20.3, 4300, 2300), (144, -20.5, 3500, 2000)], w))
        b = hide(s.heal(b, [(103, -22.5, 3000, 2300), (136, -22.6, 4300, 3300), (168, -22.6, 2600, 2000)], w))
        s.zonal, s.src0 = a.mean(1), a
        # 8k 텍스처의 남북 35도 바깥은 같은 무늬를 되풀이해 붙인 것이라 허블 지도를 쓰고, 안쪽은 경도로 나눠 쓴다
        n = s.noise(9000, np.random.default_rng(c['seed'] + 1))
        m = smooth(s.lon[None] + 6 * n, -56, -44) * smooth(s.lon[None] + 6 * n, 106, 94)
        m = m * smooth(s.deg[:, None] + n, -31, -29) * smooth(s.deg[:, None] + n, 36, 33)
        o = s.tone(b, 78)
        o += .8 * (o - gaussian_filter(o, (1.3, 1.3, 0), mode=('nearest', 'wrap', 'nearest')))  # 원본 화소가 더 커서 흐린 만큼
        src = s.even(s.join(s.src0, o, m[..., None]))
        # 이름 있는 타원은 배경에서 지우고 제자리에만 그린다. 안쪽을 타원 고리마다의 평균색으로 칠해 흐름을 따라 돌아도 모양이 같다
        spots = [(lo, v['lat'], v['a_km'] * k, v['b_km'] * k) for v in c['vortices'][1:] for lo, k in vortex_list(v)]
        lone = [(6, 18.4, 2600, 1700), (-12, 16.4, 2400, 1700), (115, 18.9, 2600, 1500), (-82, 15.9, 2000, 1300), (49.3, 9.6, 2400, 1700),  # 흐름에 소용돌이가 없는 자리의 또렷한 타원과 흰 갈고리. 세대마다 불쑥 나타나거나 잘려 보이므로 지운다
                (77.5, 13.2, 4300, 1700), (-62.3, 11, 3000, 1200), (170.4, 10.7, 2600, 1600), (-141, 11.8, 2600, 1300),  # 가장 밝은 흰 구름 넷: 같은 모양이 여러 경도에서 되풀이해 튀어나온다
                (-152.5, 26.4, 1000, 650), (31, 30.5, 1600, 1100), (-44, 19, 2300, 1300)]  # 붉은 점, 잿빛 점, 흰 타원
        s.src, s.oval, s.oval_w = s.heal(src, spots + lone).astype('f4'), src.astype('f4'), np.zeros((s.H, s.W, 1), 'f4')
        for p in spots:
            e = s.rho(*p); i = np.nonzero(e < 1.7)
            bins = np.linspace(0, 1.7, 18); k = np.digitize(e[i], bins) - 1; cnt = np.bincount(k, minlength=17)
            for q in range(3): s.oval[(*i, q)] = np.interp(e[i], (bins[1:] + bins[:-1]) / 2, np.bincount(k, src[(*i, q)], 17) / cnt)
            s.oval_w[i] = np.maximum(s.oval_w[i], smooth(e[i], 1.5, .8)[:, None])
        s.fine = s.src - gaussian_filter(s.src, (s.H / 200, s.W / 400, 0), mode=('nearest', 'wrap', 'nearest'))
        s.still = np.maximum(.95 * s.oval_w[..., 0], .7 * smooth(s.rho(0, c['vortices'][0]['lat'], *c['vortices'][0]['look_km']), 1.5, 1.2))
        # 대적점 뒤 난류: 경도 60도 토막을 이어 붙여 띠를 만들고 제자리의 창으로 잘라 쓴다
        u = (s.lon + 180) % 60
        s.wake = sample(tex, t, u - 78 + G8)
        s.wake += (sample(tex, t, u - 18 + G8) - s.wake) * smooth(u, 6, 0)[None, :, None].astype('f4')
        x, y = s.lon[None] + 5 * n, s.deg[:, None] + .8 * s.noise(4000, np.random.default_rng(c['seed'] + 2))
        s.wake_w = (smooth(x, -90, -45) * smooth(s.lon, -5, -11) * smooth(y, -27, -24.5) * smooth(y, -8, -10.5))[..., None].astype('f4')

    def rho(s, lon0, lat0, A, B):
        d = (s.lon - lon0 + 180) % 360 - 180
        return np.hypot(d[None] * s.kx[:, None] / A, ((s.deg - lat0) * s.ky)[:, None] / B)

    def seed(s, n):
        """n 번째 세대의 그림과 얼룩 값."""
        rng = np.random.default_rng([s.c['seed'], n])  # 같은 번호의 세대는 늘 같은 그림
        img = getattr(s, 'seed_' + s.c['name'])(s.base(n) + s.enlarge(s.more[n])[..., :3], n)
        pick = s.c['age_spread'] * erf(s.noise(s.c['patch_km'], rng) / 2 ** .5)  # 고른 분포: 세대 교체가 얼룩마다 다른 때에 일어난다
        pick *= 1 - np.maximum(s.still, .4 * s.wake_w[..., 0])  # 도는 타원 안과 난류 속은 오래 두면 무늬가 감기므로 제때 바꾼다
        return np.concatenate([img, pick[..., None]], -1).astype('f4')

    def seed_jupiter(s, img, n):
        img += (s.oval + .3 * s.turn(s.fine, n) - img) * s.oval_w
        i, j, m, spot = s.spot(n)
        img[i, j] += (spot - img[i, j]) * m
        return img

    def spot(s, n):
        """대적점과 둘레: 8k 지도의 모습을 지금 크기로 줄이고, 안쪽 무늬는 세대가 바뀌어도 이어지도록 그때까지 돈 만큼 돌려 놓는다."""
        lat0, C, a, b = s.c['vortices'][0]['lat'], (-21.9, -2.9), 5.15, 8.4  # 8k 지도에서 잰 가운데(위도, 경도)와 반지름(도)
        A, B = s.c['vortices'][0]['look_km']
        i, j = np.nonzero(np.abs(s.deg - lat0) < 11)[0], np.nonzero(np.abs(s.lon) < 16)[0]
        i, j = slice(i[0], i[-1] + 1), slice(j[0], j[-1] + 1)
        ka, kb = B / s.ky[i, None], A / s.kx[i, None]
        x, y = s.lon[None, j] / kb, (s.deg[i, None] - lat0) / ka
        e, ph = np.hypot(x, y), np.arctan2(y, x)
        far = smooth(e, .9, 2.3)  # 바깥으로 갈수록 원래 자리와 크기로 돌아간다
        def look(turns):
            p = ph - 2 * np.pi * turns * n / s.G
            return sample_at(s.scene, C[0] + (lat0 - C[0]) * far + e * np.sin(p) * (a + (ka - a) * far), C[1] + e * np.cos(p) * (b + (kb - b) * far))
        core, rim = smooth(e, .4, .25)[..., None], smooth(e, 1.12, .96)[..., None]
        halo = smooth(e, 1.05, 1.3)[..., None]
        img = look(0) * halo + (look(s.c['grs_turns'][1]) * (1 - core) + look(s.c['grs_turns'][0]) * core) * (1 - halo)
        img += img * (np.array(s.c['grs_tint'], 'f4') - 1) * rim
        blur = lambda q: gaussian_filter(q, (s.H / 170, s.W / 250, 0))
        low = blur(img * rim) / (blur(rim) + 1e-3)
        img -= .4 * (low - low[::-1, ::-1]) * rim  # 원본은 한쪽만 짙어서, 돌리면 태극 무늬처럼 보인다
        m = np.maximum(smooth(e, 1.5, 1.2), smooth(np.hypot(x, y * np.where(y < 0, 1.8, 1)), 2.5, 1.8))  # 남쪽은 바로 옆의 띠에 맡긴다
        return i, j, m[..., None].astype('f4'), img.astype('f4')

    def src_saturn(s):
        """색은 8k 텍스처의 위도별 평균, 가는 띠는 허블 지도의 밝기에서 가져온다. 경도 방향 무늬는 육각형 안의 구름까지 텍스처 것이고, 남극에는 옅은 결을 만들어 넣는다."""
        a = s.heal(sample(load(TEX + '8k_saturn.jpg'), s.deg, s.lon), [(-165.4, 82, 1300, 1100), (-49.8, 79.6, 700, 700)])  # 육각형 안의 큰 흰 타원과 잎 모양 구름은 하나뿐이라 세대마다 다른 자리에 또 나오면 눈에 띈다
        o = load(OPAL % 'saturn-2026a') @ np.array([.3, .59, .11], 'f4')
        use = np.interp(s.deg, -90 + (np.arange(900) + .5) / 5, np.median(o, 1))
        ok = smooth(np.abs(s.deg - 8), 9, 13) * smooth(s.deg, 73, 69) * smooth(s.deg, -84, -78)  # 고리에 가린 곳과 극은 비어 있다
        sg = lambda d: d / 180 * s.H
        fine = (gaussian_filter1d(use, sg(.3)) - gaussian_filter1d(use, sg(4))) * ok
        z = a.mean(1)
        s.detail = (a - z[:, None]) * smooth(np.abs(s.deg), 80, 74)[:, None, None]  # 육각형 안은 아래에서 따로 넣고, 남극은 원본이 비어 있다
        s.detail = np.maximum(s.detail, median_filter(s.detail, (7, 1, 1)))  # 원본에 남은 사진 경계의 가는 어두운 선을 지운다
        dot = s.detail - gaussian_filter(s.detail, (sg(.5), sg(.5), 0), mode=('nearest', 'wrap', 'nearest'))
        top = 2 * 1.48 * gaussian_filter1d(np.median(np.abs(dot), 1), sg(1), axis=0)[:, None] + .1
        s.detail += np.where(dot > 0, top * np.tanh(dot / top) - dot, 0)  # 텍스처에 흩뿌려진 흰 점은 흐르면 긁힌 자국처럼 보인다
        s.zonal = z + .22 * fine[:, None]
        lat2 = np.degrees(hexagon_lat(s.c, np.radians(s.deg), np.radians(s.lon)))
        s.under = np.stack([np.interp(lat2, s.deg, s.zonal[:, k]) for k in range(3)], -1).astype('f4')
        rng = np.random.default_rng(s.c['seed'])
        g = gaussian_filter1d(s.noise(1200, rng) + .7 * s.noise(3500, rng), 2 / 360 * s.W, axis=1, mode='wrap')
        s.cap, s.hexed = a, s.deg[:, None] + (lat2 - s.deg[:, None]) * smooth(s.deg, 85, 78.5)[:, None]  # 안쪽까지 lat2 를 그대로 쓰면 무늬가 별 모양으로 눌린다
        s.wake, s.wake_w, s.still = s.wake_saturn(0), smooth(lat2, 78.8, 79.8)[..., None].astype('f4'), 0
        s.src = (s.even(s.detail) + (2.6 * smooth(np.abs(s.deg), 64, 78)[:, None] * g / g.std(1, keepdims=True))[..., None]).astype('f4')

    def seed_saturn(s, img, n):
        img = s.under + img
        for v in s.c['vortices']:
            for lo, k in vortex_list(v):
                m = (v['alpha'] * k * smooth(s.rho(lo, v['lat'], v['a_km'] * k, v['b_km'] * k), *v['soft']))[..., None].astype('f4')
                img = img * (1 - m) + np.array(v['rgb'], 'f4') * m
        return img
