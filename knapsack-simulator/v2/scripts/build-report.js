/**
 * build-report.js — docs/report.html 의 {{키}} 를 docs/team.json 값으로 채운 뒤 PDF로 출력한다.
 * 실행: node scripts/build-report.js   (Playwright 필요: npm i -D playwright)
 * 출력: submission/report.pdf
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function main() {
  const team = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'team.json'), 'utf8'));
  const template = fs.readFileSync(path.join(root, 'docs', 'report.html'), 'utf8');
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in team)) throw new Error(`team.json에 "${key}" 항목이 없습니다.`);
    return escapeHtml(team[key]);
  });
  const filled = path.join(root, 'docs', '.report.filled.html');
  fs.writeFileSync(filled, html);

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto('file://' + filled, { waitUntil: 'load' });
    const out = path.join(root, 'submission', 'report.pdf');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true });
    console.log(`생성 완료: ${path.relative(root, out)}`);
  } finally {
    await browser.close();
    fs.rmSync(filled, { force: true });
  }
}

main().catch((err) => {
  console.error('[보고서 생성 실패]', err.message);
  process.exit(1);
});
