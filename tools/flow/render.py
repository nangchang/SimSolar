"""목성·토성 대기 흐름을 미리 계산해 public/flow/<이름>/ 에 넣는다. 형식은 DESIGN.md "흐름 자료 규약".

다시 만들기 (저장소 뿌리에서, W 는 큰 임시 폴더):
  py() { uv run -q --no-project --with numpy --with scipy --with numba --with pillow python "$@"; }
  py tools/flow/render.py jupiter dynamics $W   # 와도 계산 -> $W/psi_jupiter.npy
  py tools/flow/render.py jupiter frames   $W   # 색 추적과 내보내기 -> public/flow/jupiter
  py tools/flow/verify.py jupiter $W            # 내보낸 파일을 다시 읽어 검증
토성은 jupiter 대신 saturn. FLOW_OUT 을 다른 폴더로 정하면 public/flow 대신 거기에 쓰고 거기를 검증한다.
"""
import json, os, shutil, sys, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from config import OUT, PLANETS
from dynamics import THREADS, run
from tracer import Flow, blend, carry


def frames(c, work, count=None, emit=None, picks=None):
    """프레임을 차례로 만들어 emit(번호, 남쪽부터 uint8 그림)에 넘긴다."""
    from paint import Painter
    fl = Flow(c, f'{work}/psi_{c["name"]}.npy')
    W = c['width']; H = W // 2
    pt = Painter(c, W)
    per = round(c['gen_days'] * 24 / c['frame_hours'])
    life = int(np.ceil((c['gen_days'] ** 2 / 4 + 2 * c['age_spread']) ** .5 * 24 / c['frame_hours']))  # blend 의 선호도로는 가운데 시각에서 이보다 먼 세대가 뽑히지 않는다
    pt.link(fl, per)
    fine = lambda: np.empty((2 * H, 2 * W, 4), 'f4')  # 두 배로 그려 줄인다: 눌린 무늬가 계단지지 않는다
    out, spare, live = np.empty((2 * H, 2 * W, 3), 'f4'), [fine() for _ in range(2 * life // per + 1)], []
    for f in range(-2 * life, count or c['frames']):
        live = [g for g in live if f <= g[0] + life]
        if (f + life) % per == 0:
            mid = f + life
            live.append((mid, pt.seed(mid // per % pt.G), fl.maps(mid, life)))
        d = [next(g[2]) for g in live]
        if f < 0 or (picks and f not in picks): continue
        g = [carry(g[1], m, s) for g, m, s in zip(live, d, spare)]
        blend(tuple(g), np.array([(f - g[0]) * c['frame_hours'] / 24 for g in live], 'f4'), c['age_sharp'], out)
        o = out.reshape(H, 2, W, 2, 3).mean((1, 3))
        o += .5 * (o - gaussian_filter(o, (1, 1, 0), mode=('nearest', 'wrap', 'nearest')))  # 보간과 축소로 흐려진 만큼 되돌린다
        emit(f, np.uint8(np.clip(o + .5, 0, 255)))
    return fl


def main():
    name, stage, work = sys.argv[1:4]
    c, t = PLANETS[name], time.time()
    if stage == 'dynamics':
        run(c, 2048, f'{work}/psi_{name}.npy')
        return print(f'{time.time() - t:.0f}s')
    tmp = f'{OUT}.{name}.tmp'
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    pool, jobs = ThreadPoolExecutor(THREADS), []
    emit = lambda f, a: jobs.append(pool.submit(Image.fromarray(a[::-1]).save, f'{tmp}/frame_{f:03d}.webp', quality=c['quality'], method=4))
    fl = frames(c, work, emit=emit)
    for j in jobs: j.result()
    d = fl.mean_step()
    uv = np.stack([d[0] / fl.g.nx, d[1] / fl.g.ny], -1).reshape(512, 2, 1024, 2, 2).mean((1, 3))
    uv.astype('<f2').tofile(f'{tmp}/velocity.bin')
    json.dump(dict(width=c['width'], height=c['width'] // 2, frames=c['frames'], frameHours=c['frame_hours'], epochMs=c['epoch_ms'],
                   lon0Deg=c.get('grs_east_lon', 0), driftDegPerDay=c['drift_deg_day'],
                   velocity=dict(file='velocity.bin', width=1024, height=512), credit=c['credit']),
              open(f'{tmp}/meta.json', 'w'), ensure_ascii=False, indent=1)
    mb = sum(os.path.getsize(f'{tmp}/{f}') for f in os.listdir(tmp)) / 1e6
    print(f'{mb:.1f} MB, {time.time() - t:.0f}s')
    assert mb <= c['limit_mb'], '용량 초과: quality 를 낮출 것'
    dst = OUT + name
    if os.path.exists(dst): os.rename(dst, tmp + '.old')
    os.rename(tmp, dst); shutil.rmtree(tmp + '.old', ignore_errors=True)


if __name__ == '__main__':
    main()
