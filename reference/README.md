# 자료 목록

수집일: 2026-12-23. 왜소행성과 탐사선(14~17번)은 2026-12-24. 범위: 태양, 8개 행성, 달, 목성 4대 위성, 왜소행성 5개와 카론, 탐사선 8대, 태양 플레어, 목성·토성 대기 흐름 시뮬레이션.

## 1. 텍스처: `assets/textures/`

출처: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0. `2k_*`와 `8k_*` 두 벌이 있다. 2k는 2048×1024이고, 고리는 2048×125 RGBA PNG.

앱 화면에 넣을 출처 표기:

> Textures by Solar System Scope (https://www.solarsystemscope.com/textures/), licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)

이미지를 고쳐서 쓰면 수정했다는 사실도 함께 적어야 한다. 제작자 설명에 따르면 관측되지 않은 지역은 가상 지형으로 채워져 있다.

| 파일 | 방향 확인 결과 |
|---|---|
| `2k_earth_daymap.jpg` | 북쪽이 위, 가운데가 경도 0° |
| `2k_moon.jpg` | 북쪽이 위, 가운데가 경도 0°(지구를 향한 면) |
| `2k_mercury.jpg` | 북쪽이 위, 가운데가 경도 0° (카이퍼 크레이터 위치로 확인) |
| `2k_mars.jpg` | 북쪽이 위, 가운데가 경도 0° (시르티스 메이저, 올림푸스산 위치로 확인) |
| `2k_venus_surface.jpg` | **180° 돌아가 있음.** 남쪽이 위. 돌려서 써야 한다 (아래 참고) |
| `2k_venus_atmosphere.jpg` | 구름 무늬라 방향 기준 없음 |
| `2k_jupiter.jpg` | 북쪽이 위 (대적점이 남반구). 경도 기준은 확인 불가 |
| `2k_neptune.jpg` | 북쪽이 위 (대흑점이 남반구). 경도 기준은 확인 불가 |
| `2k_saturn.jpg`, `2k_uranus.jpg`, `2k_sun.jpg` | 기준 지형이 없어 확인 불가 |
| `2k_saturn_ring_alpha.png` | 왼쪽이 안쪽, 오른쪽이 바깥쪽 |
| `2k_stars_milky_way.jpg` | 은하 좌표. 가운데가 은하 중심, **은하 남극이 위**, 은경은 오른쪽으로 갈수록 감소 |

- 금성: NASA 3D Resources의 금성 지도와 비교한 상관계수가 원본은 0.27, 180° 회전하면 0.98이다. 회전한 뒤에는 북쪽이 위, 가운데가 경도 0°이다. 저장한 파일은 원본 그대로다.
- 은하수: 대마젤란은하, 오리온, 플레이아데스의 위치로 확인했다. 적도 좌표로 바꾸려면 Astronomy Engine의 `Rotation_GAL_EQJ`를 쓴다.

### 고해상도판 (`8k_*`)

- 실제 8192×4096: 수성, 금성 표면, 지구(주간·야간·구름·법선·반사), 달, 화성, 은하수. 고리는 8192×500.
- **이름은 8k지만 실제로는 4096×2048: 태양, 목성, 토성.** 금성 대기도 4096×2048(`4k_`). 천왕성·해왕성은 2k만 있다.
- 방향은 2k와 같다(상관계수 0.98 이상). 금성 표면은 8k도 180° 돌려야 한다.
- 지구 법선·반사 지도는 TIF라 브라우저용으로 변환해야 한다.

## 2. 토성 고리 반지름

출처: [NASA NSSDC Saturnian Rings Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html)

| 경계 | 반지름 (km) |
|---|---|
| D 고리 안쪽 | 66,900 |
| C 고리 안쪽 | 74,658 |
| B 고리 안쪽 | 91,975 |
| B 고리 바깥쪽 (카시니 간극 시작) | 117,507 |
| A 고리 안쪽 (카시니 간극 끝) | 122,340 |
| 엔케 간극 | 133,410 |
| A 고리 바깥쪽 | 136,780 |
| F 고리 | 139,826 |

고리 이미지에는 반지름 정보가 없어, 카시니 간극 시작과 A 고리 바깥쪽을 기준으로 추정했다. 이미지 **왼쪽 끝은 약 69,200km, 오른쪽 끝은 약 141,000km**이다. 엔케 간극과 F 고리는 약 600km 안에서 맞는다. B 고리 안쪽은 2,000km 정도 어긋날 수 있다.

## 3. 자전 요소: `jpl/pck00011.tpc`

출처: [NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc). WGCCRE 2015 보고서와 정정본의 값을 담은 기계 판독용 파일이며, 천체 반지름(적도·극)도 들어 있다.

- 보고서: [Archinal 외, 2018](https://doi.org/10.1007/s10569-017-9805-5), [정정본, 2019](https://doi.org/10.1007/s10569-019-9925-1)
- 2015년 보고서에는 지구와 달의 값이 없어, 이 파일은 두 천체에 2009년 보고서 값을 쓴다.
- 2015년판보다 새로운 보고서는 검색에서 찾지 못했다.
- **지구를 뺀 9개 천체는 Astronomy Engine의 `RotationAxis`가 같은 공식을 이미 구현한다.** 직접 구현할 필요가 없고, 이 파일은 검증용이다.
- **지구는 `RotationAxis`의 `ra`·`dec`·`spin`으로 돌리면 안 된다.** 지구의 극이 좌표계의 극과 거의 겹쳐 `ra`가 불안정하다. `SiderealTime`(시간 단위, ×15로 각도)과 `Rotation_EQD_EQJ`를 쓴다. 두 방식의 본초자오선 차이는 1900년 179°, 1950년 180°, 2000년 134°, 2026년 0.5°이다. 오늘 날짜로만 시험하면 문제가 보이지 않는다.

## 4. 물리량 (정보 표시용)

- 행성: `jpl/phys_par.html` ([JPL](https://ssd.jpl.nasa.gov/planets/phys_par.html)). 반지름, 질량, 밀도, 자전·공전 주기, 중력, 탈출 속도.
- 태양과 달은 위 표에 없어 NSSDC 자료에서 옮겼다.

| 항목 | [태양](https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html) | [달](https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html) |
|---|---|---|
| 평균 반지름 (km) | 695,700 | 1,737.4 |
| 질량 (10²⁴ kg) | 1,988,400 | 0.07346 |
| 평균 밀도 (kg/m³) | 1,408 | 3,344 |
| 표면 중력 (m/s²) | 274.0 | 1.62 |
| 탈출 속도 (km/s) | 617.6 | 2.38 |
| 자전 주기 (시간) | 609.12 | 655.720 |
| 공전 주기 (일) | 해당 없음 | 27.3217 |
| 지구와의 평균 거리 (10⁶ km) | 해당 없음 | 0.3844 |
| 유효 온도 (K) | 5,772 | 해당 없음 |

## 5. 검증용 좌표: `horizons/*.txt`

출처: [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html), 응답 원문. 아래는 행성과 달 파일 9개의 설명이다. 왜소행성과 탐사선 파일은 좌표 형식은 같고 시점과 중심이 다르다(16번).

- 시점(TDB): 1900-01-01, 1950-01-01, 2000-01-01 12:00, 2026-12-23, 2050-01-01, 2100-01-01
- 행성은 태양 중심, 달(`moon_geocentric.txt`)은 지구 중심
- ICRF 적도 좌표, au와 au/일, 광행시간 보정 없음

시각이 TDB이므로 비교할 때는 `AstroTime.FromTerrestrialTime(JD − 2451545.0)`으로 시각을 만든다. UT로 넣으면 ΔT만큼 어긋난다.

### 미리 비교한 결과 (Astronomy Engine 2.1.19)

- 위치(`HelioVector`, `GeoMoon`): 6개 시점 모두 각도 오차 0.32′ 이하, 거리 오차 0.004% 이하
- 2026-12-24에 1900~2100년을 더 촘촘히(행성마다 2,791~20,870개 시점) 견주니 수성 0.54′, 토성 0.34′, 해왕성 0.33′까지 벌어진다. 나머지 행성은 0.28′ 이하다. 이 응답은 저장소에 없다.
- 자전(`RotationAxis`)과 `pck00011.tpc`: 지구를 뺀 9개 천체는 일치. 지구는 3번 항목대로 따로 처리한다.

## 6. 궤도 요소: `jpl/approx_pos.html`

출처: [JPL Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html). 1800~2050년용과 기원전 3000~서기 3000년용 요소, 계산식. 위치 계산은 Astronomy Engine이 하므로 1단계에 꼭 필요하지는 않다.

## 7. 라이브러리 (npm)

| 패키지 | 최신 버전 | 라이선스 | 비고 |
|---|---|---|---|
| `three` | 0.188.0 | MIT | |
| `astronomy-engine` | 2.1.19 | MIT | 2023-12 이후 갱신 없음 |
| `vite` | 8.4.5 | MIT | 개발 서버와 빌드 |

## 8. 받지 않은 참고 자료

- [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources): 수성과 천왕성 이미지가 없어 기본 텍스처로 쓰지 않는다. 지도는 목성 4대 위성 것만 받았다(9번). 탐사선 모형은 다섯 개를 받아 쓴다(17번). 갈릴레오, 마젤란, 메신저의 모형도 있으나 받지 않았다.
- Jean Meeus, *Astronomical Algorithms*: 저작권이 있는 책이라 서지만 적는다.

## 9. 목성 4대 위성 지도: `assets/textures/moons/`

| 파일 | 출처 | 가운데 경도 | 비고 |
|---|---|---|---|
| `8k_io.jpg` | USGS, 1km 원본 | 0° | 컬러, 빈 곳 없음 |
| `8k_europa.jpg` | USGS, 500m 원본 | **180°** | 흑백, 남극 등 약 4% 빈 곳 |
| `8k_ganymede.jpg` | USGS, 1.4km 원본 | **180°** | 컬러, 극지방 약 4% 빈 곳 |
| `8k_callisto.jpg` | USGS, 1km 원본 | **180°** | 흑백, 극지방 약 4% 빈 곳 |
| `io_a`, `io_b`, `europa`, `ganymede`, `callisto` | NASA 3D Resources | 0° | 1440×720, 비교용 |

- USGS 원본을 8192×4096 JPEG로 줄였다. 원본의 이름은 적어 두지 않았다. 해상도와 색이 맞는 파일은 [이오](https://planetarymaps.usgs.gov/mosaic/Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif), [유로파](https://planetarymaps.usgs.gov/mosaic/Europa_Voyager_GalileoSSI_global_mosaic_500m.tif), [가니메데](https://planetarymaps.usgs.gov/mosaic/Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif), [칼리스토](https://planetarymaps.usgs.gov/mosaic/Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif)다(2026-12-24에 있는 것만 확인했다. 목록 주소 `https://planetarymaps.usgs.gov/mosaic/`는 열리지 않는다). 모두 북쪽이 위, 동쪽이 오른쪽이다. USGS 페이지에 이오는 퍼블릭 도메인, 유로파는 이용 제한 없음으로 적혀 있다. 가니메데와 칼리스토는 이용 조건을 확인하지 못했으니 공개 배포 전에 확인한다(2026-12-24에 다시 찾아봤다. 칼리스토는 검색 결과에 퍼블릭 도메인으로 나오지만, USGS 페이지가 자동 접속을 막아 원문은 읽지 못했다: [칼리스토](https://astrogeology.usgs.gov/search/map/callisto_galileo_voyager_global_mosaic_1km), [가니메데](https://astrogeology.usgs.gov/search/map/ganymede_voyager_galileo_simple_cylindrical)).
- 가운데가 180°인 지도는 다른 텍스처보다 경도를 180° 옮겨서 써야 한다.

## 10. 고도 지도: `assets/height/`

| 파일 | 크기 | 높이(m)로 바꾸는 식 | 기준 반지름 | 가운데 경도 |
|---|---|---|---|---|
| `moon_ldem_16_uint.tif` | 5760×2880, uint16 | 값 × 0.5 − 10,000 | 1,737.4km | 0° |
| `mars_megt90n000eb.img` (+`.lbl`) | 5760×2880, int16 빅엔디언, 머리말 없음 | 값 그대로 | 화성 지오이드 | **180°** |
| `mercury_dem_8k_int16.tif` | 8192×4096, int16 | 값 × 0.5 | 2,439.4km | **180°** |

- 출처: [달, NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), [화성, PDS MOLA MEGDR](https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/), [수성, USGS](https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m)(원본 23040×11520을 평균으로 축소, 정정된 2판). USGS 페이지에 화성은 CC0, 수성은 저자 인용 요청으로 적혀 있다.
- 최고점으로 확인: 달 북위 5.4°·서경 158.7°(10,686m), 화성 올림푸스산 동경 227.0°(21,171m). 수성은 최저점이 라흐마니노프 분지(북위 27.6°, 동경 57.0°, −5,379m)에 나온다.
- 지구는 `8k_earth_normal_map.tif`를 쓴다.

## 11. 목성·토성 대기 흐름

여기서 말하는 시뮬레이션은 관측 풍속으로 움직이는 2D 유체 계산과, 자기장 지도·플레어 통계로 만들어 내는 플레어를 뜻한다. 대기 전체나 태양 플라스마(MHD)를 푸는 물리 모델은 아니다.

### 풍속표: `winds/`

| 파일 | 내용 | 유효 위도 |
|---|---|---|
| `jupiter_wfcj_2016-12_zwp.txt` | 허블, 2016-12 | 행성표면위도 −69.5°~68.8° |
| `jupiter_wfcj_2019_zwp.txt` | 허블, 2019-04 | 행성표면위도 −67.5°~67.4° |
| `saturn_contzonal.csv` | 카시니, 구름층(350~500mbar) | 행성중심위도 −89.9°~82.9° |
| `saturn_irzonal.csv` | 카시니, 상층(60~250mbar) | 행성중심위도 −78.0°~71.9° |

- 풍속은 동쪽이 +, 단위는 m/s, System III 자전 기준이다. 토성 논문의 기준값(하루 810.7939024°)은 `pck00011.tpc`와 같다.
- 목성 표에서 관측점 수(N_tiepoints)가 0인 행은 측정값이 아니므로 버린다. **극지방 풍속은 없다.**
- 토성 표의 열: 행성중심위도, 행성표면위도, 풍속, 오차, 관측점 수. 허블 지도는 행성표면위도 기준이므로 **두 번째 열**과 짝지어야 한다.
- 출처: [HST WFCJ](https://archive.stsci.edu/hlsp/wfcj), CC BY 4.0, [10.17909/T94T1H](https://doi.org/10.17909/T94T1H), 논문 [Tollefson 외, 2017](https://doi.org/10.1016/j.icarus.2017.06.007). [NASA PDS](https://doi.org/10.17189/1518962), García-Melendo 외, 2011, Icarus 215, 62–74.

### 허블 전체 지도: `assets/textures/opal/`

- 목성 2025년 12월(3600×1800), 토성 2026년(1800×900). `a`와 `b`는 연속한 두 회전이라 구름 이동을 비교할 수 있다.
- 왼쪽 끝이 동경 0°(System III), 북쪽이 위, 행성표면위도 기준.
- **검증:** 목성 두 지도에서 잰 구름 이동과 2016년 풍속표의 상관계수가 0.99이다. 시뮬레이션 결과도 같은 방법으로 검증할 수 있다.
- 극지방이 비어 있고, 토성은 고리에 가린 띠도 비어 있다. 토성 지도의 색은 필터 합성이라 실제 색과 다르다.
- 출처: [OPAL](https://archive.stsci.edu/hlsp/opal), CC BY 4.0. 천왕성·해왕성 지도도 있으나 받지 않았다. 발표할 때 넣을 문구:

> This work used data acquired from the NASA/ESA HST Space Telescope, associated with OPAL program (PI: Simon, GO13937), and archived by the Space Telescope Science Institute, which is operated by the Association of Universities for Research in Astronomy, Inc., under NASA contract NAS 5-26555. All maps are available at http://dx.doi.org/10.17909/T9G593.

### 소용돌이

| 대상 | 값 | 출처 |
|---|---|---|
| 대적점 고속 고리 크기 (2020-09) | 12,410 × 11,270km (경도 10.6° × 위도 9.1°) | [Wong 외, 2021](https://ntrs.nasa.gov/api/citations/20210021164/downloads/wong-GRSflakes_ACCEPTED.pdf) |
| 대적점 고리 평균 풍속 (2020-09) | 99~106m/s (계산 방법에 따라 다름) | 같음 |
| 대적점 이동 | 서쪽으로 하루 약 0.36° (System III) | [Simon 외, 2018](https://ui.adsabs.harvard.edu/abs/2018AJ....155..151S) |
| 토성 육각형 위치 | 행성중심위도 약 75°N (행성표면위도 78°N), 폭 약 30,000km, 파수 6 | [Sayanagi 외](https://arxiv.org/pdf/1609.09626) |
| 토성 육각형 제트 | 최대 120m/s. 풍속표의 평균값은 94m/s | 같음, `saturn_contzonal.csv` |
| 토성 육각형 이동 | 하루 약 0.013° (System III에서 거의 정지) | 같음 |

## 12. 태양 표면과 플레어

### 태양 전체 지도 (카링턴 회전 2295, 2025년 3월)

- `assets/textures/sun/aia_{171,193,304}_cr2295.jpg`: SDO/AIA 극자외선 지도, 2880×1440. 밝기를 로그로 바꾼 흑백 이미지라 색은 직접 입혀야 한다. 왼쪽 끝이 카링턴 경도 0°, 위도에 비례하는 일반 투영. 북극 쪽 약 4%와 세로줄 몇 곳이 비어 있다. ([원본 FITS](https://stereo-ssc.nascom.nasa.gov/data/ins_data/secchi/carrmaps/aia/cm/fits/))
- `sun/hmi.Synoptic_Mr_small.2295.fits`(반지름 방향), `..._Ml_small...`(시선 방향): SDO/HMI 자기장 지도, 720×360, 단위 가우스. **세로축이 위도가 아니라 사인 위도**라 변환해야 한다. ([JSOC](http://jsoc.stanford.edu/HMI/LOS_Synoptic_charts.html))
- 두 지도의 활동 영역은 같은 위치에 있다(304Å 밝기와 자기장 세기의 상관계수 0.71). 강한 자기장 위치에서 플레어와 고리 구조를 만들면 된다.
- 표기: "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams." [이용 규칙](https://sdo.gsfc.nasa.gov/data/rules.php)은 비상업·교육 목적의 자유 이용을 명시한다. 상업적으로 쓸 때는 따로 확인해야 한다.

### 플레어 기록: `sun/sci_xrsf-l2-flrpt_geo_*.csv`

[NOAA GOES 통합 플레어 보고서](https://www.ncei.noaa.gov/products/goes-r-extreme-ultraviolet-xray-irradiance), 1995-01-03~2026-12-13, 82,345건. 시작·최대·종료 시각, 등급, 위치. 열 설명은 `GOES_Flare_Report_ReadMe.pdf`에 있다.

| 등급 | 전체 건수 | 시작→최대 (중앙값) | 최대→종료 (중앙값) |
|---|---|---|---|
| C | 46,276 | 8분 | 6분 |
| M | 5,707 | 11분 | 7분 |
| X | 366 | 16분 | 9분 |

- 중앙값은 종료 시각이 있는 기록(C 40,152건, M 5,241건, X 359건)으로 계산했다.
- "종료"는 X선 세기가 최대의 절반으로 줄어든 때라, 눈에 보이는 고리는 더 오래 남는다.
- 위치가 기록된 22,244건의 90%가 위도 5~26°에 있다. 연도별 M·X급은 2008년 1건에서 2024년 938건까지 태양 활동 주기를 따라 크게 달라진다.

### 물리값

| 항목 | 값 | 출처 |
|---|---|---|
| 위도별 자전 (b는 위도) | 하루 14.42° − 2.00° sin²b − 2.09° sin⁴b | Komm 외, 1993. [Sudar 외, 2015](https://arxiv.org/pdf/1501.01285)의 표 2 |
| 쌀알무늬 | 500~2,000km, 수명 5~10분, 흐름 0.5~1.5km/s, 밝기 차이 약 15% | [Rincon·Rieutord, 2018](https://link.springer.com/article/10.1007/s41116-018-0013-5) |
| 초대형 쌀알무늬 | 30,000~35,000km, 24~48시간, 수평 흐름 300~400m/s | 같음 |
| 큰 플레어의 단계 | 충격 3~10분, 섬광 5~20분, 감쇠 1시간~수 시간 | [Benz, 2017](https://link.springer.com/article/10.1007/s41116-016-0004-3) |
| 플레어 온도 | 고리 꼭대기 약 20MK, 아래쪽 고리 1~3MK | 같음 |
| 플레어 띠 간격 예 | 약 30,000km | 같음 |
| 고리 꼭대기 부근 X선원의 높이 | 6,000~25,000km | 같음 |

위 자전식은 항성 기준의 **전체 자전 속도**다. `RotationAxis`의 자전(하루 14.1844°)에 더하면 태양이 두 번 돈다. 표면 무늬에는 두 값의 차이만 적용한다. 목성·토성 풍속표는 처음부터 System III에 대한 차이값이므로 그대로 쓴다.

## 13. 시뮬레이션 기법 참고

| 자료 | 라이선스 | 용도 |
|---|---|---|
| three.js `GPUComputationRenderer` | MIT (three에 포함) | GPU 계산 결과를 텍스처에 저장 |
| [WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) | MIT | 2D 유체 계산 |
| [threejs-fluid-simulation](https://github.com/bandinopla/threejs-fluid-simulation) | MIT | three.js용 유체 계산 |
| [webgl-noise](https://github.com/ashima/webgl-noise) | MIT | 셰이더 노이즈 |
| [Curl-Noise 논문](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf) | 논문 | 소용돌이 무늬 생성 |
| [gaseous-giganticus](https://github.com/smcameron/gaseous-giganticus) | **GPL-2.0** | 가스 행성 무늬 생성. 코드를 가져오면 앱에도 GPL이 적용될 수 있어 참고만 한다 |

## 14. 왜소행성과 카론 지도: `assets/textures/dwarfs/`

| 파일 | 출처 | 가운데 경도 | 비고 |
|---|---|---|---|
| `8k_ceres.jpg` | USGS, Dawn FC(DLR) 400m 원본 | **180°** | 흑백, **행성중심위도**, 남극 둘레 등 약 0.4%가 빈 곳(0) |
| `8k_pluto.jpg` | USGS, New Horizons 300m 원본 | **180°** | 흑백, 약 31°S 남쪽이 빈 곳(넓이의 23.1%) |
| `8k_charon.jpg` | USGS, New Horizons 300m 원본 | 0° | 흑백, 약 29°S 남쪽이 빈 곳(넓이의 26.0%) |
| `2k_pluto_color.png`, `2k_charon_color.png` | NASA PDS, New Horizons MVIC 색 지도 650m / 1km 원본 | 180° / 0° | RGB는 적색(625nm), 둘의 평균, 청색(475nm)의 반사율을 sRGB로 적은 값. 색 자료가 없으면 0. 알파는 흑백 지도의 관측 여부 |
| `4k_haumea_fictional.jpg`, `4k_makemake_fictional.jpg`, `4k_eris_fictional.jpg` | [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0 | 기준 없음 | **상상도.** 원본 그대로, 4096×2048 |

USGS와 PDS의 원본은 커서 저장소에 넣지 않았다.

| 원본 | 바이트 | MD5 | 크기 | 기준 구 | 왼쪽 위 좌표 (m) |
|---|---|---|---|---|---|
| `Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif` | 27,280,830 | `6c11580eaa3aac698db295474414c279` | 7383×3691 | 470km | −1,476,600 / 738,200 |
| `Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif` | 309,806,463 | `3a137d75e3a1a325f3de037a27563ffa` | 24888×12444 | 1,188.3km | −3,733,200 / 1,866,600 |
| `Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif` | 80,613,890 | `fe2e0831fe603d62925a40ddbd537ddf` | 12693×6347 | 606km | −1,903,950 / 952,200 |
| `nh_pluto_color_mosaic.img` | 1,055,701,248 | `1230a9dba1d0771d432ea1af2ab53dc9` | 11487×5744, 4밴드 | 1,188.3km | −3,733,600 / 1,866,800 |
| `nh_charon_color_mosaic.img` | 116,006,912 | `5ed1770566ee6697871cae1cc117b9cf` | 3808×1904, 4밴드 | 606km | −1,904,000 / 952,000 |

앞의 셋은 USGS가 함께 배포하는 `.md5`와 같다. 뒤의 둘은 받은 파일에서 직접 계산한 값이다.

원본을 줄인 방법:

- 라벨의 왼쪽 위 좌표, 해상도, 기준 구의 반지름으로 정확히 경도 360°, 위도 180°가 되는 상자를 구해(가로 2πR ÷ 해상도, 세로는 그 절반) 그 부분만 잘랐다. 상자가 그림 밖으로 나가는 몫은 버렸다.
- 흑백 지도는 Lanczos로 8192×4096으로 바꿔 JPEG 품질 92로 저장했다. 세레스는 7383×3691에서 조금 늘린 것이다.
- 색 지도는 머리말 없는 리틀 엔디언 float32이고 밴드 순서는 CH4, 근적외선, 적색, 청색이다. 네 밴드가 모두 있는(0이나 음의 큰 값이 아닌) 화소만으로 평균을 내어 2048×1024로 줄였다. 초록은 적색과 청색의 평균이다. 값이 있는 화소가 절반이 안 되는 곳은 0으로 두었다.
- 알파는 흑백 지도에서 값이 0이 아닌 화소의 비율을 같은 크기로 줄인 것이다.

지도를 쓸 때 알아 둘 것:

- 명왕성·카론 흑백 원본의 화소값은 sRGB가 아니라 반사율을 직선으로 늘인 값이다. 색 지도의 라벨에는 엄밀한 I/F(반사율)가 아니라고 적혀 있고, 두 천체의 평균 밝기는 서로 견줄 수 없다. 그래서 색 지도는 색의 비율만 쓰고, 평균 밝기는 [Buratti 외, 2017](https://arxiv.org/abs/1604.06129)의 수직 반사율에 맞췄다. 색을 입히고 빈 곳을 메우는 처리는 `tools/prepare_textures.py`에 있다.
- 방향은 완성된 지도에서 확인했다. 세레스 오카토르의 밝은 점은 동경 239.6°, 행성중심위도 20.05°에 있다. **앱의 지도에서는 행성표면위도라 23.1°N에 보여야 맞다.** 명왕성 스푸트니크 평원은 23.0°N 178.1°E, 카론의 붉은 북극은 89.3°N이 중심이다.
- 하우메아·마케마케·에리스는 가까이에서 찍은 사진이 없다. 무늬는 제작자가 그린 것이고, 앱은 밝기만 바꿨다. 마케마케의 실제 색은 이 그림보다 옅은 붉은색으로 알려져 있다.

이용 조건:

- **USGS 지도 셋의 이용 조건은 미확인이다.** 라벨에는 만든 곳(세레스는 DLR, Dawn 팀)만 있고, USGS 페이지는 자동 접속을 막아 읽지 못했다. 세레스는 DLR이 만든 지도라 NASA의 일반 규칙만으로 충분한지도 확인하지 못했다. 공개 배포 전에 확인한다. 내려받는 곳: [세레스](https://planetarymaps.usgs.gov/mosaic/Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif), [명왕성](https://planetarymaps.usgs.gov/mosaic/Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif), [카론](https://planetarymaps.usgs.gov/mosaic/Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif). 사람이 볼 소개 페이지는 확인하지 못해 화면의 자료 출처에는 링크 없이 USGS라고만 적는다.
- 색 지도: Stern, S.A., New Horizons Encounter with the Pluto System: Global Color Maps, Image Cubes, and Absorption Band Maps from the LEISA and MVIC Instruments, Version 1.0, urn:nasa:pds:nh_derived:plutosystem_composition::1.0, NASA Planetary Data System, 2025, [doi:10.26007/mc7j-ef52](https://doi.org/10.26007/mc7j-ef52). 라벨과 안내문에는 인용 방법만 있고 별도의 제한은 없다.
- Solar System Scope: 1번과 같다. 출처와 수정 사실을 적는다.

## 15. 왜소행성과 카론의 물리량과 자전

`pck00011.tpc`에는 세레스, 명왕성, 카론만 있다. 나머지 셋은 논문값이고, 관측되지 않은 것은 **가정**이라고 적었다. 앱의 값은 `src/bodies.js`(물리량)와 `src/ephemeris.js`의 `SPIN`(자전)에 있다. 명왕성의 위치와 자전은 Astronomy Engine이 계산한다.

### 물리량

| 천체 | 반지름 (km) | 질량 (10²¹ kg) | 밀도 (g/cm³) | 출처 |
|---|---|---|---|---|
| 세레스 | 적도 482.1, 극 445.94 | 0.938416 | 2.162 | 극 반지름은 NAIF `dawn_ceres_grv171219_v1.tpc`, 나머지는 `jpl/phys_par.html` |
| 명왕성 | 1,188.3 | 13.0246 | 1.853 | `jpl/phys_par.html` |
| 카론 | 606 | 1.5897 | 1.705 | 반지름은 `pck00011.tpc`. 질량은 Horizons 머리말의 GM(106.10±0.3 km³/s²)에서 계산 |
| 하우메아 | 1,161 × 852 × 513 | 3.952 | 1.86 | 세 축은 [Ortiz 외, 2017](https://arxiv.org/abs/2006.03113), 질량은 [Proudfoot 외, 2024](https://arxiv.org/abs/2403.12782), 밀도는 두 값에서 계산 |
| 마케마케 | 715 | 3.1 | 2.0 | 반지름은 [Brown, 2013](https://arxiv.org/abs/1304.1041), 질량은 `jpl/phys_par.html`, 밀도는 두 값에서 계산 |
| 에리스 | 1,163 | 16.466 (위성 포함) | 2.5 | 질량은 [Holler 외, 2021](https://arxiv.org/abs/2009.13733), 반지름은 같은 논문에 인용된 Sicardy 외, 2011. 밀도는 두 값에서 계산 |

- 표면 중력과 탈출 속도: 세레스·명왕성·마케마케는 `jpl/phys_par.html`, 카론·하우메아·에리스는 질량과 반지름에서 계산했다. 하우메아는 부피가 같은 공(반지름 798km)으로 보고 0.4146m/s², 0.813km/s다. 실제로는 긴 축의 끝과 극이 크게 다르다.
- 공전 주기: 명왕성은 `jpl/phys_par.html`, 카론은 자전 주기(`pck00011.tpc`의 하루 회전)와 같고, 나머지는 Horizons의 순간 궤도 요소다. 해왕성 바깥 천체는 기준 시각에 따라 0.5년쯤 달라진다(`phys_par.html`은 하우메아 284.81년, 마케마케 307.54년, 에리스 557.56년).

### 자전

`W = W0 + 하루 회전 × d`, d는 J2000(TT)부터의 날짜 수다. 극과 W0는 J2000 적도 좌표다.

| 천체 | 극 적경 | 극 적위 | W0 | 하루 회전 | 자전 주기 | 근거 |
|---|---|---|---|---|---|---|
| 세레스 | 291.418° | 66.764° | 170.650° | 952.1532° | 9.074시간 | `pck00011.tpc` |
| 명왕성 | 132.993° | −6.163° | 302.695° | 56.3625225° | 6.3872일 | `pck00011.tpc` |
| 카론 | 132.993° | −6.163° | 122.695° | 56.3625225° | 6.3872일 | `pck00011.tpc` |
| 하우메아 | 285.1° | −10.6° | 253.13° | 2206.704346° | 3.915341시간 | 극은 고리의 극(Ortiz 외, 2017), 주기는 Lellouch 외, 2010. W0는 광도 곡선에서 계산. 회전 방향은 **가정** |
| 마케마케 | 276.5° | −9.2° | 0° | 378.505777° | 22.8266시간 | 주기는 [Hromakina 외, 2019](https://arxiv.org/abs/1904.03679). 극과 W0는 **가정** |
| 에리스 | 36.17° | 44.51° | 291.84° | 22.80516301° | 15.785899일 | 극과 주기는 위성 디스노미아의 궤도(Holler 외, 2021). 적도면이 그 궤도면과 같다는 것은 **가정** |

명왕성의 자전 주기를 화면에 음수(역행)로 적는 것은 궤도면에 대한 기울기가 119.5°라서다. 역행은 이미 극의 방향에 들어 있으니 하루 회전의 부호를 또 뒤집지 않는다. 카론도 같은 방향으로 돌지만, 카론의 궤도면은 명왕성 둘레의 궤도라 기울기가 0°이므로 역행이 아니다.

### 값이 갈린 것

- **세레스의 반지름**: `pck00011.tpc`는 487.3/446km라 질량·밀도와 맞지 않는다. Dawn의 값을 쓴다. 지도의 위도 변환(`tools/prepare_textures.py`의 `RATIO`)도 이 비를 쓰므로 함께 바꿔야 한다.
- **하우메아의 모양**: Ortiz 외, 2017을 쓴다. 이 논문은 2017-01-21 엄폐 때 긴 축이 정확히 지구를 향했다고 두었다. 더 새로운 Proudfoot 외, 2026([PSJ 7:156](https://doi.org/10.3847/PSJ/ae77fa), 2026-06-22 게재, [arXiv:2605.28636](https://arxiv.org/abs/2605.28636))은 그때 14.4±3.6° 벗어나 있었다고 보고 다시 구해 1061 × 844 × 514km, 밀도 2.05를 얻었다. 둘 다 심사를 거쳤다. 앱의 W0로 계산해도 그때 14.0° 벗어나 있어 새 논문과 맞고, 지금 쓰는 모양의 전제와는 그만큼 어긋난다. **새 값으로 바꿀지는 정하지 않았다.** 바꾸려면 `src/bodies.js`의 세 축, 밀도(2.05), 표면 중력(0.44), 탈출 속도(0.83)를 함께 바꾼다. `phys_par.html`의 870km는 엄폐 관측 전 값이라 쓰지 않는다.
- **하우메아의 밀도**: 1.86은 새 질량으로 계산한 값이다. Ortiz 외, 2017은 옛 질량으로 1.885±0.080을 얻고 이를 상한으로 본다(고리가 밝으면 1.757까지 낮아진다).
- **마케마케의 질량과 밀도**: 불확실하다. `phys_par.html`의 질량은 Parker 외, 2018 학회 초록에서 온 것인데 초록은 검색 결과로만 확인했다. 심사 전 원고([arXiv:2509.05880](https://arxiv.org/abs/2509.05880))는 2.69±0.20 × 10²¹kg, 밀도 1.76±0.17이다.
- **마케마케의 자전 주기**: 절반(11.4시간)일 수도 있다. [Kiss 외, 2024](https://arxiv.org/abs/2410.22544)는 둘을 가리지 못했다.
- **에리스**: `phys_par.html`의 1,200km와 1.079일은 옛값이다. 자전이 위성의 공전과 같다는 것은 [Szakáts 외, 2023](https://arxiv.org/abs/2211.07987)과 [Bernstein 외, 2023](https://arxiv.org/abs/2303.13445)이 따로 관측했다. Holler 외, 2021의 밀도 2.43은 위성까지 넣은 평균이라 쓰지 않는다.

### 가정과 검산

- **하우메아의 경도 0°**: 공인된 기준이 없어, 밝기가 가장 낮은 때(하우메아에서의 JD 2454867.042, [Lockwood 외, 2014](https://arxiv.org/abs/1402.4456))에 지구를 향한 긴 축의 끝으로 정했다. 천체 고정 좌표의 +x가 긴 축, z가 중간 축, +y가 짧은 축이다. 주기의 오차가 쌓여 자전 위상의 1σ가 2017년 8°, 2100년 94°다. **먼 날짜에 어느 쪽이 보이는지는 믿을 수 없다.** 회전 방향은 위성 히이아카의 공전과 같다고 보았다. 직접 잰 자료는 찾지 못했다(미확인).
- **마케마케의 극은 미확인이다.** 적도면이 위성의 궤도면과 같다고 가정하고 arXiv:2509.05880의 위치표에 원 궤도를 맞췄다. 답이 둘 나와 더 잘 맞는 (276.5°, −9.2°)를 골랐다. 다른 답은 (104.5°, 14.0°)다. Brown, 2013은 극이 거의 지구를 향한다고 보았다.
- **에리스의 경도 0°**: 디스노미아를 마주 보는 쪽으로 정했다. 이 W0로 구한 디스노미아의 위치가 2007~2018년 관측 5건과 17mas 안에서 맞는다.
- **카론의 위치**: 앱은 카론을 명왕성의 경도 0° 쪽 19,596km에 둔다. Horizons의 방향과는 1900~2100년에 1.1~1.7°, 거리로 390~590km 어긋난다(60개 시점). 까닭은 확인하지 못했다. 태양에서 본 방향은 같은 시점에서 명왕성과 카론 모두 0.13′ 안에서 맞는다.

## 16. 왜소행성과 탐사선의 궤적: `src/dwarfs.js`, `public/probes/tracks.json`, `tracks.bin`

출처: [JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons_file.html). `tools/prepare_orbits.py`가 받아서 만든다. 받은 응답은 저장소에 없고, 검증에 쓰는 값만 `horizons/`에 원문으로 있다. 파일 형식과 오차 한도는 [DESIGN.md](../DESIGN.md)에 있다.

- 좌표는 황도 J2000, 시각은 J2000부터의 TT 날짜 수다. Horizons의 시각은 TDB이고 TT와의 차이는 2ms 이하다.
- 왜소행성(세레스, 하우메아, 마케마케, 에리스)은 태양 중심이다. 천체마다 무작위 시점 3,000개로 재니 오차는 세레스 0.05′, 나머지 0.08′ 이하다.
- 탐사선 8대는 매듭 19,441개, 622,112바이트다. Horizons와 견준 무작위 시점 64,766개와 매듭 사이의 58,011개가 모두 한도 안에 든다. 예외는 아래의 "끊긴 자리"에 걸린 13개뿐이다.
- 행성 중심은 질량 중심이 아니라 행성 몸체(299, 399, 599, 699, 799, 899, 999)다.

### 탐사선마다의 기간

| 탐사선 | 발사 (UTC) | 앱의 자료 (UTC) | 이 날 뒤를 예측으로 적는다 | 그 뒤의 자료 |
|---|---|---|---|---|
| 보이저 1호 | 1977-09-05 12:56 | 1977-09-05 13:58 ~ 2100년 | 추적 1992-04-24 | JPL의 예측 |
| 보이저 2호 | 1977-08-20 14:29 | 1977-08-20 15:31 ~ 2100년 | 추적 1992-10-30 | JPL의 예측 |
| 파이어니어 10호 | 1972-03-03 01:49 | 1972-03-03 02:03 ~ 2100년 | 마지막으로 온전히 교신한 2002-03-03 | 2050-01-01까지 JPL, 그 뒤는 직접 이음 |
| 파이어니어 11호 | 1973-04-06 02:11 | 1973-04-06 02:25 ~ 2100년 | 정밀 추적이 끝난 1990-10-01 | 2050-01-01까지 JPL, 그 뒤는 직접 이음 |
| 뉴허라이즌스 | 2006-01-19 19:00 | 2006-01-19 19:50 ~ 2100년 | 추적 2026-07-20 | 2050-01-01까지 JPL, 그 뒤는 직접 이음 |
| 카시니 | 1997-10-15 08:43 | 1997-10-15 09:26 ~ 2017-09-15 10:32 | 임무 끝까지 | 없음 |
| 주노 | 2011-08-05 16:25 | 2011-08-05 17:18 ~ 2028-09-02 01:37 | 2026-11-23 | JPL의 계획 |
| 파커 | 2018-08-12 07:31 | 2018-08-12 08:15 ~ 2032-12-31 | 추적 2026-11-15 | JPL의 계획 |

- 발사 시각은 Horizons 머리말에서 옮겼다. 머리말에 시각이 없는 뉴허라이즌스는 [NSSDC](https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=2006-001A), 카시니는 [ESA](https://sci.esa.int/web/cassini-huygens/2083-launch-information)의 값이다. 보이저 1호의 머리말은 발사일을 9월 6일로 적지만 자료가 9월 5일에 시작하고 [NSSDC](https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1977-084A)도 9월 5일이라 바로잡았다.
- **발사한 순간에는 아직 자료가 없다**(14분~1시간 뒤에 시작한다). 그래서 앱의 "발사"는 자료가 시작하는 때로 간다.
- "직접 이음"은 마지막 상태에서 태양 중력만으로 계산한 것이다. 같은 방법으로 보이저를 2050년부터 2100년까지 이으면 JPL의 예측과 1호 1.0′, 2호 0.8′ 어긋난다. 보이저 두 대도 2100-01-01 뒤의 하루는 이렇게 이었다(앱의 마지막 시각이 자료의 끝보다 조금 늦다).
- **보이저 1호의 1981-01-01 이전, 2호의 1989-08-29 이전은 대략의 궤적이다.** 머리말이 원뿔 곡선을 이어 붙인(patched conic) 설계용 궤적이라 "rough accuracy"라고 적는다. 목성·토성·천왕성·해왕성 통과가 모두 여기에 든다.
- 예측으로 적는 날은 Horizons 머리말에 적힌 추적의 끝이다. 예외는 셋이다. 파이어니어 11호는 1990-10-01에 무선 장치의 스위치가 고장 나 정밀한 도플러 추적을 더 할 수 없었다([Anderson 외, 2002](https://arxiv.org/abs/gr-qc/0104064)). 교신은 1995년까지 이어졌다. 파이어니어 10호의 머리말에는 마지막으로 신호를 온전히 받은 날만 있다. 주노의 머리말은 2026-11-23 뒤가 계획이라고만 적는다.
- 파이어니어 10·11호의 머리말은 일반적인 역사 용도에는 알맞지만 정밀한 용도에는 조심해서 쓰라고 적는다.
- 카시니는 2017-09-15 10:31 UTC에 토성 대기에 들어가 10:32에 자세를 잃었다. Horizons의 자료는 그 뒤로도 이어지지만 토성 속으로 들어가므로 10:32에서 잘랐다.

### 끊긴 자리

Horizons의 탐사선 자료는 여러 궤적을 이어 붙인 것이라 이음새에서 위치가 건너뛴다. 앱에서는 2초 안에 옮겨 가고, 그동안의 속도는 뜻이 없다. 날짜는 TDB다.

- 파이어니어 11호: 1974-04-19(6만 4천 km), 1976-05-26(46만 km), 1978-07-13(1만 2천 km), 1979-11-01(3만 2천 km), 1984-12-31(38만 km)
- 파이어니어 10호: 1972-03-24(6천 5백 km), 1973-12-24(1만 9천 km), 1983-06-12(13만 km)
- 보이저 1호: 1981-01-01(6만 5천 km)
- 파커: 2025-06-25(8만 km), 2026-05-26(1,400km), 2026-09-02(1,500km)
- 카시니: 2004-07-01(430km)

### 근접 통과

- 최근접 시각과 거리 28건은 Horizons를 1초 간격으로 받아 구했다. 값은 `test/track.test.js`에, 앱의 사건 단추는 `src/bodies.js`의 `PROBES`에 있다.
- 뉴허라이즌스의 명왕성 최근접은 2015-07-14 11:48:28이다. Horizons 머리말에는 11:49:57로 적혀 있다.
- 파커의 22번째 근일점은 2024-12-24 11:41, 태양 중심에서 686만 km다. 거리는 공표값과 맞지만 시각은 공표된 11:53보다 13분쯤 이르다. Horizons 자료 자체의 차이다.
- 주노의 위성 통과는 앱의 위성 위치가 JPL과 조금 달라 거리가 어긋난다. Horizons / 앱: 가니메데(2021-06-07) 3,677 / 3,560km, 유로파(2022-09-29) 1,915 / 1,882km, 이오(2023-12-30) 3,317 / 3,331km.
- UTC는 앱의 시각 변환을 따른다. Astronomy Engine은 윤초 표 대신 근사식을 써서 2015년 2초, 2024년 5초쯤 어긋난다.

### 검증 자료

`horizons/<탐사선>.txt`는 태양 중심, `horizons/<탐사선>_<행성>.txt`는 행성 중심, `horizons/<왜소행성>.txt`는 태양 중심이다. ICRF 적도 좌표, au와 au/일이고, 시점은 만들 때 쓴 매듭과 겹치지 않는다. `test/track.test.js`, `test/ephemeris.test.js`, `test/probes.test.js`가 견준다.

## 17. 탐사선 3D 모형: `assets/models/`

출처: [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources)의 `3D Models/`. 뉴허라이즌스만 [NASA VTAD](https://science.nasa.gov/resource/new-horizons-3d-model/)에서 받았다. 모두 받은 원본 그대로이고, `tools/prepare_models.py`가 `public/probes/`에 앱용 파일을 만든다.

| 파일 | 바이트 | 안테나 방향 (Blender 좌표) | 앱의 파일 | 비고 |
|---|---|---|---|---|
| `Voyager Probe (B).glb` | 1,720,864 | +Z | `voyager.glb` | 1·2호가 함께 쓴다 |
| `Pioneer 10.glb` | 2,049,840 | +Y | `pioneer.glb` | 10·11호가 함께 쓴다 |
| `New_Horizons.glb` | 3,293,532 | +Z | `newhorizons.glb` | 금박이 금속 재질 |
| `Cassini-Huygens (A).glb` | 1,660,492 | +Z | `cassini.glb` | 하위헌스가 붙은 모습(실제로는 2004-12-25에 분리) |
| `Juno (A).glb` | 8,999,028 | +Z | `juno.glb` | 재질 두 개의 투명도가 0 |
| `Parker Solar Probe.glb` | 443,572 | +Y (방열판) | `parker.glb` | |

뉴허라이즌스를 뺀 다섯은 Draco로 압축돼 있다. 앱이 압축 해제기 없이 읽도록 풀어서 저장한다.

- 원본에서 바꾼 것: 부품을 합치고 축과 크기를 맞췄다. 원본에 딸려 온 상자, 투명도가 빠져 흰 판으로 보이는 막, 겹친 접시판을 지웠다. 금속 재질은 비금속으로, 아주 검은 색은 조금 밝게 바꿨다. 삼각형은 줄이지 않았다. 자세한 까닭은 스크립트의 주석에 있다.
- 이용 조건: 3D Resources의 안내문은 "free and without copyright"라고 적는다. [NASA의 일반 규칙](https://www.nasa.gov/nasa-brand-center/images-and-media/)에 따라 출처를 적고, NASA 로고를 쓰지 않으며, NASA가 보증하는 것처럼 보이게 하지 않는다. 모형마다의 제작자 이름은 찾지 못했다(미확인).

### 크기와 질량

| 탐사선 | 주 안테나 지름 | 원점에서 가장 먼 점 (추정) | 질량 | 질량의 출처 |
|---|---|---|---|---|
| 보이저 1·2호 | 3.66m | 14.9m (자력계 붐 끝) | 815kg | [NASA FAQ](https://science.nasa.gov/mission/voyager/frequently-asked-questions/), 연료 포함. NSSDC는 721.9kg |
| 파이어니어 10·11호 | 2.74m | 6.8m (자력계 붐 끝) | 258kg / 259kg | NSSDC [10호](https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1972-012A), [11호](https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1973-019A) |
| 뉴허라이즌스 | 2.1m | 2.1m (발전기 끝) | 478kg | [목성 통과 보도 자료](https://www.nasa.gov/wp-content/uploads/2015/03/168024main_011607_jupiterpresskit.pdf), 연료 포함. NSSDC 본문은 465kg |
| 카시니 | 4m | 11.3m (전파 안테나 끝) | 5,712kg | [발사 보도 자료](https://www.jpl.nasa.gov/news/press_kits/cassini.pdf), 연료와 하위헌스 포함 |
| 주노 | 2.5m | 12.1m (자력계 붐 끝) | 3,625kg | [발사 보도 자료](https://www.jpl.nasa.gov/news/press_kits/JunoLaunch.pdf), 연료 포함 |
| 파커 | 0.6m | 5.1m (자력계 붐 끝) | 635kg 또는 685kg | [보도 자료](https://www.nasa.gov/wp-content/uploads/2018/02/parkersolarprobe_presskit_august2018_final.pdf) 635kg, [임무 페이지](https://science.nasa.gov/mission/parker-solar-probe/) 685kg |

- "가장 먼 점"은 모형의 비율에 실제 안테나 지름(파커는 태양 전지판의 크기)을 곱한 **추정값**이다. 앱은 탐사선을 늘 반지름 100km로 그리므로, 화면의 "실제의 약 N배"는 100km를 이 값으로 나눈 것이다.
- **파커의 발사 질량은 미확인이다.** NASA 자료끼리 값이 달라 화면에는 "약 635~685 kg"으로 적는다. 뉴허라이즌스도 같은 까닭으로 "약 465~478 kg"으로 적는다.
- 파이어니어의 258kg과 259kg은 연료 36kg을 포함한 발사 질량이다. [Anderson 외, 2002](https://arxiv.org/abs/gr-qc/0104064)는 두 대 모두 발사 때 259kg, 연료를 빼면 223kg이라고 적는다. Horizons 머리말이 같은 숫자를 궤도에서의 건조 질량(on-orbit dry mass)이라고 적은 것은 이와 맞지 않는다.

## 18. 태양계의 탄생: `src/birth/`, `public/birth/`

논문 약 100편의 값을 찾고, 다른 검토자가 원문과 다시 견주었다(2026-12-25). 긴 논문은 앞부분만 읽은 것이 많다. **초록** 표시는 본문을 열지 못했다는 뜻이고, **재인용** 표시는 다른 논문에 실린 식이나 값으로 확인했다는 뜻이다. 시각은 모두 첫 고체(CAI)가 굳은 때를 0으로 하는 백만 년(Myr)이다.

### 구름, 태양, 원반의 식 (`src/birth/model.js`)

| 무엇 | 쓴 값 | 근거 |
|---|---|---|
| 시각 0 | 45억 6730만 ± 16만 년 전 | Connelly 외 2012 (재인용: [Desch 외 2023](https://arxiv.org/abs/2212.00390)). Desch는 약 110만 년 더 오래되었다고 본다 |
| 구름이 무너지기 시작한 때 | −0.15 | **고른 값.** 5만 년 안팎([Pignatale 외 2018](https://arxiv.org/abs/1810.10827))부터 유입의 끝 무렵(Brennecka 외 2020, 투고 원고)까지 견해가 갈린다 |
| 붕괴 | 음속 0.26 km/s, 1 태양질량, 반지름 6,562 AU, 유입 0.245 Myr | Shu 1977 (재인용: [Visser 외 2009](https://arxiv.org/abs/0901.1313)) |
| 떨어지는 길 | 초점이 태양인 포물선 | Ulrich 1976 (재인용: [Keto와 Zhang 2010](https://arxiv.org/abs/1002.1864)). 반지름의 시간 변화 Y(s)는 Shu의 해를 적분해 **이 프로젝트에서 맞춘 식**이다(오차 0.02 이하) |
| 분출류 | 반각 25°→37°의 곧은 원뿔 | [Dunham 외 2024](https://arxiv.org/abs/2408.12788)의 중앙값. 모양은 보기용 |
| 태양의 밝기와 크기 | 1 태양질량 경로를 지금이 1이 되게 나눔 | [Baraffe 외 2015](https://arxiv.org/abs/1503.04107)의 표. 별의 나이는 유입이 끝난 때(0.095)를 0.12로 놓았다. 그 전의 크기와 밝기는 근거가 없어 숫자를 보이지 않는다 |
| 원반의 기체 | 처음 0.05 태양질량, 20 AU, 0.4 Myr, α = 0.0024 | 점성으로 퍼지는 닮은꼴 해 (재인용: [Armitage 2007](https://arxiv.org/abs/astro-ph/0701485)) |
| 눈선 | 2.1 AU × (유입 / 10⁻⁸ 태양질량/년)^(4/9), 1 AU에서 멈춤 | [Mulders 외 2015](https://arxiv.org/abs/1505.03516) |
| 기체가 걷히는 때 | 목성 안쪽 3.5~3.8, 바깥쪽 4.6~4.9, 중력 계산은 5부터 | 안쪽은 늦어도 3.8([Wang 외 2017](https://doi.org/10.1126/science.aaf5043), 초록), 바깥은 늦어도 4.89([Weiss 외 2021](https://arxiv.org/abs/2103.02011), 초록). 둘 다 "이때는 이미 없었다"는 상한이다. 걷히는 모양은 보기용 |
| 목성 | 0.9에 지구 20개, 3에 50개, 4에 318개 | [Kruijer 외 2017](https://doi.org/10.1073/pnas.1704461114) (초록). 같은 연구진의 [2020년 값](https://doi.org/10.1038/s41550-019-0959-9)은 0.5에 10~20개, 2에 50개로 더 이르다. 목성이 막은 것이 아니라는 반론: [Stammler 외 2023](https://arxiv.org/abs/2301.05505) (초록), Brasser와 Mojzsis 2020 (학회 초록) |
| 핵의 성장 | (t^(13/18) − t₀^(13/18))³ 꼴 | [Lambrechts와 Johansen 2014](https://arxiv.org/abs/1408.6094) |
| 토성, 천왕성, 해왕성의 시각 | 4.5, 4.6, 4.6에 완성 | **직접 잰 시계가 없다.** 기체가 걷히기 전에 끝나게 고른 값 |
| 원반의 틈 | 깊이 1/(1+0.04K), 너비 | [Kanagawa 외 2016](https://arxiv.org/abs/1603.03853), [2017](https://arxiv.org/abs/1609.02706). 너비 식은 약 지구 60개 무게보다 무거울 때만 맞다 |
| 원시 행성의 성장 | tanh³(t/τ), τ = 0.53 a^2.95 | [Kokubo와 Ida 2012](https://arxiv.org/abs/1212.1558). 최소 질량 원반을 가정한 예시 곡선이다 |
| 행성의 반지름 | 질량^0.279, 질량^0.589 | Chen과 Kipping 2017. 토성과 목성 사이는 이은 선 |

### 거대 행성의 불안정 (`tools/birth/chain.py`, `giants.py`)

- 출발 배열은 목성부터 3:2, 3:2, 2:1, 3:2 공명, 미행성 원반은 지구 20개 무게, 바깥 행성에서 1 AU 떨어진 곳부터 30 AU까지다([Nesvorný와 Morbidelli 2012](https://arxiv.org/abs/1208.2957)). 논문에서 네 기준을 모두 맞춘 것은 가장 좋은 경우에도 약 5%다.
- 사슬의 합격 기준(공명각 진폭 60° 이하, 이심률 0.1 이하)도 이 논문을 따른다. `chain.py`가 만든 사슬은 1만 년 동안 잰 진폭 26~36°(10만 년으로 재면 2:1 쌍은 약 100°까지 커진다), 이심률 0.013~0.052다.
- 돌린 결과: 25벌 가운데 1벌(`3_4`)이 `giants.py`의 조건(끝 궤도의 범위, 목성과 토성의 주기비)을 통과했다. 나머지는 행성이 넷보다 적게 남은 것 12, 800만 년 안에 행성을 잃지 않은 것 7, 주기비가 먼 것 3, 끝 궤도가 먼 것 2다. 공명이 깨지기 직전에서 갈라낸 복제본이라(씨앗 2에서 4벌, 씨앗 3에서 21벌) 서로 독립인 25번은 아니다.
- 고른 `3_4`: 첫 고체 뒤 10.58에 다섯째 행성을 잃고, 끝 궤도는 5.05, 10.07, 16.7, 28.18 AU다. 마지막 20의 평균으로 논문의 기준을 재면 넷 가운데 셋을 맞춘다: 행성 넷, 궤도 크기가 실제의 13% 안(기준 20%)에 이심률 0.03과 기울기 1° 이하, 주기비가 0.28 만에 2.1에서 2.3을 넘고 평균 2.79(기준 2.8 미만). 주기비는 겨우 드는 값이다. 조금씩 커지는 중이라 맨 끝 순간값은 2.81이고, 논문이 어느 때의 값을 재는지는 확인하지 못했다. 못 맞춘 것은 목성 이심률의 고유 진폭으로 약 0.006이다(기준 0.022 초과, 실제 0.044). 다른 결과를 고르면 `src/birth/text.js`의 이 문장도 고친다.
- 다섯째 행성은 **가설**이다. 네 행성으로도 비슷한 성공률을 얻었다는 연구(Batygin 외 2012)도 있다.
- 불안정의 때는 정해지지 않았다. 늦어도 기체가 걷힌 뒤 약 100([Nesvorný 외 2018](https://arxiv.org/abs/1809.04007)). 기체가 걷힌 직후([Liu 외 2022](https://arxiv.org/abs/2205.02026))와 60~100(Avdellidou 외 2024, 비판에 대한 저자들의 [재반론](https://arxiv.org/abs/2404.19390))이 맞선다. 39억 년 전이라는 옛 설명은 근거가 약해졌다([Boehnke와 Harrison 2016](https://doi.org/10.1073/pnas.1611535113), [Zellner 2017](https://arxiv.org/abs/1704.06694), 초록).

### 지구형 행성 (`tools/birth/rocky.py`)

- 0.7~1 AU의 고리에 지구 2개 무게를 두는 출발은 [Hansen 2009](https://arxiv.org/abs/0908.0743)를 따르되, 천체를 400개에서 20개(모두 지구 2.14개 무게)로 바꿨다. **발표된 성공률이 없는 구성**이다. 미행성을 뺐으므로 동역학적 마찰이 없다.
- 닮음의 기준은 [Nesvorný 외 2021](https://arxiv.org/abs/2012.02323): 0.5~1.2 AU에 지구의 1/3보다 무거운 행성이 꼭 둘, 간격 0.139~0.415 AU, 평균 이심률과 기울기 0.0137~0.0548, 화성(1.2~1.8 AU)의 무게 0.054~0.2. 여기에 AMD < 0.0036, RMC 45~180을 더했다([Raymond 외 2009](https://arxiv.org/abs/0905.3750)). 실제 태양계를 넣으면 AMD 0.0016, RMC 89.9이고 모두 통과한다.
- 돌린 결과: 12벌 모두 1억 년까지 돌렸고, 위의 여섯 조건을 모두 맞춘 것은 없다. AMD는 12벌 모두 기준보다 크고(0.0042~0.058, 실제 0.0016), 금성과 지구 자리에 행성 둘이 남은 6벌은 평균 이심률과 기울기도 0.107~0.165로 기준의 두세 배다. 미행성의 마찰이 빠진 탓으로 보인다.
- 고른 것은 가장 많은 넷을 맞춘 씨앗 5다. 끝 궤도와 무게는 0.565 AU에 0.43, 0.889 AU에 1.50, 1.60 AU에 0.107이다. 이심률은 0.17, 0.13, 0.08이고 AMD는 0.0255로 실제의 약 16배다. 지구에 해당하는 행성은 첫 고체 뒤 60.3에 0.107짜리와 탈출 속도의 2.16배로 마지막으로 부딪쳤다. 수성에 해당하는 행성은 나오지 않았다. 다른 결과를 고르면 `src/birth/text.js`의 `settle` 첫 문장(그 뒤로 부딪치지 않는다)도 고친다.
- 부딪치면 모두 합쳐지게 했다. 다만 적분기가 겹침을 작은 걸음의 끝에서만 보므로, 아주 스치는 충돌(단면적으로 약 10~20%)은 놓쳐 그냥 지나간다. 실제로는 큰 충돌의 28%([Stewart와 Leinhardt 2012](https://arxiv.org/abs/1109.4588))에서 49%([Kokubo와 Genda 2010](https://arxiv.org/abs/1003.4384))가 치고 달아난다. 수성의 큰 핵도 이 계산으로는 나오지 않는다.
- 화성의 성장: tanh³(t / 1.8 Myr). Dauphas와 Pourmand 2011 (재인용: [Morishima 외 2013](https://arxiv.org/abs/1301.6110)).

### 달과 그 뒤

- 충돌의 때는 연구마다 다르다: 40.5~60(Thiemens 외 2019), 60 이전(Barboni 외 2017, 초록), 65 ± 20(Schneider와 Kleine 2025, 초록), 95 ± 32(Jacobson 외 2014), 142 ± 25(Maurice 외 2020). 가장 이른 한계는 지구 핵의 나이에서 나온 약 34다(Nimmo 외 2024). 4.35 Ga의 나이는 다시 녹은 때라는 해석이 있다([Nimmo 외 2024](https://doi.org/10.1038/s41586-024-08231-0)).
- 표준 충돌 모형은 충돌체 0.13 지구질량, 탈출 속도, 약 45°다([Nakajima와 Stevenson 2015](https://arxiv.org/abs/1506.04853)). 이 조건으로 달이 되기에 충분한 원반이 생기는지는 논쟁 중이다. 원반을 거치지 않고 바로 생긴다는 계산도 있다([Kegerreis 외 2022](https://arxiv.org/abs/2210.01814)).
- 화면의 달은 100만 년에 지구 반지름의 12배까지 멀어진다. 지구가 식는 빠르기(약 100 W/m²)를 한도로 어림한 값이고, 그 사이의 모양은 보기용이다.
- 암석 증기 약 2,500 K, 약 1,000년, 마그마 바다 약 2~10 Myr: [Zahnle 외 2007](https://doi.org/10.1007/s11214-007-9225-z), [2015](https://arxiv.org/abs/1508.01467).
- 가장 오래된 지르콘 44억 400만 ± 800만 년([Wilde 외 2001](https://doi.org/10.1038/35051550), 초록), 물의 간접 증거 약 43억 년([Mojzsis 외 2001](https://doi.org/10.1038/35051557), 초록), 임브리움 39억 2200만 ± 600만 년([Norman 외 2023](https://ntrs.nasa.gov/citations/20230000870), 학회 초록), 산소 약 24억 3000만 년 전([Poulton 외 2021](https://doi.org/10.1038/s41586-021-03393-7)), 달의 후퇴 3.83 cm/년([Farhat 외 2022](https://arxiv.org/abs/2207.00438)), 카이퍼대 0.02 지구질량([Pitjeva와 Pitjev 2018](https://arxiv.org/abs/1811.05191), 초록) 또는 0.06([Di Ruscio 외 2020](https://doi.org/10.1051/0004-6361/202037920), 초록).
