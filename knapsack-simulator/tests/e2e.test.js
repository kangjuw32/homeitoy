/**
 * e2e.test.js — 브라우저(Playwright/Chromium)에서 시뮬레이터 화면 동작을 검증한다.
 * 실행: node tests/e2e.test.js [--shots]   (--shots: docs/img 에 보고서용 스크린샷 저장)
 */
'use strict';
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

const PAGE = 'file://' + path.join(__dirname, '..', process.env.PAGE || 'index.html');
const SHOTS = process.argv.includes('--shots');
const IMG = path.join(__dirname, '..', 'docs', 'img');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: process.env.REDUCED || SHOTS ? 'reduce' : 'no-preference' });
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.goto(PAGE);
  let pass = 0;
  const check = async (name, fn) => { await fn(); pass++; console.log('  ✔', name); };
  const text = (sel) => page.locator(sel).innerText();
  const setCap = async (v) => { await page.fill('#capacity', String(v)); };
  const runAll = async () => { if (await page.isEnabled('#btn-run')) await page.click('#btn-run'); };

  await check('초기 화면에 기본 예제(A,B,C / 용량 10) 로드', async () => {
    assert.equal(await page.inputValue('#capacity'), '10');
    assert.equal(await page.locator('#items-body tr').count(), 3);
  });

  await check('최적의 답 패널: 첫 화면에서 B·C / 48 / 10 / 10 과 막대 비교 표시', async () => {
    // 최대 총가치는 0 → 48 로 카운트업 애니메이션되므로 끝날 때까지 기다린다
    await page.waitForFunction(() => /최대 총가치\s*48/.test(document.querySelector('#answer').innerText), null, { timeout: 3000 });
    const t = await text('#answer');
    assert.match(t, /B 무게 5 · 가치 24/);
    assert.match(t, /C 무게 5 · 가치 24/);
    assert.match(t, /최대 총가치\s*48/);
    assert.match(t, /10 \/ 10/);
    assert.doesNotMatch(t, /null|undefined/);
    assert.match(t, /30 · 최적보다 18 낮음/);
    assert.equal(await page.locator('#picker .pick.opt').count(), 2);
    if (SHOTS) await page.locator('section:has(#sec-answer)').screenshot({ path: path.join(IMG, 'answer.png') });
  });

  await check('정답 가리기/보기 토글', async () => {
    await page.click('#btn-toggle-answer');
    assert.match(await text('#answer'), /정답을 가려 두었습니다/);
    assert.equal(await page.locator('#picker .pick.opt').count(), 0);
    await page.click('#btn-toggle-answer');
    assert.match(await text('#answer'), /최대 총가치/);
  });

  await check('정답 가리기: DP 완료 후·용량 0에서도 동작, 가린 상태에서 DP를 끝내면 자동 공개', async () => {
    await page.click('#btn-run');
    assert.equal(await page.isDisabled('#btn-toggle-answer'), false);
    await page.click('#btn-toggle-answer');
    assert.match(await text('#answer'), /정답을 가려 두었습니다/);
    await page.click('#btn-toggle-answer');
    assert.match(await text('#answer'), /최대 총가치/);
    await page.fill('#capacity', '0');
    assert.equal(await page.isDisabled('#btn-toggle-answer'), false);
    await page.click('#btn-toggle-answer');
    assert.match(await text('#answer'), /정답을 가려 두었습니다/);
    await page.click('#btn-toggle-answer');
    await page.fill('#capacity', '10');
    await page.click('#btn-toggle-answer'); // 가림
    await page.click('#btn-run'); // 끝까지 계산 → 자동 공개
    assert.match(await text('#answer'), /최대 총가치/);
    assert.equal(await page.innerText('#btn-toggle-answer'), '정답 가리기');
    await page.click('#btn-reset');
  });

  await check('한 단계 진행 시 현재 칸·참조 칸 강조와 설명 표시', async () => {
    for (let k = 0; k < 6; k++) await page.click('#btn-step'); // dp[1][6]
    assert.equal(await page.locator('#dp-table td.cur').getAttribute('title'), 'dp[1][6]');
    assert.equal(await page.locator('#dp-table td.ex').count(), 1);
    assert.equal(await page.locator('#dp-table td.in').count(), 1);
    assert.match(await text('#step-explain'), /포함이 더 이득/);
    if (SHOTS) await page.locator('section:has(#sec-dp)').screenshot({ path: path.join(IMG, 'dp-step-early.png') });
  });

  await check('물품이 들어가지 않을 때 이유 설명', async () => {
    await page.click('#btn-prev'); // dp[1][5]
    assert.match(await text('#step-explain'), /무게 6이\(가\) 현재 용량 5보다 커서/);
  });

  const required = [
    { cap: 10, items: 'B, C', w: '10 / 10', v: '48' },
    { cap: 4, items: '선택 없음', w: '0 / 4', v: '0' },
    { cap: 16, items: 'A, B, C', w: '16 / 16', v: '78' },
    { cap: 0, items: '선택 없음', w: '0 / 0', v: '0' },
  ];
  for (const t of required) {
    await check(`필수 테스트 용량 ${t.cap} → ${t.items}, 무게 ${t.w}, 가치 ${t.v}`, async () => {
      await setCap(t.cap);
      await runAll();
      const kpis = await page.locator('#result .kpi .value').allInnerTexts();
      assert.deepEqual(kpis.slice(0, 3), [t.items, t.w, t.v]);
      assert.match(kpis[3], /✔/);
      assert.match(await text('#brute summary'), /일치 ✔/);
    });
  }

  await check('용량 10: 탐욕법 A/30, 차이 설명 표시', async () => {
    await setCap(10);
    await runAll();
    const greedyRow = await page.locator('.compare-table tbody tr').nth(1).innerText();
    assert.match(greedyRow, /A\s+6 \/ 10\s*30/);
    assert.match(await text('#greedy-why'), /왜 탐욕법\(30\)이 DP\(48\)보다 18 낮을까요/);
  });

  await check('직접 선택: A+B 는 용량 초과(무효), B+C 는 최적', async () => {
    const picks = page.locator('#picker .pick');
    await picks.nth(0).click(); await picks.nth(1).click();
    assert.match(await text('#pick-summary'), /용량 1 초과/);
    assert.match(await page.locator('.compare-table tbody tr').nth(0).innerText(), /용량 초과/);
    if (SHOTS) {
      await page.locator('section:has(#sec-pick)').screenshot({ path: path.join(IMG, 'pick-over.png') });
    }
    await picks.nth(0).click(); await picks.nth(2).click(); // B + C
    assert.match(await text('#pick-summary'), /유효한 조합/);
    assert.match(await page.locator('.compare-table tbody tr').nth(0).innerText(), /최적 ✔/);
    if (SHOTS) {
      await picks.nth(1).click(); await picks.nth(2).click(); await picks.nth(0).click(); // A만 (탐욕과 동일)
      await page.locator('section:has(#sec-result)').screenshot({ path: path.join(IMG, 'result.png') });
      await page.locator('section:has(#sec-compare)').screenshot({ path: path.join(IMG, 'compare.png') });
      await page.locator('section:has(#sec-dp)').screenshot({ path: path.join(IMG, 'dp-done.png') });
      await picks.nth(0).click();
    }
  });

  await check('트럭 적재함: 선택 화물 블록 표시, 초과 구역, 최적 도달 시 축하 알림', async () => {
    await page.click('[data-preset=default]');
    const picks = page.locator('#picker .pick');
    await picks.nth(0).click(); await picks.nth(1).click(); // A+B = 11 > 10
    assert.equal(await page.locator('#truck-bed .cargo').count(), 2);
    assert.equal(await page.locator('#truck-bed .over-zone').count(), 1);
    await picks.nth(0).click(); await picks.nth(2).click(); // B+C = 최적
    assert.equal(await page.locator('#truck-bed .over-zone').count(), 0);
    await page.waitForSelector('.toast', { timeout: 2000 });
    assert.match(await page.locator('.toast').innerText(), /최적의 조합을 찾았어요/);
    if (SHOTS) await page.locator('section:has(#sec-pick)').screenshot({ path: path.join(IMG, 'pick-truck.png') });
    await picks.nth(1).click(); await picks.nth(2).click();
    await setCap(10); await runAll();
  });

  await check('DP 칸 클릭 → 그 칸의 계산 설명', async () => {
    await setCap(10); await runAll();
    await page.click('#dp-table td[data-i="3"][data-w="10"]');
    const t = await text('#step-explain');
    assert.match(t, /클릭한 칸 살펴보기/);
    assert.match(t, /24 \+ 24 = 48/);
    assert.equal(await page.locator('#dp-table td.cur').getAttribute('title'), 'dp[3][10]');
  });

  await check('역추적 한 단계씩 재생', async () => {
    await page.click('#trace-start');
    assert.match(await text('#step-explain'), /역추적 1 \/ 3: i=3 C/);
    assert.match(await text('#step-explain'), /C 포함/);
    await page.click('#trace-next'); await page.click('#trace-next');
    assert.match(await text('#step-explain'), /A 제외/);
    await page.click('#trace-next');
    assert.match(await text('#step-explain'), /역추적 완료/);
    assert.equal(await page.isDisabled('#trace-next'), true);
  });

  await check('예측 모드: 정답·오답 채점, 중복 선택 오답 설명', async () => {
    await page.check('#quiz-mode');
    await page.click('#btn-reset').catch(() => {});
    await setCap(10);
    assert.match(await page.innerText('#btn-step'), /예측/);
    // 첫 칸 dp[1][1]: 정답 0
    await page.click('#btn-step');
    assert.match(await text('#step-explain'), /예측: dp\[1\]\[1\]/);
    await page.locator('.quiz-choice', { hasText: /^0$/ }).click();
    assert.match(await text('#step-explain'), /정답!/);
    assert.match(await page.innerText('#quiz-score'), /1 \/ 1/);
    // dp[2][10]까지 이동 후 중복 선택 오답(48) 고르기
    await page.uncheck('#quiz-mode');
    for (let k = 0; k < 18; k++) await page.click('#btn-step');
    await page.check('#quiz-mode');
    await page.click('#btn-step');
    assert.match(await text('#step-explain'), /dp\[2\]\[10\]/);
    await page.locator('.quiz-choice', { hasText: /^48$/ }).click();
    assert.match(await text('#step-explain'), /두 번 싣는 셈/);
    await page.uncheck('#quiz-mode');
  });

  await check('검증 실험실: 전체 실행 → 4/4, 11/11, 1,000/1,000 + 반례 불러오기', async () => {
    await page.click('#lab-run-all');
    assert.match(await text('#lab-required-out'), /4 \/ 4 통과/);
    assert.match(await text('#lab-invalid-out'), /11 \/ 11 통과/);
    assert.match(await text('#lab-random-out'), /1,000 \/ 1,000 일치/);
    assert.match(await text('#lab-live'), /DP 최적값 = 완전탐색 최적값/);
    assert.equal(await page.locator('#lab-live li.bad').count(), 0);
    if (SHOTS) await page.locator('section:has(#sec-lab)').screenshot({ path: path.join(IMG, 'lab.png') });
    await page.locator('#lab-random-out button').click();
    await page.waitForFunction(() => /최대 총가치/.test(document.querySelector('#answer').innerText));
    assert.match(await text('#greedy-why'), /DP를 끝까지|정답을 공개|왜 탐욕법/);
    await page.click('[data-preset=default]');
    await setCap(10);
    await runAll();
  });

  await check('입력 변경 시 실행 결과·진행 상태 초기화', async () => {
    assert.match(await text('#progress'), /30 \/ 30/);
    await page.locator('#items-body tr').nth(0).locator('[data-field=value]').fill('31');
    assert.match(await text('#progress'), /0 \/ 30/);
    assert.equal(await page.isVisible('#reset-notice'), true);
    assert.match(await text('#result'), /끝까지 계산하면/);
    await page.locator('#items-body tr').nth(0).locator('[data-field=value]').fill('30');
  });

  for (const [label, sel, val, re] of [
    ['빈 용량', '#capacity', '', /전체 용량: 값을 입력하세요/],
    ['음수 용량', '#capacity', '-3', /음수는 허용되지 않습니다/],
    ['소수 용량', '#capacity', '2.5', /소수는 허용되지 않습니다/],
    ['범위 초과 용량', '#capacity', '31', /0 이상 30 이하/],
    ['문자 무게', '#items-body tr:nth-child(1) [data-field=weight]', 'abc', /숫자만 입력/],
    ['무게 0', '#items-body tr:nth-child(1) [data-field=weight]', '0', /1 이상 30 이하/],
  ]) {
    await check(`오류 입력 안내: ${label}`, async () => {
      await page.fill(sel, val);
      assert.equal(await page.isVisible('#errors'), true);
      assert.match(await text('#errors'), re);
      assert.equal(await page.isDisabled('#btn-step'), true);
      if (SHOTS && label === '음수 용량') await page.locator('section:has(#sec-input)').screenshot({ path: path.join(IMG, 'error.png') });
      await page.fill(sel, sel === '#capacity' ? '10' : '6');
      assert.equal(await page.isVisible('#errors'), false);
    });
  }

  await check('물품 추가(최대 10개) / 삭제', async () => {
    for (let k = 0; k < 7; k++) await page.click('#add-item');
    assert.equal(await page.locator('#items-body tr').count(), 10);
    assert.equal(await page.isDisabled('#add-item'), true);
    await page.locator('#items-body tr').nth(9).locator('button').click();
    assert.equal(await page.locator('#items-body tr').count(), 9);
  });

  await check('물류 시나리오 예제: DP 57 > 탐욕 52', async () => {
    await page.click('[data-preset=logistics]');
    await runAll();
    assert.match(await page.locator('#result .kpi .value').nth(2).innerText(), /^57$/);
    assert.match(await text('#greedy-why'), /DP\(57\)/);
    if (SHOTS) await page.screenshot({ path: path.join(IMG, 'full.png'), fullPage: true });
  });

  await check('XSS 방지: 이름에 HTML 넣어도 텍스트로 표시', async () => {
    await page.click('[data-preset=default]');
    await page.locator('#items-body tr').nth(0).locator('input.name').fill('<img src=x onerror=alert(1)>');
    assert.equal(await page.locator('#picker img').count(), 0);
  });

  if (SHOTS) {
    await page.click('[data-preset=default]');
    await page.setViewportSize({ width: 1280, height: 760 });
    await page.screenshot({ path: path.join(IMG, 'top.png') });
  }

  assert.deepEqual(jsErrors, [], 'JS 오류 발생: ' + jsErrors.join(' | '));
  console.log(`\nE2E 결과: ${pass} 통과, JS 오류 0건`);
  await browser.close();
})().catch((e) => { console.error('  ✘', e.message); process.exit(1); });
