# 자료 목록

수집일: 2026-12-23. 범위: 태양, 8개 행성, 달, 목성 4대 위성과 태양 플레어, 목성·토성 대기 흐름 시뮬레이션.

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

출처: [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html), 응답 원문.

- 시점(TDB): 1900-01-01, 1950-01-01, 2000-01-01 12:00, 2026-12-23, 2050-01-01, 2100-01-01
- 행성은 태양 중심, 달(`moon_geocentric.txt`)은 지구 중심
- ICRF 적도 좌표, au와 au/일, 광행시간 보정 없음

시각이 TDB이므로 비교할 때는 `AstroTime.FromTerrestrialTime(JD − 2451545.0)`으로 시각을 만든다. UT로 넣으면 ΔT만큼 어긋난다.

### 미리 비교한 결과 (Astronomy Engine 2.1.19)

- 위치(`HelioVector`, `GeoMoon`): 6개 시점 모두 각도 오차 0.32′ 이하, 거리 오차 0.004% 이하
- 자전(`RotationAxis`)과 `pck00011.tpc`: 지구를 뺀 9개 천체는 일치. 지구는 3번 항목대로 따로 처리한다.

## 6. 궤도 요소: `jpl/approx_pos.html`

출처: [JPL Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html). 1800~2050년용과 기원전 3000~서기 3000년용 요소, 계산식. 위치 계산은 Astronomy Engine이 하므로 1단계에 꼭 필요하지는 않다.

## 7. 라이브러리 (npm, 아직 설치하지 않음)

| 패키지 | 최신 버전 | 라이선스 | 비고 |
|---|---|---|---|
| `three` | 0.188.0 | MIT | |
| `astronomy-engine` | 2.1.19 | MIT | 2023-12 이후 갱신 없음 |
| `vite` | 8.4.5 | MIT | 기획서에 없음. 개발 서버 후보 |

## 8. 받지 않은 참고 자료

- [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources): 수성과 천왕성 이미지가 없어 기본 텍스처로 쓰지 않는다. 목성 4대 위성 지도만 받았다(9번). 이후 단계에 쓸 탐사선 모델(보이저, 카시니, 주노, 갈릴레오, 마젤란, 메신저, 파이어니어 10호)이 있다.
- Jean Meeus, *Astronomical Algorithms*: 저작권이 있는 책이라 서지만 적는다.

## 9. 목성 4대 위성 지도: `assets/textures/moons/`

| 파일 | 출처 | 가운데 경도 | 비고 |
|---|---|---|---|
| `8k_io.jpg` | USGS, 1km 원본 | 0° | 컬러, 빈 곳 없음 |
| `8k_europa.jpg` | USGS, 500m 원본 | **180°** | 흑백, 남극 등 약 4% 빈 곳 |
| `8k_ganymede.jpg` | USGS, 1.4km 원본 | **180°** | 컬러, 극지방 약 4% 빈 곳 |
| `8k_callisto.jpg` | USGS, 1km 원본 | **180°** | 흑백, 극지방 약 4% 빈 곳 |
| `io_a`, `io_b`, `europa`, `ganymede`, `callisto` | NASA 3D Resources | 0° | 1440×720, 비교용 |

- USGS 원본([planetarymaps.usgs.gov/mosaic](https://planetarymaps.usgs.gov/mosaic/))을 8192×4096 JPEG로 줄였다. 모두 북쪽이 위, 동쪽이 오른쪽이다. USGS 페이지에 이오는 퍼블릭 도메인, 유로파는 이용 제한 없음으로 적혀 있다. 가니메데와 칼리스토는 이용 조건을 확인하지 못했으니 공개 배포 전에 확인한다(2026-12-24에 다시 찾아봤다. 칼리스토는 검색 결과에 퍼블릭 도메인으로 나오지만, USGS 페이지가 자동 접속을 막아 원문은 읽지 못했다: [칼리스토](https://astrogeology.usgs.gov/search/map/callisto_galileo_voyager_global_mosaic_1km), [가니메데](https://astrogeology.usgs.gov/search/map/ganymede_voyager_galileo_simple_cylindrical)).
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
