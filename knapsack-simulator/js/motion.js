/**
 * motion.js — 화면 애니메이션 헬퍼 (알고리즘·상태와 무관한 순수 표현 계층)
 * 사용자가 OS에서 "동작 줄이기"를 켜 두었으면(prefers-reduced-motion) 모든 효과를 생략한다.
 * window.Motion 으로 노출된다.
 */
(function (root) {
  'use strict';

  const reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /**
   * 숫자를 from → to 로 부드럽게 올리거나 내린다.
   * @param {HTMLElement} node  textContent를 바꿀 요소
   * @param {number} from
   * @param {number} to
   * @param {number} [duration=600] ms
   */
  function animateNumber(node, from, to, duration = 600) {
    if (reduced() || from === to || !Number.isFinite(from)) {
      node.textContent = String(to);
      return;
    }
    const start = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3); // easeOutCubic
    const frame = (now) => {
      const t = Math.min(1, (now - start) / duration);
      node.textContent = String(Math.round(from + (to - from) * ease(t)));
      if (t < 1 && node.isConnected) requestAnimationFrame(frame);
    };
    node.textContent = String(from);
    requestAnimationFrame(frame);
  }

  /**
   * CSS 애니메이션 클래스를 다시 재생한다(같은 요소에 연속 적용할 때).
   * @param {HTMLElement} node
   * @param {string} className
   */
  function replay(node, className) {
    if (reduced()) return;
    node.classList.remove(className);
    void node.offsetWidth; // 리플로우로 애니메이션 초기화
    node.classList.add(className);
  }

  /**
   * 요소의 너비(%)를 이전 값에서 새 값으로 전환한다.
   * @param {HTMLElement} node
   * @param {number} fromPct
   * @param {number} toPct
   */
  function growWidth(node, fromPct, toPct) {
    if (reduced()) {
      node.style.width = `${toPct}%`;
      return;
    }
    node.style.width = `${fromPct}%`;
    requestAnimationFrame(() => requestAnimationFrame(() => { node.style.width = `${toPct}%`; }));
  }

  /**
   * 기준 요소 위에서 색종이를 터뜨린다(외부 라이브러리 없이 DOM + CSS).
   * @param {HTMLElement} anchor
   */
  function confetti(anchor) {
    if (reduced() || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const colors = ['#e8b931', '#2456d6', '#138a4f', '#ff8a3d', '#c62f2f', '#8e5bd6'];
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    layer.style.left = `${rect.left + rect.width / 2}px`;
    layer.style.top = `${rect.top + Math.min(rect.height, 80) / 2}px`;
    for (let i = 0; i < 40; i++) {
      const bit = document.createElement('i');
      const angle = Math.random() * Math.PI * 2;
      const dist = 80 + Math.random() * 160;
      bit.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      bit.style.setProperty('--dy', `${Math.sin(angle) * dist - 60}px`);
      bit.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
      bit.style.background = colors[i % colors.length];
      bit.style.animationDelay = `${Math.random() * 80}ms`;
      layer.appendChild(bit);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 1400);
  }

  /**
   * 화면 아래쪽에 잠깐 떴다 사라지는 알림.
   * @param {string} message
   */
  function toast(message) {
    document.querySelectorAll('.toast').forEach((old) => old.remove()); // 알림이 겹쳐 쌓이지 않게
    const node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.textContent = message;
    document.body.appendChild(node);
    setTimeout(() => node.classList.add('out'), 2200);
    setTimeout(() => node.remove(), 2700);
  }

  root.Motion = { reduced, animateNumber, replay, growWidth, confetti, toast };
})(typeof self !== 'undefined' ? self : this);
