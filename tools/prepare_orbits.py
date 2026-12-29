# 왜소행성의 궤도표 src/dwarfs.js, 혜성의 궤도표 src/comets.js, 탐사선의 궤적 public/probes/tracks.json, tracks.bin 을 JPL Horizons 에서 만든다.
# 실행: uv run -q --no-project --with numpy --with certifi python -I tools/prepare_orbits.py [응답을 남길 폴더]
# 받은 응답은 폴더에 남겨 다음에 다시 쓴다(폴더를 주지 않으면 임시 폴더). 새 자료를 받으려면 폴더를 비운다.
import hashlib, json, re, ssl, sys, tempfile, urllib.parse, urllib.request
from datetime import datetime
from pathlib import Path
import certifi
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(sys.argv[1] if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / 'horizons-cache')
TLS = ssl.create_default_context(cafile=certifi.where())  # macOS 의 /etc/ssl/cert.pem 에는 JPL 이 쓰는 새 루트가 없다
DAY, GM_SUN = 86400.0, 132712440041.94  # km³/s², DE440
# 시각은 모두 J2000 부터의 TT 날짜 수. Horizons 의 TDB 와는 2ms 안에서 같다.
day = lambda *ymd: (datetime(*ymd) - datetime(2000, 1, 1, 12)).total_seconds() / DAY

# 이름: (Horizons 번호, 적도 반지름 km, 궤도 긴반지름 km, 질량/태양 질량)
PLANETS = {
    'venus': ('299', 6051.8, 1.0821e8, 2.4479e-6),
    'earth': ('399', 6378.1, 1.4960e8, 3.0035e-6),
    'jupiter': ('599', 71492, 7.7848e8, 9.5460e-4),
    'saturn': ('699', 60268, 1.4335e9, 2.8582e-4),
    'uranus': ('799', 25559, 2.8710e9, 4.3658e-5),
    'neptune': ('899', 24764, 4.4984e9, 5.1503e-5),
    'pluto': ('999', 1188.3, 5.9064e9, 6.553e-9),
}
# 이름: (Horizons 번호, 태양 중심 표본의 첫 간격(일), 이 날 뒤는 예측이나 계획이다. 고른 근거는 reference/README.md 16번)
PROBES = {
    'voyager1': ('-31', 10, day(1992, 4, 24)), 'voyager2': ('-32', 10, day(1992, 10, 30)),
    'pioneer10': ('-23', 10, day(2002, 3, 3)), 'pioneer11': ('-24', 10, day(1990, 10, 1)),
    'newhorizons': ('-98', 10, day(2026, 7, 20)),
    'cassini': ('-82', 1, None),
    'juno': ('-61', 1, day(2026, 11, 23)),
    'parker': ('-96', 1, day(2026, 11, 15)),
}
# 자료가 임무보다 길면 여기서 자른다. 카시니는 2017-09-15 10:32 UTC(TDB 로 69.184초 뒤)에 자세를 잃었고 그 뒤의 자료는 토성 속으로 들어간다.
CUT = {'cassini': round(day(2017, 9, 15, 10, 32) + 69.184 / DAY, 7)}
# 이름: (Horizons 번호, 공전 주기(년), 표본 간격(일))
DWARFS = {'ceres': ('1;', 4.61, 10), 'haumea': ('136108;', 285, 50), 'makemake': ('136472;', 308, 50), 'eris': ('136199;', 561, 50)}
# 이름: Horizons 번호. 핼리는 1835~1994년의 관측으로 맞춘 해이고, 기체를 뿜으며 밀리는 힘까지 들어 있다
COMETS = {'halley': '90000030;'}
LAST_FLYBY = day(2033, 1, 1)  # 이 뒤로 행성 곁을 지나는 탐사선은 없다
EXTEND = day(2100, 1, 2)
MIN_STEP = 1 / DAY  # 원자료가 여러 궤적을 이어 붙인 것이라 최대 46만 km 를 건너뛰는 자리가 있다. 끝없이 나누지 않게 여기서 멈춘다


# ── 받기 ───────────────────────────────────────────────────────
def ask(target, center, times):
    body = '\n'.join(['!$$SOF', f"COMMAND='{target}'", "OBJ_DATA='NO'", "EPHEM_TYPE='VECTORS'", f"CENTER='500@{center}'",
                      "REF_PLANE='ECLIPTIC'", "REF_SYSTEM='ICRF'", "OUT_UNITS='KM-S'", "VEC_TABLE='2'", "CSV_FORMAT='YES'",
                      "TIME_TYPE='TDB'", "TLIST_TYPE='JD'", 'TLIST=', *(f'{t + 2451545:.9f}' for t in times), '!$$EOF', ''])
    path = CACHE / f'{target.strip(";")}_{center}_{hashlib.sha1(body.encode()).hexdigest()[:16]}.txt'
    if not path.exists():
        form = urllib.parse.urlencode({'format': 'text', 'input': body}).encode()
        text = urllib.request.urlopen('https://ssd.jpl.nasa.gov/api/horizons_file.api', form, timeout=300, context=TLS).read().decode()
        if '$$EOE' not in text and 'No ephemeris for target' not in text:
            raise SystemExit(f'{target}@{center}: {text[-400:]}')
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    return path.read_text()


def fetch(target, center, times):
    """행마다 [시각, x, y, z km, vx, vy, vz km/s]. 시각 목록은 한 번에 1만 개까지다."""
    rows = [[float(c[0]) - 2451545, *map(float, c[2:8])] for k in range(0, len(times), 10000)
            for c in (line.split(',') for line in ask(target, center, times[k:k + 10000]).split('$$SOE\n')[1].split('$$EOE')[0].splitlines())]
    assert len(rows) == len(times), f'{target}@{center}'
    return np.array(rows)


def span(target):
    """자료의 처음과 끝. 기간 밖을 물으면 돌아오는 안내문에서 읽는다."""
    ends = [re.search(r'(?:prior to|after) A\.D\. (\S+ \S+) TDB', ask(target, '10', [t]))[1] for t in (day(1950, 1, 1), day(2150, 1, 1))]
    a, b = ((datetime.strptime(e, '%Y-%b-%d %H:%M:%S.%f') - datetime(2000, 1, 1, 12)).total_seconds() / DAY for e in ends)
    return np.ceil(a * 1e7) / 1e7, np.floor(b * 1e7) / 1e7


# ── 보간과 매듭 고르기 ────────────────────────────────────────
def hermite(a, b, t):
    """src/track.js 의 trackAt 과 같은 식. a, b: fetch 의 행들"""
    h = (b[:, 0] - a[:, 0]) * DAY
    u = (t - a[:, 0]) * DAY / h
    h, u = h[:, None], u[:, None]
    p0, v0, p1, v1 = a[:, 1:4], a[:, 4:], b[:, 1:4], b[:, 4:]
    d = p1 - p0
    c, e = 3 * d - h * (2 * v0 + v1), h * (v0 + v1) - 2 * d
    return np.column_stack([t, p0 + u * (h * v0 + u * (c + u * e)), v0 + u * (2 * c + 3 * u * e) / h])


dist = lambda s: np.linalg.norm(s[:, 1:4], axis=1)
sun_limit = lambda s: 1e-5 * dist(s)
# 50km 는 20배 안의 한도다. 표본 사이에서 경계를 넘나드는 곳(타이탄 통과)까지 지키도록 21배로 잡는다.
planet_limit = lambda radius: lambda s: np.where(dist(s) < 21 * radius, np.minimum(50, 1e-3 * dist(s)), 1e-3 * dist(s))


def sample(target, center, times, limit):
    """표본을 하나씩 빼고 양옆으로 이어 보아, 한도의 1/4 넘게 어긋나는 곳만 반으로 나눠 가며 받는다.
    끝나면 표본끼리 이은 곡선의 오차는 한도의 1/64 쯤이라 참값으로 쓸 수 있다."""
    s = fetch(target, center, times)
    while True:
        a, m, b = s[:-2], s[1:-1], s[2:]
        off, h = np.abs(hermite(a, b, m[:, 0]) - m), np.diff(s[:, 0])
        # 속도도 본다. 속도가 꺾인 자리가 표본 사이의 가운데면 위치는 맞아 버린다.
        miss = np.maximum(np.linalg.norm(off[:, 1:4], axis=1), np.linalg.norm(off[:, 4:], axis=1) * (b[:, 0] - a[:, 0]) * DAY / 8)
        bad, cut = miss > limit(m) / 4, np.zeros(len(h), bool)
        cut[:-1] |= bad & (h[:-1] > h[1:] / 1.5)
        cut[1:] |= bad & (h[1:] > h[:-1] / 1.5)
        cut &= h > MIN_STEP
        if not cut.any():
            return s
        s = np.vstack([s, fetch(target, center, (s[:-1, 0] + h / 2)[cut])])
        s = s[np.argsort(s[:, 0])]


def pick(s, limit, speed=np.inf):
    """저장될 float32 값으로 이었을 때 사이의 표본이 모두 한도의 0.8배 안에 드는 가장 먼 표본을 차례로 고른다. speed: 속도 오차의 한도(속력에 대한 비율)"""
    q = np.column_stack([s[:, 0], s[:, 1:].astype('f4')])
    ref = np.empty((2 * len(s) - 1, 7))  # 표본과, 표본 사이의 가운데
    ref[::2], ref[1::2] = s, hermite(s[:-1], s[1:], (s[:-1, 0] + s[1:, 0]) / 2)
    lim = limit(ref)

    def miss(i, j):
        r = ref[2 * i:2 * j + 1]
        off = hermite(q[i:i + 1], q[j:j + 1], r[:, 0]) - r
        return max((dist(off) / lim[2 * i:2 * j + 1]).max(), (np.linalg.norm(off[:, 4:], axis=1) / np.linalg.norm(r[:, 4:], axis=1)).max() / speed)

    keep, worst = [0], 0
    while keep[-1] < len(s) - 1:
        i = keep[-1]
        j = i + 1
        while j + 1 < len(s) and miss(i, j + 1) < 0.8:
            j += 1
        worst = max(worst, miss(i, j))
        keep.append(j)
    return q[keep], worst


def cut(s, end):
    """표본을 end 에서 자른다."""
    k = np.searchsorted(s[:, 0], end)
    return s if k == len(s) else np.vstack([s[:k], hermite(s[k - 1:k], s[k:k + 1], np.array([end]))])


# ── 탐사선 ─────────────────────────────────────────────────────
def extend(last):
    """마지막 상태에서 EXTEND 까지 태양 중력만으로 잇는다(이체 문제를 RK4 로 푼다)."""
    f = lambda y: np.concatenate([y[3:], -GM_SUN * y[:3] / np.linalg.norm(y[:3]) ** 3])
    times = np.linspace(last[0], EXTEND, int(np.ceil((EXTEND - last[0]) / 30)) + 1)
    h, y, rows = (times[1] - times[0]) * DAY, last[1:], []
    for t in times[1:]:
        k1 = f(y); k2 = f(y + h / 2 * k1); k3 = f(y + h / 2 * k2); k4 = f(y + h * k3)
        y = y + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
        rows.append([t, *y])
    return np.array(rows)


def windows(track, planet, soi):
    """행성의 영향권 안에 든 기간 [from, to] 들. 자료의 처음이나 끝에 걸치면 거기서 자른다."""
    t = np.append(np.arange(track[0, 0], min(track[-1, 0], LAST_FLYBY), 1 / 24), min(track[-1, 0], LAST_FLYBY))
    at = lambda s: hermite(*(s[np.clip(np.searchsorted(s[:, 0], t), 1, len(s) - 1) + k] for k in (-1, 0)), t)
    d = dist(at(track) - at(planet)) - soi
    cross = np.flatnonzero((d[:-1] < 0) != (d[1:] < 0))
    edge = [*np.round(t[cross] - d[cross] * (t[cross + 1] - t[cross]) / (d[cross + 1] - d[cross]), 6)]
    if d[0] < 0: edge.insert(0, t[0])
    if d[-1] < 0: edge.append(t[-1])
    return list(zip(edge[::2], edge[1::2]))


def probes():
    grid = np.arange(day(1972, 3, 1), LAST_FLYBY + 3, 3)
    planets = {p: fetch(PLANETS[p][0], '10', grid) for p in PLANETS}
    out, knots = {}, []

    def leg(center, s, limit, speed=np.inf):
        s = cut(s, CUT.get(name, np.inf))
        q, worst = pick(s, limit, speed)
        first = sum(map(len, knots))
        knots.append(q)
        print(f'  {center:8} {s[0, 0]:10.3f} ~ {s[-1, 0]:10.3f}  표본 {len(s):6}  매듭 {len(q):6}  오차/한도 {worst:.2f}  최근접 {dist(s).min():.0f}km', flush=True)
        return {'center': center, 'from': q[0, 0], 'to': q[-1, 0], 'first': first, 'count': len(q)}

    for name, (target, step, tracked) in PROBES.items():
        start, end = span(target)
        print(name, start, end, flush=True)
        track = sample(target, '10', np.append(np.arange(start, end, step), end), sun_limit)
        if end >= day(2050, 1, 1):
            track = np.vstack([track, extend(track[-1])])
        legs = [leg('sun', track, sun_limit)]
        for p, (code, radius, a, mass) in PLANETS.items():
            for t0, t1 in windows(track, planets[p], a * mass ** 0.4):
                limit = planet_limit(radius)
                legs.append(leg(p, sample(target, code, np.linspace(t0, t1, max(65, int((t1 - t0) * 4))), limit), limit, 0.02))
        out[name] = {'start': legs[0]['from'], 'end': legs[0]['to'], 'forecast': tracked, 'legs': legs}

    q = np.vstack(knots)
    layout = {'count': len(q), 'times': 'float64 × count', 'states': 'float32 × count × 6 (x, y, z km, vx, vy, vz km/s)'}
    folder = ROOT / 'public/probes'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'tracks.bin').write_bytes(q[:, 0].astype('<f8').tobytes() + q[:, 1:].astype('<f4').tobytes())
    (folder / 'tracks.json').write_text(json.dumps({'layout': layout, **out}, ensure_ascii=False, indent=1) + '\n')
    print('매듭', len(q), 'tracks.bin', (folder / 'tracks.bin').stat().st_size)


# ── 왜소행성 ───────────────────────────────────────────────────
def dwarfs():
    lines = []
    for name, (target, years, fine) in DWARFS.items():
        pad = max(years * 0.51, 5) * 365.25  # 궤도선은 앞뒤로 반 바퀴보다 조금 더 읽는다
        s = fetch(target, '10', np.arange(day(1900, 1, 1) - pad - fine, day(2100, 1, 1) + pad + 40 * fine, fine))
        r = np.column_stack([s[:, 0], np.round(s[:, 1:4]), np.round(s[:, 4:], 5)])
        for k in range(40, 0, -1):  # 간격을 줄여 가며 0.08′ 안에 드는 첫 값을 쓴다
            n = (len(s) - 1) // k * k
            i = np.minimum(np.arange(n + 1) // k * k, n - k)
            off = (dist(hermite(r[i], r[i + k], s[:n + 1, 0]) - s[:n + 1]) / dist(s[:n + 1])).max() * 180 / np.pi * 60
            if off < 0.08:
                break
        pv = ','.join(f'{int(x)}' if c < 3 else f'{x:.5f}'.rstrip('0').rstrip('.') for row in r[:n + 1:k, 1:] for c, x in enumerate(row))
        lines.append(f'  {name}: {{ t0: {r[0, 0]:.6f}, step: {k * fine}, pv: [{pv}] }},')
        print(f'{name}: 간격 {k * fine}일, 매듭 {n // k + 1}, 오차 {off:.3f}′, {len(lines[-1])} 바이트')
    (ROOT / 'src/dwarfs.js').write_text('\n'.join([
        '// tools/prepare_orbits.py 가 JPL Horizons 에서 만든 파일이다. 손으로 고치지 않는다.',
        '// 왜소행성의 태양 중심 황도 J2000 상태. t0, step 은 J2000 부터의 TT 날짜 수(AstroTime.tt),',
        '// pv 는 매듭마다 x, y, z(km), vx, vy, vz(km/s). src/track.js 의 unpackGrid 로 풀어 trackAt 으로 읽는다.',
        'export const DWARF_TRACKS = {', *lines, '}', '']))


# ── 혜성 ───────────────────────────────────────────────────────
def comets():
    lines = []
    for name, target in COMETS.items():
        s = sample(target, '10', np.arange(day(1900, 1, 1) - 30, day(2100, 1, 1) + 40, 10), sun_limit)
        q, worst = pick(s, sun_limit, 1e-3)  # 근일점에서는 60배 빨라져서 등간격으로는 담을 수 없다
        pv = ','.join(f'{x:.0f}' if c < 3 else f'{x:.5f}'.rstrip('0').rstrip('.') for row in q[:, 1:] for c, x in enumerate(row))
        lines.append(f'  {name}: {{ times: [{",".join(f"{t:.6f}".rstrip("0").rstrip(".") for t in q[:, 0])}], states: [{pv}] }},')
        print(f'{name}: 표본 {len(s)}, 매듭 {len(q)}, 오차/한도 {worst:.2f}, 최근접 {dist(s).min():.0f}km, {len(lines[-1])} 바이트')
    (ROOT / 'src/comets.js').write_text('\n'.join([
        '// tools/prepare_orbits.py 가 JPL Horizons 에서 만든 파일이다. 손으로 고치지 않는다.',
        '// 혜성의 태양 중심 황도 J2000 상태. times 는 J2000 부터의 TT 날짜 수(AstroTime.tt), states 는 매듭마다 x, y, z(km), vx, vy, vz(km/s). src/track.js 의 trackAt 으로 읽는다.',
        'export const COMET_TRACKS = {', *lines, '}', '']))


if __name__ == '__main__':
    dwarfs()
    comets()
    probes()
