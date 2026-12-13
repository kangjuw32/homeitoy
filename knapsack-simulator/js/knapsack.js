/**
 * knapsack.js — 0/1 냅색 문제 핵심 알고리즘 모듈 (UI 의존성 없음)
 *
 * 브라우저에서는 window.Knapsack, Node.js에서는 module.exports 로 노출된다.
 * 모든 함수는 순수 함수이며 입력을 변경하지 않는다.
 *
 * 공통 타입
 *   Item      = { name: string, weight: number, value: number }
 *   Selection = { indices: number[], items: Item[], totalWeight: number, totalValue: number, feasible: boolean }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Knapsack = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 과제에서 정한 구현 범위 */
  const LIMITS = Object.freeze({
    MIN_ITEMS: 1,
    MAX_ITEMS: 10,
    MIN_CAPACITY: 0,
    MAX_CAPACITY: 30,
    MIN_WEIGHT: 1,
    MAX_WEIGHT: 30,
    MIN_VALUE: 0,
    MAX_VALUE: 9999,
    MAX_NAME_LENGTH: 20,
  });

  /** 기본 예제 (과제 명세의 학습용 가상 데이터) */
  const DEFAULT_EXAMPLE = Object.freeze({
    capacity: 10,
    items: Object.freeze([
      Object.freeze({ name: 'A', weight: 6, value: 30 }),
      Object.freeze({ name: 'B', weight: 5, value: 24 }),
      Object.freeze({ name: 'C', weight: 5, value: 24 }),
    ]),
  });

  // ---------------------------------------------------------------------------
  // 입력 검증
  // ---------------------------------------------------------------------------

  /**
   * 문자열/숫자 입력을 정수로 엄격하게 변환한다.
   * @param {string|number} raw
   * @param {string} label  오류 메시지에 쓸 항목 이름
   * @param {number} min
   * @param {number} max
   * @returns {{ ok: true, value: number } | { ok: false, error: string }}
   */
  function parseIntegerInRange(raw, label, min, max) {
    const text = String(raw ?? '').trim();
    if (text === '') return { ok: false, error: `${label}: 값을 입력하세요.` };
    if (!/^-?\d+(\.\d+)?$/.test(text)) return { ok: false, error: `${label}: 숫자만 입력할 수 있습니다. (입력값: "${text}")` };
    const num = Number(text);
    if (num < 0) return { ok: false, error: `${label}: 음수는 허용되지 않습니다.` };
    if (!Number.isInteger(num)) return { ok: false, error: `${label}: 소수는 허용되지 않습니다. 정수를 입력하세요.` };
    if (num < min || num > max) return { ok: false, error: `${label}: ${min} 이상 ${max} 이하의 정수여야 합니다.` };
    return { ok: true, value: num };
  }

  /**
   * 사용자 원시 입력(문자열 포함)을 검증하고 정규화된 문제로 변환한다.
   * @param {{ capacity: string|number, items: Array<{name: string, weight: string|number, value: string|number}> }} raw
   * @returns {{ ok: boolean, errors: string[], problem: { capacity: number, items: Item[] } | null }}
   */
  function validateProblem(raw) {
    const errors = [];
    const rawItems = Array.isArray(raw?.items) ? raw.items : [];

    const cap = parseIntegerInRange(raw?.capacity, '전체 용량', LIMITS.MIN_CAPACITY, LIMITS.MAX_CAPACITY);
    if (!cap.ok) errors.push(cap.error);

    if (rawItems.length < LIMITS.MIN_ITEMS || rawItems.length > LIMITS.MAX_ITEMS) {
      errors.push(`물품 수는 ${LIMITS.MIN_ITEMS}개 이상 ${LIMITS.MAX_ITEMS}개 이하여야 합니다. (현재 ${rawItems.length}개)`);
    }

    const seenNames = new Set();
    const items = rawItems.map((it, idx) => {
      const no = idx + 1;
      const name = String(it?.name ?? '').trim();
      if (name === '') errors.push(`${no}번 물품: 이름을 입력하세요.`);
      else if (name.length > LIMITS.MAX_NAME_LENGTH) errors.push(`${no}번 물품: 이름은 ${LIMITS.MAX_NAME_LENGTH}자 이하로 입력하세요.`);
      else if (seenNames.has(name)) errors.push(`${no}번 물품: 이름 "${name}"이(가) 중복됩니다. 결과를 구분할 수 있도록 다른 이름을 쓰세요.`);
      seenNames.add(name);

      const w = parseIntegerInRange(it?.weight, `${no}번 물품 무게`, LIMITS.MIN_WEIGHT, LIMITS.MAX_WEIGHT);
      const v = parseIntegerInRange(it?.value, `${no}번 물품 가치`, LIMITS.MIN_VALUE, LIMITS.MAX_VALUE);
      if (!w.ok) errors.push(w.error);
      if (!v.ok) errors.push(v.error);
      return { name, weight: w.ok ? w.value : NaN, value: v.ok ? v.value : NaN };
    });

    if (errors.length > 0) return { ok: false, errors, problem: null };
    return { ok: true, errors: [], problem: { capacity: cap.value, items } };
  }

  // ---------------------------------------------------------------------------
  // 공통 유틸
  // ---------------------------------------------------------------------------

  /**
   * 물품 인덱스(0부터) 목록으로 선택 결과 객체를 만든다.
   * @param {Item[]} items
   * @param {number[]} indices
   * @param {number} capacity
   * @returns {Selection}
   */
  function evaluateSelection(items, indices, capacity) {
    const sorted = [...new Set(indices)].sort((a, b) => a - b);
    const chosen = sorted.map((i) => items[i]);
    const totalWeight = chosen.reduce((s, it) => s + it.weight, 0);
    const totalValue = chosen.reduce((s, it) => s + it.value, 0);
    return { indices: sorted, items: chosen, totalWeight, totalValue, feasible: totalWeight <= capacity };
  }

  /** 가치/무게 비율 (무게는 1 이상이 보장됨) */
  function ratioOf(item) {
    return item.value / item.weight;
  }

  // ---------------------------------------------------------------------------
  // 동적 계획법
  // ---------------------------------------------------------------------------

  /**
   * dp 표 한 칸을 계산하는 단계 정보를 만든다.
   * 동점이면 "제외"를 택한다(역추적 규칙과 동일).
   * @param {number[][]} dp  이미 채워진 이전 행을 포함한 표
   * @param {Item[]} items
   * @param {number} i  물품 번호(1부터)
   * @param {number} w  현재 용량
   */
  function computeCell(dp, items, i, w) {
    const item = items[i - 1];
    const excludeValue = dp[i - 1][w];
    const fits = item.weight <= w;
    const includeValue = fits ? item.value + dp[i - 1][w - item.weight] : null;
    const take = fits && includeValue > excludeValue;
    return {
      i,
      w,
      item,
      fits,
      excludeValue,
      excludeRef: { i: i - 1, w },
      includeValue,
      includeRef: fits ? { i: i - 1, w: w - item.weight } : null,
      decision: take ? 'include' : 'exclude',
      result: take ? includeValue : excludeValue,
    };
  }

  /**
   * 0/1 냅색 DP 표 전체와 칸별 계산 단계를 생성한다.
   * 시간·공간 복잡도: O(n·W)
   * @param {Item[]} items
   * @param {number} capacity
   * @returns {{ table: number[][], steps: object[] }}
   *   table[i][w] : 앞의 i개 물품만 고려하고 용량이 w일 때의 최대 총가치
   *   steps       : (i=1..n, w=1..W) 순서의 칸 계산 기록
   */
  function buildDpTable(items, capacity) {
    const n = items.length;
    // 초기값: dp[0][w] = 0, dp[i][0] = 0
    const table = Array.from({ length: n + 1 }, () => new Array(capacity + 1).fill(0));
    const steps = [];
    for (let i = 1; i <= n; i++) {
      for (let w = 1; w <= capacity; w++) {
        const step = computeCell(table, items, i, w);
        table[i][w] = step.result;
        steps.push(step);
      }
    }
    return { table, steps };
  }

  /**
   * 완성된 DP 표를 역추적하여 선택 물품을 복원한다.
   * 규칙: dp[i][w] === dp[i-1][w] 이면 물품 i를 제외(동점 시 제외), 아니면 포함.
   * @param {number[][]} table
   * @param {Item[]} items
   * @param {number} capacity
   * @returns {{ indices: number[], trace: object[] }}
   */
  function traceback(table, items, capacity) {
    const trace = [];
    const indices = [];
    let w = capacity;
    for (let i = items.length; i >= 1; i--) {
      const item = items[i - 1];
      const current = table[i][w];
      const above = table[i - 1][w];
      if (current === above) {
        trace.push({ i, w, item, taken: false, current, above, nextW: w });
      } else {
        indices.push(i - 1);
        trace.push({ i, w, item, taken: true, current, above, nextW: w - item.weight });
        w -= item.weight;
      }
    }
    return { indices: indices.reverse(), trace };
  }

  /**
   * DP 풀이 전체(표 + 단계 + 복원 결과)를 반환한다.
   * @param {{capacity: number, items: Item[]}} problem
   */
  function solveDp(problem) {
    const { items, capacity } = problem;
    const { table, steps } = buildDpTable(items, capacity);
    const { indices, trace } = traceback(table, items, capacity);
    return {
      table,
      steps,
      trace,
      optimalValue: table[items.length][capacity],
      selection: evaluateSelection(items, indices, capacity),
    };
  }

  // ---------------------------------------------------------------------------
  // 비율 기준 탐욕법 (비교용 — 최적해를 보장하지 않음)
  // ---------------------------------------------------------------------------

  /**
   * 가치/무게 비율 내림차순으로 물품을 확인하며, 남은 용량에 들어가면 넣는다.
   * 비율이 같으면 입력 순서(앞 번호 우선)로 확인한다.
   * @param {{capacity: number, items: Item[]}} problem
   * @returns {{ order: number[], log: object[], selection: Selection }}
   */
  function solveGreedy(problem) {
    const { items, capacity } = problem;
    const order = items
      .map((_, idx) => idx)
      .sort((a, b) => ratioOf(items[b]) - ratioOf(items[a]) || a - b);

    let remaining = capacity;
    const picked = [];
    const log = order.map((idx) => {
      const item = items[idx];
      const before = remaining;
      const taken = item.weight <= remaining;
      if (taken) {
        picked.push(idx);
        remaining -= item.weight;
      }
      return { index: idx, item, ratio: ratioOf(item), remainingBefore: before, remainingAfter: remaining, taken };
    });
    return { order, log, selection: evaluateSelection(items, picked, capacity) };
  }

  // ---------------------------------------------------------------------------
  // 완전탐색 (검증용, n ≤ 10 이므로 최대 1024가지)
  // ---------------------------------------------------------------------------

  /**
   * 가능한 모든 부분집합을 나열하여 최적값과 최적 조합 목록을 구한다.
   * @param {{capacity: number, items: Item[]}} problem
   * @returns {{ total: number, feasibleCount: number, bestValue: number, bestSelections: Selection[], all: Selection[] }}
   */
  function solveBruteForce(problem) {
    const { items, capacity } = problem;
    const n = items.length;
    const all = [];
    for (let mask = 0; mask < 1 << n; mask++) {
      const indices = [];
      for (let b = 0; b < n; b++) if (mask & (1 << b)) indices.push(b);
      all.push(evaluateSelection(items, indices, capacity));
    }
    const feasible = all.filter((s) => s.feasible);
    const bestValue = Math.max(...feasible.map((s) => s.totalValue)); // 빈 조합이 항상 가능하므로 feasible은 비지 않음
    return {
      total: all.length,
      feasibleCount: feasible.length,
      bestValue,
      bestSelections: feasible.filter((s) => s.totalValue === bestValue),
      all,
    };
  }

  return {
    LIMITS,
    DEFAULT_EXAMPLE,
    parseIntegerInRange,
    validateProblem,
    evaluateSelection,
    ratioOf,
    computeCell,
    buildDpTable,
    traceback,
    solveDp,
    solveGreedy,
    solveBruteForce,
  };
});
