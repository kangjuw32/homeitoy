# 1톤 트럭 적재 최적화 — 0/1 냅색 DP 체험형 시뮬레이터

문제해결형 프로그래밍 기말 산학연계 팀 프로젝트 (Industry Algorithm Lab 2)

## 제출물

| 제출물 | 파일 |
|---|---|
| ① 프로젝트 보고서 (PDF, 3쪽) | `dist/report.pdf` |
| ② 웹 시뮬레이터 (단일 HTML) | `dist/knapsack-simulator.html` |

## 실행 방법 (평가자용)

`dist/knapsack-simulator.html`을 Chrome, Edge, Safari 같은 웹 브라우저에서 더블클릭해 열면 됩니다.
서버, 설치, 인터넷 연결이 모두 필요 없습니다. 처음 열면 기본 예제(A·B·C, 용량 10)가 설정되어 있습니다.

## 폴더 구조

```
index.html            원본 화면 (css/, js/ 를 불러옴)
css/style.css         스타일
js/knapsack.js        알고리즘 모듈: 입력 검증, DP, 역추적, 탐욕법, 완전탐색 (UI 의존성 없음)
js/verify.js          검증 모듈: 필수 테스트·오류 입력·무작위 교차 검증·예측 보기 생성 (브라우저 검증 실험실과 Node 테스트가 공유)
js/app.js             UI 상태 관리와 렌더링
js/motion.js          화면 애니메이션 헬퍼 (숫자 카운트업, 막대 성장, 색종이, 알림 — '동작 줄이기' 설정 시 자동 비활성)
tests/knapsack.test.js  알고리즘·검증 모듈 단위 테스트 23개 (필수 테스트 4종, 무작위 교차 검증 포함)
tests/e2e.test.js       브라우저 자동화 테스트 27개 (Playwright, REDUCED=1 로 동작 줄이기 모드 검사)
scripts/build.js        css/js를 인라인한 단일 HTML 생성 → dist/knapsack-simulator.html
scripts/build-report.js docs/report.html + docs/team.json → dist/report.pdf
docs/                   보고서 원본, 팀 정보, 스크린샷, 시연 영상(demo.mp4)
```

## 개발자용 명령어

```bash
node tests/knapsack.test.js
```

```bash
node scripts/build.js
```

보고서 PDF를 다시 만들거나 E2E 테스트를 돌리려면 Playwright가 필요합니다.

```bash
npm i -D playwright && npx playwright install chromium
```

```bash
node tests/e2e.test.js
```

```bash
node scripts/build-report.js
```

팀 이름과 팀원 정보는 `docs/team.json`을 수정한 뒤 `node scripts/build-report.js`를 실행하면 보고서에 반영됩니다.
