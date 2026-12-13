/**
 * algorithm.test.js — 제출용 HTML 안에 들어 있는 알고리즘·검증 모듈을 추출해
 * 상위 폴더의 단위 테스트(../tests/knapsack.test.js, 23개)를 그대로 실행한다.
 * 실행: node tests/algorithm.test.js
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const html = fs.readFileSync(path.join(__dirname, '..', 'submission', 'knapsack-simulator.html'), 'utf8');
const grab = (name) => {
  const m = html.match(new RegExp(`const ${name} = \\(function \\(\\) \\{[\\s\\S]*?\\n    \\}\\)\\(\\);`));
  if (!m) throw new Error(`${name} 모듈을 찾지 못했습니다.`);
  return `${m[0]}\nmodule.exports = ${name};\n`;
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-'));
try {
  fs.mkdirSync(path.join(dir, 'js'));
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'js', 'knapsack.js'), grab('Knapsack'));
  fs.writeFileSync(path.join(dir, 'js', 'verify.js'), grab('KnapsackVerify'));
  fs.copyFileSync(path.join(__dirname, '..', '..', 'tests', 'knapsack.test.js'), path.join(dir, 'tests', 'knapsack.test.js'));
  process.stdout.write(execFileSync(process.execPath, [path.join(dir, 'tests', 'knapsack.test.js')], { encoding: 'utf8' }));
} catch (err) {
  console.error(err.stdout || err.message);
  process.exitCode = 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
