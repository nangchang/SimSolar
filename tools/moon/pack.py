"""impact.py 의 결과를 화면이 읽을 public/moon/impact.json 과 impact.bin 으로 줄인다. 한 번이라도 겉에 드러나는 입자만 남긴다.
사용: uv run -q --no-project --with numpy --with scipy python tools/moon/pack.py <결과.npz> [폴더]
impact.bin(deflate): int16 자리와 온기 [4][프레임][입자](앞의 두 프레임으로 어림한 값과의 차이. 하위 바이트를 모두 적고 상위 바이트를 적는다),
  int16 처음 자리 [입자][4](제 천체의 반지름이 1, 넷째는 충돌체면 1), float32 원반 입자의 궤도 [원반 입자][6](a, e, 기울기, 승교점, 근점 편각, 평균 근점각)"""
import json, os, sys, zlib
import numpy as np
from scipy.spatial import cKDTree

G, M_KG, R_M, L_NOW, MOON = 19.977, 5.972e24, 6.371e6, 3.5e34, .0123       # 지금 지구와 달의 각운동량(kg m²/s), 달의 질량
FINE, EARTH, CUT = 1 / 512, .87 ** (1 / 3), 9.                             # 자리의 눈금, 화면의 지구 반지름(src/past/history.js 의 sizeAt), 계산을 재생하는 끝(시간)
KELVIN = [[0, 1500, 2500, 4000, 7000, 12000, 20000], [0, 0, .4, .8, 1.15, 1.5, 2]] # 온도 → 달아오른 정도. 1 을 넘으면 증기가 되어 하얗게 빛난다

src = np.load(sys.argv[1]); out = sys.argv[2] if len(sys.argv) > 2 else 'public/moon'
T, pick = src['t'], []
for k, t in enumerate(T): # 부딪칠 때는 촘촘히, 뒤로 갈수록 성기게
    if t <= CUT + 1e-6 and (not pick or t > T[pick[-1]] + (.05 if t < 0 else .025 if t < .5 else .05 if t < 3 else .1 if t < 6 else .3) - 1e-3): pick.append(k)
if T[pick[-1]] < CUT - .3: raise SystemExit('계산이 짧다')
T = T[pick]; X, V, U = (src[k][pick].astype('f8') for k in 'xvu'); m, body, mat = src['m'], src['body'], src['mat']
R = src['radius']; S = EARTH / R[0]; n = len(m); gap = np.cbrt(m[0] / .1516)

# 지구 핵의 무게중심을 원점으로 삼는다
c = np.median(X[-1], 1); core = (body == 0) & (mat == 1) & (np.linalg.norm(X[-1] - c[:, None], axis=0) < .7)
Xc, Vc = X[:, :, core].mean(2), V[:, :, core].mean(2); X -= Xc[:, :, None]; V -= Vc[:, :, None]
rest = np.where(body == 0, X[0] / R[0], (X[0] - X[0][:, body == 1].mean(1)[:, None]) / R[1])

# 끝의 궤도: 근점이 지구 밖이면 원반이다
r, v = X[-1], V[-1]; d = np.linalg.norm(r, axis=0); Mp = m[d < 1.1].sum()
for _ in range(40):
    E = .5 * (v ** 2).sum(0) - G * Mp / d; h = np.cross(r.T, v.T).T; a = -G * Mp / 2 / E; e = np.sqrt(np.maximum(0, 1 + 2 * E * (h ** 2).sum(0) / (G * Mp) ** 2))
    gone = E >= 0; disk = ~gone & (a * (1 - e) > 1.05); Mp = m[~gone & ~disk].sum()
hh = np.linalg.norm(h, axis=0); inc = np.arccos(h[2] / hh); node = np.arctan2(h[0], -h[1])
rv = (r * v).sum(0); mu = G * Mp; ec = 1 - d / a; es = rv / np.sqrt(mu * np.abs(a)); Ea = np.arctan2(es, ec)
nu = np.arctan2(np.sqrt(np.maximum(0, 1 - e * e)) * es, ec - e * e); lat = np.arctan2(r[2] / np.sin(inc), r[0] * np.cos(node) + r[1] * np.sin(node))
orbit = np.stack([a * S, e, inc, node, lat - nu, Ea - es])

shown, heat, loose = disk.copy(), np.zeros((len(T), n)), np.zeros((len(T), n))
K = U * (R_M / 3600) ** 2 / np.where(mat == 1, 600, 1100)                   # 온도의 어림(K)
for k in range(len(T)):
    x = X[k].T; far, near = cKDTree(x).query(x, 25, workers=-1); to = x[near[:, 1:]] - x[:, None]
    bare = np.linalg.norm((to / (far[:, 1:, None] + 1e-9)).mean(1), axis=1) > .36 # 이웃이 한쪽에만 있으면 겉이다
    shown |= bare; shown[near[bare, :7]] = True
    heat[k] = np.interp(K[k][near[:, :9]].mean(1), *KELVIN); loose[k] = np.clip((far[:, 8] / gap - 1.15) / 2, 0, 1)
order = np.r_[np.flatnonzero(shown & disk), np.flatnonzero(shown & ~disk)]; nd = int(disk.sum()); N = len(order)
P = np.round(X[:, :, order] * S / FINE).clip(-32767, 32767).astype('i4'); hot = np.round(heat[:, order] * 127).astype('i4') * 256 + np.round(loose[:, order] * 15).astype('i4') * 16
Q = np.concatenate([P.transpose(1, 0, 2), hot[None]])                      # [4][프레임][입자]
D = Q.copy(); D[:, 1] -= Q[:, 0]; D[:, 2:] -= 2 * Q[:, 1:-1] - Q[:, :-2]
D[3] = Q[3]; D[3, 1:] -= Q[3, :-1]
D = D.astype('i2').astype('<u2'); W = np.concatenate([np.round(rest[:, order] * 16384), body[order][None]]).T.astype('<i2')
raw = (D & 255).astype('u1').tobytes() + (D >> 8).astype('u1').tobytes() + W.tobytes() + orbit[:, order[:nd]].T.astype('<f4').tobytes()
os.makedirs(out, exist_ok=True); z = zlib.compress(raw, 9); open(f'{out}/impact.bin', 'wb').write(z)
L = (m * (X[-1][0] * V[-1][1] - X[-1][1] * V[-1][0]))[~gone].sum() * M_KG * R_M ** 2 / 3600 / L_NOW
head = dict(t=[round(float(t), 4) for t in T], count=N, disk=nd, step=FINE, size=round(float(gap * S), 5), mu=round(float(mu * S ** 3), 4),
            made=dict(particles=n, disk=round(float(m[disk].sum() / MOON), 2), theia=round(float(m[disk & (body == 1)].sum() / m[disk].sum()), 2), iron=round(float(m[disk & (mat == 1)].sum() / m[disk].sum()), 3), escaped=round(float(m[gone].sum() / MOON), 2), spin=round(float(L), 2)))
json.dump(head, open(f'{out}/impact.json', 'w'), separators=(',', ':'))
print({k: v for k, v in head.items() if k != 't'}, f'프레임 {len(T)}, {len(raw) / 1e6:.1f} MB → {len(z) / 1e6:.1f} MB')
