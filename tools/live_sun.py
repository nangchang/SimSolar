"""실시간 태양(sun.html)의 출발 상태를 public/live/ 에 만든다. 형식은 DESIGN.md "실시간 태양의 자료 규약".
실행: uv run -q --no-project --with numpy --with scipy --with pillow --with astropy --with numba python tools/live_sun.py"""
import json
import numpy as np
from prepare_sun import OUT, load_br

NX, NY = 512, 256
STEP = .1  # 정수 하나의 크기(G)


def share(a, edges, to):
    """첫 축의 칸 경계를 edges 에서 to 로 바꾼다. 칸마다의 평균이라 알짜 자속이 그대로다."""
    total = np.concatenate([np.zeros((1, a.shape[1])), np.cumsum(a * np.diff(edges)[:, None], 0)])
    return np.diff(np.array([np.interp(to, edges, c) for c in total.T]).T, axis=0) / np.diff(to)[:, None]


br, lon, mu = load_br()
br = share(br, np.linspace(-1, 1, len(mu) + 1), np.sin(np.linspace(-np.pi / 2, np.pi / 2, NY + 1)))
dlon = np.degrees(lon[1] - lon[0])
start = np.degrees(lon[0]) - dlon / 2  # 첫 칸의 왼쪽 끝(카링턴 경도)
wide = np.tile(br, (1, 3)).T
edges = start + dlon * np.arange(len(wide) + 1)
first = -180 + 360 * np.ceil((start + 180) / 360)  # 가운데가 경도 0° 가 되게 자른다
br = share(wide, edges, first + np.linspace(0, 360, NX + 1)).T
area = np.diff(np.sin(np.linspace(-np.pi / 2, np.pi / 2, NY + 1)))
assert abs((br.mean(1) * area).sum()) < 1e-6 and np.abs(br).max() / STEP < 32767
np.round(br / STEP).astype('<i2').tofile(OUT.parent / 'live/sun.bin')
info = json.loads((OUT / 'loops.json').read_text())  # 같은 회전의 지도다
(OUT.parent / 'live/sun.json').write_text(json.dumps(dict(nx=NX, ny=NY, step=STEP, epochMs=info['epochMs'])))
print(f'가장 센 곳 {np.abs(br).max():.0f} G, 평균 |B| {(np.abs(br).mean(1) * area).sum() / 2:.1f} G')
