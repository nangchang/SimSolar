# 태양계 시뮬레이터

태양, 8개 행성, 달, 목성의 4대 위성을 브라우저에서 3D로 보여 준다. 위치와 자전은 날짜와 시각에 맞춰 실시간으로 계산한다. 목성·토성의 대기 흐름과 태양의 자기 고리는 미리 계산해 둔 자료를 재생한다. 서버는 필요 없다.

## 실행

Node.js 22.12 이상이 필요하다.

```bash
npm install
```

```bash
npm run dev
```

터미널에 나오는 주소(보통 http://localhost:5173)를 브라우저로 연다. 배포할 때는 `npm run build`로 만든 `dist/`를 정적 웹 서버에 올린다(하위 경로도 된다). 시험은 `npm test`.

## 볼거리

| 보고 싶은 것 | 방법 |
|---|---|
| 목성·토성의 구름 흐름 | 행성을 고르고 **표면 시점**을 켠다. 시간 속도는 6시간/초가 알맞다. |
| 토성의 육각형 | 토성을 고르고 표면 시점에서 북극 쪽으로 돌린다. |
| 태양 플레어 | 태양을 고르고 **다음 X급**을 누른다. 그 시각으로 가서 플레어가 난 곳을 비춘다. |
| 자기 고리와 코로나 | 태양의 관측 파장을 171 Å으로 바꾼다. |
| 실제 크기와 거리 | 보기 설정에서 **실제 비율**을 누른다. |

조작: 끌면 회전, 휠이나 두 손가락으로 확대, 천체나 이름을 누르면 따라간다. 스페이스 키는 재생과 일시정지. 화면을 누르거나 Tab으로 고른 뒤에는 화살표 키로 돌리고 +/−로 확대한다.

주소에 값을 붙이면 원하는 장면으로 바로 열린다. 예: `/?focus=jupiter&view=surface&rate=21600`

- `t` 시각(예: `2024-10-03T12:18Z`), `focus` 천체(`sun`, `earth`, `io` 등), `view=surface`
- `rate` 시간 속도(실제 1초에 흐르는 초, 0이면 멈춘 채로 연다), `size` 크기 배율(1~2000), `dist` 거리 압축 지수(0.35~1)
- `band` 태양 파장(`visible`, `171`, `193`, `304`), `ui=0` 조작 화면 숨기기

## 사실과 지어낸 것

- 위치는 JPL Horizons와 0.32′ 안에서 일치한다(1900~2100년의 6개 날짜, 9개 천체로 확인). 자전은 IAU 자전 요소(pck00011)를 따른다. 날짜 범위는 1900~2100년이다.
- 구름은 관측한 풍속으로 계산한 2차원 흐름이다. 그 날짜의 실제 구름 모습은 아니다.
- 플레어의 시각과 세기는 1995-01-03부터 2026-12-13까지 GOES 기록이다. 위치 기록이 없는 플레어(전체의 44%)는 자리만 임의로 정하고, 그 밖의 날짜의 플레어는 시각·세기·위치를 모두 통계로 만든다. 화면에 그렇게 적는다.
- 태양의 극자외선 표면과 자기 고리는 2025년 3월 관측 지도 하나로 만들었다. 다른 날짜에도 같은 지도를 쓴다.

자료의 출처와 이용 조건은 [reference/README.md](reference/README.md)에, 좌표와 파일 형식은 [DESIGN.md](DESIGN.md)에 있다. 화면의 **자료 출처**에 확인한 표기를 적었다. 이용 조건을 확인하지 못한 자료는 `reference/README.md`에 표시했으니 공개하기 전에 확인한다.

## 자료 다시 만들기

`public/`의 파일은 모두 `assets/`와 `reference/`의 원본에서 `tools/`의 스크립트로 만든다. [uv](https://docs.astral.sh/uv/)가 필요하다. 앱을 실행하기만 할 때는 하지 않아도 된다.

```bash
uv run -q --no-project --with numpy --with pillow --with scipy python tools/prepare_textures.py
```

```bash
uv run -q --no-project --with numpy --with scipy --with pillow --with astropy --with numba python tools/prepare_sun.py
```

구름 흐름은 [tools/flow/render.py](tools/flow/render.py) 머리말의 명령을 따른다. 행성마다 10분쯤 걸리고 임시 파일이 1.5GB쯤 생긴다. 풍속과 소용돌이 설정은 [tools/flow/config.py](tools/flow/config.py)에 있다.

화면을 자동으로 찍어 확인할 때는 `node tools/shot.mjs <주소> <그림.png>`을 쓴다(macOS의 Chrome).
