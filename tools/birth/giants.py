"""거대 행성의 불안정. 공명 사슬의 다섯 행성과 바깥 미행성 원반(20 지구질량, 30 AU 까지)을 중력만으로 돌린다. 짜임은 Nesvorný & Morbidelli 2012 를 따른다.
미행성은 행성과만 서로 끈다. 혼돈계라 끝이 매번 다르다. 그래서 불안정의 조짐이 보일 때까지 한 번 돌리고(wait),
그 직전에서 미행성의 자리를 만분의 일쯤 흔든 복제본을 여럿 돌려(split) 지금의 태양계와 닮은 것을 고른다.
  giants() { uv run -q --no-project --with rebound==5.2.5 --with numpy python tools/birth/giants.py <작업 폴더> "$@"; }
  giants wait <씨앗> [미행성 수]     → w<씨앗>.npy, w<씨앗>.json, w<씨앗>_<10만 년 번호>.bin
  giants split <씨앗> <복제 번호>    → g<이름>.npy(100년마다 다섯 행성의 태양 중심 자리와 속도), d<이름>.npy(10만 년마다 미행성의 a, e, i), giants.jsonl
"""
import glob, json, os, sys, time
import numpy as np, rebound

ME = 3.0034896e-6
STEP, SNAP, BACK = 100., 1e5, 3 # 기록 간격(년), 미행성 기록과 중간 저장의 간격(년), 조짐보다 몇 번 앞의 저장에서 갈라낼지
DISK, GAP, EDGE = 20., 1., 30. # 원반 질량(지구질량), 바깥 행성과의 틈(AU), 바깥 끝(AU)
STAY, AFTER = 8e6, 40e6 # 갈라낸 뒤 행성을 잃기를 기다리는 한도, 잃은 뒤 더 돌리는 시간(년)
WINDOW = [(4.4, 6.), (7.6, 11.5), (13., 25.), (21., 37.)] # 행성을 잃고 100만 년 뒤 이 밖이면 버린다


def orbits(s):
    return {p.name: p.orbit(primary=s.particles[0]) for p in s.particles[1:s.N_active]}


def start(out, seed, n):
    rng = np.random.default_rng(1000 + seed)
    angle = lambda: rng.random() * 2 * np.pi
    s = rebound.Simulation()
    s.units = ('AU', 'yr', 'Msun')
    s.add(m=1., name='sun')
    for k, (m, x, y, z, vx, vy, vz) in enumerate(json.load(open(out + '/chain.json'))): # 사슬은 한 평면에서 만들었으므로 0.1° 안쪽의 기울기를 준다
        s.add(m=m, x=x, y=y, z=z + 1e-3 * x * rng.normal(), vx=vx, vy=vy, vz=vz, name=f'g{k}')
    s.N_active, s.testparticle_type = 6, 1
    inner = orbits(s)['g4'].a + GAP
    for i in range(n): # 면밀도 ∝ 1/r 이면 거리에 고르게 놓인다
        s.add(m=DISK * ME / n, a=rng.uniform(inner, EDGE), e=rng.rayleigh(.01), inc=rng.rayleigh(.0175), Omega=angle(), omega=angle(), f=angle(), name=f'p{i}')
    s.move_to_com()
    return s


def run(s, n, name, verdict, every=None):
    """verdict(시각, 행성 궤도, 잃은 시각)이 까닭을 돌려줄 때까지 돌린다."""
    s.integrator, s.dt = 'trace', STEP / 192
    rows, disk, lost, k = [], [], None, int(round(s.t / STEP))
    while True:
        row = np.full((5, 6), np.nan)
        c, alive = s.particles[0], s.N_active - 1
        for p in s.particles[1:alive + 1]: row[int(p.name[1:])] = [p.x - c.x, p.y - c.y, p.z - c.z, p.vx - c.vx, p.vy - c.vy, p.vz - c.vz]
        rows.append(row)
        if k % int(SNAP / STEP) == 0:
            shot = np.full((n, 3), np.nan, np.float32)
            for p in s.particles[alive + 1:]:
                o = p.orbit(primary=c)
                shot[int(p.name[1:])] = o.a, o.e, o.inc
            disk.append(shot)
            if every: every(k // int(SNAP / STEP))
        if k % 100 == 0:
            for i in range(s.N - 1, 0, -1): # 뒤에서부터 지워야 번호가 밀리지 않는다
                p = s.particles[i]
                if (p.x - c.x)**2 + (p.y - c.y)**2 + (p.z - c.z)**2 > (500. if i < s.N_active else 1000.)**2:
                    if i < s.N_active: lost = s.t
                    s.remove(i)
            why = verdict(s.t, orbits(s), lost)
            if why: return why, lost, np.array(rows), np.array(disk)
        k += 1
        s.integrate(k * STEP - s.dt / 2, exact_finish_time=0) # 반 걸음을 빼야 반올림 오차와 상관없이 k * STEP 에서 멈춘다


def wait(out, seed, n=500):
    seed, n = int(seed), int(n)
    s = start(out, seed, n)

    def every(k):
        s.save_to_file(f'{out}/w{seed}_{k}.bin', delete_file=True)
        for f in glob.glob(f'{out}/w{seed}_{k - 12}.bin'): os.remove(f) # 최근 12개면 넉넉하다
        if k % 5 == 0: print(seed, f'{s.t / 1e6:.1f} Myr', s.N, {i: (round(o.a, 2), round(o.e, 3)) for i, o in orbits(s).items()}, flush=True)

    def verdict(t, o, lost):
        a = [o[f'g{i}'].a for i in range(5)] if len(o) == 5 else []
        return a != sorted(a) and '차례가 바뀜' or max(x.e for x in o.values()) > .2 and '이심률 0.2' or not a and '행성을 잃음' or t > 120e6 and '불안정이 없다' or ''
    why, _, rows, disk = run(s, n, f'w{seed}', verdict, every)
    np.save(f'{out}/w{seed}.npy', rows)
    np.save(f'{out}/w{seed}d.npy', disk)
    json.dump(dict(n=n, why=why, t=s.t), open(f'{out}/w{seed}.json', 'w'))
    print(seed, why, s.t / 1e6, flush=True)


def split(out, seed, clone):
    base = json.load(open(f'{out}/w{seed}.json'))
    k, name, n, began = int(base['t'] // SNAP) - BACK, f'{seed}_{clone}', base['n'], time.time()
    s = rebound.Simulation(f'{out}/w{seed}_{k}.bin')
    rng = np.random.default_rng(int(clone))
    for p in s.particles[s.N_active:]: p.x, p.y, p.z = (v * (1 + 1e-4 * rng.normal()) for v in (p.x, p.y, p.z))
    t0 = s.t

    def verdict(t, o, lost):
        if len(o) < 4: return '행성이 넷보다 적다'
        if lost is None: return '행성을 잃지 않았다' if t > t0 + STAY else ''
        if t < lost + 1e6: return ''
        a = sorted(x.a for x in o.values())
        if not all(lo < x < hi for x, (lo, hi) in zip(a, WINDOW)): return '끝 궤도가 멀다'
        if not 2.05 < (a[1] / a[0])**1.5 < 2.85: return '토성과 목성의 주기비가 멀다'
        return '끝' if t > lost + AFTER else ''
    why, lost, rows, disk = run(s, n, name, verdict)
    end = sorted((round(o.a, 2), round(o.e, 3), round(np.degrees(o.inc), 2), i) for i, o in orbits(s).items())
    line = dict(name=name, n=n, why=why, t=round(s.t / 1e6, 2), lost=lost and round(lost / 1e6, 4), orbits=end, left=s.N - s.N_active, hours=round((time.time() - began) / 3600, 2))
    open(out + '/giants.jsonl', 'a').write(json.dumps(line, ensure_ascii=False) + '\n')
    print(line, flush=True)
    if why == '끝':
        np.save(f'{out}/g{name}.npy', np.concatenate([np.load(f'{out}/w{seed}.npy')[:k * int(SNAP / STEP)], rows]))
        np.save(f'{out}/d{name}.npy', np.concatenate([np.load(f'{out}/w{seed}d.npy')[:k], disk]))


dict(wait=wait, split=split)[sys.argv[2]](sys.argv[1], *sys.argv[3:])
