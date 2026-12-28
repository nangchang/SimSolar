"""실시간 목성과 토성(jupiter.html, saturn.html)이 쓰는 출발 상태와 위도별 표를 public/live/ 에 만든다. 형식은 DESIGN.md "실시간 화면 자료 규약".

  uv run -q --no-project --with numpy --with scipy --with numba --with pillow python tools/flow/live.py <jupiter 또는 saturn> <임시 폴더>
셰이더(src/live/fluid.js)는 dynamics.py 의 계산을 그대로 옮긴 것이다. 임시 폴더의 ref_<행성>.bin 은 그 둘을 견주는 기준이다(tools/flow/compare_live.mjs).
"""
import json, os, sys
import numpy as np
from config import PLANETS, ROOT
from dynamics import Elliptic, _advect, background, drift_rad_s, eddy_rates, hexagon_lat, hexagon_psi, hexagon_shape, hexagon_table, nudge, run, vortex_list

NX, DT_H, STEPS, UNIT = 2048, .5, 48, 1e-5  # 격자와 걸음은 render.py 와 같다. UNIT: 와도의 단위(1/s)
# 녹화한 흐름(config.py)보다 작은 소용돌이를 더 넣는다. 가까이 다가가 볼 수 있어서다. 적도 가까이는 실제로 잔잔해 뺀다. 토성은 목성보다 잔잔해 약하게 넣는다
SMALL = {name: [dict(lon=(-180, 180), lat=lat, count=120, radius_km=(220, 420), amp=amp) for lat in ((8, 75), (-75, -8))] for name, amp in (('jupiter', 4e-5), ('saturn', 1.5e-5))}


def main(name, work, out=ROOT + 'public/live/'):
    c, f = PLANETS[name], PLANETS[name]['forcing']
    f = {**f, 'regions': f.get('regions', []) + SMALL[name]}
    c = {**c, 'dt_h': DT_H, 'forcing': f}
    g, q = run(c, NX, f'{work}/psi_{name}.npy', days=.5)
    U, Qb, F = background(c, g)
    el, ub = Elliptic(c, g, F), (U / g.r - drift_rad_s(c)) / g.dlon
    q -= q.mean(1, keepdims=True)
    q = np.float32(np.float16(q / UNIT)) * np.float32(UNIT)  # 브라우저가 받는 값에서 시작해야 견줄 수 있다

    t = np.clip((90 - np.abs(g.deg)) / 5 - .2, 0, 1)
    rows = np.stack([ub, Qb / UNIT, UNIT / (2 * g.dlat * g.dlon * g.M * g.r), t * t * (3 - 2 * t), el.lo, el.up, F, 1 / g.r ** 2], 1)
    band = np.cumsum(np.interp(g.deg, *np.array(f['lat_amp']).T) * np.cos(g.lat))
    head = dict(nx=g.nx, ny=g.ny, dtHours=DT_H, unit=UNIT, radiiKm=[r / 1e3 for r in c['radii']], dragDays=c['drag_days'],
        vortices=[dict(lon=lo, lat=v['lat'], aKm=v['a_km'] * k, bKm=v['b_km'] * k, q=v['q'] / UNIT, tauHours=v['tau_h']) for v in c['vortices'] for lo, k in vortex_list(v)],
        forcing=dict(everyHours=f['every_h'], count=f['count'] * band[-1] / np.cos(g.lat).sum(), radiusKm=f['radius_km'], amp=f['amp'] / UNIT,
            lat=np.interp(np.linspace(0, 1, 181), band / band[-1], g.deg).round(3).tolist(),  # 고른 난수를 덩어리를 넣을 위도로 바꾸는 표
            regions=[dict(lon=w['lon'], lat=w['lat'], count=w['count'], radiusKm=w['radius_km'], amp=w['amp'] / UNIT) for w in f['regions']]))
    tail = b''
    if 'hexagon' in c:  # 정지한 육각형: 위도마다 유선함수, 그 동서 평균, 남북으로 미는 칸 수 / 경도마다 변까지 거리의 편차
        head['hexagon'] = True
        table, psi = hexagon_table(c, g, U)
        side, shift = hexagon_shape(c, g.lat, g.lon)
        tail = np.concatenate([table / UNIT, psi.mean(1) / UNIT, shift / g.dlat, side]).astype('<f4').tobytes()
    os.makedirs(out, exist_ok=True)
    json.dump(head, open(f'{out}{name}.json', 'w'), separators=(',', ':'))
    with open(f'{out}{name}.bin', 'wb') as o: o.write(rows.astype('<f4').tobytes() + (q / UNIT).astype('<f2').tobytes() + tail)

    # 기준: 새 덩어리 없이 STEPS 걸음. 처음과 끝의 유선함수와 와도
    fixed, Q = hexagon_psi(c, g, U), np.interp(hexagon_lat(c, g.lat, g.lon), g.lat, Qb).astype('f4')
    dt, damp = DT_H * 3600., np.exp(-DT_H / 24 / c['drag_days'])
    lx, ref = None, []
    for n in range(STEPS + 1):
        nudge(q, c, g, dt); q -= q.mean(1, keepdims=True)
        psi = el.solve(q)
        if n in (0, STEPS): ref += [q / UNIT, psi / UNIT]
        x, y = eddy_rates(psi + fixed, g); x /= g.dlon; y /= g.dlat
        if lx is None: lx, ly = x, y
        o = np.empty_like(q)
        _advect(q, Q, ub, 1.5 * x - .5 * lx, 1.5 * y - .5 * ly, dt, o)
        lx, ly, q = x, y, np.float32(o * damp)
    np.stack(ref).astype('<f4').tofile(f'{work}/ref_{name}.bin')


if __name__ == '__main__': main(*sys.argv[1:3])
