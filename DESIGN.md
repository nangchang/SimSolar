# 태양계 시뮬레이터 설계

브라우저 앱(Vite + three.js, 서버 없음). 천체의 위치와 자전은 브라우저에서 실시간으로 계산한다. 명왕성을 뺀 왜소행성, 혜성, 탐사선의 위치는 JPL Horizons에서 받아 둔 궤적을 읽는다. 목성·토성의 대기 흐름과 태양 자기력선은 이 Mac에서 미리 계산하고, 브라우저는 그 결과를 재생한다. 1900년보다 앞의 45억 년은 논문의 가설을 이어 그린 재구성이고(`src/past/`), 2100년보다 뒤의 1000조 년은 별의 진화 모형과 가설을 이어 그린 것이다(`src/future/`). 원자료 설명은 [reference/README.md](reference/README.md)에 있다.

## 지켜야 할 원칙

1. **모든 화면은 시각(`timeMs`)만의 함수다.** 프레임마다 쌓이는 상태를 두지 않는다. 날짜를 건너뛰든, 거꾸로 돌리든, 그 시각까지 재생하든 같은 그림이 나와야 한다. 예외는 카메라 조작(다가온 천체를 비켜서며 돌아간 방향도 남는다)과, 재생 속도에 따라 정해지는 것(너무 빠르면 흐름을 멈춘 그림으로 바꾸고, 태양 표면과 고리의 빠른 떨림을 잔잔하게 한다)뿐이다.
2. 관측값과 만들어 낸 값을 화면에서 구별한다(예: 플레어의 "GOES 기록"과 "통계로 생성", 탐사선의 추적 자료와 예측, 상상으로 그린 표면). 시간 막대 곁에는 지금 보는 것이 **실제 위치**, **이론**, **가설** 가운데 무엇인지 늘 나온다.
3. `assets/`, `reference/`는 원본이라 고치지 않는다. 앱이 쓰는 파일은 `tools/`의 스크립트가 `public/`에 만든다. 예외는 궤도·궤적 자료다. 원본이 저장소에 없어 `tools/prepare_orbits.py`가 JPL Horizons에서 받아 `public/probes/`, `src/dwarfs.js`, `src/comets.js`에 쓴다.
4. 경도 이동, 상하 반전, 위도 종류 변환은 전부 `tools/`에서 끝낸다. 앱 코드에는 천체별 방향 예외를 두지 않는다.

## 시간과 좌표

- `ms`: UTC 기준 epoch 밀리초(number). 실제 위치의 범위는 1900-01-01~2100-01-01(`MIN_MS`~`MAX_MS`)이다.
- **옛 시대**: `ms < MIN_MS`. 45억 6747만 년 전(`START_MS`)까지다. 이때는 `t`(첫 고체가 굳은 뒤 백만 년)로 바꾸어 쓴다(`myr`, `toMs`). 그만큼 먼 `ms`의 가장 작은 간격은 16초이고, `Date`와 Astronomy Engine에는 넘기지 않는다.
- **먼 미래**: `ms > MAX_MS`. 1000조 년 뒤(`END_MS`)까지다. `t`는 2100년부터 센 백만 년이다(`ahead`, `toMs`). `ms`의 가장 작은 간격은 76억 년 뒤에 32초, 끝에서 약 50일이다. 어느 시대인지는 `eraOf(ms)`로 묻는다.
- **화면 좌표(scene)**: 황도 J2000 (x, y, z) → three.js `(x, z, −y)`. 북쪽이 +y. 단위는 1,000km.
- **천체 고정 좌표(spin)**: +y 북극, +x 경도 0°(본초자오선), −z 동경 90°. 단위는 적도 반지름 1. 경도는 항상 동경(+). 태양의 경도는 카링턴 경도다. 하우메아는 세 축이 달라 +x가 긴 축, z가 중간 축이다. 탐사선은 +y가 주 안테나(파커는 방열판)이고 단위는 100km다.
- 정밀도: 위치는 JS의 배정도로 계산하고, 초점 천체의 위치를 뺀 값만 three.js에 넣는다. 셰이더에서 월드 좌표를 쓰지 않는다.
- 렌더러는 `logarithmicDepthBuffer: true`. `ShaderMaterial`을 직접 쓰면 `logdepthbuf_*` 조각을 넣는다.
- 위치는 기하학적 위치다(광행시간 보정 없음). 예외는 그림자를 드리우는 천체의 자리(`shadeKm`)뿐이다. 달에서 지구까지 빛이 오는 1.3초를 빼면 일식의 그림자가 약 35km 어긋난다.

## 텍스처 규약

앱이 읽는 모든 천체 지도: 정거원통 투영, **가운데가 경도 0°**, 왼쪽 끝 −180°, 동쪽이 오른쪽, 북쪽이 위, 세로축은 **행성표면위도(planetographic)**. `createBodyGeometry(극/적도 비)`의 uv가 이 규약과 맞는다. 예외: 지구·화성의 색 지도와 화성의 법선 지도는 원본의 행성중심위도를 그대로 쓴다(가장 크게 어긋나는 화성이 최대 0.34°). 색 지도는 sRGB, 법선·반사 지도와 속도장은 선형.

`public/textures/` (`_hi`는 원본 해상도 최대 8192×4096, 없으면 만들지 않는다. 기본판은 2048×1024)

- `mercury venus earth moon mars jupiter saturn uranus neptune io europa ganymede callisto`: `.jpg`, `_hi.jpg`. `callisto`는 원본이 너무 어두워 밝게 했다
- `ceres pluto charon haumea makemake eris`: `.jpg`, `_hi.jpg`. `ceres`는 흑백이다. 평균 밝기는 실제 반사율의 순서를 따르게 바꿨다. `pluto`와 `charon`은 흑백 지도에 저해상도 색 지도의 색조를 입혔고, 관측되지 않은 남쪽은 경계의 평균색 하나로 칠했다. `haumea`, `makemake`, `eris`의 무늬는 상상도다
- `earth_night`, `earth_clouds`, `earth_spec`: `.jpg`, `_hi.jpg` / `earth_normal`, `moon_normal`, `mars_normal`, `mercury_normal`: `.jpg`(2048), `_hi.jpg`(4096)
- `moon_relief.bin`, `mars_relief.bin`, `mercury_relief.bin`은 `createBodyGeometry`의 꼭짓점 순서로 북쪽부터 129행, 서쪽부터 257열의 부호 있는 16비트 정수(리틀 엔디언)를 담는다. 단위는 반지름의 백만분의 1이다. 법선 지도와 같은 고도 자료를 같은 배율(달 1.5배, 화성 3배, 수성 2.5배)로 과장해 겉면만 옮긴다. 궤도와 식 계산에는 원래 반지름을 쓴다.
- `ring.png`, `ring_hi.png`: 왼쪽 끝 69,200km, 오른쪽 끝 141,000km, RGBA. 밝기는 원본 그대로이고 색조는 B 고리의 평균색 하나로 맞췄다(원본은 옅은 곳이 보라색이다)
- `stars.jpg`(4096×2048), `stars_hi.jpg`(8192×4096): 이미 화면 좌표로 돌려 놓은 배경. `u = 0.5 + atan2(dir.z, dir.x)/2π`, `v = 0.5 + asin(dir.y)/π` (three.js `EquirectangularReflectionMapping`과 같다)
- `manifest.json`: `{ "<이름>": { "size": [w,h], "hi": [w,h] | null } }`

## 흐름 자료 규약: `public/flow/<jupiter|saturn>/`

- `frame_000.webp` … : 완성된 색 지도. 위 텍스처 규약과 같되 경도 0°는 "흐름 좌표"의 0°다.
- `meta.json`: `{ "width", "height", "frames", "frameHours", "epochMs", "lon0Deg", "driftDegPerDay", "velocity": { "file": "velocity.bin", "width", "height" }, "credit" }`
- 흐름 좌표 경도 λf 와 System III 동경 λ: `λ = λf + lon0Deg + driftDegPerDay × (ms − epochMs)/86400000`. 목성의 흐름 좌표는 대적점과 함께 움직인다(대적점이 늘 같은 λf에 있다).
- 프레임 번호: `x = (ms − epochMs)/(frameHours × 3600000)`, `i = floor(x) mod frames`, `f = x − floor(x)`. 마지막 프레임 다음은 0번이며 **이음매가 이미 프레임에 녹아 있어야 한다.**
- `velocity.bin`: 리틀 엔디언 float16, 행은 **남쪽부터**(텍스처 v=0이 남쪽), 화소마다 (du, dv) = 프레임 한 칸 동안의 이동량(uv 단위, 동쪽·북쪽이 +). 흐름 좌표 기준.
- 재생: `mix(frame[i](uv − f·d), frame[i+1](uv + (1−f)·d), f)`, `d = velocity(uv)`. 단순 섞기는 잔상이 남으므로 쓰지 않는다.
- 용량: 목성 60MB 이하, 토성 30MB 이하.

지구(`public/flow/earth/`, `tools/prepare_clouds.py`)는 같은 `meta.json`과 프레임 번호를 쓰되 다음이 다르다.

- `frame_000.webp` …: 구름의 짙기(0~1) 한 채널. 색이 아니라 투명도다. 경도는 땅에 붙은 경도이고 `lon0Deg`와 `driftDegPerDay`는 0이다.
- `velocity.bin`: int8. 프레임마다 다음 프레임까지의 움직임이 따로 있다: `frames`×`height`×`width`×(동쪽, 북쪽), 행은 남쪽부터. 정수 q는 `sign(q)·(q/127)²·velocity.full`(uv 단위)이다.
- 멈춘 그림은 0번 프레임이 아니라 텍스처 `earth_clouds`다.
- `epochMs`부터 아흐레는 그 날짜의 실제 구름이고, 마지막 하루는 되풀이의 처음으로 이어지느라 시작하기 전날의 구름이 섞인다. 날짜를 바꾸면 `src/main.js`의 `REAL_CLOUDS_END`와 `src/ui.js`의 문구도 고친다.
- 용량: 45MB 이하.

## 해류 자료 규약: `public/currents/`

`tools/prepare_currents.py`가 표류 부이의 관측으로 만든다. 4.1MB이고 지구에서 해류를 처음 켤 때 받는다.

- `earth.json`: 격자 `nx`×`ny`(1440×720, 0.25°), 정수 127의 속력 `full`(m/s), 한 해의 날수 `yearDays`, 관측의 첫해와 끝 해, 쓴 부이의 날수.
- `earth.bin`: int8. 행은 남쪽부터, 열은 180°W부터. 먼저 평균 유속 `ny`×`nx`×(동쪽, 북쪽), 이어서 계절 성분 `ny/2`×`nx/2`×(동쪽, 북쪽)×(1년 cos, 1년 sin, 반년 cos, 반년 sin). 정수 q는 `sign(q)·(q/127)²·full` m/s이다. 평균의 동쪽 값이 -128이면 땅이거나 관측이 모자란 칸이다.
- 계절의 각은 `2π × (1970-01-01부터의 날수) / yearDays`다.

## 조석 자료 규약: `public/tides/`

`tools/prepare_tides.py`가 NOAA STOFS-2D-Global의 결과로 만든다. 5.5MB이고 지구에서 조석을 처음 켤 때 받는다.

- `earth.json`: 격자 `nx`×`ny`(720×360, 0.5°), 바다 칸의 수 `cells`, 담긴 분조 `constituents`(M2, S2, N2, K1, O1), 분조마다 정수 127의 크기 `full`(수위 m, 동쪽 m/s, 북쪽 m/s), 담지 않은 분조를 미루는 비 `infer`(어느 분조에서, 크기의 비, 지각의 차이[도]).
- `earth.bin`: 먼저 바다의 비트 지도 `nx·ny/8`바이트(행은 남쪽부터, 열은 180°W부터, 낮은 비트부터). 이어서 int8로 분조마다 (수위, 동쪽, 북쪽)마다 (실수부, 허수부)를 바다 칸의 차례로 적는다. 정수 q는 `sign(q)·(q/127)²·full`이다.
- 수위와 유속은 `Σ Re(conj(진폭)·f·exp(i(V+u)))`다. V는 분조의 위상(세계시와 달·태양의 평균 황경), f와 u는 18.6년 주기의 보정이다. 수위는 평균 해수면에서, 유속은 수심 평균이다.

## 실시간 화면 자료 규약: `public/live/`

`tools/flow/live.py`가 행성(`jupiter`, `saturn`)마다 만든다. 격자는 2048×1024(적도에서 한 칸이 목성 약 220km, 토성 약 185km), 한 걸음은 30분이고 좌표는 그 행성의 흐름 좌표와 같다. 와도의 단위는 1e-5/s.

- `<행성>.json`: 격자, 걸음, 반지름, 감쇠, 붙들어 두는 소용돌이의 목록, 새로 넣는 작은 소용돌이의 통계.
- `<행성>.bin`: 위도마다(남쪽부터) float32 여덟 개(평균류[칸/초], 배경 와도, 속도 계수, 극의 감쇠, 삼중대각의 아래·위, F, 1/r²), 이어서 출발 와도 float16 2048×1024(모두 4.2MB). 토성(`hexagon: true`)은 끝에 float32로 위도마다의 유선함수, 그 동서 평균, 남북으로 미는 칸 수, 그리고 경도마다 육각형 변까지 거리의 편차가 붙는다(`dynamics.py`의 `hexagon_table`, `hexagon_shape`).
- 구름 그림은 `public/flow/<행성>/`의 프레임을 하루(네 장) 간격으로 쓴다.

### 실시간 태양의 자료 규약

`tools/live_sun.py`가 `reference/sun/`의 HMI 자기장 지도(카링턴 회전 2295)에서 만든다. 옮길 때 칸의 넓이로 평균해 알짜 자속이 0으로 남는다.

- `sun.json`: `{ "nx": 512, "ny": 256, "step", "epochMs" }`. `step`은 정수 하나의 크기(가우스)다.
- `sun.bin`: 리틀 엔디언 int16, nx × ny. 행은 남쪽부터, 위도 간격이 고르고, 가운데가 카링턴 경도 0°.

### 실시간 지구의 자료 규약

`tools/live_earth.py`가 만든다. 바다의 출발 상태는 `tools/live_earth_spin.mjs`가 `src/live/earth/sea.js`를 150년 돌려 얻는다. 행은 남쪽부터, 열은 경도 -180°부터다.

- `earth.json`: 출발 시각(`startMs`), 하늘의 격자(`air`, 512×256), 바다의 격자(`sea`, 1°, 72°S~66°N), 그때 있던 태풍(`storms`: 이름, 자리, 바람 m/s, 격자에 둘 강풍 반지름 km), 구름 그림의 수(`clouds`), 태풍 그림의 반지름(`stampKm`), 그리고 `fields`.
- `earth.bin`: `fields`에 적힌 차례로 이어 붙인 정수. 항목은 `[이름, 형식, 배, 처음, 개수]`이고 값 = 정수 × 배 + 처음이다. `start`, `climate`(출발과 9월 평년의 회전, 1e-5/s), `tx`, `ty`(바람이 바다를 끄는 힘, N/m²), `h`, `u`, `v`(바다의 출발 상태. m, m/s)는 int16, `sst`(°C), `land`, `wet`은 uint8이다. 이어서 3° 격자(`nino`의 `nx`×`ny`)의 `shearU`, `shearV`(8~10월 평년의 200hPa 바람에서 850hPa 바람을 뺀 것, m/s), `ninoShearU`, `ninoShearV`, `ninoSst`, `ninoCurl`(동태평양 수온 1°C마다 시어, 열대 평균보다 더 더워진 수온, 태풍을 미는 바람의 회전이 달라지는 만큼)이 int16, `births`(태풍이 생기기 쉬운 정도. `nino.index`의 수온마다 한 장)가 uint8이다. `nino.top`은 그 지도를 그릴 때 가장 짙게 할 값이다. 읽는 것은 `src/live/earth/data.js`.
- `earth_clouds_<번호>.webp`: 하루 간격의 구름 그림(2048×1024). 계산 속의 태풍은 실제와 다른 데로 가므로 그림 속의 태풍은 다른 날의 구름으로 지웠다.
- `earth_storm.webp`: 태풍의 구름(라가사, 512×512). 눈이 한가운데다.

## 태양 자료 규약: `public/sun/`

- `visible.jpg`(가시광), `aia_171.jpg`, `aia_193.jpg`, `aia_304.jpg`: 모두 흑백이고 색은 셰이더가 입힌다. 텍스처 규약과 같음. 가운데가 카링턴 0°. 빈 곳은 메워져 있다.
- `loops.json` + `loops.bin`: 자기장 지도(카링턴 회전 2295)에서 포텐셜 장으로 계산한 닫힌 자기력선. `loops.json`: `{ "count", "points", "rotation": 2295, "epochMs" }`. `loops.bin`: 리틀 엔디언 float32, `count × points × 4` = (x, y, z, 발자국 자기장 세기 가우스). 좌표는 spin(태양 반지름 1).
- `regions.json`: 활동 영역 목록 `[{ "lat", "lon", "flux" }]`(카링턴 경도, 통계 플레어의 위치용)
- `flares.json`: `{ "firstMs", "lastMs", "count", "startMin", "peakMin", "endMin", "flux", "lat", "lon", "stats" }`. 열마다 배열, 분은 `firstMs`부터. `lon`은 지구를 향한 자오선 기준(서쪽 +), 위치 없음은 `null`(전체의 44%). 원자료에 하늘 좌표만 있는 1,563건(X급 8건)은 같은 방향의 가장자리(±90°)에 놓은 근사값이다. `endMin` 없음은 `null`. `flux`에서 버림으로 구한 등급은 NOAA의 `flare_class`와 모두 같다.

## 궤도·궤적 자료 규약: `src/dwarfs.js`, `src/comets.js`, `public/probes/`

공통: 황도 J2000, km와 km/s. 시각은 J2000부터의 **TT** 날짜 수(Astronomy Engine의 `AstroTime.tt`)다. 매듭 사이는 위치와 속도로 3차 에르미트 보간한다(`trackAt`).

- `src/dwarfs.js`: 세레스, 하우메아, 마케마케, 에리스. `{ t0, step, pv }`, 등간격, 태양 중심. `pv`는 매듭마다 x, y, z, vx, vy, vz. 궤도선을 그릴 수 있게 1900~2100년의 앞뒤로 반 바퀴(적어도 5년)를 더 담는다. 만들 때의 오차 한도는 0.08′, 시험의 한도는 0.1′이다.
- `src/comets.js`: 핼리 혜성. `{ times, states }`, 간격은 오차로 고른다, 태양 중심. 1900~2100년만 담고, 위치 오차의 한도는 태양 거리의 1e-5이다. 궤도선은 자료가 아니라 그때의 타원으로 그린다.
- `tracks.json`: `{ "layout": { "count", "times", "states" }, "<탐사선>": { "start", "end", "forecast", "legs": [{ "center", "from", "to", "first", "count" }] } }`. `forecast` 뒤는 예측이나 계획이다(없으면 `null`). 날짜를 고른 근거는 [reference/README.md](reference/README.md) 16번에 있다. `first`와 `count`는 `tracks.bin`의 매듭 번호다.
- `tracks.bin`: 리틀 엔디언. float64 × count(시각) 다음에 float32 × count × 6(x, y, z, vx, vy, vz).
- `legs[0]`은 늘 전체 기간의 태양 중심 구간이다. 나머지는 행성(명왕성 포함)의 라플라스 영향권 안에 있는 동안의 행성 중심 구간이고, 시간순이 아니다.
- 매듭의 간격은 오차로 고른다. 위치 오차의 한도는 태양 중심 구간이 태양 거리의 1e-5, 행성 중심 구간이 행성 거리의 1e-3이고, 행성 반지름의 20배 안에서는 50km도 넘지 않는다. 행성 중심 구간은 속도 오차도 속력의 2% 안이다. 태양 중심 구간의 속도는 행성 곁에서 크게 틀리니 쓰지 않는다.
- 3초보다 가까운 매듭 쌍은 원자료가 끊긴 자리다. 위치는 그 사이에 건너가고 속도는 두 매듭의 값을 잇는다.
- 두 구간을 섞는 방법은 `src/probes.js`에, 기간과 한계는 [reference/README.md](reference/README.md) 16번에 있다.

## 탐사선 모형 규약: `public/probes/<model>.glb`

- +y가 주 안테나(파커는 방열판 바깥쪽), 원점은 본체 중심, 원점에서 가장 먼 점까지의 거리가 1.
- 1.5MB 이하, 삼각형 6만 개 이하, 그림은 JPEG 1024px 이하. 확장과 노드 변환이 없고, 모든 재질이 비금속에 불투명이다. 두께 없는 판만 양면이다. `tools/prepare_models.py`가 만들면서 검사한다.
- 보이저 1·2호와 파이어니어 10·11호는 한 파일을 함께 쓴다.
- 옆면이 캄캄하지 않게 제 색의 0.3배로 빛나게 한다(`patchCraft`). 0.45부터는 그늘진 면과 해를 받는 면이 비슷해져 납작해 보인다.

## 탄생 모드의 자료 규약: `public/birth/`

`tools/birth/`가 미리 계산해 만든다. 시각은 모두 백만 년이고 첫 고체(CAI)가 굳은 때가 0이다.

- `system.bin`: 리틀 엔디언 16비트 부호 없는 정수. 천체마다 기록 시각 수만큼 `a, e, i`가 이어진다. `a`는 0.05~2000 AU의 로그, `e`는 0~1, `i`는 0~π를 0~65535로 나눈 것이다. 순서는 `giants`, `rocky`, `disk`의 `bodies` 차례다.
- `system.json`: `giants`, `rocky`, `disk`마다 `t`(기록 시각)와 `bodies`(`id`, `from`과 `n`: 몇 번째 시각부터 몇 개, `mass`: 바뀐 시각과 지구질량으로 `giants`와 `rocky`에만 있다, `end`: 없어진 시각과 합쳐진 상대 `into`. 태양에 떨어졌으면 `sun`, 둘 다 없으면 튕겨 나간 것이다). `hits`는 `[시각, 남은 것, 없어진 것, 두 질량, 속도/탈출 속도]`, `moon`은 지구에 해당하는 천체가 겪은 마지막 큰 충돌, `final`은 끝의 `[a, 질량]`, `left`는 끝까지 남은 안쪽 천체의 `id`로 `final`의 안쪽 행성과 차례가 같다, `made.tries`는 `[계산한 수, 통과한 수]`. `made.giants`는 `giants.jsonl`의 줄을 그대로 옮긴 것이라 `t`와 `lost`가 기체가 걷힌 때(`made.zero`)부터 센 백만 년이다.
- `run2`~`run12`의 `.bin`과 `.json`: 다른 지구형 계산. `rocky`, `hits`, `moon`, `left`, `final`(안쪽만), `made.rocky`, `made.end`만 있고 형식은 `system.*`과 같다. 1번이 `system.*`에 든 결과다. 거대 행성과 바깥 미행성은 늘 `system.*`의 것을 쓴다(`combine`).
- 지구에 해당하는 천체는 끝까지 남은 안쪽 행성 가운데 가장 무거운 것이다. 달을 만든 충돌이 거대 행성의 장보다 뒤에 와야 장이 이어지는데, 이 규칙이면 12벌 모두 맞는다(`test/birth.test.js`가 확인한다).
- 궤도의 방향(승교점, 근일점)과 궤도 위의 자리는 싣지 않는다. 화면에서 보기용으로 돌린다. 부딪칠 천체는 그때 상대와 같은 쪽에 오도록 시작 자리를 고르고, 마지막 0.9초에 만날 때의 어긋남만큼 옮긴다(`main.js`). 태양에 떨어질 천체는 그때 근일점에 오게 하고 마지막 0.9초에 가운데로 옮긴다. 안쪽 천체와 튕겨 나가는 거대 행성의 `a, e, i`는 앞뒤 기록을 평균해 그리고, 끝까지 남는 안쪽 천체는 마지막 기록에서 멎는다(`orbits.js`).

## 달을 만든 충돌의 자료 규약: `public/moon/`

`tools/moon/pack.py`가 만든다. 단위는 지금 지구의 반지름과 시간(h)이고, 0은 두 천체가 닿는 때다. 원점은 지구 핵의 무게중심, z가 두 천체가 도는 축이다. 화면으로는 `(x, z, -y)`로 옮긴다.

- `impact.json`: `t`(프레임의 시각), `count`(입자 수), `disk`(원반에 남는 입자 수), `step`(자리의 눈금), `size`(입자를 그리는 크기), `mu`(지구의 중력 상수), `made`(계산한 입자 수, 원반의 질량과 달아난 질량(달=1), 원반에서 충돌체와 철의 비율, 각운동량(지금의 지구와 달=1)).
- `impact.bin`: deflate로 줄인 리틀 엔디언. 차례로 자리 x, y, z와 온기의 int16 `[4][프레임][입자]`(하위 바이트 전부, 상위 바이트 전부), 처음 자리와 천체의 int16 `[입자][4]`, 원반 입자의 궤도 float32 `[원반 입자][6]`(a, e, 기울기, 승교점, 근점 편각, 평균 근점각). 자리는 앞의 두 프레임을, 온기는 앞 프레임을 이은 값과의 차이다. 온기의 상위 바이트는 달아오른 정도(127이 1), 그 아래 4비트는 성긴 정도다. 푸는 함수는 `src/birth/impact.js`의 `unpack`.
- 원반에 남는 입자가 앞에 온다. 한 번이라도 겉에 드러나는 입자만 싣는다. 속에만 있던 입자는 없다.
- 충돌하기 전의 길(`approach`)과 두 천체의 크기(`TARGET`, `THEIA`)는 `src/birth/model.js`에도 있다. 계산을 바꾸면 함께 맞춘다. 어긋나면 `FROM`(-0.1시간)에서 천체의 원래 모습이 입자로 바뀔 때 튄다(`test/impact.test.js`가 확인한다).

## 배율

식은 `src/scale.js`의 주석에 있다. 크기 배율 1, 거리 지수 1이면 모두 정확히 실제 위치다.

- 왜소행성과 혜성의 핵은 고른 배율 그대로 커진다. 꼬리와 코마는 크기 배율과 상관없이 거리 배율만 따른다. 카론은 다른 위성과 같은 식을 따른다.
- 탐사선은 배율과 상관없이 늘 반지름 100km로 그린다. 실제의 약 6,700~48,000배다.
- 커진 천체 속으로 탐사선이 들어가지 않게 바깥으로 민다. 천체 곁에서는 거리 압축을 되돌려 위성과 같은 식으로 놓고, 멀어질수록 줄여 껍질의 경계에서 0이 되게 한다. 행성의 껍질은 겹치지 않아 한 번에 한 행성만 민다.
- 배율이 크면 행성 곁의 궤도가 한 원으로 눌리고, 예전에 행성을 지나온 길도 그 자리에서 갈고리처럼 휜다. 그래서 사건 단추는 배율을 100 이하로 낮추고, 10을 넘으면 정보 창에 그렇게 적는다(10 이하에서는 휜 것이 눈에 띄지 않는다).
- 옛 시대에는 이웃 행성과의 한계를 그 시각의 궤도로 다시 구한다. 1900년에 지금의 값과 같아진다.
- 먼 미래에는 그 한계를 태양이 가벼워져 넓어진 비(`room`)만큼 늘린다. 태양의 배율은 부풀수록 줄어 지금의 66배가 되면 1이다. 그래서 태양이 궤도에 닿는 때와 행성이 삼켜지는 때가 화면에서도 맞는다.
- 위성과 모행성의 그림자는 배율을 쓰지 않고 실제 km와 반지름으로 구한다(`scene.js`의 `drawShade`). 화면에서는 위성의 거리가 행성의 크기에 비해 눌려 있어, 그 자리로 구하면 그림자의 축이 행성 중심으로 끌려간다. 그림자가 다른 곳에 지고, 없어야 할 때도 생긴다(2024년에 달 그림자의 축이 지구에 닿는 것이 2번에서 13번이 된다). 대신 크기 배율이 1보다 크면 가리는 천체와 그림자가 한 줄로 보이지 않고, 정보 창에 그렇게 적는다. 일식과 월식 단추는 배율을 1로 바꾼다.
- 알려진 한계: 목성의 껍질이 세레스 궤도까지 덮어, 세레스 바로 곁을 지나는 탐사선을 넣으면 자리가 어긋난다. 지금의 8대는 해당하지 않는다.

## 모듈

| 파일 | 내보내는 것 |
|---|---|
| `src/bodies.js` | `BODIES`(왜소행성은 `kind: 'dwarf'`) · `PROBES` 탐사선 표(`kind: 'probe'`, 모형, 질량, 사건, 대표 장면). 자료가 있는 기간에만 위치가 있어 따로 둔다 · `COMETS` 혜성(`kind: 'comet'`). 1900~2100년에만 위치가 있어 따로 둔다 · `GONE` 옛 시대에만 있던 천체(`kind: 'gone'`) · `BODY` 넷을 합친 것 · `blockers(id)` 그 천체에 그림자를 드리울 수 있는 천체들. 명왕성과 카론은 방향이 1~2° 어긋나 뺀다 · `RING_KM`, `MIN_MS`, `MAX_MS` |
| `src/about.js` | `ABOUT` 천체와 혜성과 탐사선마다의 소개 글. 정보 창의 표 위에 보인다. 1900~2100년 어느 날짜에서도 맞게 쓴다 |
| `src/geo.js` | `latLonToVec`, `createBodyGeometry` |
| `src/patch.js` | `addPatch(material, key, fn)`: `MeshStandardMaterial` 셰이더를 함께 고치는 방법 |
| `src/state.js` | `createState`, `DEFAULTS` · `hasFlow(id)` · `surfaceRate(state)` 표면 시점에서 지금 보는 흐름에 알맞은 속도 · `boostRate(state)` 표면 시점으로 목성·토성에 들어갈 때 속도를 6시간/초로, 지구의 해류를 볼 때 10일/초로 올리고, 조석을 볼 때 1시간/초로 맞추고(6시간/초보다 빠를 때만 낮춘다), 나올 때 되돌린다. `timeMs`와 `covered`(패널이 가린 자리), `room`(메뉴가 비워 둔 자리)은 알림 없이 직접 고친다 |
| `src/ephemeris.js` | `positionKm(id, ms)` 태양 중심 황도 J2000 `[x,y,z]` km · `relativeKm(id, ms)` 모천체 기준 · `orientation(id, ms)` spin→scene 쿼터니언 `[x,y,z,w]` · `shadeKm(id, by, ms)` `id`에 닿는 햇빛을 `by`가 가린 자리(`id` 중심 기준) · `AIR_KM` 월식에서 지구 반지름에 더하는 대기의 두께 · `orbitPathKm(id, ms, n)` 모천체 기준 한 공전 궤도 `Float64Array(3n)` · `subsolarLonLat(id, ms)` `[동경, 행성중심위도]` · `sunL0(ms)` 지구를 향한 카링턴 경도 · `velocityKms(id, ms)` 모천체 기준 속도 · `info(id, ms)` `{ distSunKm, distEarthKm, speedKms }`. 탐사선은 `speedKms`가 태양 기준이고 `near`(영향권 안의 행성 `{ id, distKm, speedKms }` 또는 `null`)가 더 있다. 탐사선의 `positionKm`, `orientation`, `info`는 자료를 받기 전이거나 기간 밖이면 `null`이다 · `memo(fn)` 천체마다 마지막 시각의 결과 하나를 기억하는 `(id, ms)` 함수 (three.js와 DOM을 쓰지 않는다) |
| `src/dwarfs.js`, `src/comets.js` | `DWARF_TRACKS`, `COMET_TRACKS`. 만들어진 파일이라 손으로 고치지 않는다 |
| `src/track.js` | `trackAt(times, states, first, count, tt)` → `[x, y, z, vx, vy, vz]` 또는 기간 밖이면 `null` · `unpackGrid`, `unpackTracks` |
| `src/probes.js` | `loadProbes(baseUrl)` · `probeSpan(id)` `{ startMs, endMs, forecastMs }` · `probeState(id, ms)` `{ pos, vel, near }`. 둘 다 자료가 없으면 `null` · 시험용 `useProbes` · 궤적선용 `probeHost`, `probeNodes`, `smooth`, `toMs` |
| `src/eclipses.js` | `nextEclipse(kind, ms, dir, seen)` → `{ ms, name }` 또는 `null`. 이전·다음 일식(`solar`)과 월식(`lunar`)이 최대인 때 · `shadowSpot(ms)` 달 그림자의 축이 지구에 닿는 방향 |
| `src/scale.js` | `scaledRadii(opts, ms)` → `{ id: 적도 반지름 km }` · `scaledPositionKm(id, ms, opts)` 태양 중심 · `scaleRelative(id, vecKm, opts, ms)` 궤도선용. `opts = { sizeScale, distPower }` · `scaleProbe(p, rel, opts)` 탐사선 밀어내기. `scaledPositionKm`도 탐사선이 기간 밖이면 `null` · `keepSunView(d, a, b)` 배율을 바꾼 뒤 태양을 보는 거리 |
| `src/tail.js` | `createNucleus(ratio)`, `patchNucleus(material)` 핵과 표면의 결 · `createTail(item, mesh, glow, toScene)` → `{ reach, act, side, update(ms, opts, here), face(away, px) }` 분출과 코마, 꼬리 · `tailAt(id, ms)` 꼬리의 줄(태양 중심 km) 또는 3 AU 밖이면 `null` · `grainAt`, `activity`, `AGES` |
| `src/trail.js` | `createTrail()` → `(id, ms, opts)` → `{ count, points, alpha }` 또는 `null`. 초점을 둔 탐사선이 지나온 길과 갈 길 |
| `src/craft.js` | `createCraft({ renderer, scene, camera, baseUrl })` → `async (이름)` → 탐사선 모형. 못 받으면 다음에 고를 때 다시 받는다 |
| `src/flight.js` | 카메라가 날아가는 길. `flightAt`, `turnTo`, `unwrap` · `gaze`, `carry` 같은 천체 둘레를 돌 때 천체를 가운데에 두는 자세 · `clearLift(…)` 다른 천체를 비켜 갈 각도 · `dodge(eye, bodies, flying)` 다가오는 천체를 비켜선 눈의 자리 · `hidden(eye, bodies)` 앞이 가렸는가 · `beside(…)` 곁의 행성이 뒤에 함께 보이게 탐사선을 볼 방향 |
| `src/roam.js` | 자유 비행의 조작. `createPilot({ canvas, state, radPerPx })` → `{ moving, start(quat), step(rig, gap, dt) }` · `anchorOf(list, now)` 함께 움직일 천체 · `stride(gap, speed, dt)` 갈 거리 |
| `src/scene.js` | `createScene({ canvas, state, onPick })` → `{ renderer, scene, camera, controls, bodies, update(ms), pick(x, y), lookAt(id, dir, radii, onBody), shot(), overview(), loadModel(id), ready, flying, moving, anchor }`. `flying`은 카메라가 천체에서 천체로 날아가는 중인지, `moving`은 자유 비행의 키를 누르고 있는지다. `anchor`는 자유 비행에서 다음 프레임에 초점으로 삼을 천체이고, `main.js`가 그리기 전에 `state.focusId`에 넣는다. `onPick(id)`은 화면에서 천체를 골랐을 때 부른다. `shot()`은 지금 구도를 `[경도, 위도, 거리]`로 주고, `lookAt(id, latLonToVec(위도, 경도), 거리, 표면 시점인가)`이 되돌린다. 거리는 반지름의 배수이고 화면 비율의 몫을 빼서, 세로 화면에서 열어도 같은 크기로 보인다. `loadModel`은 탐사선 모형을 받아 붙였는지를 `true`/`false`로 주고, `lookAt`도 그 결과를 돌려준다. `bodies`: `Map(id → { group, spin, mesh })`, 탐사선은 없다. `group`은 위치만, `spin`은 자전과 크기(적도 반지름 1), `mesh`는 표면. `ready`는 실패해도 거절하지 않고 모두 받았는지를 `true`/`false`로 준다(`flow.js`, `sun.js`도 같다) |
| `src/currents.js` | `createCurrents({ parent, count })` → `{ update(ms, rate, on, 화면 크기), ready, filling }`. 지구의 `spin`에 붙는 선 14,000개(휴대기기 6,000개). 점마다 80일을 흐르고 새 자리에서 다시 난다. 나는 때와 자리와 길이 날짜만으로 정해지므로 원칙 1을 지킨다. 길은 날 때 한 번 구해 텍스처에 하루에 한 점씩 적고, 꼬리는 셰이더가 그 위에서 자른다. 날짜를 건너뛰면 프레임마다 8ms(느린 기기에서는 프레임의 3분의 1)씩 나눠 다시 구하고(`filling`), 그동안 못 구한 것은 감춘다. 90일/초부터 옅어져 180일/초에서 사라진다 · `RAMP` 속력과 빛깔 · 시험용: `readField`, `drift`, `lifeOf` |
| `src/tides.js` | `createTides({ parent, geometry, water, most })` → `{ update(ms, rate, on, 화면), ready, at(경도, 위도, ms) }`. 바다에 수위를 칠하는 구와, 조류의 화살(휴대기기 9,000개, 그 밖에는 40,000개까지)을 지구의 `spin`에 붙인다. 셰이더가 분조마다의 진폭에 그 때의 위상을 곱해 더하므로 CPU는 프레임마다 복소수 다섯 개만 구한다. 화살의 간격은 화면에서 30px 안팎이 되게 0.5°~8°에서 고른다. 12시간/초부터 옅어져 24시간/초에 사라진다 |
| `src/shading.js` | 지구의 밤과 바다, 구름, 토성과 고리의 그림자, 위성과 모행성의 그림자(`patchShade`), 대기 테두리, 탐사선 모형과 궤적선의 셰이더 |
| `src/ringIce.js` | 토성 고리 근접 시 보이는 얼음 조각과 고운 입자 무늬의 차등 공전 |
| `src/upload.js` | `loadImage(url, strips)`, `open(src)`, `upload(renderer, tex, image, stale)`: 큰 그림을 워커에서 띠로 잘라, 화면이 멈추지 않게 나누어 올린다 |
| `src/flow.js` | `createFlow({ id, mesh, renderer, baseUrl })` → `{ ready, update(ms, rate), failing() }`. 메시 재질에 `addPatch`로 붙는다. `ready`는 텍스처 한도가 작아 흐름을 쓸 수 없으면 `null`이다. `update`는 지금 그림이 다 갖춰졌는지를, `failing`은 그 프레임을 받지 못해 다시 받는 중인지를 돌려준다. `rate`가 무한대면(보고 있지 않은 행성) 멈춘 그림 한 장만 남기고 프레임을 놓는다. 시험용: `frameAt`, `lonShift`, `flowWeight`, `framesToLoad` |
| `src/clouds.js` | `cloudUniforms()`, `CLOUD_GLSL`의 `cloudAt(멈춘 그림, 자리)` · `readMoves` 지구의 구름. 구름층(`patchClouds`)과 땅에 지는 구름의 그림자(`patchEarth`)가 같은 값을 읽는다. 프레임은 `createFlow({ uniforms })`가 받아 채운다 |
| `src/flares.js` | `loadFlares(baseUrl)` → `{ active(ms), next(ms, dir, minFlux, seen), show(i), chart }`. 원소: `{ startMs, peakMs, endMs, label, flux, lat, lon(카링턴), hasLocation, source: 'GOES' \| '통계', level(0~1) }`. `next`는 위치 기록이 없는 플레어도 시간순으로 준다. `seen`(방금 찾아간 플레어의 최대 시각)을 주면 재생하면서 이전·다음을 눌러도 같은 플레어에 갇히지 않는다 · `mapAges(ms, epochMs)` 태양 지도를 차등 회전으로 얼마나 밀어 읽을지 · `flareLabel`, `flareLevel`, `buildFlares` |
| `src/butterfly.js` | 태양 정보 창의 나비 그림. `drawButterfly(canvas, chart, width)`, `pick(chart, x, y, width)` 누른 자리의 M급 이상, `timeline(chart, width)` 시각의 가로 자리. `chart`는 `flares.js`가 준다: `years`(해마다 기록된 건수)와 `spots`(위치가 기록된 것만). 위치가 기록된 비율이 해마다 달라서(2016년까지 약 36%, 2018년부터 97% 이상) 건수를 막대로 따로 그린다. 통계로 만든 플레어는 넣지 않는다 |
| `src/sun.js` | `createSun({ renderer, spin, mesh, state, flares, baseUrl })` → `{ ready, update(ms), failed }`. 지금 보는 파장의 지도를 먼저, 나머지와 고리를 그 뒤에 따로따로 받아 붙인다. 고른 파장을 아직 받는 중이면 앞의 파장을 그대로 보여 준다. `failed`는 못 받은 파장의 `Set` |
| `src/lang.js` | 화면의 언어(한국어, 영어). `L(ko, en)` 문구 · `LANG`, `EN` · `plural(count, word)` · `langLink`, `setLangLink(root, query)` 언어를 바꾸는 단추. 언어는 페이지를 열 때 `?lang=`, 저장된 선택, 브라우저 언어 차례로 정하고, 바꾸면 다시 연다. **글을 더하거나 고칠 때는 두 언어를 함께 쓴다.** HTML에 적힌 글의 영어는 `data-en`에 둔다. 근거의 종류(`측정`, `모형`, `가설`, `보기용`)와 플레어의 `통계`는 열쇠라서 영어에서도 그대로다. 빠뜨린 영어는 `test/english.test.js`와 `tools/check.mjs`가 찾지만, 받기에 실패했을 때처럼 드물게 뜨는 알림은 둘 다 보지 못한다 |
| `src/ui.js` | `createUI({ root, state, actions })` → `{ update(ms, extra), notify(text) }`. `extra()`는 정보 창을 다시 쓸 때(0.1초마다)만 불리고 `{ info, span, probesFailed, probesHere, flares, chart, flareNote, failedBands, flowStill, sizeTimes }`를 준다 · `SIGHTS` 볼거리 11개. 주소로 열고, 화면에 그 일이 보이는 것만 담는다 · 시간 속도와 숫자 표기, 탐사선 기간과 안내문 함수들 |
| `src/menu.js` | 다섯 화면이 함께 쓴다. `appTools` 언어와 메뉴 숨기기 단추, `createMenu(ui, onChange)` → `{ hidden, room() }` 메뉴를 숨기는 단추와 메뉴가 비워 둔 자리 · `centerOf(room, width, height)` 천체를 둘 자리 · `createAim(glide)` → `aim(camera, room, width, height)` 카메라가 보는 점을 그 자리에 비치게 한다. 화면의 가운데가 천체의 가운데가 아니므로, 화면의 자리를 구할 때는 돌려받은 `[x, y]`를 쓴다 |
| `src/main.js` | 전부 연결. 주소 매개변수 `t`(ISO 시각), `past`, `future`(백만 년. `t`보다 먼저다), `focus`, `view`, `cam`, `rate`, `play=0`, `size`, `dist`, `band`, `ui=0`. `actions.copyLink`가 지금 장면을 이 값들로 적는다. `cam`이 있으면 자료를 다 받거나 화면에 손댈 때까지 시간을 세워 둔다. 준비되면(탐사선에 초점이 있으면 그 모형까지) `window.__ready = true`, `window.__sim = { state, … }`. 천체로 갈 때는 `actions.focus(id)`를 쓴다. `state`의 `focusId`만 바꾸면 모형을 받지 않는다. 잘못된 값과 빈 값은 버린다. `rate=0`은 멈춘 채로 연다 |

옛 시대. `src/ephemeris.js`와 `src/scale.js`가 `ms`를 보고 여기로 넘어오므로, 부르는 쪽은 시대를 가리지 않아도 된다. 다만 `info`, `velocityKms`, `subsolarLonLat`, `sunL0`은 1900년 뒤에만 맞고, `scaledRadii`와 `scaleRelative`는 `ms`를 주지 않으면 1900년의 값을 준다. 아직 없거나 사라진 천체의 위치는 `null`이다.

| 파일 | 내보내는 것 |
|---|---|
| `src/era.js` | `PAST`, `AHEAD` 이름이 같은 함수를 내는 두 시대(`t`, `toMs`, `line`, `secondsAt`, `advance`, `exists`, `orbit`, `sizeAt`, `massAt`, `fadeAt`, `stageAU`. `edge`는 실제 위치와 맞닿는 때) · `eraOf(ms)` 둘 중 하나, 1900~2100년이면 `null` |
| `src/past/clock.js` | `myr(ms)`, `toMs(t)`, `isPast(ms)` · `line` 장마다 흐르는 빠르기가 다른 시간 막대 · `advance(ms, 초, 배속)` 재생 · `secondsAt(t)` 막대의 처음부터 재생에 걸리는 초 · `IMPACT`, `SHAKE` |
| `src/past/history.js` | 천체마다 생긴 때와 궤도가 옮겨 간 표(`HISTORY`) · `exists(id, t)`, `bornAt(id)` · `orbit(id, t, end)` 그때의 궤도 요소(`end`는 1900년의 접촉 궤도) · `massAt`, `sizeAt` 지금에 대한 비 |
| `src/past/look.js` | `createLook(id, material)` → `(face 또는 null) => void`. 옛 표면을 덮는 셰이더 조각이고, `null`이면 지금 화면과 화소까지 같다. 먼 미래도 이것을 쓴다 · `faceAt(id, t)` 그때의 모습 |
| `src/past/curve.js` | `curve(x, y)` 점을 지나는 단조 곡선. 두 시대의 표를 잇는다 |
| `src/past/stage.js` | 구름, 원반, 미행성, 달을 만든 충돌. 옛 시대에 처음 들어갈 때 만든다 · `impact` 충돌 자료의 상태(`loading`, `ready`, `failed`) · `covers(t)` 지구와 테이아를 입자로 그리는 동안인지 |
| `src/past/text.js` | 장과 천체마다의 설명(`STORY`, `CLAIMS`)과 근거의 종류 · `EVENTS` 바로 갈 수 있는 사건. 때는 `look.js`와 `history.js`가 그 일을 그리는 동안에 있어야 하고, 설명 글에 적은 때와 같아야 한다 · `sureAt(t)` 실제 위치, 이론, 가설 |

먼 미래. 옛 시대와 같은 식으로 넘어온다. 사라진 천체의 위치는 `null`이다.

| 파일 | 내보내는 것 |
|---|---|
| `src/future/clock.js` | `ahead(ms)`, `toMs(t)` · `line`, `advance`, `secondsAt`은 옛 시대와 같다 · `DRY`, `SPENT`, `TIP`, `BARE`, `END` 줄거리의 고비 |
| `src/future/sun.js` | `sunAhead(t)` → `{ R, L, M, T }`. 지금의 배수와 K |
| `src/future/history.js` | 천체마다 사라지는 때와 궤도의 변화(`STORY`) · `goneAt(id)`, `eatenBy(id)` 삼킨 천체 · `leaving(id, t)` 떠나는 모습을 그리는 동안 · `room(t)` · `placeKm`, `spinAt` |
| `src/future/look.js` | `faceAt`, `extrasAt` 표면, 구름, 고리 · `sunFace(t)` 태양의 빛깔과 무늬 · `lightAt(t)`, `starsAt(t)` 행성을 비추는 빛과 별 배경의 밝기 |
| `src/future/stage.js` | 적색거성의 바람과 행성상성운. 먼 미래에 처음 들어갈 때 만든다 |
| `src/future/text.js` | `src/past/text.js`와 같다 · `momentText(t)` 빠르게 바뀌는 동안 그 일을 기준으로 센 때 |

탄생 모드(`birth.html`)는 본 화면과 다른 페이지다. `src/style.css`와 `src/keys.js`, 그리고 `src/birth/`에서 `main.js`, `story.js`, `text.js`, `ui.js`를 뺀 모두를 본 화면과 함께 쓴다. 고치면 두 화면을 모두 본다.

| 파일 | 내보내는 것 |
|---|---|
| `src/birth/story.js` | `chaptersOf({ lost, moon, end })` 장마다의 시각, 길이, 카메라 거리 |
| `src/birth/timeline.js` | `createTimeline(chapters)` → 막대의 자리(0~1)와 시각을 오간다 |
| `src/birth/model.js` | 구름, 태양, 원반, 거대 행성의 성장. 모두 시각만의 함수다 |
| `src/birth/orbits.js` | `decode(head, buffer, turnAt)` 묶은 자료를 푼다 · `combine(first, other)` 안쪽 행성만 다른 결과로 바꾼 머리 자료 · `giantRoles(giants)` 결과를 보고 천왕성, 해왕성, 튕겨 나간 행성을 가린다 · `place(o, mean)` 궤도 요소에서 자리로, `onOrbit(o)(mean)` 같은 궤도의 여러 점 · `eccentric(mean, e)` 이심 근점각 |
| `src/birth/shaders.js`, `gas.js`, `bodies.js`, `moon.js` | 구름·원반·분출류, 태양·행성·궤도선·미행성, 달을 만든 충돌 장면 |
| `src/birth/impact.js` | `loadImpact(base)`, `unpack(head, buffer)` 충돌 자료 · `createImpact({ renderer, parent, random, base, data, clock })` → `{ covers(h), update(h, …), prepare(camera) }`. 입자의 겉면을 화면 크기의 그림에 세 번에 나누어 그리므로 본 화면을 그리기 전에 `prepare`를 부른다. 두 화면이 함께 쓴다 · `createRock` 녹은 암석의 겉모습 |
| `src/birth/words.js` | `num`, `yearsText`, `ageText`, `sinceText` 숫자와 때의 표기 · `KIND` 근거의 종류 · `badge`, `claimHtml`, `rowsHtml`, `ticksHtml`, `drawPlay` 두 조작 화면이 함께 쓰는 HTML 조각과 재생 단추 · `NARROW` 패널이 서랍이 되는 화면의 조건. `text.js`와 `ui.js`가 본 화면으로 딸려 가지 않게 아무것도 불러오지 않는다 |
| `src/birth/text.js`, `ui.js`, `main.js` | 설명과 출처, 조작 화면, 전부 연결. 주소 매개변수 `t`(백만 년)를 주면 그 시각에 멈춘 채 열고, `run`(결과의 번호)만 주면 `rocks` 장부터 재생한다. 결과를 바꿀 때는 페이지를 다시 연다. `allHtml`은 모든 결과의 안쪽 행성을 한 줄씩 그린 것이고, 창을 처음 열 때 `run2.json`~`run12.json`을 받는다. `window.__birth` |

실시간 지구(`earth.html`), 목성(`jupiter.html`), 토성(`saturn.html`), 태양(`sun.html`)도 다른 페이지다. 목성과 토성은 스크립트가 같고 `<body data-planet>`으로 행성을 고른다. 태양과 지구는 푸는 것이 달라 `src/live/sun/`, `src/live/earth/`에 따로 있고, 무대와 조작 화면만 함께 쓴다. 페이지를 나눠 두면 행성을 바꿀 때 앞 행성의 GPU 메모리가 비워진다. 고른 조명이라 토성의 고리와 본체가 서로 드리우는 그림자는 없다. 원칙 1의 예외로, 앞 상태에서 다음 상태를 이어 계산한다. 그래서 날짜와 이어지지 않고 앞으로만 흐른다. `src/style.css`, `src/keys.js`, `src/geo.js`, `src/patch.js`, `src/shading.js`의 `patchMatte`와 `createRing`, `src/upload.js`, `src/birth/words.js`를 다른 화면과 함께 쓴다.

| 파일 | 내보내는 것 |
|---|---|
| `src/live/fluid.js` | `createFluid(renderer, head, buffer)` → `{ step(fresh, calm), work(share, fresh), add(patches), reset(), state, psi, vel, traces, hour }`. `tools/flow/dynamics.py`의 계산을 셰이더로 옮긴 것이라 한쪽을 고치면 다른 쪽도 고치고 `compare_live.mjs`로 견준다. 경도는 푸리에 변환, 위도는 순환 축약으로 풀어 되풀이해 맞추는 과정이 없다. 와도가 실수라 이웃한 두 위도를 복소수 하나로 묶어 변환한다(`psi`도 그렇게 묶여 있다). `state`, `vel`의 0번은 화면에 보이는 지금, 1번은 만드는 중인 다음 걸음이고, `work(share)`가 한 걸음을 여러 프레임에 나눠 만든다. `traces`는 구름이 태어난 뒤로 흘러온 거리이고 한 시간(`hour` 걸음)에 한 번만 옮긴다 토성의 육각형은 멈춰 있는 배경(유선함수와 배경 와도)으로 더한다 · `hexagonField(head, buffer)`, `randomPatches(forcing, random)` |
| `src/live/clouds.js` | `createClouds(renderer, fluid, head, planet)` → `{ mesh, step(), work(share), update(part), loading }`. 세 세대의 그림을 `traces`로 읽어 섞는다. 색을 옮기지 않으므로 그림이 번지지 않는다. 그림 한 화소(110km)보다 가는 결은 같은 그림에서 띠의 경계가 적은 위도(`GRAIN`)를 8배 촘촘하게 읽어 얹은 보기용이다 · `ageOf(k, hours)`, `birthAt(hours)` |
| `src/live/stage.js` | 실시간 화면 넷이 함께 쓰는 무대. `createStage({ renderer, canvas, scene, mesh, eye, state, room, tap, advance, draw, after })` 카메라, 누르기, 프레임 돌리기 · `openRenderer`, `launch`, `get` 준비와 실패 안내 |
| `src/live/sun/flux.js` | `createFlux(head, seed)` → `{ advance(days), add(groups), field(), mean(from, to), reset() }`. 표면 자속 수송 모형. 자전, 극 쪽 흐름, 확산이 위도에만 달려 있어 경도 파수마다 따로 풀린다. 위도는 음해법이라 극에서도 안정하고, 흐름과 확산을 칸 사이의 유량으로 적어 알짜 자속이 새지 않는다 · `emerge(since, days, random)` 새 흑점 무리 · `driftAt`, `flowAt`, `spotNumber`, `spanOf`. three.js와 DOM을 쓰지 않아 `test/live-sun.test.js`가 그대로 돌려 본다 |
| `src/live/sun/look.js` | `createLook(head)`. 자기장의 세기에 잔무늬를 곱해 문턱을 넘은 곳을 흑점으로 칠한다. 흑점의 목록을 따로 두지 않으므로, 자기장이 흩어지면 흑점도 저절로 사라진다. 잔무늬 두 벌을 12일마다 번갈아 새로 골라 차등 자전에 늘어지지 않게 한다. 셰이더 조각은 `src/sunglsl.js`를 본 화면의 태양과 함께 쓴다 |
| `src/live/sun/main.js` | 태양의 연결. 1초에 20걸음만 풀고 그 사이는 셰이더가 두 걸음을 섞는다. 한 걸음의 길이는 고른 빠르기에 따라 다르다 |
| `src/live/earth/air.js` | `createAir(head, fields)` → `{ step(), work(share), add(storm), reset(storms), storms, u, v, q, at(field, lon, lat), sstAt, landAt, shearAt, warm, whole, nino }`. 구면의 순압 와도 방정식. 태풍은 바깥 소용돌이만 격자에 두고 자리와 세기는 따로 센다. CPU로 풀고 한 걸음(30분, 여기서 17ms)을 `work`가 여러 프레임에 나눈다 · `strengthen`, `limitOf` 태풍의 세기 |
| `src/live/earth/births.js` | `createBirths(head.nino, maps)` → `{ set(nino), step(hours, storms, fits), reset(), map, all }`. 태풍이 저절로 생기는 자리와 때를 지도에서 확률로 뽑는다 · `seaOf` 어느 바다인가 |
| `src/live/earth/sea.js` | `createSea(head, fields)` → `{ step(), blow(trade, westerly), velocity(lon, lat, out), mean(...), isSea, reset(), h, days, coupled, warm, log }`. 따뜻한 윗물 한 층과 바람에 직접 끌리는 얇은 겉물. 한 걸음은 두 시간. `coupled`면 하루에 한 번 동태평양의 수온(`warm`)을 셈해 가운데 태평양의 바람을 바꾼다(엘니뇨). 둘 다 three.js와 DOM을 쓰지 않아 `test/live-earth.test.js`와 `tools/live_earth_check.mjs`가 그대로 돌린다 |
| `src/live/earth/look.js` | `createLook(renderer, head, fields)` → `{ mesh, glow, step(air, hours), reset(air), swell(h, usual), update(...) }`. 구름은 목성처럼 그림을 옮기지 않고 흘러온 거리를 옮겨 세 세대를 섞는다. 한 세대는 하루 반만 산다(더 살면 실처럼 늘어난다). 그림보다 잔 결은 3차원 잡음(`grain.js`)을 다섯 시간씩만 흘려 얹고, 해 쪽으로 조금 간 곳과 높이를 견줘 그늘을 만든다. 낮과 밤은 `day`와 해의 방향 `sun`으로 그린다. 중심 가까이의 거리는 `acos`가 아니라 현으로 구한다(`acos`는 오차가 커서 태풍의 눈이 사라진다) |
| `src/live/earth/drift.js` | `createDrift(...)` 흐름에 실려 가는 줄기(바람, 해류), `createDots(...)` 점(부표, 태풍이 지나온 자리), `carry(at, flow, hours)` |
| `src/live/earth/words.js`, `main.js`, `data.js` | 글, 연결, 자료 읽기. 하늘과 바다는 빠르기가 수십 배 달라 시간이 따로 흐르고, 보고 있는 쪽만 돈다. 주소 매개변수 `view`(`wind`, `sea`), `play=0` |
| `src/live/ui.js`, `main.js` | 조작 화면(넷이 함께 쓴다), 목성과 토성의 연결. 보기마다 설명, 조작, 빠르기가 다르면 `modes`로 나눈다(지구의 하늘과 바다). `play=0`이면 멈춘 채 연다. 32비트 텍스처에 그리지 못하는 기기에서는 안내만 띄운다 |

## 받기와 그리기

- 자료를 기다리지 않고 화면과 단추부터 띄운다. 자료마다 따로 받아 붙이며, 하나를 못 받아도 나머지는 그대로 쓰고 화면에 알린다.
- 탐사선의 궤적은 처음에, 모형은 초점을 둘 때 받는다. 궤적을 못 받으면 탐사선 단추를 끄고, 모형을 못 받으면 점으로 보여 준다.
- 보던 탐사선이 지금 시각에 없으면 그리기 전에 가까운 천체로 초점을 옮긴다(`main.js`의 `leaveProbe`). 자료가 없는 시각에 탐사선을 고르면 그 탐사선의 대표 장면으로 시각을 옮긴다.
- 사건과 대표 장면으로 갈 때는 시간을 멈추고, 시간 속도를 장면마다 정한다. 카메라의 방향이 고정이라 탐사선이 행성을 스치면 행성이 화면을 벗어나므로, 행성이 하늘에서 1초에 약 1° 넘게 돌지 않는 속도로 한다(1초/초~1시간/초). 재생하고 10초 뒤에도 행성이 화면에 남는다. 다른 천체로 떠나면 이때 바꾼 재생, 속도, 크기 배율 가운데 손대지 않은 것을 되돌린다.
- 날짜 칸에 치는 도중의 값이 1900~2100년이나 보던 탐사선의 기간을 벗어나면 칸을 떠날 때(또는 Enter) 쓴다.
- 재생 중이거나, 손대거나 상태가 바뀐 뒤 2초 동안만 매 프레임 그린다. 멈춰 있으면 1초에 네 번만 그린다(늦게 받은 그림이 나타나도록). 이 판단은 `main.js`의 `frame()`에만 있고, `draw()`와 `view.update()`는 부르면 늘 그린다.

## 화면 모드

- **자유 시점** `view: 'free'`: 태양 빛에 따른 낮과 밤. 초점 천체를 따라간다. 탐사선에 초점이 있으면 밤 쪽을 조금 밝힌다(주변광 0.012 → 0.04배). 근접 통과의 절반 가까이가 행성의 밤 쪽만 보이는 자리라, 그대로 두면 무엇을 지나는지 알 수 없다.
- **표면 시점** `view: 'surface'`: 카메라가 천체와 함께 돌고 조명이 고르다. 구름의 움직임은 1초에 6시간 이상 흘러야 보이는데, 그때 목성은 2초에 한 번 넘게 돌아서 이 시점이 아니면 볼 수 없다.
  - 지구의 해류나 조석(`ocean`)을 이 시점으로 볼 때는 지구만 그린다. 해류를 보는 10일/초에서는 하늘이 1초에 열 바퀴를 돌고 크게 그린 달이 화면을 휩쓸기 때문이다. 구름은 12%로 옅게 한다.
- **자유 비행** `view: 'roam'`: 조명은 자유 시점과 같다. 표면이 가장 가까운 천체(멀리서는 태양)를 초점으로 삼아 함께 움직인다. 시간이 흐르면 천체가 카메라보다 훨씬 빨라서(실제 비율, 1시간/초에서 지구는 1초에 제 반지름의 17배를 간다) 가만히 떠 있으면 놓치기 때문이다. 초점이 바뀌어도 카메라의 자리는 이어진다.
  - 빠르기는 가장 가까운 표면까지의 거리에 비례한다. 반지름의 1.05배(지구 대기의 껍질 바로 밖) 안으로는 들어가지 않는다. 탐사선은 스쳐 가며 카메라를 끌고 가지 않게, 탐사선을 보다가 켰을 때만 함께 간다. 그래서 날아서 다가간 탐사선은 점으로만 보인다(모형은 초점을 둘 때 받는다).
  - 위쪽은 늘 황도의 북쪽이다. 보던 천체가 사라지거나 달을 만든 충돌에 닿아도 카메라를 옮기지 않는다. 함께 가던 탐사선의 자료가 끝날 때만 다른 시점처럼 가까운 천체로 옮긴다. `lookAt`과 `overview`가 이 시점을 끝낸다.
  - 두 손가락 조작이 없어 전화기와 태블릿에서는 단추를 숨긴다(`style.css`).
- 앞의 두 시점에서 카메라는 초점에서 본 방향과 거리를 지킨다. 다른 천체가 카메라를 덮치려 하면 거리는 두고 그 가장자리 밖으로 돌아서 비켜선다(`dodge`). 비켜선 뒤에는 그 방향에 머문다. 날아가는 동안에도 천체 속은 피한다.
  - 날아가는 1.4초 동안 시간은 2분/초까지만 흐른다(`main.js` 의 `frame`). 그 사이 천체가 크게 움직이면 화면도 함께 홱 돌기 때문이다. 근목점의 주노는 한 시간/초에서 한 프레임에 67°까지, 유로파를 스치기 직전에는 10분/초에서도 116°까지 돌았다. 고른 속도(`state.rate`)는 그대로라 도착하면 이어서 흐른다.
- 시간 속도가 너무 빨라 프레임을 따라갈 수 없으면 흐름 재생은 멈춘 그림으로 서서히 바뀐다. 멈춘 까닭(너무 빠름, 받는 중, 읽지 못함)을 화면에 적는다.
- 좁은 화면(너비 720px 미만, 또는 세로로 세운 1000px 이하)에서는 패널이 서랍이 되고, 천체나 플레어를 고르면 닫힌다.
- 천체는 메뉴가 비워 둔 자리의 가운데에 둔다(`menu.js`). 카메라의 방향과 거리는 그대로 두고 투영만 옮겨서(`setViewOffset`) 천체의 크기와 장면 주소는 메뉴와 상관없이 같다. 태양계 전체 보기만 그 자리에 맞춰 거리를 정한다. 옆의 창은 높이가 천체마다 달라서, 열려 있으면 그쪽 기둥을 통째로 비운다.

## 시뮬레이션의 뜻과 한계

- 목성의 잔구름(`src/jupiter.js`)은 흐름 지도의 풍속이나 실시간 계산의 속도를 따라 움직인다. 대적점 안쪽과 바깥쪽의 무늬는 흐름 지도와 같은 24일에 각각 5바퀴와 6바퀴를 돈다. [주노의 대적점 사진](https://science.nasa.gov/photojournal/the-great-red-spot/)과 [극지방 관측](https://science.nasa.gov/jupiter/jupiter-facts/)을 참고해 구름 결, 높낮이, 그림자와 극 소용돌이를 시각적으로 재현했다. [고위도 번개](https://science.nasa.gov/science-research/planetary-science/lightning-across-the-solar-system/)의 위치와 시각은 보기용이다. 햇빛을 쓰는 화면에서 밤 쪽에만 보이며, 배속에 따라 잔광을 늘리고 고배속에서는 감춘다.
- 토성 고리의 색과 산란은 [카시니 사진](https://science.nasa.gov/resource/ringscape-in-color/)과 [역광 관측](https://science.nasa.gov/resource/a-dark-bend/)을 참고한 근사다. 고리 지도에 [엔케·킬러 간극의 폭](https://science.nasa.gov/resource/musical-rings/)을 반영하고 F 고리는 중심 띠와 먼지로 그린다. 가까이서는 두께 10m 안에 원궤도를 도는 얼음 표본을 배치한다. 한 점은 거리에 따라 조각 하나 또는 입자 무리를 나타낸다. 입자의 모양과 크기는 보기용이고 충돌과 상호 중력은 계산하지 않는다. 고배속에서는 깜빡임을 줄이려고 작은 입자부터 감춘다.
- 대기: 관측 풍속을 배경으로 하는 2차원 흐름이다. 특정 날짜의 실제 구름 모양이 아니다. 목성은 위도 약 69°보다 높은 곳의 풍속 자료가 없어 0으로 줄여 간다. 토성 육각형 안의 구름 무늬는 텍스처 한 장(`8k_saturn.jpg`)에서 왔고, 실제 관측인지 제작자가 그린 것인지 확인하지 못했다. 구름은 같은 바탕 그림을 돌려 가며 다시 심는다(목성은 하루마다 105°, 토성은 18시간마다 326°, 육각형 안은 79°). 그래서 자세히 보면 비슷한 무늬가 다른 경도에 또 나온다. 눈에 띄는 것은 `paint.py`의 `lone` 목록에서 지웠다.
- 해류: 유체를 풀지 않고, 부이로 잰 평균 유속(1987~2022년)과 계절 변화를 따라 점을 흘린다. 계절은 한 해를 24로 나눠 바꾼다. 그때그때의 소용돌이와 해마다의 차이는 없다. 방법과 검증은 [reference/README.md](reference/README.md) 23번에 있다.
- 지구의 구름: 유체를 풀지 않고, 위성이 찍은 열흘을 되풀이한다. 사진 사이는 두 장을 견줘 구한 움직임으로 잇는다. 방법과 검증은 [reference/README.md](reference/README.md) 25번에 있다.
- 조석: 유체를 풀지 않고, NOAA 모형의 결과에서 분조 여덟의 진폭과 지각을 뽑아 때마다 더한다. 얕은 바다에서 생기는 배수 분조(M4 따위)와 대기 조석, 해일은 없다. 방법과 검증은 [reference/README.md](reference/README.md) 24번에 있다.
- 태양: 표면과 고리는 2025년 3월(카링턴 회전 2295) 관측 지도에서 만들었다. 다른 날짜에도 같은 지도를 쓴다. 표면 무늬의 차등 회전은 10일마다 되감는다(`mapAges`). 몇 년씩 쌓으면 무늬가 실처럼 늘어난다. 플레어의 시각, 세기, 위치는 1995-01-03~2026-12-13에는 GOES 기록이고 그 밖에는 통계로 만든다. 기록에 위치가 없는 플레어는 임의의 자리에 그리고 화면에 그렇게 적는다.
- 일식, 월식, 위성의 그림자: 화소마다 해의 원반이 가려진 넓이만큼 햇빛을 줄인다. 가리는 천체는 구로 보고, 납작한 목성은 극 쪽으로 늘여 구로 만든 뒤 잰다. 조명이 고른 표면 시점에서도 낮 쪽에만 그림자를 남긴다. 옛 시대에는 그리지 않는다. 월식 때 달에 남는 붉은빛은 보기용이다(실제로는 훨씬 어둡고 월식마다 다르다). 목성 위성끼리의 식, 토성 위성(그리지 않는다)의 그림자, 해의 가장자리가 어두운 것은 넣지 않았다. 곳에 따라 개기로도 금환으로도 보이는 혼성일식은 최대인 곳의 종류로 적는다. 견준 값은 [reference/README.md](reference/README.md) 20번에 있다.
- 왜소행성: 하우메아·마케마케·에리스의 무늬는 상상도다. 마케마케의 자전축, 하우메아의 회전 방향, 에리스의 적도면은 가정이다. 하우메아의 자전 위상은 먼 날짜일수록 틀린다. 하우메아의 고리와 카론을 뺀 위성은 그리지 않는다. 근거는 [reference/README.md](reference/README.md) 15번에 있다.
- 탐사선: `forecast` 뒤의 궤적은 예측이나 계획이다. 보이저 1호의 1981년 이전, 2호의 1989-08-29 이전은 JPL이 대략이라고 밝힌 궤적이다. 자세는 기록이 아니라 안테나가 지구를(파커는 방열판이 태양을) 보게 세운 것이다. 카시니는 하위헌스가 떨어진 뒤에도 붙은 모습 그대로다.
- 옛 시대: 논문의 가설과 계산에서 고른 몇 점을 재생 시간에 대한 매끄러운 곡선으로 이었다. 중력을 풀지 않으므로 행성끼리 끌어당기지 않는다. 궤도 위의 자리는 아무도 모르는 값이라, 보기 좋은 빠르기로 돌리되 1900년에 실제 자리에 오게 했다. 궤도와 자전축의 방향은 1900년의 것이고, 이심률과 기울기가 수만 년마다 오르내리는 것은 그리지 않는다. 1900년에는 자리, 자세, 크기, 궤도선이 모두 이어진다(`test/past.test.js`).
  - 표의 마지막 줄은 늘 값을 비운다. 값을 적으면 1900년에 자리가 끊긴다.
  - 탐사선, 사건, 플레어, 태양의 자외선 파장, 구름의 흐름, 날짜 칸은 옛 시대에 쓰지 않는다. 탐사선을 고르면 그 대표 장면으로 간다.
  - 탄생 모드와 숫자가 다르다. 그쪽은 직접 돌린 중력 계산 하나를 그대로 보여 주고, 이쪽은 발표된 값을 따라 지금의 태양계에 닿는다.
- 먼 미래: 2100년의 접촉 궤도에서 시작해, 태양이 가벼워진 만큼 넓히고 천체마다 표의 변화를 더한다. 태양의 진화도 중력도 계산하지 않는다. 2100년에는 자리, 자세, 크기, 궤도선이 모두 이어진다(`test/future.test.js`).
  - 표의 첫 줄은 늘 값을 비운다. 값을 적으면 2100년에 자리가 끊긴다.
  - 태양의 밝기는 2700배에서 1조분의 1 아래까지 변해 화면에 그대로 담을 수 없다. 행성을 비추는 빛은 빛깔만 따르게 하고, 별이 식는 동안에만 어둡게 했다.
  - 삼켜지는 행성을 따라가다 태양이 카메라까지 덮으면 태양계 전체 보기로 물러난다.
  - 날짜 칸, 탐사선, 플레어, 자외선 파장, 구름의 흐름, 식의 그림자는 옛 시대처럼 쓰지 않는다.
- 탄생 모드: 화면은 막대의 자리만의 함수다(카메라는 사용자가 돌린다). 구름, 원반, 행성의 성장은 식이고, 기체가 걷힌 뒤는 미리 돌린 중력 계산이다(안쪽 행성은 1억 년, 거대 행성과 바깥 미행성은 행성을 잃고 4000만 년 뒤까지). 그 뒤로는 마지막 궤도에 머문다. 거대 행성과 지구형 행성은 따로 계산하고, 안쪽 계산에 목성과 토성의 기록을 넣어 불안정이 같은 때에 미치게 했다. 거꾸로 안쪽이 거대 행성에 주는 힘은 없다. 토성 바깥의 행성은 안쪽 계산에 넣지 않았다.
  - 혼돈계라 `tools/birth/`를 다시 돌려도 다른 기계에서는 같은 결과가 나오지 않는다. 고른 결과는 `public/birth/`에 있다. 끝 궤도를 실제에 맞추어 고치지 않고, 화면에서 실제 궤도와 나란히 보인다.
  - 기체 속의 이동은 그리지 않는다. 거대 행성은 처음부터 공명 배열의 자리에서 자란다. 그랜드 택 같은 가설은 넣지 않았다.
  - 달을 만든 충돌은 따로 돌린 입자 유체 계산 하나를 재생한다. 완전 병합 계산에서는 달이 생기지 않으므로 거기서는 때와 두 천체의 질량(글과 장면의 크기)만 가져온다. 계산은 충돌 9시간 뒤에 끝나고, 그 뒤에는 원반의 입자가 그때의 궤도를 돌다가 정해 둔 때에 작은 위성과 달로 뭉친다. 궤도가 둥글어지는 빠르기와 뭉치는 때는 보기용이다. 입자 하나가 약 300km라 그대로 이으면 겉이 물처럼 매끈하다. 그래서 식은 껍질과 틈, 뜯긴 가장자리, 잔 파편과 증기를 보기용으로 더한다. 움직임은 바꾸지 않는다.
  - 자료를 받지 못하거나 소수로 된 그림(HalfFloat)에 그릴 수 없는 기기에서는 입자 없이 두 천체와 달만 그린다.
- 실시간 태양: 표면을 지나는 자기장 하나만 푼다. 카링턴 좌표에서 보므로 자전은 보이지 않고 위도마다의 차이만 보인다. 새 흑점 무리는 평균 주기의 통계에서 뽑은 것이라 예보가 아니고, 주기의 길이는 늘 11년이다. 한 번에 통째로 솟는다. 흑점의 모양, 자기장 화면의 그물 무늬, 가장자리의 밝은 무늬, 멈춰 있는 쌀알무늬는 보기용이다.
- 실시간 지구: 대기를 한 층으로 보고 바람의 소용돌이만 푼다. 온도, 습기, 비, 산맥, 계절이 없다. 낮과 밤은 그림일 뿐 날씨를 바꾸지 않는다. 중위도의 저기압이 온도 차이에서 얻는 힘이 없으므로, 출발한 때보다 약해진 만큼 있는 소용돌이를 키워 준다. 태풍의 세기는 수온과 육지만으로 정하고, 바람의 위아래 차이(시어)는 8~10월 평년값으로만 본다. 바다는 1° 격자의 한 층이라 좁은 해류가 실제보다 느리고, 얕은 바다의 깊이와 소용돌이가 없다. 엘니뇨의 되먹임은 수온 하나와 정해 둔 바람 무늬로 만든 것이고, 주기가 실제와 비슷하도록 값을 골랐다. 구름 보기의 하늘은 바다의 엘니뇨를 받지만(보기를 바꿀 때 한 번), 바다는 하늘의 태풍을 받지 않는다. 방법과 실제와 견준 값은 [reference/README.md](reference/README.md) 26번에 있다.
- 플라스마(MHD)나 3차원 대기는 풀지 않는다.

## 실시간 화면의 다음 후보

지구, 목성, 토성, 태양까지 만들었다. 아직 만들지 않은 것은 다음과 같다.

| 후보 | 가능성 | 이미 있는 것 | 새로 필요한 것 | 볼거리 |
|---|---|---|---|---|
| 천왕성·해왕성 | 높음 | 목성·토성의 계산(`src/live/fluid.js`), 크기와 자전 | 풍속 자료, 구름 그림, 흐름 설정 | 원래 무늬가 옅어 적다 |
| 태양의 자기 고리와 자외선 | 중간 | 자기력선 계산(`tools/prepare_sun.py`), 고리 셰이더(`src/sun.js`) | 변하는 자기장에서 고리를 다시 구하는 빠른 방법 | 흑점 무리를 만들면 고리가 함께 솟는다 |
| 태양의 쌀알무늬 | 일부만 | 없음 | 좁은 영역의 대류 계산. 표면에 수백만 개라 전체는 풀 수 없다 | 가까이서 끓는 표면 |

- 목성과 토성에 더할 것: 풍속 바꾸기, 대적점 없애기, 혜성 떨어뜨리기.
- 지구에 더할 것: 산맥, 계절.
- 태양에 더할 것: 위도와 시간으로 편 자기장 그림(나비 그림), 주기의 세기 바꾸기.
- 암석 행성과 위성은 표면에 흐르는 것이 없어 뺐다.
