# 냅색 문제 체험형 시뮬레이터 — 제출본 (v2, 1차 수정본 기반)

## 제출 파일 (`submission/`)
| 파일 | 내용 |
|---|---|
| `knapsack-simulator.html` | 웹 기반 시뮬레이터 (CSS·JS 모두 내장된 단일 파일) |
| `report.pdf` | 알고리즘 조사 및 프로젝트 보고서 (A4 3쪽) |

## 실행 방법 (평가자용)
1. `knapsack-simulator.html`을 Chrome / Edge / Whale 등 브라우저로 엽니다(더블클릭).
2. 설치·서버·인터넷 연결이 필요 없습니다. 인터넷을 끊은 상태에서도 동작합니다.
3. 처음 열면 기본 예제(A·B·C, 용량 10)가 설정되어 있습니다. T1~T4 버튼을 누르면 필수 테스트 입력이 불러와집니다.

## 개발자용 (다시 빌드할 때)
```bash
npm install
npm run build                                   # src/simulator.html → submission/knapsack-simulator.html
NODE_PATH=$(npm root -g) node scripts/build-report.js   # docs/report.html → submission/report.pdf
NODE_PATH=$(npm root -g) node tests/offline-e2e.test.js # 인터넷 차단 상태 E2E 18개
node tests/algorithm.test.js                    # 제출 파일의 알고리즘 단위 테스트 23개
```
- `src/original-1차수정본.html`: 팀 1차 수정본 원본
- `src/simulator.html`: 원본 + 수정 사항(오프라인 CSS, '미선택' 표시, 검증 문구, 시나리오별 문구)
