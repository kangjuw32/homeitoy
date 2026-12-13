/**
 * build.js — index.html + css + js 를 하나의 HTML 파일로 합친다 (제출·배포용).
 * 실행: node scripts/build.js  →  dist/knapsack-simulator.html
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function build() {
  let html = read('index.html');
  const inline = (pattern, rel, wrap) => {
    if (!pattern.test(html)) throw new Error(`index.html에서 ${rel} 참조를 찾지 못했습니다.`);
    // 치환 문자열의 $ 패턴이 해석되지 않도록 함수형 replace 사용
    html = html.replace(pattern, () => wrap(read(rel).replace(/<\/script/gi, '<\\/script')));
  };
  inline(/<link rel="stylesheet" href="css\/style\.css" \/>/, 'css/style.css', (c) => `<style>\n${c}</style>`);
  inline(/<script src="js\/knapsack\.js"><\/script>/, 'js/knapsack.js', (c) => `<script>\n${c}</script>`);
  inline(/<script src="js\/verify\.js"><\/script>/, 'js/verify.js', (c) => `<script>\n${c}</script>`);
  inline(/<script src="js\/motion\.js"><\/script>/, 'js/motion.js', (c) => `<script>\n${c}</script>`);
  inline(/<script src="js\/app\.js"><\/script>/, 'js/app.js', (c) => `<script>\n${c}</script>`);
  const out = path.join(root, 'dist', 'knapsack-simulator.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`생성 완료: ${path.relative(root, out)} (${(html.length / 1024).toFixed(1)} KB)`);
}

try {
  build();
} catch (err) {
  console.error('[빌드 실패]', err.message);
  process.exit(1);
}
