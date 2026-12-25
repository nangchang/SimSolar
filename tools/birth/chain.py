"""거대 행성 다섯의 출발 배열을 만든다: 목성부터 차례로 3:2, 3:2, 2:1, 3:2 평균 운동 공명.
기체 원반이 하던 일을 흉내 내어, 새 행성을 안쪽으로 천천히 옮기고 이심률을 줄이는 힘을 준다.
  uv run -q --no-project --with rebound==5.2.5 --with numpy python tools/birth/chain.py <작업 폴더>
"""
import json, math, sys
import numpy as np, rebound

ME = 3.0034896e-6 # 태양질량으로 나타낸 지구질량
MASS = [317.83, 95.16, 16.0, 14.54, 17.15] # 목성, 토성, 잃어버린 얼음 행성, 천왕성, 해왕성(지구질량)
RES = [(3, 2), (3, 2), (2, 1), (3, 2)]
TAU, K, INNER, OFF = 6e6, 100., .1, .02 # 이동 시간(년), 이심률이 줄어드는 빠르기(이동의 K배), 안쪽 행성의 감쇠 비, 공명 밖에서 출발하는 거리


def elements(s):
    return [p.orbit(primary=s.particles[0]) for p in s.particles[1:]]


def main(out):
    rng = np.random.default_rng(3)
    s = rebound.Simulation()
    s.units = ('AU', 'yr', 'Msun')
    s.integrator, s.dt = 'whfast', .4
    s.add(m=1.)
    gas = [1.]

    def damp(ptr):
        p, n = ptr.contents.particles, ptr.contents.N - 1
        if not gas[0]: return
        c = p[0]
        for i in range(1, n + 1):
            q = p[i]
            d, v = (q.x - c.x, q.y - c.y, q.z - c.z), (q.vx - c.vx, q.vy - c.vy, q.vz - c.vz)
            pull = gas[0] / (2 * TAU) if i == n and n > 1 else 0.
            ring = 2 * gas[0] * K / TAU * (1. if i == n else INNER) * sum(a * b for a, b in zip(d, v)) / sum(a * a for a in d)
            q.ax -= v[0] * pull + d[0] * ring
            q.ay -= v[1] * pull + d[1] * ring
            q.az -= v[2] * pull + d[2] * ring

    s.additional_forces = damp
    s.force_is_velocity_dependent = 1

    def libration(k): # 만 년 동안 k 번째 쌍의 공명각이 떨리는 폭(도)과 평균 주기비
        p, q = RES[k]
        angle, ratio = [[], []], []
        for _ in range(200):
            s.integrate(s.t + 50, exact_finish_time=0)
            o = elements(s)
            ratio.append(o[k + 1].P / o[k].P)
            for j in (0, 1): angle[j].append(p * o[k + 1].l - q * o[k].l - (p - q) * o[k + j].pomega)
        width = lambda x: min(np.ptp(np.mod(x, 2 * np.pi)), np.ptp(np.mod(np.array(x) + np.pi, 2 * np.pi)))
        return math.degrees(min(map(width, angle))), float(np.mean(ratio))

    s.add(m=MASS[0] * ME, a=5.65, f=1.)
    for k, (p, q) in enumerate(RES):
        s.add(m=MASS[k + 1] * ME, a=elements(s)[-1].a * (p / q * (1 + OFF))**(2 / 3), f=rng.random() * 6.28)
        t0 = s.t
        while s.t - t0 < TAU * (OFF * .67 + .06):
            s.integrate(s.t + 5e3)
            if libration(k)[0] < 150 and s.t - t0 > TAU * OFF * .7: break
    for i in range(20): # 기체가 걷힌다
        gas[0] = 1 - i / 20
        s.integrate(s.t + 2e3)
    gas[0] = 0.
    check = [libration(k) for k in range(4)]
    print('주기비', [round(r, 3) for _, r in check], '공명각의 폭', [round(w) for w, _ in check])
    assert all(w < 120 for w, _ in check) and all(o.e < .1 for o in elements(s)), '공명각이 60° 넘게 떨리거나 이심률이 0.1 을 넘는다'
    c, planets = s.particles[0], []
    for q in s.particles[1:]: planets.append([q.m, q.x - c.x, q.y - c.y, q.z - c.z, q.vx - c.vx, q.vy - c.vy, q.vz - c.vz])
    print('a', [round(o.a, 2) for o in elements(s)], 'e', [round(o.e, 3) for o in elements(s)])
    json.dump(planets, open(out + '/chain.json', 'w'))


main(sys.argv[1])
