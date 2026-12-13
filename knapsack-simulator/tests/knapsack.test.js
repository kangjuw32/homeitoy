/**
 * knapsack.test.js — 알고리즘 검증 테스트 (외부 라이브러리 없이 Node.js 내장 assert 사용)
 * 실행: node tests/knapsack.test.js
 */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const K = require(path.join(__dirname, '..', 'js', 'knapsack.js'));

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  ✔ ${name}`);
  } catch (err) {
    results.push({ name, ok: false });
    console.log(`  ✘ ${name}\n    ${err.message}`);
  }
}

const base = (capacity) => ({ capacity, items: K.DEFAULT_EXAMPLE.items.map((it) => ({ ...it })) });
const names = (sel) => sel.items.map((it) => it.name).join(',');

/** 공통 검증: 복원 조합의 무게 ≤ 용량, 가치 = dp[n][W], 중복 선택 없음, 완전탐색 최적값과 일치 */
function assertConsistent(problem) {
  const dp = K.solveDp(problem);
  const bf = K.solveBruteForce(problem);
  const sel = dp.selection;
  assert.ok(sel.totalWeight <= problem.capacity, '복원 조합이 용량을 초과함');
  assert.equal(sel.totalValue, dp.optimalValue, '복원 조합 가치 ≠ dp[n][W]');
  assert.equal(new Set(sel.indices).size, sel.indices.length, '같은 물품이 중복 선택됨');
  assert.equal(dp.optimalValue, bf.bestValue, 'DP 최적값 ≠ 완전탐색 최적값');
  const greedy = K.solveGreedy(problem).selection;
  assert.ok(greedy.feasible, '탐욕법 결과가 용량을 초과함');
  assert.ok(greedy.totalValue <= dp.optimalValue, '탐욕법이 DP보다 큼 (불가능)');
  return { dp, bf, greedy };
}

console.log('\n[필수 테스트]');
test('T1 탐욕법의 한계: 용량 10 → DP B,C / 무게 10 / 가치 48, 탐욕 A / 가치 30', () => {
  const { dp, greedy } = assertConsistent(base(10));
  assert.equal(names(dp.selection), 'B,C');
  assert.equal(dp.selection.totalWeight, 10);
  assert.equal(dp.optimalValue, 48);
  assert.equal(names(greedy), 'A');
  assert.equal(greedy.totalValue, 30);
});
test('T2 선택 가능한 물품 없음: 용량 4 → 선택 없음 / 가치 0', () => {
  const { dp } = assertConsistent(base(4));
  assert.deepEqual(dp.selection.indices, []);
  assert.equal(dp.optimalValue, 0);
});
test('T3 전체 물품 선택 가능: 용량 16 → A,B,C / 무게 16 / 가치 78', () => {
  const { dp } = assertConsistent(base(16));
  assert.equal(names(dp.selection), 'A,B,C');
  assert.equal(dp.selection.totalWeight, 16);
  assert.equal(dp.optimalValue, 78);
});
test('T4 용량 0: 선택 없음 / 가치 0, 계산 단계 0개', () => {
  const { dp } = assertConsistent(base(0));
  assert.deepEqual(dp.selection.indices, []);
  assert.equal(dp.optimalValue, 0);
  assert.equal(dp.steps.length, 0);
});

console.log('\n[완전탐색 직접 나열 (용량 10)]');
test('T5 8가지 조합 나열 → 최적 B,C(48) 유일', () => {
  const bf = K.solveBruteForce(base(10));
  assert.equal(bf.total, 8);
  assert.equal(bf.bestValue, 48);
  assert.equal(bf.bestSelections.length, 1);
  assert.equal(names(bf.bestSelections[0]), 'B,C');
  for (const s of bf.all) console.log(`      {${names(s) || '없음'}} 무게 ${s.totalWeight} 가치 ${s.totalValue} ${s.feasible ? '' : '(용량 초과)'}`);
});

console.log('\n[점화식 / 역추적 세부]');
test('T6 dp 표 값 검증 (용량 10)', () => {
  const { table } = K.solveDp(base(10));
  assert.deepEqual(table[0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(table[1], [0, 0, 0, 0, 0, 0, 30, 30, 30, 30, 30]);
  assert.deepEqual(table[2], [0, 0, 0, 0, 0, 24, 30, 30, 30, 30, 30]);
  assert.deepEqual(table[3], [0, 0, 0, 0, 0, 24, 30, 30, 30, 30, 48]);
});
test('T7 단계 정보: dp[3][10] 은 제외 30 vs 포함 24+24=48 → 포함', () => {
  const { steps } = K.solveDp(base(10));
  const s = steps.find((x) => x.i === 3 && x.w === 10);
  assert.equal(s.excludeValue, 30);
  assert.equal(s.includeValue, 48);
  assert.deepEqual(s.includeRef, { i: 2, w: 5 });
  assert.equal(s.decision, 'include');
});
test('T8 동점이면 제외 규칙: 물품 1개(무게1,가치0) → 선택 없음', () => {
  const dp = K.solveDp({ capacity: 3, items: [{ name: 'Z', weight: 1, value: 0 }] });
  assert.deepEqual(dp.selection.indices, []);
});
test('T9 0/1 조건: 같은 물품 반복 선택 불가 (무게1 가치10, 용량5 → 10)', () => {
  const dp = K.solveDp({ capacity: 5, items: [{ name: 'X', weight: 1, value: 10 }] });
  assert.equal(dp.optimalValue, 10);
});
test('T10 탐욕법 비율 동점 시 입력 순서 우선', () => {
  const g = K.solveGreedy({ capacity: 5, items: [{ name: 'P', weight: 5, value: 10 }, { name: 'Q', weight: 5, value: 10 }] });
  assert.equal(names(g.selection), 'P');
});

console.log('\n[입력 검증]');
const raw = (capacity, items) => K.validateProblem({ capacity, items });
const one = [{ name: 'A', weight: '1', value: '1' }];
test('T11 빈 용량 거부', () => assert.equal(raw('', one).ok, false));
test('T12 음수 용량 거부', () => assert.match(raw('-1', one).errors[0], /음수/));
test('T13 소수 무게 거부', () => assert.match(raw('5', [{ name: 'A', weight: '1.5', value: '1' }]).errors[0], /소수/));
test('T14 문자 입력 거부', () => assert.match(raw('abc', one).errors[0], /숫자/));
test('T15 용량 31 거부 / 30 허용', () => { assert.equal(raw('31', one).ok, false); assert.equal(raw('30', one).ok, true); });
test('T16 무게 0 거부', () => assert.equal(raw('5', [{ name: 'A', weight: '0', value: '1' }]).ok, false));
test('T17 물품 0개 / 11개 거부', () => {
  assert.equal(raw('5', []).ok, false);
  assert.equal(raw('5', Array.from({ length: 11 }, (_, i) => ({ name: `I${i}`, weight: '1', value: '1' }))).ok, false);
});
test('T18 이름 중복·빈 이름 거부', () => {
  assert.equal(raw('5', [{ name: 'A', weight: '1', value: '1' }, { name: 'A', weight: '1', value: '1' }]).ok, false);
  assert.equal(raw('5', [{ name: ' ', weight: '1', value: '1' }]).ok, false);
});

console.log('\n[무작위 교차 검증: DP vs 완전탐색 2,000회]');
test('T19 무작위 입력 2,000건에서 DP 최적값 = 완전탐색 최적값, 복원 조합 유효', () => {
  let seed = 20261213;
  const rand = (lo, hi) => { seed = (seed * 1103515245 + 12345) % 2147483648; return lo + (seed % (hi - lo + 1)); };
  let greedyMiss = 0;
  for (let t = 0; t < 2000; t++) {
    const n = rand(1, 10);
    const items = Array.from({ length: n }, (_, i) => ({ name: `I${i}`, weight: rand(1, 30), value: rand(0, 100) }));
    const { dp, greedy } = assertConsistent({ capacity: rand(0, 30), items });
    if (greedy.totalValue < dp.optimalValue) greedyMiss++;
  }
  console.log(`      탐욕법이 최적해를 놓친 경우: ${greedyMiss} / 2000`);
});

console.log('\n[검증 모듈 verify.js — 브라우저 검증 실험실과 같은 코드]');
const V = require(path.join(__dirname, '..', 'js', 'verify.js'));
test('T20 필수 테스트 4종 모두 통과 (예상 결과 일치 + 자동 검사 5항목)', () => {
  const r = V.runRequiredTests(K);
  assert.equal(r.length, 4);
  for (const x of r) assert.ok(x.pass, `${x.test.name} 실패`);
});
test('T21 오류 입력 11종 모두 올바른 오류 안내', () => {
  const r = V.runInvalidInputTests(K);
  assert.equal(r.length, 11);
  for (const x of r) assert.ok(x.pass, `${x.label}: ${x.message}`);
});
test('T22 무작위 교차 검증 1,000건 전부 일치, 탐욕 반례 발견', () => {
  const r = V.runRandomCrossCheck(K, 1000, 7);
  assert.equal(r.fail, 0);
  assert.ok(r.greedyMiss > 0 && r.smallestCounterexample);
});
test('T23 예측 보기: dp[2][10] 정답 30 + 중복 선택 오답 48 포함', () => {
  const dp = K.solveDp(base(10));
  const st = dp.steps.find((x) => x.i === 2 && x.w === 10);
  const c = V.quizChoices(dp.table, st);
  assert.deepEqual(c.map((x) => x.value), [24, 30, 48]);
  assert.equal(c.find((x) => x.kind === 'correct').value, 30);
  assert.equal(c.find((x) => x.kind === 'sameRow').value, 48);
});

const failed = results.filter((r) => !r.ok).length;
console.log(`\n결과: ${results.length - failed} 통과 / ${failed} 실패`);
process.exit(failed ? 1 : 0);
