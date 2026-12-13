/**
 * app.js — 시뮬레이터 UI 계층
 * 알고리즘은 knapsack.js(window.Knapsack)에만 있고, 이 파일은 상태 관리와 화면 렌더링만 담당한다.
 * 보안: 사용자 입력(화물 이름 등)은 innerHTML에 넣지 않고 항상 textContent로 출력한다.
 */
(function () {
  'use strict';
  const K = window.Knapsack;
  const V = window.KnapsackVerify;
  // 애니메이션 모듈이 없어도 시뮬레이터는 동작하도록 no-op 대체
  const M = window.Motion || {
    reduced: () => true, animateNumber: (n, f, t) => { n.textContent = String(t); }, replay: () => {},
    growWidth: (n, f, t) => { n.style.width = `${t}%`; }, confetti: () => {}, toast: () => {},
  };
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------------------
  // DOM 헬퍼: el('td', {class: 'x'}, '텍스트', childNode, ...)
  // ---------------------------------------------------------------------------
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(attrs || {})) {
      if (val === undefined || val === null || val === false) continue;
      if (key === 'class') node.className = val;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), val);
      else node.setAttribute(key, val === true ? '' : String(val));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }
  const fmtRatio = (r) => (Number.isFinite(r) ? r.toFixed(2) : '-');
  const listNames = (items) => (items.length ? items.map((it) => it.name).join(', ') : '선택 없음');

  // ---------------------------------------------------------------------------
  // 예제 데이터
  // ---------------------------------------------------------------------------
  const PRESETS = {
    default: () => ({ capacity: String(K.DEFAULT_EXAMPLE.capacity), items: K.DEFAULT_EXAMPLE.items.map((it) => ({ ...it })) }),
    logistics: () => ({
      capacity: '10',
      items: [
        { name: '냉장 의약품', weight: 2, value: 13 },
        { name: '반도체 부품', weight: 4, value: 24 },
        { name: '대형 가전', weight: 6, value: 33 },
        { name: '생활용품', weight: 3, value: 12 },
        { name: '식자재', weight: 7, value: 28 },
        { name: '사무용품', weight: 1, value: 3 },
      ],
    }),
    random: () => {
      const r = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
      const n = r(4, 7);
      const cargo = ['가전', '의류', '식품', '도서', '부품', '가구', '화장품', '의약품', '완구', '공구'];
      return {
        capacity: String(r(8, 20)),
        items: Array.from({ length: n }, (_, i) => ({ name: cargo[i], weight: r(1, 9), value: r(3, 40) })),
      };
    },
  };

  // ---------------------------------------------------------------------------
  // 상태
  // ---------------------------------------------------------------------------
  let nextId = 1;
  const state = {
    rawCapacity: '',
    rawItems: [], // { id, name, weight, value } — 문자열 그대로 보관
    picks: new Set(), // 사용자가 직접 고른 화물 id
    problem: null, // 검증된 문제 { capacity, items }
    errors: [],
    solution: null, // K.solveDp 결과
    greedy: null, // K.solveGreedy 결과
    stepIndex: 0, // 완료된 계산 단계 수 (0 ~ steps.length)
    autoTimer: null,
    showAnswer: true, // 최적의 답 공개 여부 (DP 계산을 마치는 순간 자동 공개, 이후에도 다시 가릴 수 있음)
    // 애니메이션용 이전 화면 상태 (변화량만 움직이게 하기 위함)
    anim: { truckIds: new Set(), wasOver: false, userWasOptimal: false, bars: {}, opt: null },
    inspect: null, // 사용자가 클릭해 살펴보는 칸 { i, w }
    traceIdx: null, // 역추적 단계 재생 위치 (null이면 재생 안 함)
    quiz: { on: false, asked: 0, correct: 0, question: null, feedback: null }, // 예측 모드
  };

  const isDone = () => state.solution !== null && state.stepIndex >= state.solution.steps.length;
  /** 최적해를 화면에 공개해도 되는지 */
  const isRevealed = () => state.solution !== null && state.showAnswer;

  // ---------------------------------------------------------------------------
  // 상태 변경
  // ---------------------------------------------------------------------------

  /** 입력값으로부터 문제를 다시 검증하고, 실행 결과/진행 상태를 초기화한다. */
  function onInputChanged({ notify = true } = {}) {
    const hadProgress = state.stepIndex > 0;
    stopAuto();
    const res = K.validateProblem({
      capacity: state.rawCapacity,
      items: state.rawItems.map(({ name, weight, value }) => ({ name, weight, value })),
    });
    state.errors = res.errors;
    state.problem = res.problem;
    state.solution = res.ok ? K.solveDp(res.problem) : null;
    state.greedy = res.ok ? K.solveGreedy(res.problem) : null;
    state.stepIndex = 0;
    state.anim.userWasOptimal = false;
    clearViewModes();
    state.quiz.asked = 0;
    state.quiz.correct = 0;
    $('reset-notice').hidden = !(notify && hadProgress);
    if (!$('reset-notice').hidden) M.replay($('reset-notice'), 'flash-in');
    renderAllExceptInputs();
  }

  function loadPreset(key) {
    const preset = PRESETS[key]();
    state.rawCapacity = preset.capacity;
    state.rawItems = preset.items.map((it) => ({ id: nextId++, name: it.name, weight: String(it.weight), value: String(it.value) }));
    state.picks.clear();
    renderInputs();
    onInputChanged({ notify: false });
  }

  function addItem() {
    if (state.rawItems.length >= K.LIMITS.MAX_ITEMS) return;
    const used = new Set(state.rawItems.map((it) => it.name));
    let label = '';
    for (let c = 65; c < 91 && !label; c++) if (!used.has(String.fromCharCode(c))) label = String.fromCharCode(c);
    state.rawItems.push({ id: nextId++, name: label || `화물${state.rawItems.length + 1}`, weight: '1', value: '1' });
    renderInputs();
    onInputChanged();
  }

  function removeItem(id) {
    state.rawItems = state.rawItems.filter((it) => it.id !== id);
    state.picks.delete(id);
    renderInputs();
    onInputChanged();
  }

  function togglePick(id) {
    if (state.picks.has(id)) state.picks.delete(id);
    else state.picks.add(id);
    renderPicker();
    renderAnswer();
    renderCompare();
    celebrateIfOptimal();
  }

  /** 사용자 조합이 처음으로 최적값에 도달하면 색종이 + 알림 */
  function celebrateIfOptimal() {
    const sel = userSelection();
    const optimal = !!sel && sel.indices.length > 0 && sel.feasible && sel.totalValue === state.solution.optimalValue;
    if (optimal && !state.anim.userWasOptimal) {
      M.confetti($('truck-scene'));
      M.toast(`🎉 최적의 조합을 찾았어요! 총가치 ${sel.totalValue}`);
    }
    state.anim.userWasOptimal = optimal;
  }

  /** DP 계산을 끝까지 마치면 가려 둔 정답을 공개한다(화물 카드의 🏆 표시 포함). */
  function revealOnFinish() {
    if (state.showAnswer) return;
    state.showAnswer = true;
    renderPicker();
  }

  function toggleAnswer() {
    state.showAnswer = !state.showAnswer;
    renderPicker();
    renderRun();
  }

  // 실행 제어 ------------------------------------------------------------------
  /** 칸 살펴보기·역추적 재생·예측 질문을 모두 닫는다 */
  function clearViewModes() {
    state.inspect = null;
    state.traceIdx = null;
    state.quiz.question = null;
    state.quiz.feedback = null;
  }

  /** 「다음 단계」: 예측 모드면 먼저 질문을 띄우고, 아니면 바로 한 칸 진행 */
  function nextStep() {
    if (!state.solution || isDone()) return;
    if (state.quiz.on) {
      if (state.quiz.question) return; // 이미 질문 중
      state.inspect = null;
      state.traceIdx = null;
      state.quiz.feedback = null;
      state.quiz.question = state.solution.steps[state.stepIndex];
      renderRun();
      return;
    }
    step(1);
  }

  /**
   * 예측 답안 처리: 채점 후 해당 칸을 실제로 계산(한 단계 진행)한다.
   * @param {object|null} choice  quizChoices() 보기 중 하나, null이면 건너뛰기
   */
  function answerQuiz(choice) {
    const q = state.quiz.question;
    if (!q) return;
    if (choice) {
      state.quiz.asked++;
      if (choice.kind === 'correct') state.quiz.correct++;
    }
    state.quiz.question = null;
    step(1);
    state.quiz.feedback = choice ? { choice, step: q } : null; // step()이 지운 뒤에 기록
    renderStepExplain();
    renderQuizScore();
  }

  function step(delta) {
    if (!state.solution) return;
    clearViewModes();
    const total = state.solution.steps.length;
    const wasDone = isDone();
    state.stepIndex = Math.min(total, Math.max(0, state.stepIndex + delta));
    if (isDone()) {
      stopAuto();
      if (!wasDone) revealOnFinish();
    }
    renderRun();
  }
  function runToEnd() {
    if (!state.solution) return;
    stopAuto();
    clearViewModes();
    state.stepIndex = state.solution.steps.length;
    revealOnFinish();
    renderRun();
  }
  function resetRun() {
    stopAuto();
    clearViewModes();
    state.stepIndex = 0;
    renderRun();
  }
  function toggleAuto() {
    if (state.autoTimer) return stopAuto();
    if (!state.solution || isDone()) return;
    const tick = () => {
      step(1);
      if (!isDone()) state.autoTimer = setTimeout(tick, Number($('speed').value));
    };
    state.autoTimer = setTimeout(tick, 0);
    renderControls();
  }
  function stopAuto() {
    if (state.autoTimer) clearTimeout(state.autoTimer);
    state.autoTimer = null;
    renderControls();
  }

  // ---------------------------------------------------------------------------
  // 렌더링: 입력 영역 (구조가 바뀔 때만 다시 그려서 입력 포커스를 유지)
  // ---------------------------------------------------------------------------
  function fieldError(raw, min, max) {
    return !K.parseIntegerInRange(raw, '', min, max).ok;
  }

  function renderInputs() {
    const cap = $('capacity');
    cap.value = state.rawCapacity;
    const body = $('items-body');
    body.replaceChildren(
      ...state.rawItems.map((it, idx) => {
        const bind = (field) => (e) => {
          it[field] = e.target.value;
          refreshFieldStates();
          onInputChanged();
        };
        return el('tr', { 'data-id': it.id },
          el('td', {}, idx + 1),
          el('td', {}, el('input', { type: 'text', class: 'name', value: it.name, maxlength: 20, 'aria-label': `${idx + 1}번 화물 이름`, oninput: bind('name') })),
          el('td', {}, el('input', { type: 'text', inputmode: 'numeric', value: it.weight, 'data-field': 'weight', 'aria-label': `${idx + 1}번 화물 무게`, oninput: bind('weight') })),
          el('td', {}, el('input', { type: 'text', inputmode: 'numeric', value: it.value, 'data-field': 'value', 'aria-label': `${idx + 1}번 화물 가치`, oninput: bind('value') })),
          el('td', { class: 'ratio', 'data-field': 'ratio' }, ''),
          el('td', {}, el('button', { type: 'button', class: 'btn icon danger', title: '삭제', 'aria-label': `${idx + 1}번 화물 삭제`, disabled: state.rawItems.length <= 1, onclick: () => removeItem(it.id) }, '삭제')),
        );
      }),
    );
    $('add-item').disabled = state.rawItems.length >= K.LIMITS.MAX_ITEMS;
    refreshFieldStates();
  }

  /** 각 입력칸의 오류 표시와 비율 열을 갱신한다(포커스 유지). */
  function refreshFieldStates() {
    const L = K.LIMITS;
    $('capacity').setAttribute('aria-invalid', fieldError(state.rawCapacity, L.MIN_CAPACITY, L.MAX_CAPACITY));
    for (const it of state.rawItems) {
      const row = document.querySelector(`tr[data-id="${it.id}"]`);
      if (!row) continue;
      const wBad = fieldError(it.weight, L.MIN_WEIGHT, L.MAX_WEIGHT);
      const vBad = fieldError(it.value, L.MIN_VALUE, L.MAX_VALUE);
      row.querySelector('[data-field=weight]').setAttribute('aria-invalid', wBad);
      row.querySelector('[data-field=value]').setAttribute('aria-invalid', vBad);
      row.querySelector('input.name').setAttribute('aria-invalid', it.name.trim() === '');
      row.querySelector('td[data-field=ratio]').textContent = wBad || vBad ? '-' : fmtRatio(Number(it.value) / Number(it.weight));
    }
  }

  // ---------------------------------------------------------------------------
  // 렌더링: 나머지 영역
  // ---------------------------------------------------------------------------
  function renderAllExceptInputs() {
    renderErrors();
    renderPicker();
    renderRun();
  }

  function renderErrors() {
    const box = $('errors');
    box.hidden = state.errors.length === 0;
    box.replaceChildren(
      el('b', {}, '입력을 확인해 주세요. 올바른 값을 넣으면 바로 다시 계산합니다.'),
      el('ul', {}, state.errors.map((msg) => el('li', {}, msg))),
    );
  }

  function userSelection() {
    if (!state.problem) return null;
    const indices = state.rawItems.map((it, idx) => (state.picks.has(it.id) ? idx : -1)).filter((i) => i >= 0);
    return K.evaluateSelection(state.problem.items, indices, state.problem.capacity);
  }

  function renderPicker() {
    const picker = $('picker');
    const summary = $('pick-summary');
    if (!state.problem) {
      picker.replaceChildren(el('div', { class: 'placeholder' }, '입력 오류를 먼저 해결하면 화물을 고를 수 있습니다.'));
      summary.replaceChildren();
      renderTruck(null);
      return;
    }
    picker.replaceChildren(
      ...state.rawItems.map((it, idx) => {
        const item = state.problem.items[idx];
        const isOpt = isRevealed() && state.solution.selection.indices.includes(idx);
        return el('button', { type: 'button', class: isOpt ? 'pick opt' : 'pick', 'aria-pressed': state.picks.has(it.id), onclick: () => togglePick(it.id) },
          isOpt ? el('em', { class: 'opt-tag' }, '🏆 최적') : null,
          el('b', {}, `${state.picks.has(it.id) ? '✔ ' : ''}${item.name}`),
          el('span', {}, `무게 ${item.weight}(${item.weight * 100}kg) · 가치 ${item.value}`));
      }),
    );
    const sel = userSelection();
    const cap = state.problem.capacity;
    const remain = cap - sel.totalWeight;
    summary.replaceChildren(
      el('div', { class: 'stat' }, '총무게 ', el('b', {}, sel.totalWeight), ` / ${cap} (×100kg)`),
      el('div', { class: 'stat' }, '총가치 ', el('b', {}, sel.totalValue)),
      el('div', { class: 'stat' }, '남은 용량 ', el('b', {}, remain)),
      sel.feasible
        ? el('div', { class: 'valid' }, '✔ 용량 이내 — 유효한 조합')
        : el('div', { class: 'over' }, `✖ 용량 ${-remain} 초과 — 유효하지 않은 조합 (트럭에 실을 수 없음)`),
    );
    renderTruck(sel);
  }

  /** 화물 색상 (입력 순서 기준) */
  const CARGO_COLORS = ['#4f7cf0', '#f0a83a', '#3bb273', '#e0607e', '#8e6cdc', '#2bb0c4', '#d9822b', '#6b8e23', '#c0569e', '#5c6bc0'];

  /**
   * 트럭 적재함에 선택 화물을 무게 비례 블록으로 쌓아 보여준다.
   * 새로 실린 화물은 떨어지는 애니메이션, 용량을 처음 넘는 순간 트럭이 흔들린다.
   * @param {object|null} sel  userSelection() 결과
   */
  function renderTruck(sel) {
    const bed = $('truck-bed');
    const scene = $('truck-scene');
    if (!sel) {
      bed.replaceChildren();
      state.anim.truckIds = new Set();
      return;
    }
    const cap = state.problem.capacity;
    const scale = Math.max(cap, sel.totalWeight);
    const ids = new Set();
    const blocks = state.rawItems
      .map((it, idx) => ({ it, idx }))
      .filter(({ it }) => state.picks.has(it.id))
      .map(({ it, idx }) => {
        ids.add(it.id);
        const item = state.problem.items[idx];
        const isNew = !state.anim.truckIds.has(it.id);
        return el('div', {
          class: `cargo${isNew && !M.reduced() ? ' drop' : ''}`,
          style: `flex-basis:${(item.weight / scale) * 100}%;background:${CARGO_COLORS[idx % CARGO_COLORS.length]}`,
          title: `${item.name} · 무게 ${item.weight} · 가치 ${item.value}`,
        }, el('b', {}, item.name), el('small', {}, `${item.weight}`));
      });
    const children = [el('div', { class: 'cargo-row' }, blocks)];
    if (scale === 0) children.push(el('span', { class: 'bed-empty' }, '용량 0 — 실을 수 있는 공간이 없습니다'));
    else if (blocks.length === 0) children.push(el('span', { class: 'bed-empty' }, `빈 적재함 · 용량 ${cap} (${cap * 100}kg)`));
    if (scale > cap) {
      const capPct = (cap / scale) * 100;
      children.push(el('div', { class: 'over-zone', style: `left:${capPct}%` }, '초과!'));
      children.push(el('div', { class: 'cap-line', style: `left:${capPct}%` }));
    }
    bed.replaceChildren(...children);
    if (!sel.feasible && !state.anim.wasOver) M.replay(scene, 'shake');
    else if (blocks.length && sel.feasible && ids.size > state.anim.truckIds.size) M.replay(scene, 'bounce');
    state.anim.wasOver = !sel.feasible;
    state.anim.truckIds = ids;
  }

  function renderControls() {
    const has = state.solution !== null;
    const total = has ? state.solution.steps.length : 0;
    $('btn-prev').disabled = !has || state.stepIndex === 0 || !!state.autoTimer;
    $('btn-step').disabled = !has || isDone() || !!state.autoTimer || !!state.quiz.question;
    $('btn-step').textContent = state.quiz.on ? '다음 칸 예측 ▶' : '다음 단계 ▶';
    $('btn-run').disabled = !has || isDone();
    $('btn-auto').disabled = !has || (isDone() && !state.autoTimer) || total === 0 || state.quiz.on;
    $('btn-auto').textContent = state.autoTimer ? '일시정지 ❚❚' : '자동 재생 ▷';
    $('btn-reset').disabled = !has || (state.stepIndex === 0 && !state.autoTimer);
  }

  function renderRun() {
    renderControls();
    renderProgress();
    renderDpTable();
    renderStepExplain();
    renderResult();
    renderAnswer();
    renderCompare();
    renderLabLive();
    renderQuizScore();
  }

  function renderQuizScore() {
    const box = $('quiz-score');
    box.hidden = !state.quiz.on;
    const { asked, correct } = state.quiz;
    box.textContent = asked ? `예측 정답 ${correct} / ${asked} (${Math.round((correct / asked) * 100)}%)` : '예측 정답 0 / 0';
  }

  function renderProgress() {
    const box = $('progress');
    if (!state.solution) return box.replaceChildren('입력이 올바르지 않아 실행할 수 없습니다.');
    const total = state.solution.steps.length;
    if (total === 0) {
      return box.replaceChildren('용량이 0이므로 계산할 칸이 없습니다. 모든 칸이 초기값 0이며 최대 총가치는 0입니다.');
    }
    box.replaceChildren(`진행: ${state.stepIndex} / ${total} 칸 계산 완료`, isDone() ? ' — 계산 완료! 오렌지 테두리는 역추적 경로입니다.' : '');
  }

  /** 현재 단계(방금 계산한 칸) 정보. 아직 시작 전이면 null */
  function currentStep() {
    if (!state.solution || state.stepIndex === 0) return null;
    return state.solution.steps[state.stepIndex - 1];
  }

  /** (i, w) 칸을 계산한 단계 정보 */
  function stepAt(i, w) {
    return state.solution.steps[(i - 1) * state.problem.capacity + (w - 1)];
  }

  /**
   * DP 표에서 강조할 칸을 모드 우선순위대로 정한다.
   * 칸 살펴보기 > 예측 질문 > 역추적 재생 > 방금 계산한 칸(계산 중일 때)
   * @returns {{ cur: {i,w}, ex: {i,w}|null, in: {i,w}|null } | null}
   */
  function highlightTarget() {
    const fromStep = (s) => ({ cur: { i: s.i, w: s.w }, ex: s.excludeRef, in: s.includeRef });
    if (state.inspect) return fromStep(stepAt(state.inspect.i, state.inspect.w));
    if (state.quiz.question) return fromStep(state.quiz.question);
    if (isDone() && state.traceIdx !== null) {
      const t = state.solution.trace[state.traceIdx];
      if (!t) return null;
      return { cur: { i: t.i, w: t.w }, ex: { i: t.i - 1, w: t.w }, in: t.taken ? { i: t.i - 1, w: t.nextW } : null };
    }
    const cur = currentStep();
    return cur && !isDone() ? fromStep(cur) : null;
  }

  /** 표의 칸 클릭(또는 Enter) → 그 칸의 계산 과정을 설명 패널에 표시 */
  function onDpCellActivate(event) {
    const td = event.target.closest('td[data-i]');
    if (!td || !td.classList.contains('clickable') || state.quiz.question) return;
    stopAuto();
    state.inspect = { i: Number(td.dataset.i), w: Number(td.dataset.w) };
    state.traceIdx = null;
    state.quiz.feedback = null;
    renderDpTable();
    renderStepExplain();
  }

  function renderDpTable() {
    const table = $('dp-table');
    if (!state.solution) return table.replaceChildren();
    const { items, capacity } = state.problem;
    const { table: dp, trace } = state.solution;
    const done = isDone();
    const tracing = done && state.traceIdx !== null;

    // 각 칸의 계산 완료 여부: (i,w) 단계 번호 = (i-1)*W + (w-1)
    const computed = (i, w) => i === 0 || w === 0 || (i - 1) * capacity + (w - 1) < state.stepIndex;

    // 강조할 칸: { cur, ex, in } — 모드에 따라 결정
    const focus = highlightTarget();
    const pathCells = new Set();
    const takenRows = new Set();
    if (done) {
      const shown = tracing ? trace.slice(0, state.traceIdx + 1) : trace;
      for (const t of shown) {
        pathCells.add(`${t.i},${t.w}`);
        if (t.taken) takenRows.add(t.i);
      }
      if (!tracing || state.traceIdx >= trace.length) pathCells.add(`0,${trace.length ? trace[trace.length - 1].nextW : capacity}`);
    }

    const head = el('tr', {}, el('th', { class: 'row-head' }, 'i↓ w→'), Array.from({ length: capacity + 1 }, (_, w) => el('th', {}, w)));
    const rows = [];
    for (let i = 0; i <= items.length; i++) {
      const label = i === 0
        ? el('th', { class: 'row-head' }, 'i=0', el('small', {}, '물품 없음'))
        : el('th', { class: 'row-head' }, `i=${i} ${items[i - 1].name}`, el('small', {}, `무게 ${items[i - 1].weight} · 가치 ${items[i - 1].value}`));
      const cells = [];
      for (let w = 0; w <= capacity; w++) {
        const classes = [];
        const isInit = i === 0 || w === 0;
        const isComputed = computed(i, w);
        if (isInit) classes.push('init');
        if (!isComputed) classes.push('pending');
        const isQuizCell = state.quiz.question && state.quiz.question.i === i && state.quiz.question.w === w;
        if (focus) {
          if (focus.cur.i === i && focus.cur.w === w) classes.push('cur', 'pop');
          else if (focus.ex && focus.ex.i === i && focus.ex.w === w) classes.push('ex', 'flash');
          else if (focus.in && focus.in.i === i && focus.in.w === w) classes.push('in', 'flash');
        }
        if (isComputed && i > 0 && w > 0) classes.push('clickable');
        if (done && pathCells.has(`${i},${w}`)) classes.push('path');
        if (done && !tracing && i === items.length && w === capacity) classes.push('final');
        // 역추적 경로는 아래(dp[n][W])에서 위로 차례로 나타나게 지연시간 부여
        const pathOrder = done && !tracing && pathCells.has(`${i},${w}`) ? items.length - i : null;
        cells.push(el('td', {
          class: classes.join(' '), title: `dp[${i}][${w}]`, 'data-i': i, 'data-w': w,
          tabindex: isComputed && i > 0 && w > 0 ? 0 : null,
          style: pathOrder !== null ? `--d:${pathOrder * 160}ms` : null,
        }, isQuizCell ? '?' : isComputed ? dp[i][w] : '·'));
      }
      rows.push(el('tr', { class: done && takenRows.has(i) ? 'taken' : '' }, label, cells));
    }
    table.replaceChildren(el('thead', {}, head), el('tbody', {}, rows));

    // 현재 칸이 보이도록 스크롤
    const curCell = table.querySelector('td.cur');
    if (curCell) curCell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderStepExplain() {
    const box = $('step-explain');
    if (!state.solution) return box.replaceChildren(el('div', { class: 'placeholder' }, '입력을 고치면 단계별 설명이 표시됩니다.'));
    if (state.quiz.question) return showExplain(box, quizQuestionView(state.quiz.question));
    if (state.inspect) {
      const s = stepAt(state.inspect.i, state.inspect.w);
      return showExplain(box, [
        el('div', { class: 'inspect-head' }, el('span', {}, '🔍 클릭한 칸 살펴보기'),
          el('button', { type: 'button', class: 'btn icon', onclick: () => { state.inspect = null; renderDpTable(); renderStepExplain(); } }, '닫기 ✕')),
        ...stepExplanation(s, `dp[${s.i}][${s.w}] 은(는) 어떻게 계산됐을까?`),
      ]);
    }
    if (isDone() && state.traceIdx !== null) return showExplain(box, traceExplanation(state.traceIdx));
    const s = currentStep();
    if (!s) {
      return box.replaceChildren(
        el('h3', {}, '시작 전'),
        el('p', { class: 'line' }, '회색 칸은 초기값입니다. 화물이 하나도 없거나(i=0) 용량이 0이면(w=0) 얻을 수 있는 가치는 0입니다.'),
        el('p', { class: 'line' }, state.solution.steps.length ? '「다음 단계 ▶」를 눌러 dp[1][1]부터 한 칸씩 채워 보세요.' : '용량이 0이라 채울 칸이 없습니다. 결과는 바로 아래에서 확인하세요.'),
      );
    }
    const fb = state.quiz.feedback;
    const feedback = fb ? [quizFeedbackView(fb)] : [];
    showExplain(box, [...feedback, ...stepExplanation(s, `단계 ${state.stepIndex}: dp[${s.i}][${s.w}] 계산`)]);
  }

  /** 설명 패널 내용 교체 + 등장 효과 (빠른 자동 재생 중에는 흐려 보이므로 생략) */
  function showExplain(box, nodes) {
    box.replaceChildren(...nodes);
    const fastAuto = !!state.autoTimer && Number($('speed').value) < 400;
    if (fastAuto) box.classList.remove('slide-in');
    else M.replay(box, 'slide-in');
  }

  /**
   * 한 칸의 계산 과정 설명 노드들
   * @param {object} s  K.computeCell 결과
   * @param {string} heading
   */
  function stepExplanation(s, heading) {
    const { item, i, w } = s;
    const lines = [
      el('h3', {}, heading),
      el('p', { class: 'line' }, `현재 화물: i=${i} `, el('b', {}, item.name), ` (무게 ${item.weight}, 가치 ${item.value}) · 현재 용량 w=${w}`),
      el('p', { class: 'line' }, el('span', { class: 'chip ex' }, '① 제외'), ` ${item.name}을(를) 싣지 않으면 dp[${i - 1}][${w}] = `, el('b', {}, s.excludeValue)),
    ];
    if (s.fits) {
      lines.push(el('p', { class: 'line' }, el('span', { class: 'chip in' }, '② 포함'),
        ` 가치 ${item.value} + dp[${i - 1}][${w} - ${item.weight}] = ${item.value} + ${s.includeValue - item.value} = `, el('b', {}, s.includeValue)));
    } else {
      lines.push(el('p', { class: 'line' }, el('span', { class: 'chip in' }, '② 포함'),
        ` 불가능 — ${item.name}의 무게 ${item.weight}이(가) 현재 용량 ${w}보다 커서 트럭에 들어가지 않습니다.`));
    }
    let verdictText;
    if (!s.fits) verdictText = `→ 들어가지 않으므로 제외: dp[${i}][${w}] = ${s.result}`;
    else if (s.decision === 'include') verdictText = `→ max(${s.excludeValue}, ${s.includeValue}) = ${s.result} · 포함이 더 이득이므로 ${item.name}을(를) 싣습니다.`;
    else if (s.includeValue === s.excludeValue) verdictText = `→ 두 값이 ${s.result}(으)로 같으므로 규칙에 따라 제외를 택합니다.`;
    else verdictText = `→ max(${s.excludeValue}, ${s.includeValue}) = ${s.result} · 싣지 않는 편이 더 이득이므로 제외합니다.`;
    lines.push(el('div', { class: `verdict ${s.decision}` }, verdictText));
    return lines;
  }

  /** 예측 모드 질문 화면 */
  function quizQuestionView(q) {
    const { item, i, w } = q;
    const choices = V.quizChoices(state.solution.table, q);
    return [
      el('h3', {}, `🧠 예측: dp[${i}][${w}] 의 값은?`),
      el('p', { class: 'line' }, `화물 `, el('b', {}, item.name), ` (무게 ${item.weight}, 가치 ${item.value}) · 용량 w=${w}`),
      el('p', { class: 'line hint' }, `파란 칸 = 싣지 않을 때 참고할 값, 초록 칸 = 실을 때 참고할 값${q.fits ? '' : ' (이번에는 무게가 커서 초록 칸이 없습니다)'}`),
      el('div', { class: 'quiz-choices' }, choices.map((c) =>
        el('button', { type: 'button', class: 'btn quiz-choice', onclick: () => answerQuiz(c) }, String(c.value)))),
      el('button', { type: 'button', class: 'btn icon quiz-skip', onclick: () => answerQuiz(null) }, '모르겠어요 — 답 보기'),
    ];
  }

  function quizFeedbackView({ choice, step: s }) {
    if (choice.kind === 'correct') {
      return el('div', { class: 'quiz-feedback ok' }, `⭕ 정답! dp[${s.i}][${s.w}] = ${s.result}`);
    }
    return el('div', { class: 'quiz-feedback bad' }, `❌ ${choice.value}은(는) 오답 — ${choice.note} 정답은 ${s.result}입니다.`);
  }

  /** 역추적 재생 설명 */
  function traceExplanation(k) {
    const { trace } = state.solution;
    if (k >= trace.length) {
      const sel = state.solution.selection;
      return [
        el('h3', {}, `역추적 완료 (${trace.length} / ${trace.length})`),
        el('p', { class: 'line' }, `i=0 행에 도착했습니다. 고른 화물: `, el('b', {}, listNames(sel.items))),
        el('div', { class: 'verdict include' }, `총무게 ${sel.totalWeight}, 총가치 ${sel.totalValue} = dp[n][W] ✔`),
      ];
    }
    const t = trace[k];
    const lines = [
      el('h3', {}, `역추적 ${k + 1} / ${trace.length}: i=${t.i} ${t.item.name}`),
      el('p', { class: 'line' }, `현재 칸 dp[${t.i}][${t.w}] = `, el('b', {}, t.current), ` · 바로 위 칸 `, el('span', { class: 'chip ex' }, `dp[${t.i - 1}][${t.w}] = ${t.above}`)),
    ];
    if (t.taken) {
      lines.push(el('p', { class: 'line' }, `값이 다릅니다 → ${t.item.name} 없이는 ${t.current}을(를) 만들 수 없으므로 ${t.item.name}을(를) 실었습니다.`));
      lines.push(el('div', { class: 'verdict include' }, `→ ${t.item.name} 포함 · 남은 용량 ${t.w} - ${t.item.weight} = ${t.nextW} → 다음은 `, el('span', { class: 'chip in' }, `dp[${t.i - 1}][${t.nextW}]`)));
    } else {
      lines.push(el('p', { class: 'line' }, `값이 같습니다 → ${t.item.name} 없이도 같은 가치를 얻을 수 있으므로 싣지 않았습니다.`));
      lines.push(el('div', { class: 'verdict exclude' }, `→ ${t.item.name} 제외 · 용량 그대로 ${t.w} → 다음은 dp[${t.i - 1}][${t.w}]`));
    }
    return lines;
  }

  /** 역추적 재생 이동 (null이면 종료) */
  function setTraceIdx(k) {
    if (!isDone()) return;
    const max = state.solution.trace.length;
    state.inspect = null;
    state.traceIdx = k === null ? null : Math.max(0, Math.min(max, k));
    renderDpTable();
    renderStepExplain();
    renderResult();
    if (state.traceIdx !== null) $('dp-table').scrollIntoView({ block: 'nearest', behavior: M.reduced() ? 'auto' : 'smooth' });
  }

  function renderResult() {
    const box = $('result');
    if (!state.solution) return box.replaceChildren(el('div', { class: 'placeholder' }, '입력 오류를 해결하면 결과를 볼 수 있습니다.'));
    if (!isDone()) {
      state.anim.resultShown = false;
      return box.replaceChildren(el('div', { class: 'placeholder' }, 'DP 표를 끝까지 계산하면 최적 조합과 선택 이유가 표시됩니다. 「알고리즘 실행 (끝까지)」를 눌러도 됩니다.'));
    }
    const { selection, trace, optimalValue } = state.solution;
    const { capacity, items } = state.problem;
    const tIdx = state.traceIdx;
    const traceList = trace.map((t, k) => el('li', { class: tIdx === null ? '' : k === tIdx ? 'now' : k > tIdx ? 'later' : '' },
      `i=${t.i} ${t.item.name}, 남은 용량 ${t.w}: dp[${t.i}][${t.w}] = ${t.current} `,
      t.taken
        ? el('span', { class: 'take' }, `≠ dp[${t.i - 1}][${t.w}] = ${t.above} → 포함 (이 화물이 있어야만 ${t.current}을(를) 만들 수 있음), 남은 용량 ${t.w} - ${t.item.weight} = ${t.nextW}`)
        : `= dp[${t.i - 1}][${t.w}] = ${t.above} → 제외 (이 화물 없이도 같은 가치)`));
    box.replaceChildren(
      el('div', { class: 'result-grid' },
        kpi('최종 선택 화물', listNames(selection.items)),
        kpi('총무게 (×100kg)', `${selection.totalWeight} / ${capacity}`),
        kpi('최대 총가치 dp[n][W]', optimalValue),
        kpi('검증', selection.totalValue === optimalValue && selection.feasible ? '✔ 가치 일치 · 용량 이내' : '✖ 불일치')),
      el('div', { class: 'trace-head' },
        el('p', {}, el('b', {}, '선택 이유 (역추적): '), `dp[${items.length}][${capacity}]에서 출발해 위쪽 행으로 올라가며 값이 바뀐 행의 화물을 고릅니다.`),
        el('div', { class: 'btn-row' },
          tIdx === null
            ? el('button', { type: 'button', class: 'btn primary', id: 'trace-start', onclick: () => setTraceIdx(0) }, '역추적 한 단계씩 보기 ▶')
            : [
              el('button', { type: 'button', class: 'btn', disabled: tIdx === 0, onclick: () => setTraceIdx(tIdx - 1) }, '◀ 이전'),
              el('button', { type: 'button', class: 'btn primary', id: 'trace-next', disabled: tIdx >= trace.length, onclick: () => setTraceIdx(tIdx + 1) }, '다음 ▶'),
              el('button', { type: 'button', class: 'btn', onclick: () => setTraceIdx(null) }, '전체 보기'),
            ])),
      el('ol', { class: 'trace' }, traceList),
    );
    if (!state.anim.resultShown) M.replay(box, 'slide-in');
    state.anim.resultShown = true;
  }

  /** 맨 위 「최적의 답」 패널: 최적 조합·총무게·최대 가치와 세 방법의 가치 막대 비교 */
  function renderAnswer() {
    const box = $('answer');
    const toggle = $('btn-toggle-answer');
    toggle.disabled = !state.solution;
    toggle.textContent = isRevealed() ? '정답 가리기' : '정답 보기';
    if (!state.solution) return box.replaceChildren(el('div', { class: 'placeholder' }, '입력 오류를 해결하면 최적의 답이 표시됩니다.'));
    if (!isRevealed()) {
      resetAnswerAnim();
      return box.replaceChildren(el('div', { class: 'placeholder' },
        '정답을 가려 두었습니다. 아래 ②에서 직접 골라 본 뒤 「정답 보기」를 누르거나, ③에서 DP를 끝까지 실행하세요.'));
    }
    const { capacity } = state.problem;
    const { selection: best, optimalValue: opt } = state.solution;
    const greedy = state.greedy.selection;
    const user = userSelection();

    const chips = best.items.length
      ? best.items.map((it) => el('span', { class: 'opt-chip' }, el('b', {}, it.name), ` 무게 ${it.weight} · 가치 ${it.value}`))
      : [el('span', { class: 'opt-chip none' }, '실을 수 있는 화물 없음 (용량에 맞는 화물이 없음)')];

    const bars = state.anim.bars;
    /** 이전 너비에서 새 너비로 자라는 막대 */
    const bar = (cls, pct) => {
      const node = el('div', { class: `bar-fill ${cls}` });
      M.growWidth(node, bars[cls] ?? 0, pct);
      bars[cls] = pct;
      return node;
    };
    const barRow = (label, sel, cls) => {
      let note;
      let pct;
      if (!sel.feasible) { note = `용량 초과 (${sel.totalWeight}/${capacity}) — 무효`; pct = 0; }
      else {
        pct = opt > 0 ? (sel.totalValue / opt) * 100 : 100;
        note = sel.totalValue === opt ? `${sel.totalValue} · 최적 ✔` : `${sel.totalValue} · 최적보다 ${opt - sel.totalValue} 낮음`;
      }
      return el('div', { class: 'bar-row' },
        el('span', { class: 'bar-label' }, label),
        el('div', { class: 'bar-track' }, bar(cls, pct)),
        el('span', { class: `bar-note${sel.feasible ? '' : ' over'}` }, note, el('small', {}, ` {${listNames(sel.items)}}`)));
    };

    const optNode = el('span', {}, opt);
    M.animateNumber(optNode, state.anim.opt ?? 0, opt);
    state.anim.opt = opt;

    const bf = K.solveBruteForce(state.problem);
    const others = bf.bestSelections.filter((s) => s.indices.join() !== best.indices.join());

    box.replaceChildren(
      el('div', { class: 'answer-main' },
        el('div', { class: 'answer-combo' }, el('div', { class: 'label' }, '최적 조합 (이 화물들을 실으세요)'), el('div', { class: 'chips' }, chips)),
        el('div', { class: 'answer-kpi gold' }, el('div', { class: 'label' }, '최대 총가치'), el('div', { class: 'value' }, optNode, el('small', {}, ' 만 원'))),
        el('div', { class: 'answer-kpi' }, el('div', { class: 'label' }, '총무게 / 용량 (×100kg)'),
          el('div', { class: 'value' }, `${best.totalWeight} / ${capacity}`),
          el('small', {}, `${best.totalWeight * 100}kg / ${capacity * 100}kg · 남은 ${(capacity - best.totalWeight) * 100}kg`))),
      el('div', { class: 'bars' },
        barRow('🏆 DP (최적)', best, 'dp'),
        barRow('비율 탐욕법', greedy, 'greedy'),
        user.indices.length ? barRow('내 선택', user, 'user') : el('div', { class: 'bar-row' }, el('span', { class: 'bar-label' }, '내 선택'), el('span', { class: 'bar-note muted' }, '②에서 화물을 골라 보면 여기서 함께 비교됩니다.'))),
      ...(others.length ? [el('p', { class: 'answer-note' }, `※ 같은 최대 가치(${opt})를 내는 다른 조합도 있습니다: ${others.map((s) => `{${listNames(s.items)}}`).join(', ')} — 모두 정답입니다.`)] : []),
      el('p', { class: 'answer-note' }, '이 답을 DP가 어떻게 찾는지는 ③에서 한 칸씩, 왜 탐욕법과 다른지는 ⑤에서 확인할 수 있습니다.'),
    );
  }

  /** 정답을 가렸다가 다시 보이면 막대·숫자가 0부터 다시 자라도록 기억을 지운다. */
  function resetAnswerAnim() {
    state.anim.bars = {};
    state.anim.opt = null;
  }

  // ---------------------------------------------------------------------------
  // 검증 실험실
  // ---------------------------------------------------------------------------
  const passBadge = (ok, okText = '통과 ✔', badText = '실패 ✖') => el('span', { class: `badge ${ok ? 'ok' : 'bad'}` }, ok ? okText : badText);

  /** 현재 입력에 대한 자동 검증 체크리스트 + 복잡도 비교 */
  function renderLabLive() {
    const list = $('lab-live');
    const cx = $('lab-complexity');
    if (!state.problem) {
      list.replaceChildren(el('li', { class: 'placeholder' }, '입력 오류를 해결하면 검사합니다.'));
      return cx.replaceChildren();
    }
    const r = V.checkProblem(K, state.problem);
    list.replaceChildren(...r.checks.map((c) => el('li', { class: c.ok ? 'ok' : 'bad' }, c.ok ? '✔ ' : '✖ ', el('b', {}, c.label), el('small', {}, ` — ${c.detail}`))));
    const n = state.problem.items.length;
    const W = state.problem.capacity;
    cx.replaceChildren(
      el('b', {}, '계산량 비교 '),
      `DP 표 ${n} × ${W} = ${n * W}칸 vs 완전탐색 2^${n} = ${(2 ** n).toLocaleString()}가지 조합`,
      el('br'),
      el('small', {}, '물품이 30개면 DP는 30 × 30 = 900칸이지만 완전탐색은 2^30 ≈ 10억 7천만 가지입니다. 대신 DP는 용량 W가 커질수록 표가 커집니다(O(n·W)).'),
    );
  }

  function runLabRequired() {
    const results = V.runRequiredTests(K);
    const allPass = results.every((r) => r.pass);
    const fmt = (names) => (names.length ? names.join('·') : '선택 없음');
    $('lab-required-out').replaceChildren(
      el('p', { class: 'lab-summary' }, passBadge(allPass, `4 / 4 통과 ✔`, `${results.filter((r) => r.pass).length} / 4 통과`)),
      el('table', { class: 'mini-table lab-table' },
        el('thead', {}, el('tr', {}, ['테스트', '입력', 'DP 예상 결과', '실제 결과', '탐욕법', '자동 검사', '판정', ''].map((h) => el('th', {}, h)))),
        el('tbody', {}, results.map((r) => el('tr', {},
          el('td', {}, r.test.name),
          el('td', {}, `기본 예제, 용량 ${r.test.capacity}`),
          el('td', {}, `${fmt(r.test.expectNames)}, 무게 ${r.test.expectWeight}, 가치 ${r.test.expectValue}`),
          el('td', {}, `${fmt(r.actualNames)}, 무게 ${r.actualWeight}, 가치 ${r.actualValue}`),
          el('td', {}, `${fmt(r.greedyNames)}, 가치 ${r.greedyValue}`),
          el('td', { title: r.checks.map((c) => `${c.ok ? '✔' : '✖'} ${c.label}`).join('\n') }, `${r.checks.filter((c) => c.ok).length} / ${r.checks.length}`),
          el('td', {}, passBadge(r.pass)),
          el('td', {}, el('button', { type: 'button', class: 'btn icon', onclick: () => loadProblemIntoSimulator(K.DEFAULT_EXAMPLE.items, r.test.capacity) }, '불러오기')))))),
      el('small', {}, '자동 검사 5항목: 총무게 ≤ 용량, 총가치 = dp[n][W], 중복 선택 없음, DP = 완전탐색 최적값, 탐욕법 ≤ DP (마우스를 올리면 항목별 결과)'),
    );
  }

  function runLabInvalid() {
    const results = V.runInvalidInputTests(K);
    const passCount = results.filter((r) => r.pass).length;
    $('lab-invalid-out').replaceChildren(
      el('p', { class: 'lab-summary' }, passBadge(passCount === results.length, `${passCount} / ${results.length} 통과 ✔`, `${passCount} / ${results.length} 통과`)),
      el('table', { class: 'mini-table lab-table' },
        el('thead', {}, el('tr', {}, ['잘못된 입력', '입력값', '화면에 표시되는 오류 안내', '판정'].map((h) => el('th', {}, h)))),
        el('tbody', {}, results.map((r) => el('tr', {}, el('td', {}, r.label), el('td', {}, r.input), el('td', { class: 'left' }, r.message), el('td', {}, passBadge(r.pass)))))),
    );
  }

  function runLabRandom() {
    const out = $('lab-random-out');
    const started = performance.now();
    const r = V.runRandomCrossCheck(K, 1000, Date.now() % 100000);
    const ms = Math.round(performance.now() - started);
    const ce = r.smallestCounterexample;
    out.replaceChildren(
      el('p', { class: 'lab-summary' }, passBadge(r.fail === 0, `${r.pass.toLocaleString()} / ${r.count.toLocaleString()} 일치 ✔`, `${r.fail}건 불일치 ✖`), el('small', {}, ` (${ms}ms)`)),
      el('ul', { class: 'checklist' },
        el('li', {}, `물품 1~10개, 용량 0~30, 무게 1~30, 가치 0~100 무작위 입력 ${r.count.toLocaleString()}건`),
        el('li', {}, '각 건마다 DP 최적값 = 완전탐색 최적값, 복원 조합 유효, 중복 없음 확인'),
        el('li', { class: 'warn' }, `탐욕법이 최적을 놓친 경우: ${r.greedyMiss}건 (${((r.greedyMiss / r.count) * 100).toFixed(1)}%), 최대 차이 ${r.worstGap}`)),
      ce ? el('button', { type: 'button', class: 'btn', onclick: () => loadProblemIntoSimulator(ce.items, ce.capacity) }, `탐욕법 반례 불러오기 (물품 ${ce.items.length}개)`) : null,
    );
  }

  /** 검증 실험실의 문제를 시뮬레이터 입력으로 불러오고 맨 위 정답 패널로 이동 */
  function loadProblemIntoSimulator(items, capacity) {
    state.rawCapacity = String(capacity);
    state.rawItems = items.map((it) => ({ id: nextId++, name: it.name, weight: String(it.weight), value: String(it.value) }));
    state.picks.clear();
    renderInputs();
    onInputChanged({ notify: false });
    M.toast(`불러왔습니다: 물품 ${items.length}개, 용량 ${capacity}`);
    $('sec-answer').scrollIntoView({ behavior: M.reduced() ? 'auto' : 'smooth', block: 'start' });
  }

  function kpi(label, value) {
    return el('div', { class: 'kpi' }, el('div', { class: 'label' }, label), el('div', { class: 'value' }, value));
  }

  function renderCompare() {
    const box = $('compare');
    const why = $('greedy-why');
    const log = $('greedy-log');
    const brute = $('brute');
    if (!state.problem) {
      box.replaceChildren(el('div', { class: 'placeholder' }, '입력 오류를 해결하면 비교 결과가 표시됩니다.'));
      return [why, log, brute].forEach((n) => n.replaceChildren());
    }
    const done = isRevealed();
    const opt = state.solution.optimalValue;
    const user = userSelection();
    const greedy = state.greedy.selection;
    const dpSel = state.solution.selection;

    const statusBadge = (sel) => {
      if (!sel.feasible) return el('span', { class: 'badge bad' }, '용량 초과 (무효)');
      if (!done) return el('span', { class: 'badge ok' }, '유효');
      if (sel.totalValue === opt) return el('span', { class: 'badge ok' }, '최적 ✔');
      return el('span', { class: 'badge warn' }, `최적보다 ${opt - sel.totalValue} 낮음`);
    };
    const row = (label, sel, extra) => el('tr', { class: done && sel.feasible && sel.totalValue === opt ? 'best' : '' },
      el('th', {}, label),
      el('td', {}, listNames(sel.items)),
      el('td', { class: 'cell-num' }, `${sel.totalWeight} / ${state.problem.capacity}`),
      el('td', { class: 'cell-num' }, sel.totalValue),
      el('td', {}, statusBadge(sel), extra ? el('div', {}, el('small', {}, extra)) : null));

    const rows = [
      row('내 선택', user, user.indices.length === 0 ? '아직 고른 화물이 없습니다.' : null),
      row('비율 탐욕법', greedy, '가치/무게 비율이 높은 순서로, 들어가면 싣는 방법 (최적 보장 X)'),
      done
        ? row('🏆 동적 계획법(DP)', dpSel, '용량 제한 안에서 최대 총가치를 보장')
        : el('tr', {}, el('th', {}, '동적 계획법(DP)'), el('td', { colspan: 4 }, el('span', { class: 'placeholder' }, '정답을 가려 두었습니다. DP 표를 끝까지 계산하거나 맨 위 「정답 보기」를 누르면 공개됩니다.'))),
    ];
    box.replaceChildren(el('table', { class: 'compare-table' },
      el('thead', {}, el('tr', {}, ['방법', '선택 화물', '총무게(×100kg)', '총가치', '판정'].map((h) => el('th', {}, h)))),
      el('tbody', {}, rows)));

    // 탐욕법 진행 기록
    const g = state.greedy;
    log.replaceChildren(
      el('p', {}, el('b', {}, '탐욕법 진행 과정 '), el('small', {}, '(비율 내림차순, 비율이 같으면 입력 순서)')),
      el('table', { class: 'mini-table' },
        el('thead', {}, el('tr', {}, ['순서', '화물', '무게(×100kg)', '가치', '가치/무게', '남은 용량', '판단'].map((h) => el('th', {}, h)))),
        el('tbody', {}, g.log.map((e, k) => el('tr', { class: e.taken ? 'hl' : 'off' },
          el('td', {}, k + 1), el('td', {}, e.item.name), el('td', {}, e.item.weight), el('td', {}, e.item.value),
          el('td', {}, fmtRatio(e.ratio)), el('td', {}, `${e.remainingBefore} → ${e.remainingAfter}`),
          el('td', {}, e.taken ? '싣기' : `건너뜀 (무게 ${e.item.weight} > 남은 ${e.remainingBefore})`))))),
    );

    // 차이 설명
    if (!done) {
      why.replaceChildren(el('p', {}, '💡 탐욕법 결과와 내 선택을 먼저 비교해 보세요. 정답을 공개하면 어느 쪽이 최적인지, 왜 차이가 나는지 설명합니다.'));
    } else {
      why.replaceChildren(...explainGreedyGap(g, dpSel, state.problem.capacity), ...explainUser(user, opt));
    }

    // 완전탐색 검증 (선택 기능)
    if (!done) return brute.replaceChildren();
    const bf = K.solveBruteForce(state.problem);
    const match = bf.bestValue === opt;
    const shown = bf.all.filter((s) => s.feasible).sort((a, b) => b.totalValue - a.totalValue).slice(0, 15);
    brute.replaceChildren(el('details', {},
      el('summary', {}, `완전탐색 검증: 2^${state.problem.items.length} = ${bf.total}가지 조합 중 유효 ${bf.feasibleCount}가지, 최댓값 ${bf.bestValue} → DP와 `,
        el('span', { class: `badge ${match ? 'ok' : 'bad'}` }, match ? '일치 ✔' : '불일치 ✖'),
        bf.bestSelections.length > 1 ? ` (최적 조합 ${bf.bestSelections.length}개 — 조합이 달라도 가치가 같으면 모두 정답)` : ''),
      el('table', { class: 'mini-table' },
        el('thead', {}, el('tr', {}, ['조합', '총무게(×100kg)', '총가치'].map((h) => el('th', {}, h)))),
        el('tbody', {}, shown.map((s) => el('tr', { class: s.totalValue === bf.bestValue ? 'hl' : '' },
          el('td', {}, `{${listNames(s.items)}}`), el('td', {}, s.totalWeight), el('td', {}, s.totalValue))))),
      el('small', {}, `유효한 조합 중 가치 상위 ${shown.length}개만 표시`)));
  }

  /** 탐욕법과 DP 결과가 다른 이유를 입력에 맞게 생성한다. */
  function explainGreedyGap(g, dpSel, capacity) {
    const gs = g.selection;
    if (gs.totalValue === dpSel.totalValue) {
      return [el('p', {}, el('b', {}, '이번 입력에서는 탐욕법도 최적값과 같습니다. '),
        '하지만 우연일 뿐 항상 그렇지는 않습니다. 「기본 예제」(용량 10)에서는 탐욕법이 30, DP가 48로 차이가 납니다.')];
    }
    const first = g.log.find((e) => e.taken);
    const skipped = g.log.filter((e) => !e.taken);
    const onlyGreedy = gs.items.filter((it) => !dpSel.items.includes(it));
    const onlyDp = dpSel.items.filter((it) => !gs.items.includes(it));
    const out = [
      el('p', {}, el('b', {}, `왜 탐욕법(${gs.totalValue})이 DP(${dpSel.totalValue})보다 ${dpSel.totalValue - gs.totalValue} 낮을까요?`)),
      el('p', {}, `탐욕법은 비율이 가장 높은 ${first ? `${first.item.name}(${fmtRatio(first.ratio)})` : '화물'}부터 실었고, 최종적으로 {${listNames(gs.items)}}을(를) 실어 용량 ${gs.totalWeight}/${capacity}를 썼습니다. `
        + `남은 용량 ${capacity - gs.totalWeight}에는 ${skipped.length ? `${skipped.map((e) => e.item.name).join(', ')}이(가) 들어가지 않아` : '더 실을 화물이 없어'} 그대로 비게 되었습니다.`),
      el('p', {}, `반면 DP는 {${listNames(dpSel.items)}}을(를) 골라 용량 ${dpSel.totalWeight}/${capacity}를 쓰고 ${dpSel.totalValue}을(를) 얻었습니다. `
        + (onlyGreedy.length ? `탐욕법이 먼저 고른 ${listNames(onlyGreedy)}이(가) 자리를 차지해 ${listNames(onlyDp)}을(를) 함께 실을 수 없었던 것이 차이의 원인입니다.` : '')),
      el('p', {}, '화물은 쪼갤 수 없으므로(0/1 조건) "단위 무게당 가치가 높은 것"을 먼저 고르는 것이 남는 용량을 낭비하게 만들 수 있습니다. DP는 모든 용량 w에 대해 "싣는 경우/싣지 않는 경우"를 빠짐없이 비교하므로 이런 함정에 빠지지 않습니다.'),
    ];
    return out;
  }

  function explainUser(user, opt) {
    if (user.indices.length === 0) return [];
    if (!user.feasible) return [el('p', {}, `📦 내 선택은 용량을 ${user.totalWeight - state.problem.capacity}만큼 초과해 실제로는 트럭에 실을 수 없는 조합입니다.`)];
    if (user.totalValue === opt) return [el('p', {}, '🎉 내 선택도 최적값에 도달했습니다! (DP와 조합이 달라도 총가치가 같다면 똑같이 최적입니다.)')];
    return [el('p', {}, `📦 내 선택(${user.totalValue})은 최적값(${opt})보다 ${opt - user.totalValue} 낮습니다. DP 결과와 어떤 화물이 다른지 비교해 보세요.`)];
  }

  // ---------------------------------------------------------------------------
  // 이벤트 연결 및 초기화
  // ---------------------------------------------------------------------------
  function bindEvents() {
    $('capacity').addEventListener('input', (e) => {
      state.rawCapacity = e.target.value;
      refreshFieldStates();
      onInputChanged();
    });
    $('add-item').addEventListener('click', addItem);
    document.querySelectorAll('[data-preset]').forEach((btn) => btn.addEventListener('click', () => loadPreset(btn.dataset.preset)));
    $('btn-step').addEventListener('click', nextStep);
    $('btn-prev').addEventListener('click', () => step(-1));
    $('btn-run').addEventListener('click', runToEnd);
    $('btn-reset').addEventListener('click', resetRun);
    $('btn-auto').addEventListener('click', toggleAuto);
    $('btn-toggle-answer').addEventListener('click', toggleAnswer);
    $('dp-table').addEventListener('click', onDpCellActivate);
    $('dp-table').addEventListener('keydown', (e) => { if (e.key === 'Enter') onDpCellActivate(e); });
    $('quiz-mode').addEventListener('change', (e) => {
      stopAuto();
      state.quiz = { on: e.target.checked, asked: 0, correct: 0, question: null, feedback: null };
      renderRun();
    });
    $('lab-required').addEventListener('click', runLabRequired);
    $('lab-invalid').addEventListener('click', runLabInvalid);
    $('lab-random').addEventListener('click', runLabRandom);
    $('lab-run-all').addEventListener('click', () => { runLabRequired(); runLabInvalid(); runLabRandom(); });
    // 키보드: 입력칸에 포커스가 없을 때 ← → 로 단계 이동
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' && !$('btn-step').disabled) { e.preventDefault(); nextStep(); }
      if (e.key === 'ArrowLeft' && !$('btn-prev').disabled) { e.preventDefault(); step(-1); }
    });
  }

  function init() {
    if (!K || !V) {
      document.body.prepend(el('div', { class: 'errors' }, 'knapsack.js를 불러오지 못했습니다. index.html과 js 폴더가 같은 위치에 있는지 확인하세요.'));
      return;
    }
    bindEvents();
    loadPreset('default'); // 기본 예제가 설정된 초기 화면
  }

  window.addEventListener('error', (e) => console.error('[시뮬레이터 오류]', e.message));
  init();
})();
