/**
 * verify.js — 알고리즘 검증 모듈 (UI 의존성 없음)
 * 브라우저의 「검증 실험실」과 Node.js 테스트가 같은 검증 코드를 공유한다.
 * 브라우저: window.KnapsackVerify / Node.js: module.exports
 *
 * 모든 함수는 knapsack.js API 객체(K)를 인자로 받는다(의존성 주입 → 단독 테스트 가능).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KnapsackVerify = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 과제 명세의 필수 테스트 4종 (기본 예제 A·B·C 사용) */
  const REQUIRED_TESTS = Object.freeze([
    { id: 'T1', name: '탐욕법의 한계', capacity: 10, expectNames: ['B', 'C'], expectWeight: 10, expectValue: 48, purpose: '탐욕법의 가치 30과 비교' },
    { id: 'T2', name: '선택 가능한 물품 없음', capacity: 4, expectNames: [], expectWeight: 0, expectValue: 0, purpose: '모든 물품이 용량보다 큰 경우' },
    { id: 'T3', name: '전체 물품 선택 가능', capacity: 16, expectNames: ['A', 'B', 'C'], expectWeight: 16, expectValue: 78, purpose: '전체가 들어가는 경우' },
    { id: 'T4', name: '용량 0', capacity: 0, expectNames: [], expectWeight: 0, expectValue: 0, purpose: '경계 조건 처리' },
  ]);

  /** 잘못된 입력과 기대 오류 (오류 처리 검증용) */
  const INVALID_INPUT_CASES = Object.freeze([
    { label: '빈 용량', capacity: '', items: [['A', '6', '30']], expect: /값을 입력/ },
    { label: '음수 용량', capacity: '-3', items: [['A', '6', '30']], expect: /음수/ },
    { label: '소수 용량', capacity: '2.5', items: [['A', '6', '30']], expect: /소수/ },
    { label: '용량 31 (범위 초과)', capacity: '31', items: [['A', '6', '30']], expect: /0 이상 30 이하/ },
    { label: '문자 무게 "abc"', capacity: '10', items: [['A', 'abc', '30']], expect: /숫자만/ },
    { label: '무게 0', capacity: '10', items: [['A', '0', '30']], expect: /1 이상 30 이하/ },
    { label: '음수 가치', capacity: '10', items: [['A', '6', '-5']], expect: /음수/ },
    { label: '빈 이름', capacity: '10', items: [['', '6', '30']], expect: /이름을 입력/ },
    { label: '이름 중복', capacity: '10', items: [['A', '6', '30'], ['A', '5', '24']], expect: /중복/ },
    { label: '물품 0개', capacity: '10', items: [], expect: /1개 이상 10개 이하/ },
    { label: '물품 11개', capacity: '10', items: Array.from({ length: 11 }, (_, i) => [`I${i}`, '1', '1']), expect: /1개 이상 10개 이하/ },
  ]);

  /**
   * 한 문제에 대해 DP 결과가 0/1 냅색 조건을 만족하는지 항목별로 확인한다.
   * @returns {{ dp: object, greedy: object, brute: object, checks: Array<{label: string, ok: boolean, detail: string}>, allOk: boolean }}
   */
  function checkProblem(K, problem) {
    const dp = K.solveDp(problem);
    const greedy = K.solveGreedy(problem);
    const brute = K.solveBruteForce(problem);
    const sel = dp.selection;
    const checks = [
      { label: '복원 조합의 총무게 ≤ 용량', ok: sel.totalWeight <= problem.capacity, detail: `${sel.totalWeight} ≤ ${problem.capacity}` },
      { label: '복원 조합의 총가치 = dp[n][W]', ok: sel.totalValue === dp.optimalValue, detail: `${sel.totalValue} = ${dp.optimalValue}` },
      { label: '같은 물품 중복 선택 없음', ok: new Set(sel.indices).size === sel.indices.length, detail: `선택 번호 [${sel.indices.map((i) => i + 1).join(', ')}]` },
      { label: 'DP 최적값 = 완전탐색 최적값', ok: dp.optimalValue === brute.bestValue, detail: `${dp.optimalValue} = ${brute.bestValue} (2^${problem.items.length} = ${brute.total}가지 나열)` },
      { label: '탐욕법 결과는 유효하고 DP 이하', ok: greedy.selection.feasible && greedy.selection.totalValue <= dp.optimalValue, detail: `탐욕 ${greedy.selection.totalValue} ≤ DP ${dp.optimalValue}` },
    ];
    return { dp, greedy, brute, checks, allOk: checks.every((c) => c.ok) };
  }

  /** 기본 예제에 용량만 바꾼 문제 */
  function defaultProblem(K, capacity) {
    return { capacity, items: K.DEFAULT_EXAMPLE.items.map((it) => ({ ...it })) };
  }

  /**
   * 필수 테스트 4종을 실행하고 예상/실제 결과를 비교한다.
   * @returns {Array<object>} 테스트별 { test, actualNames, actualWeight, actualValue, greedyValue, checks, pass }
   */
  function runRequiredTests(K) {
    return REQUIRED_TESTS.map((test) => {
      const r = checkProblem(K, defaultProblem(K, test.capacity));
      const sel = r.dp.selection;
      const actualNames = sel.items.map((it) => it.name);
      const matchesExpectation = actualNames.join(',') === test.expectNames.join(',')
        && sel.totalWeight === test.expectWeight && r.dp.optimalValue === test.expectValue;
      return {
        test,
        actualNames,
        actualWeight: sel.totalWeight,
        actualValue: r.dp.optimalValue,
        greedyNames: r.greedy.selection.items.map((it) => it.name),
        greedyValue: r.greedy.selection.totalValue,
        checks: r.checks,
        pass: matchesExpectation && r.allOk,
      };
    });
  }

  /**
   * 잘못된 입력마다 오류 안내가 나오는지 확인한다.
   * @returns {Array<{ label: string, input: string, message: string, pass: boolean }>}
   */
  function runInvalidInputTests(K) {
    return INVALID_INPUT_CASES.map((c) => {
      const res = K.validateProblem({ capacity: c.capacity, items: c.items.map(([name, weight, value]) => ({ name, weight, value })) });
      const message = res.errors.find((e) => c.expect.test(e)) || res.errors[0] || '(오류 없음)';
      const shown = c.items.length > 3 ? `물품 ${c.items.length}개` : c.items.map(([n, w, v]) => `${n || '""'}(${w},${v})`).join(' ');
      return { label: c.label, input: `용량 "${c.capacity}" · ${shown || '물품 없음'}`, message, pass: !res.ok && c.expect.test(message) };
    });
  }

  /** 재현 가능한 의사난수 (선형 합동 생성기) */
  function makeRandom(seed) {
    let s = seed >>> 0;
    return (lo, hi) => {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      return lo + (s % (hi - lo + 1));
    };
  }

  /**
   * 무작위 입력으로 DP와 완전탐색을 비교한다. 탐욕법 반례 중 가장 작은 것을 함께 반환한다.
   * @param {object} K
   * @param {number} count  검사 횟수
   * @param {number} [seed]
   */
  function runRandomCrossCheck(K, count, seed = 20261213) {
    const rand = makeRandom(seed);
    let pass = 0;
    let greedyMiss = 0;
    let worstGap = 0;
    const failures = [];
    let smallestCounterexample = null;
    for (let t = 0; t < count; t++) {
      const n = rand(1, 10);
      const items = Array.from({ length: n }, (_, i) => ({ name: String.fromCharCode(65 + i), weight: rand(1, 30), value: rand(0, 100) }));
      const problem = { capacity: rand(0, 30), items };
      const r = checkProblem(K, problem);
      if (r.allOk) pass++;
      else if (failures.length < 5) failures.push(problem);
      const gap = r.dp.optimalValue - r.greedy.selection.totalValue;
      if (gap > 0) {
        greedyMiss++;
        worstGap = Math.max(worstGap, gap);
        if (!smallestCounterexample || n < smallestCounterexample.items.length) smallestCounterexample = problem;
      }
    }
    return { count, pass, fail: count - pass, greedyMiss, worstGap, failures, smallestCounterexample };
  }

  /**
   * 예측 모드 보기 생성: 정답 + 대표적인 오답(제외값, 포함값, 같은 행 참조 = 중복 선택 오류).
   * @param {number[][]} table  완성된 DP 표
   * @param {object} step  K.computeCell 결과
   * @returns {Array<{ value: number, kind: 'correct'|'exclude'|'include'|'sameRow', note: string }>}
   */
  function quizChoices(table, step) {
    const { i, w, item } = step;
    const options = [{ value: step.result, kind: 'correct', note: '정답' }];
    const add = (value, kind, note) => {
      if (value !== null && !options.some((o) => o.value === value)) options.push({ value, kind, note });
    };
    add(step.excludeValue, 'exclude', `싣지 않는 경우(dp[${i - 1}][${w}])만 본 값입니다.`);
    if (step.fits) {
      add(step.includeValue, 'include', `싣는 경우(${item.value} + dp[${i - 1}][${w - item.weight}])만 본 값입니다.`);
      // 같은 행(i)을 참조하면 같은 화물을 여러 번 싣게 된다 (무한 냅색의 점화식)
      const sameRow = Math.max(table[i - 1][w], item.value + table[i][w - item.weight]);
      add(sameRow, 'sameRow', `같은 행 dp[${i}][${w - item.weight}]를 쓰면 ${item.name}을(를) 두 번 싣는 셈이 되어 0/1 조건을 어깁니다.`);
    } else {
      add(item.value, 'include', `${item.name}의 무게 ${item.weight}이(가) 용량 ${w}보다 커서 실을 수 없으니 가치 ${item.value}은(는) 얻을 수 없습니다.`);
    }
    return options.sort((a, b) => a.value - b.value);
  }

  return { REQUIRED_TESTS, INVALID_INPUT_CASES, checkProblem, runRequiredTests, runInvalidInputTests, runRandomCrossCheck, quizChoices };
});
