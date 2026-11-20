# 미국 철강 수입 및 규제 모니터 (Next.js)

Streamlit 앱(`us_trade_monitor.py`)을 Next.js(App Router, TypeScript)로 옮긴 프로젝트입니다. 화면, 기능, 디자인은 그대로입니다.

## 실행

1. `run_next.bat`을 더블클릭합니다. 처음 한 번은 패키지 설치(`npm install`)로 1~2분 걸립니다.
2. 브라우저에서 http://localhost:3000 이 열립니다.

터미널에서 직접 실행하려면 이 폴더에서 `npm install` 후 `npm run dev`를 입력합니다.

## API 키

키는 코드에 넣지 않습니다. 아래 순서로 찾습니다.

1. 이 폴더의 `.env.local`
2. 상위 폴더의 `hyundaicorp-ai-dashboard/.env` (기존 Streamlit 앱과 같은 파일)

필요한 이름: `CENSUS_KEY`, `DATA_GO_KR_KEY`, `DATA_GOV_KEY`, `COMTRADE_KEY`

## 구조

| 위치 | 내용 |
|---|---|
| `app/page.tsx`, `components/App.tsx` | 화면 틀: 로고 인트로, 조회 조건, 메뉴, 로딩 화면 |
| `components/charts.ts` | ECharts 차트 (툴팁, 물량/비중 전환, 끝 라벨) |
| `app/api/view` | 화면 한 개를 서버에서 계산해 돌려주는 API |
| `app/api/excel`, `refresh`, `progress` | 엑셀 다운로드, 새로 받기, 로딩 진행 문구 |
| `lib/core.ts` | 환경변수, HTTP, 디스크 캐시, Census 수입통계 |
| `lib/ctx.ts` | 조회 조건으로 기간과 집계를 준비 |
| `lib/viz.ts` | 카드, 표, 순위 막대, 지도, 차트 옵션 |
| `lib/views/*` | 화면별 계산: 상황판, 공급국, 품목 및 HS, 한국 수출, 북미 3국, AD/CVD, 통관 지도, 오퍼 비교, 규제 공시, 1장 리포트 |
| `lib/gen/data.json` | 품목군, HS 코드, 국가명, 지도 좌표 등 기준 데이터 |

받아 온 통계는 상위 폴더의 `.cache`에 하루 동안 저장되며, 기존 Streamlit 앱과 같은 파일을 함께 씁니다.
