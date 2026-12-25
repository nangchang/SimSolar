"""지구형 행성의 성장. 좁은 고리(0.7~1.0 AU)의 원시 행성들이 서로 끌고 부딪쳐 합쳐진다(Hansen 2009 의 출발 조건).
목성과 토성은 giants.py 가 남긴 자리와 속도로 100년마다 맞춘다. 그래서 거대 행성의 불안정이 안쪽에 그대로 미친다.
  uv run -q --no-project --with rebound==5.2.5 --with numpy python tools/birth/rocky.py <작업 폴더> <씨앗> <거대 행성 기록(g1_7 또는 w1)> [원시 행성 수] [끝(년)]
결과: r<씨앗>.log.json(시각마다 천체의 a, e, i, 질량과 합쳐진 기록). r<씨앗>.bin 이 있으면 이어 돌린다.
"""
import json, math, os, sys, time
import numpy as np, rebound

ME, AU = 3.0034896e-6, 1.495978707e8
TOTAL, INNER, OUTER, RHO = 2.14, .7, 1., 3. # 지구질량, AU, AU, g/cm³
SYNC, DT = 100., 100 / 6144 # 년. 한 걸음은 5.9일


def start(seed, n):
    rng = np.random.default_rng(2000 + seed)
    angle = lambda: rng.random() * 2 * np.pi
    s = rebound.Simulation()
    s.units = ('AU', 'yr', 'Msun')
    s.add(m=1., r=.00465, name='sun')
    m, r = TOTAL * ME / n, 6371 / AU * (TOTAL / n * 5.51 / RHO)**(1 / 3)
    for i in range(n): s.add(m=m, r=r, a=rng.uniform(INNER, OUTER), e=rng.rayleigh(.005), inc=rng.rayleigh(.0025), Omega=angle(), omega=angle(), f=angle(), name=f'e{i}')
    return s


def main(out, seed, giants, n, end):
    path = np.load(f'{out}/{giants}.npy', mmap_mode='r')
    planets = json.load(open(out + '/chain.json'))
    save, log = f'{out}/r{seed}', dict(giants=giants, n=n, hits=[], out=[], t=[], rows=[])
    if os.path.exists(save + '.bin'):
        s = rebound.Simulation(save + '.bin')
        log = json.load(open(save + '.log.json'))
        assert (log['giants'], log['n']) == (giants, n), f'{save}: 다른 조건으로 돌리던 계산이다'
    else:
        s = start(seed, n)
        for k in (0, 1): s.add(m=planets[k][0], r=(4.7e-4, 4e-4)[k], a=5. + 3 * k, name=f'g{k}')
    s.integrator, s.dt, s.collision = 'trace', DT, 'direct'

    def hit(ptr, c): # 완전 병합: 질량과 운동량을 지킨다
        S = ptr.contents
        p, q = S.particles[c.p1], S.particles[c.p2]
        keep, gone = (p, q) if p.m >= q.m else (q, p)
        M, G = p.m + q.m, S.G
        speed = math.sqrt((p.vx - q.vx)**2 + (p.vy - q.vy)**2 + (p.vz - q.vz)**2) / math.sqrt(2 * G * M / (p.r + q.r))
        speed = math.sqrt(max(0., speed**2 + 1 - (p.r + q.r) / math.dist((p.x, p.y, p.z), (q.x, q.y, q.z)))) # 이미 겹친 채로 불리므로 맞닿은 순간의 값으로 되돌린다
        log['hits'].append([S.t, keep.name, gone.name, keep.m / ME, gone.m / ME, speed])
        for f in ('x', 'y', 'z', 'vx', 'vy', 'vz'): setattr(keep, f, (p.m * getattr(p, f) + q.m * getattr(q, f)) / M)
        if keep.name != 'sun': keep.r = (p.r**3 + q.r**3)**(1 / 3)
        keep.m = M
        return 2 if keep is p else 1

    s.collision_resolve = hit
    began = saved = time.time()
    shots = {0.} | {k * 1. for k in np.unique(np.round(np.geomspace(100, end, 1500), -2))}
    k = int(round(s.t / SYNC))
    while True:
        now = path[k] if k < len(path) else None # 기록이 끝난 뒤에는 목성과 토성도 스스로 돈다
        c, i = s.particles[0], 1
        while i < s.N:
            p = s.particles[i]
            if p.name in ('g0', 'g1'):
                if now is not None:
                    row = now[int(p.name[1])]
                    p.x, p.y, p.z, p.vx, p.vy, p.vz = c.x + row[0], c.y + row[1], c.z + row[2], c.vx + row[3], c.vy + row[4], c.vz + row[5]
            elif (p.x - c.x)**2 + (p.y - c.y)**2 + (p.z - c.z)**2 > 1e4:
                log['out'].append([s.t, p.name, p.m / ME])
                s.remove(i)
                continue
            i += 1
        if (k * SYNC in shots or k * SYNC >= end) and log['t'][-1:] != [k * SYNC]:
            rows = []
            for p in s.particles[1:]:
                if p.name[0] == 'g': continue
                o = p.orbit(primary=s.particles[0])
                rows.append([int(p.name[1:]), o.a, o.e, o.inc, p.m / ME])
            log['t'].append(k * SYNC)
            log['rows'].append(rows)
        if k * SYNC >= end or time.time() - saved > 300:
            saved = time.time()
            s.save_to_file(save + '.bin', delete_file=True)
            json.dump(log, open(save + '.log.json', 'w'))
            print(seed, f'{s.t / 1e6:.2f} Myr', s.N - 3, f'{(saved - began) / 3600:.2f} h', [(round(r[1], 2), round(r[2], 2), round(r[4], 2)) for r in sorted(log["rows"][-1], key=lambda r: r[1])][:12], flush=True)
        if k * SYNC >= end: return
        k += 1
        s.move_to_com() # 목성과 토성을 갈아 끼울 때마다 운동량이 조금 남는다
        s.integrate(k * SYNC - DT / 2, exact_finish_time=0) # 반 걸음을 빼야 반올림 오차와 상관없이 k * SYNC 에서 멈춘다


a = sys.argv
main(a[1], int(a[2]), a[3], int(a[4]) if len(a) > 4 else 20, float(a[5]) if len(a) > 5 else 1e8)
