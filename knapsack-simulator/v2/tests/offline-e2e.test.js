/**
 * offline-e2e.test.js — 제출용 HTML을 "인터넷 차단" 상태로 열어 필수 기능을 검증한다.
 * 실행: node tests/offline-e2e.test.js [--shots]   (Playwright 필요)
 */
'use strict';
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

const PAGE = 'file://' + path.join(__dirname, '..', 'submission', 'knapsack-simulator.html');
const SHOTS = process.argv.includes('--shots');
const IMG = path.join(__dirname, '..', 'docs', 'img');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: 'reduce' });
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route(/^https?:\/\//, (r) => r.abort()); // 인터넷 차단
  await page.goto(PAGE);
  let pass = 0;
  const check = async (name, fn) => { await fn(); pass++; console.log('  ✔', name); };
  const text = (sel) => page.locator(sel).innerText();
  const runAll = async () => { if (await page.isEnabled('#btn-run')) await page.click('#btn-run'); };
  const shot = async (sel, name) => { if (SHOTS) await page.locator(sel).screenshot({ path: path.join(IMG, name) }); };

  await check('오프라인에서도 Tailwind 스타일 적용 (배경색·둥근 모서리)', async () => {
    const radius = await page.locator('section').first().evaluate((n) => getComputedStyle(n).borderRadius);
    assert.notEqual(radius, '0px');
  });
  await check('초기 화면: 기본 예제 A·B·C, 용량 10', async () => {
    assert.equal(await page.inputValue('#capacity'), '10');
    assert.equal(await page.locator('#items-body tr').count(), 3);
  });
  if (SHOTS) await page.screenshot({ path: path.join(IMG, 'v2-top.png') });

  await check('DP 단계 진행: 현재 칸 강조와 계산 설명', async () => {
    for (let k = 0; k < 26; k++) await page.click('#btn-step');
    assert.match(await text('#step-explain'), /dp\[3\]\[6\]/);
    await shot('section[aria-labelledby=sec-dp-heading]', 'v2-dp.png');
  });

  const required = [[10, /48/, /B/], [4, /^0$/m, /선택 없음/], [16, /78/, /A/], [0, /^0$/m, /선택 없음/]];
  for (const [cap, val, names] of required) {
    await check(`필수 테스트 용량 ${cap}`, async () => {
      await page.fill('#capacity', String(cap));
      await runAll();
      const t = await text('#result');
      assert.match(t, val); assert.match(t, names); assert.match(t, /✔/);
    });
  }

  await check('직접 선택 없음 → "미선택" 표시 (−48 차이 아님)', async () => {
    await page.fill('#capacity', '10'); await runAll();
    const row = await page.locator('#compare tbody tr').first().innerText();
    assert.match(row, /미선택/);
    assert.doesNotMatch(row, /-48/);
  });

  await check('직접 선택 A+B → 용량 초과, B+C → 최적', async () => {
    const picks = page.locator('#picker button');
    await picks.nth(0).click(); await picks.nth(1).click();
    assert.match(await text('#pick-summary'), /초과/);
    await picks.nth(0).click(); await picks.nth(2).click();
    assert.match(await page.locator('#compare tbody tr').first().innerText(), /최적/);
    await shot('section[aria-labelledby=sec-pick-heading]', 'v2-pick.png');
    await shot('section[aria-labelledby=sec-compare-heading]', 'v2-compare.png');
    await shot('section[aria-labelledby=sec-result-heading]', 'v2-result.png');
    await picks.nth(1).click(); await picks.nth(2).click();
  });

  await check('입력 변경 시 진행 상태 초기화', async () => {
    await page.locator('#items-body tr').nth(0).locator('input').nth(2).fill('31');
    assert.match(await text('#progress'), /0 \/ 30/);
    await page.locator('#items-body tr').nth(0).locator('input').nth(2).fill('30');
  });

  for (const [v, re] of [['', /값을 입력/], ['-3', /음수/], ['2.5', /소수/], ['31', /0 이상 30 이하/], ['abc', /숫자/]]) {
    await check(`오류 입력 "${v}" 안내`, async () => {
      await page.fill('#capacity', v);
      assert.match(await text('#errors'), re);
      if (v === '-3') await shot('section[aria-labelledby=sec-input-heading]', 'v2-error.png');
    });
  }
  await page.fill('#capacity', '10');

  await check('검증 실험실 전체 실행: 4/4, 11/11, 1,000건 일치', async () => {
    await page.click('#lab-run-all');
    assert.match(await text('#lab-required-out'), /4\/4 통과/);
    assert.match(await text('#lab-invalid-out'), /11 \/ 11/);
    assert.match(await text('#lab-random-out'), /1,000건 모두 일치/);
    await shot('#sec-lab', 'v2-lab.png');
  });

  await check('시나리오 4종 전환 + 시나리오별 빈 상태 문구', async () => {
    const tabs = page.locator('#scenario-tabs button');
    assert.equal(await tabs.count(), 4);
    await tabs.nth(1).click();
    assert.match(await text('#label-capacity'), /예산/);
    assert.match(await text('#visual-container-bed'), /신규 사업/);
    await shot('section[aria-labelledby=sec-scenario-heading]', 'v2-scenario-budget.png');
    await tabs.nth(0).click();
  });

  await check('XSS: 이름에 HTML을 넣어도 실행되지 않음', async () => {
    await page.locator('#items-body tr').nth(0).locator('input').first().fill('<img src=x onerror=window.__x=1>');
    assert.equal(await page.evaluate(() => window.__x === 1), false);
  });

  assert.deepEqual(jsErrors, [], 'JS 오류: ' + jsErrors.join(' | '));
  console.log(`\n오프라인 E2E 결과: ${pass} 통과, JS 오류 0건`);
  await browser.close();
})().catch((e) => { console.error('  ✘', e.message); process.exit(1); });
