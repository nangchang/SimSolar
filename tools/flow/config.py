"""행성별 값. 근거는 reference/README.md 11번."""
import os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
WINDS, TEX = ROOT + 'reference/winds/', ROOT + 'assets/textures/'
OUT = os.environ.get('FLOW_OUT', ROOT + 'public/flow').rstrip('/') + '/'
DAY = 86400.

PLANETS = {
    'jupiter': dict(
        name='jupiter', radii=(71492e3, 66854e3), omega=1.7585e-4, drift_deg_day=-0.36, grs_east_lon=38.2,
        frames=96, frame_hours=6, wind_smooth_deg=.3,
        Ld=1.8e6, stair=.4, step_max=5e-12, drag_days=15, dt_h=.5, snap_h=2, spin_days=20, overlap_days=6, seed=5, psi_unit=3e4,
        forcing=dict(every_h=3, count=110, radius_km=(350, 900), amp=1.3e-5,
                     lat_amp=[(-90, 1.6), (-60, 1.6), (-30, 1.1), (-10, .9), (-4, .5), (4, .5), (10, 1), (30, 1.1), (60, 1.6), (90, 1.6)],
                     regions=[dict(lon=(-60, -10), lat=(-18.5, -10), count=4, radius_km=(400, 900), amp=3e-5)]),
        # turn: 한 세대마다 지도를 돌리는 바퀴 수(배경, 난류 토막). 며칠 뒤 앞 구름이 흘러가 있을 자리에 같은 구름이 또 오지 않는 값으로 골랐다
        gen_days=1, age_spread=3, age_sharp=4, keep=.87, keep_deg=.5, patch_km=8000, turn=(7 / 24, 19 / 144),
        grs_turns=(5, 6), grs_tint=(.98, .9, .87),
        # look_km: 허블 지도(2025년)에서 잰 붉은 타원의 반지름. 나머지는 a_km, b_km 이 곧 그림의 타원이다
        vortices=[  # 대적점 말고는 원본 지도에 실제로 찍힌 타원의 자리. 흐름 좌표에서 평균류가 거의 0인 위도라 대적점과 함께 제자리에 머문다
            dict(name='GRS', lon=[0], lat=-22.5, a_km=6200, b_km=5650, q=1.08e-4, tau_h=5, look_km=(7100, 4825)),
            dict(name='BA', lon=[109], lat=-33.4, a_km=3600, b_km=2700, q=7e-5, tau_h=12),
            dict(name='S2', lon=[-42.5, -21.5, 15, 46, 83.5, 103, 155.5], size=[1, 1, .9, .6, .85, .8, 1.1], lat=-40.8, a_km=2300, b_km=2000, q=8e-5, tau_h=8),
            dict(name='S50', lon=[-104, 127.5], lat=-50.7, a_km=1900, b_km=1500, q=7e-5, tau_h=12),
            dict(name='barge', lon=[-151.5, -104, 32, 140], size=[1.1, .7, .8, .8], lat=15.6, a_km=2800, b_km=1400, q=5e-5, tau_h=12),
            dict(name='N18', lon=[-132, -60, 43, 157], size=[1, 1, .9, .8], lat=18.4, a_km=2600, b_km=1700, q=-6e-5, tau_h=12),
            dict(name='N38', lon=[-119.5, -6], size=[1, .9], lat=38.4, a_km=3400, b_km=1400, q=5e-5, tau_h=12),
            dict(name='N41', lon=[-118, -7], size=[.8, 1], lat=41.2, a_km=1900, b_km=1500, q=-6e-5, tau_h=12),
        ],
        width=4096, bend_px=.9, quality=88, limit_mb=60, epoch_ms=1765452720000,
        credit='Solar System Scope (CC BY 4.0, modified), NASA/ESA HST OPAL (PI Simon, CC BY 4.0), HST WFCJ zonal winds (Tollefson et al. 2017, CC BY 4.0)'),
    'saturn': dict(
        name='saturn', radii=(60268e3, 54364e3), omega=1.6378e-4, drift_deg_day=0,  # 육각형은 System III 에서 거의 정지
        frames=96, frame_hours=6, wind_smooth_deg=.3, hexagon=dict(lat=78, width_deg=6, round=26),
        Ld=2.2e6, stair=.4, step_max=8e-12, drag_days=9, dt_h=.5, snap_h=2, spin_days=20, overlap_days=6, seed=11, psi_unit=3e4,
        forcing=dict(every_h=3, count=75, radius_km=(400, 900), amp=5e-6,
                     lat_amp=[(-90, .8), (-60, 1), (-38, .7), (-22, .3), (0, .12), (22, .3), (38, .7), (60, 1), (74, .9), (80, .5), (90, .5)]),
        gen_days=.75, age_spread=1.5, age_sharp=8, keep=.8, keep_deg=.5, patch_km=10000, turn=(29 / 32, 7 / 32),
        vortices=[  # 평균류가 System III 에서 0인 위도의 고기압성 타원
            dict(name='N42', lon=[-70, 95], size=[1, .6], lat=42.4, a_km=2600, b_km=1900, q=-7e-5, tau_h=12, rgb=(228, 212, 176), alpha=.4, soft=(1.2, .1)),
            dict(name='S43', lon=[-150, -20, 60], size=[.6, 1, .75], lat=-42.7, a_km=2300, b_km=1700, q=7e-5, tau_h=12, rgb=(242, 231, 202), alpha=.45, soft=(1.2, .1)),
            dict(name='S70', lon=[20], lat=-70.2, a_km=1900, b_km=1500, q=7e-5, tau_h=12, rgb=(222, 212, 204), alpha=.4, soft=(1.2, .1)),
        ],
        width=4096, bend_px=.9, quality=94, limit_mb=30, epoch_ms=1789392660000,
        credit='Solar System Scope (CC BY 4.0, modified), NASA/ESA HST OPAL (PI Simon, CC BY 4.0), Cassini ISS zonal winds (Garcia-Melendo et al. 2011, NASA PDS 10.17189/1518962)'),
}
