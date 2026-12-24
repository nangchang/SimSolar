# 태양계 시뮬레이터 설계

브라우저 앱(Vite + three.js, 서버 없음). 천체의 위치와 자전은 브라우저에서 실시간으로 계산한다. 목성·토성의 대기 흐름과 태양 자기력선은 이 Mac에서 미리 계산하고, 브라우저는 그 결과를 재생한다. 원자료 설명은 [reference/README.md](reference/README.md)에 있다.

## 지켜야 할 원칙

1. **모든 화면은 시각(`timeMs`)만의 함수다.** 프레임마다 쌓이는 상태를 두지 않는다. 날짜를 건너뛰든, 거꾸로 돌리든, 그 시각까지 재생하든 같은 그림이 나와야 한다. 예외는 카메라 조작과, 재생 속도에 따라 정해지는 것(너무 빠르면 흐름을 멈춘 그림으로 바꾸고, 태양 표면과 고리의 빠른 떨림을 잔잔하게 한다)뿐이다.
2. 관측값과 만들어 낸 값을 화면에서 구별한다(예: 플레어의 "GOES 기록"과 "통계로 생성").
3. `assets/`, `reference/`는 원본이라 고치지 않는다. 앱이 쓰는 파일은 `tools/`의 스크립트가 `public/`에 만든다.
4. 경도 이동, 상하 반전, 위도 종류 변환은 전부 `tools/`에서 끝낸다. 앱 코드에는 천체별 방향 예외를 두지 않는다.

## 시간과 좌표

- `ms`: UTC 기준 epoch 밀리초(number). 범위는 1900-01-01~2100-01-01.
- **화면 좌표(scene)**: 황도 J2000 (x, y, z) → three.js `(x, z, −y)`. 북쪽이 +y. 단위는 1,000km.
- **천체 고정 좌표(spin)**: +y 북극, +x 경도 0°(본초자오선), −z 동경 90°. 단위는 적도 반지름 1. 경도는 항상 동경(+). 태양의 경도는 카링턴 경도다.
- 정밀도: 위치는 JS의 배정도로 계산하고, 초점 천체의 위치를 뺀 값만 three.js에 넣는다. 셰이더에서 월드 좌표를 쓰지 않는다.
- 렌더러는 `logarithmicDepthBuffer: true`. `ShaderMaterial`을 직접 쓰면 `logdepthbuf_*` 조각을 넣는다.
- 위치는 기하학적 위치다(광행시간 보정 없음).

## 텍스처 규약

앱이 읽는 모든 천체 지도: 정거원통 투영, **가운데가 경도 0°**, 왼쪽 끝 −180°, 동쪽이 오른쪽, 북쪽이 위, 세로축은 **행성표면위도(planetographic)**. `createBodyGeometry(극/적도 비)`의 uv가 이 규약과 맞는다. 예외: 지구·화성의 색 지도와 화성의 법선 지도는 원본의 행성중심위도를 그대로 쓴다(가장 크게 어긋나는 화성이 최대 0.34°). 색 지도는 sRGB, 법선·반사 지도와 속도장은 선형.

`public/textures/` (`_hi`는 원본 해상도 최대 8192×4096, 없으면 만들지 않는다. 기본판은 2048×1024)

- `mercury venus earth moon mars jupiter saturn uranus neptune io europa ganymede callisto`: `.jpg`, `_hi.jpg`. `callisto`는 원본이 너무 어두워 밝게 했다
- `earth_night`, `earth_clouds`, `earth_spec`: `.jpg`, `_hi.jpg` / `earth_normal`, `moon_normal`, `mars_normal`, `mercury_normal`: `.jpg`(2048), `_hi.jpg`(4096)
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

## 태양 자료 규약: `public/sun/`

- `visible.jpg`(가시광), `aia_171.jpg`, `aia_193.jpg`, `aia_304.jpg`: 모두 흑백이고 색은 셰이더가 입힌다. 텍스처 규약과 같음. 가운데가 카링턴 0°. 빈 곳은 메워져 있다.
- `loops.json` + `loops.bin`: 자기장 지도(카링턴 회전 2295)에서 포텐셜 장으로 계산한 닫힌 자기력선. `loops.json`: `{ "count", "points", "rotation": 2295, "epochMs" }`. `loops.bin`: 리틀 엔디언 float32, `count × points × 4` = (x, y, z, 발자국 자기장 세기 가우스). 좌표는 spin(태양 반지름 1).
- `regions.json`: 활동 영역 목록 `[{ "lat", "lon", "flux" }]`(카링턴 경도, 통계 플레어의 위치용)
- `flares.json`: `{ "firstMs", "lastMs", "count", "startMin", "peakMin", "endMin", "flux", "lat", "lon", "stats" }`. 열마다 배열, 분은 `firstMs`부터. `lon`은 지구를 향한 자오선 기준(서쪽 +), 위치 없음은 `null`(전체의 44%). 원자료에 하늘 좌표만 있는 1,563건(X급 8건)은 같은 방향의 가장자리(±90°)에 놓은 근사값이다. `endMin` 없음은 `null`. `flux`에서 버림으로 구한 등급은 NOAA의 `flare_class`와 모두 같다.

## 모듈

| 파일 | 내보내는 것 |
|---|---|
| `src/bodies.js` | `BODIES`, `BODY`, `RING_KM`, `MIN_MS`, `MAX_MS` |
| `src/geo.js` | `latLonToVec`, `createBodyGeometry` |
| `src/patch.js` | `addPatch(material, key, fn)`: `MeshStandardMaterial` 셰이더를 함께 고치는 방법 |
| `src/state.js` | `createState`, `DEFAULTS` · `hasFlow(id)` · `boostRate(state)` 표면 시점으로 목성·토성에 들어갈 때 속도를 6시간/초로 올리고 나올 때 되돌린다. `timeMs`와 `covered`(패널이 가린 자리)는 알림 없이 직접 고친다 |
| `src/ephemeris.js` | `positionKm(id, ms)` 태양 중심 황도 J2000 `[x,y,z]` km · `relativeKm(id, ms)` 모천체 기준 · `orientation(id, ms)` spin→scene 쿼터니언 `[x,y,z,w]` · `orbitPathKm(id, ms, n)` 모천체 기준 한 공전 궤도 `Float64Array(3n)` · `subsolarLonLat(id, ms)` `[동경, 행성중심위도]` · `sunL0(ms)` 지구를 향한 카링턴 경도 · `info(id, ms)` `{ distSunKm, distEarthKm, speedKms }` (three.js와 DOM을 쓰지 않는다) |
| `src/scale.js` | `scaledRadii(opts)` → `{ id: 적도 반지름 km }` · `scaledPositionKm(id, ms, opts)` 태양 중심 · `scaleRelative(id, vecKm, opts)` 궤도선용. `opts = { sizeScale, distPower }` · `keepSunView(d, a, b)` 배율을 바꾼 뒤 태양을 보는 거리 |
| `src/flight.js` | 카메라가 날아가는 길. `flightAt`, `turnTo`, `unwrap` · `gaze`, `carry` 같은 천체 둘레를 돌 때 천체를 가운데에 두는 자세 · `clearLift(…)` 다른 천체를 비켜 갈 각도 · `hidden(eye, bodies)` 앞이 가렸는가 |
| `src/scene.js` | `createScene({ canvas, state })` → `{ renderer, scene, camera, controls, bodies, update(ms), pick(x, y), lookAt(id, dir, dist), overview(), ready }`. `bodies`: `Map(id → { group, spin, mesh })`. `group`은 위치만, `spin`은 자전과 크기(적도 반지름 1), `mesh`는 표면. `ready`는 실패해도 거절하지 않고 모두 받았는지를 `true`/`false`로 준다(`flow.js`, `sun.js`도 같다) |
| `src/shading.js` | 지구의 밤과 바다, 구름, 토성과 고리의 그림자, 대기 테두리 셰이더 |
| `src/upload.js` | `loadImage(url)`, `upload(renderer, tex, image, stale)`: 큰 그림을 화면이 멈추지 않게 나누어 올린다 |
| `src/flow.js` | `createFlow({ id, mesh, renderer, baseUrl })` → `{ ready, update(ms, rate), failing() }`. 메시 재질에 `addPatch`로 붙는다. `update`는 지금 그림이 다 갖춰졌는지를, `failing`은 그 프레임을 받지 못해 다시 받는 중인지를 돌려준다. `rate`가 무한대면(보고 있지 않은 행성) 멈춘 그림 한 장만 남기고 프레임을 놓는다. 시험용: `frameAt`, `lonShift`, `flowWeight`, `framesToLoad` |
| `src/flares.js` | `loadFlares(baseUrl)` → `{ active(ms), next(ms, dir, minFlux, seen) }`. 원소: `{ startMs, peakMs, endMs, label, flux, lat, lon(카링턴), hasLocation, source: 'GOES' \| '통계', level(0~1) }`. `next`는 위치 기록이 없는 플레어도 시간순으로 준다. `seen`(방금 찾아간 플레어의 최대 시각)을 주면 재생하면서 이전·다음을 눌러도 같은 플레어에 갇히지 않는다 · `mapAges(ms, epochMs)` 태양 지도를 차등 회전으로 얼마나 밀어 읽을지 · `flareLabel`, `flareLevel`, `buildFlares` |
| `src/sun.js` | `createSun({ spin, mesh, state, flares, baseUrl })` → `{ ready, update(ms), failed }`. 지금 보는 파장의 지도를 먼저, 나머지와 고리를 그 뒤에 따로따로 받아 붙인다. 고른 파장을 아직 받는 중이면 앞의 파장을 그대로 보여 준다. `failed`는 못 받은 파장의 `Set` |
| `src/ui.js` | `createUI({ root, state, actions })` → `{ update(ms, extra), notify(text) }`. `extra = { info, flares, flareNote, failedBands, flowStill, sizeTimes }` · 시간 속도와 숫자 표기 함수들 |
| `src/main.js` | 전부 연결. 주소 매개변수 `t`(ISO 시각), `focus`, `view`, `rate`, `size`, `dist`, `band`, `ui=0`. 준비되면 `window.__ready = true`, `window.__sim = { state, … }`. 잘못된 값과 빈 값은 버린다. `rate=0`은 멈춘 채로 연다 |

## 받기와 그리기

- 자료를 기다리지 않고 화면과 단추부터 띄운다. 자료마다 따로 받아 붙이며, 하나를 못 받아도 나머지는 그대로 쓰고 화면에 알린다.
- 재생 중이거나, 손대거나 상태가 바뀐 뒤 2초 동안만 매 프레임 그린다. 멈춰 있으면 1초에 네 번만 그린다(늦게 받은 그림이 나타나도록). 이 판단은 `main.js`의 `frame()`에만 있고, `draw()`와 `view.update()`는 부르면 늘 그린다.

## 화면 모드

- **자유 시점** `view: 'free'`: 태양 빛에 따른 낮과 밤. 초점 천체를 따라간다.
- **표면 시점** `view: 'surface'`: 카메라가 천체와 함께 돌고 조명이 고르다. 구름의 움직임은 1초에 6시간 이상 흘러야 보이는데, 그때 목성은 2초에 한 번 넘게 돌아서 이 시점이 아니면 볼 수 없다.
- 시간 속도가 너무 빨라 프레임을 따라갈 수 없으면 흐름 재생은 멈춘 그림으로 서서히 바뀐다. 멈춘 까닭(너무 빠름, 받는 중, 읽지 못함)을 화면에 적는다.
- 좁은 화면(너비 720px 미만, 또는 세로로 세운 1000px 이하)에서는 패널이 서랍이 되고, 천체나 플레어를 고르면 닫힌다.

## 시뮬레이션의 뜻과 한계

- 대기: 관측 풍속을 배경으로 하는 2차원 흐름이다. 특정 날짜의 실제 구름 모양이 아니다. 목성은 위도 약 69°보다 높은 곳의 풍속 자료가 없어 0으로 줄여 간다. 토성 육각형 안의 구름 무늬는 텍스처 한 장(`8k_saturn.jpg`)에서 왔고, 실제 관측인지 제작자가 그린 것인지 확인하지 못했다. 구름은 같은 바탕 그림을 돌려 가며 다시 심는다(목성은 하루마다 105°, 토성은 18시간마다 326°, 육각형 안은 79°). 그래서 자세히 보면 비슷한 무늬가 다른 경도에 또 나온다. 눈에 띄는 것은 `paint.py`의 `lone` 목록에서 지웠다.
- 태양: 표면과 고리는 2025년 3월(카링턴 회전 2295) 관측 지도에서 만들었다. 다른 날짜에도 같은 지도를 쓴다. 표면 무늬의 차등 회전은 10일마다 되감는다(`mapAges`). 몇 년씩 쌓으면 무늬가 실처럼 늘어난다. 플레어의 시각, 세기, 위치는 1995-01-03~2026-12-13에는 GOES 기록이고 그 밖에는 통계로 만든다. 기록에 위치가 없는 플레어는 임의의 자리에 그리고 화면에 그렇게 적는다.
- 플라스마(MHD)나 3차원 대기는 풀지 않는다.
