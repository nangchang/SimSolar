"""고른 계산 결과를 브라우저가 읽을 작은 자료로 묶는다.
  uv run -q --no-project --with numpy python tools/birth/pack.py <작업 폴더> <거대 행성 이름> <지구형 씨앗> <기체가 걷힌 시각(백만 년)>
결과: public/birth/system.json(시각, 질량, 충돌), public/birth/system.bin(a, e, i 를 16비트로)
  … pack.py <작업 폴더> rest    → 나머지 지구형 계산을 public/birth/run2.json, run2.bin, … 으로 묶는다(거대 행성은 system.* 의 것을 함께 쓴다)
  … pack.py <작업 폴더>    → 끝난 지구형 계산마다 지금의 태양계와 닮은 조건을 견주어 보인다
지구형 계산 12벌의 기록은 reference/birth/rocky.tar.xz 에 있다. 풀어서 작업 폴더로 쓴다. 거대 행성을 다시 묶는 데 드는 g3_4.npy(109MB)와 d3_4.npy 는 싣지 않았다.
"""
import glob, json, os, sys
import numpy as np

OUT = os.environ.get('BIRTH_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'birth'))
A0, A1 = np.log(.05), np.log(2000.) # src/birth/orbits.js 와 같아야 한다
MU = 4 * np.pi**2 # 태양 중력(AU³/yr²). REBOUND 의 단위와 10⁻⁵ 안에서 같다


def elements(state, mass): # 태양 중심 자리와 속도 → a, e, i
    r, v = state[..., :3], state[..., 3:]
    mu, d = MU * (1 + mass), np.linalg.norm(r, axis=-1)
    a = 1 / (2 / d - (v**2).sum(-1) / mu)
    h = np.cross(r, v)
    e = np.linalg.norm(np.cross(v, h) / mu - r / d[..., None], axis=-1)
    return np.stack([a, e, np.arccos(np.clip(h[..., 2] / np.linalg.norm(h, axis=-1), -1, 1))], -1)


def squeeze(x): # 궤도에서 벗어나는 천체(a < 0 또는 e ≥ 1)는 가장 큰 값으로 눌러 둔다
    a, e, i = x[..., 0], x[..., 1], x[..., 2]
    a = np.where((a <= 0) | (e >= 1), 2000., a)
    return np.stack([np.clip((np.log(np.clip(a, .05, 2000)) - A0) / (A1 - A0), 0, 1), np.clip(e, 0, .98), np.clip(i / np.pi, 0, 1)], -1)


def judge(log): # Nesvorný 외 2021 의 조건(금성과 지구, 화성, 간격, 들뜸)과 Raymond 외 2009 의 AMD, RMC(실제 0.0018, 89.9)
    last = np.array([r[1:] for r in sorted(log['rows'][-1], key=lambda r: r[1])]) # a, e, i, 질량
    a, e, i, m = last.T
    pair = last[(a > .5) & (a < 1.2) & (m > 1 / 3)]
    grid = np.geomspace(a.min(), a.max(), 2000)[:, None]
    amd = (m * a**.5 * (1 - np.cos(i) * np.sqrt(1 - e**2))).sum() / (m * a**.5).sum()
    rmc = (m.sum() / (m * np.log10(grid / a)**2).sum(1)).max() if len(a) > 1 else 0
    return {'금성과 지구': len(pair) == 2, '간격': len(pair) == 2 and .139 < pair[1, 0] - pair[0, 0] < .415, '들뜸': len(pair) == 2 and .0137 < pair[:, 1:3].sum() / 4 < .0548,
            '화성': bool(((a > 1.2) & (a < 1.8) & (m > .054) & (m < .2)).any()), 'AMD': amd < .0036, 'RMC': 45 < rmc < 180} # 원시 행성 둘이 합쳐진 0.214 는 일찍 다 자란 화성이 아니다


def finished(work, end=1e8):
    logs = {f.split('/r')[-1].split('.')[0]: json.load(open(f)) for f in sorted(glob.glob(work + '/r*.log.json'))}
    return {k: v for k, v in logs.items() if v['t'] and v['t'][-1] >= end}


def likeness(work):
    logs = finished(work)
    return [len(logs), sum(all(judge(l).values()) for l in logs.values())]


def table(work):
    for k, l in finished(work).items():
        j, hits = judge(l), [h for h in l['hits'] if h[4] >= .03]
        print(k, sum(j.values()), ' '.join(n for n, ok in j.items() if not ok) or '모두 통과', [(round(r[1], 2), round(r[2], 2), round(r[4], 2)) for r in sorted(l['rows'][-1], key=lambda r: r[1])], '큰 충돌', [round(h[0] / 1e6, 1) for h in hits][-4:])


def small(x): return np.round(squeeze(x) * 65535).astype('<u2').ravel()


def save(name, head, out):
    os.makedirs(OUT, exist_ok=True)
    np.concatenate(out).tofile(f'{OUT}/{name}.bin')
    json.dump(head, open(f'{OUT}/{name}.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    for f in (name + '.bin', name + '.json'): print(f, os.path.getsize(f'{OUT}/{f}') // 1024, 'KB')


def inner(work, gs, rs, zero): # 지구형 계산 하나 → 머리 자료와 천체마다의 a, e, i
    out, head, myr = [], {}, lambda t: round(zero + t / 1e6, 6)
    log = json.load(open(f'{work}/r{rs}.log.json'))
    assert log['giants'] == 'g' + gs, '지구형 계산이 다른 거대 행성 기록으로 돌았다'
    t = log['t']
    dead = {h[2]: h for h in log['hits']}
    gone = {o[1]: o for o in log['out']}
    head['rocky'] = dict(t=[myr(x) for x in t], bodies=[])
    series = {}
    for k, rows in enumerate(log['rows']):
        for r in rows: series.setdefault(r[0], []).append((k, r[1:4]))
    for i in sorted(series):
        s, name = series[i], f'e{i}'
        assert [k for k, _ in s] == list(range(s[0][0], s[0][0] + len(s))), '기록이 끊겼다'
        first = log['rows'][0][[r[0] for r in log['rows'][0]].index(i)][4]
        mass, m = [[myr(0), round(first, 5)]], first
        for h in log['hits']:
            if h[1] == name: mass.append([myr(h[0]), round(m := m + h[4], 5)])
        body = dict(id=i, n=len(s), **{'from': s[0][0]}, mass=mass)
        if name in dead: body['end'] = dict(t=myr(dead[name][0]), **({'into': int(dead[name][1][1:])} if dead[name][1] != 'sun' else {'sun': 1}))
        elif name in gone: body['end'] = dict(t=myr(gone[name][0]))
        out.append(small(np.array([x for _, x in s])))
        head['rocky']['bodies'].append(body)
    head['hits'] = [[myr(h[0]), int(h[1][1:]), int(h[2][1:]), round(h[3], 5), round(h[4], 5), round(h[5], 2)] for h in log['hits'] if h[1][0] == 'e']

    # 지구에 해당하는 천체: 끝까지 남은 안쪽 행성 가운데 가장 무거운 것(실제의 지구도 그렇다). 달을 만든 충돌은 그것이 겪은 마지막 거대 충돌로 본다
    last = sorted(log['rows'][-1], key=lambda r: r[1])
    earth = max(last, key=lambda r: r[4])[0] # 충돌해도 이름은 바뀌지 않는다(무거운 쪽이 남는다)
    big = [h for h in log['hits'] if h[1] == f'e{earth}' and h[4] >= .03]
    head['moon'] = dict(t=myr(big[-1][0]), into=earth, target=round(big[-1][3], 4), impactor=round(big[-1][4], 4), speed=round(big[-1][5], 2))
    head['left'] = [r[0] for r in last]
    head['final'] = [[round(r[1], 3), round(r[4], 3)] for r in last]
    head['made'] = dict(rocky=dict(seed=int(rs), n=len(series), close=int(sum(judge(log).values()))), end=myr(t[-1]))
    return head, out


def main(work, gs, rs, zero):
    zero = float(zero)
    out, head = [], {}
    put = lambda x: out.append(small(x))
    myr = lambda t: round(zero + t / 1e6, 6)
    runs = {r['name']: r for r in map(json.loads, open(work + '/giants.jsonl'))} # 같은 복제본을 다시 돌렸으면 나중 것
    line = runs[gs]
    planets = json.load(open(work + '/chain.json'))
    path = np.load(f'{work}/g{gs}.npy')
    lost = line['lost'] * 1e6
    # 불안정 앞뒤 50만 년은 2천 년마다, 튕겨 나가기 앞 5만 년은 5백 년마다, 나머지는 촘촘함이 시각에 비례하게
    keep = np.unique((np.concatenate([np.arange(0, 1e6, 1e4), np.geomspace(1e6, (len(path) - 1) * 100, 500), np.arange(max(0, lost - 5e5), lost + 5e5, 2e3), np.arange(max(0, lost - 5e4), lost, 5e2)]) // 100).astype(int))
    keep = keep[keep < len(path)]
    head['giants'] = dict(t=[myr(k * 100) for k in keep], bodies=[])
    for k in range(5):
        x = elements(path[keep, k], planets[k][0])
        n = int(np.isfinite(x[:, 0]).sum()) if np.isnan(x[:, 0]).any() else len(keep)
        body = dict(id=k, n=n, **{'from': 0}, mass=[[myr(0), round(planets[k][0] / 3.0034896e-6, 2)]])
        if n < len(keep): body['end'] = dict(t=myr(keep[n - 1] * 100))
        put(x[:n])
        head['giants']['bodies'].append(body)

    more, blocks = inner(work, gs, rs, zero)
    made = more.pop('made')
    head.update(more)
    out += blocks
    alive = sorted((k for k in range(5) if np.isfinite(path[-1, k, 0])), key=lambda k: elements(path[-1, k], planets[k][0])[0])
    assert len(alive) == 4 and alive[:2] == [0, 1], '목성과 토성이 안쪽 두 자리에 남지 않았다'
    head['final'] += sorted([round(float(elements(path[-1, k], planets[k][0])[0]), 2), round(planets[k][0] / 3.0034896e-6, 1)] for k in alive)

    disk = np.load(f'{work}/d{gs}.npy')
    pick = np.unique(np.concatenate([np.arange(0, 10), np.geomspace(10, len(disk) - 1, 120), np.arange(max(0, lost / 1e5 - 10), min(len(disk), lost / 1e5 + 30))]).astype(int))
    pick = pick[pick < len(disk)]
    head['disk'] = dict(t=[myr(k * 1e5) for k in pick], bodies=[])
    for i in range(disk.shape[1]):
        x = disk[pick, i]
        n = int(np.isfinite(x[:, 0]).sum())
        body = dict(id=i, n=n, **{'from': 0})
        if n < len(pick): body['end'] = dict(t=myr(pick[n - 1] * 1e5))
        put(x[:n])
        head['disk']['bodies'].append(body)
    head['made'] = dict(giants=line, rocky=made['rocky'], zero=zero, end=made['end'],
        tries=dict(giants=[len(runs), sum(r['why'] == '끝' for r in runs.values())], rocky=likeness(work)))
    save('system', head, out)


def rest(work, _):
    made = json.load(open(OUT + '/system.json'))['made']
    seeds = sorted(map(int, finished(work)))
    for k, seed in enumerate((s for s in seeds if s != made['rocky']['seed']), 2):
        save(f'run{k}', *inner(work, made['giants']['name'], seed, made['zero']))


{2: table, 3: rest, 5: main}[len(sys.argv)](*sys.argv[1:])
