/**
 * build.js — 제출용 단일 HTML 생성 (인터넷 없이도 디자인이 유지되도록)
 *  1) Tailwind CLI로 src/simulator.html 에 쓰인 클래스만 담은 CSS를 만든다.
 *  2) <script src="https://cdn.tailwindcss.com"> 를 만들어진 CSS(<style>)로 교체한다.
 * 실행: npm install && npm run build   →  submission/knapsack-simulator.html
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const SRC = path.join(root, 'src', 'simulator.html');
const OUT = path.join(root, 'submission', 'knapsack-simulator.html');
const CDN_TAG = /<!-- Tailwind CSS CDN -->\s*<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/;

function compileTailwind() {
  const input = path.join(root, '.tw-input.css');
  const output = path.join(root, '.tw-output.css');
  fs.writeFileSync(input, '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
  try {
    const cli = require.resolve('tailwindcss/lib/cli.js', { paths: [root] });
    execFileSync(process.execPath, [cli, '-c', path.join(root, 'tailwind.config.js'), '-i', input, '-o', output, '--minify'], { cwd: root, stdio: 'pipe' });
    return fs.readFileSync(output, 'utf8');
  } finally {
    fs.rmSync(input, { force: true });
    fs.rmSync(output, { force: true });
  }
}

function build() {
  const html = fs.readFileSync(SRC, 'utf8');
  if (!CDN_TAG.test(html)) throw new Error('src/simulator.html 에서 Tailwind CDN 태그를 찾지 못했습니다.');
  const css = compileTailwind().replace(/<\/style/gi, '<\\/style');
  const out = html.replace(CDN_TAG, () => `<!-- Tailwind CSS (빌드 시 인라인: 인터넷 없이도 동작) -->\n  <style>${css}</style>`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, out);
  console.log(`생성 완료: ${path.relative(root, OUT)} (${(out.length / 1024).toFixed(1)} KB, Tailwind CSS ${(css.length / 1024).toFixed(1)} KB 포함)`);
}

try {
  build();
} catch (err) {
  console.error('[빌드 실패]', err.message);
  if (/Cannot find module/.test(err.message)) console.error('먼저 v2 폴더에서 npm install 을 실행하세요.');
  process.exit(1);
}
