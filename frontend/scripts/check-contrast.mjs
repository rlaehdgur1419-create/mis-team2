#!/usr/bin/env node
/**
 * 다크 테마 색 대비 확인 (R2-10, FR-210a~c, SC-210) — 외부 패키지 없음.
 * src/styles/tokens.css 의 :root(밝은 기본값)와 :root[data-theme='dark'] 값을 읽어 WCAG 대비를 계산한다.
 * 다크 블록에 없는 토큰은 밝은 기본값을 상속한다(실제 CSS와 같음).
 *
 * 실행: cd frontend && node scripts/check-contrast.mjs        종료 코드: 기준 미달이 있으면 1
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, '../src/styles/tokens.css'), 'utf8');

/** 블록 본문에서 --이름: 값 (#hex 또는 var(--x)) */
function vars(body) {
  const out = {};
  for (const m of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const rootBody = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
const darkBody = css.match(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
const light = vars(rootBody);
const dark = { ...light, ...vars(darkBody) };

function resolve(name, seen = new Set()) {
  const v = dark[name];
  if (!v) throw new Error(`토큰 없음: --${name}`);
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) {
    if (seen.has(ref[1])) throw new Error(`순환 참조: --${name}`);
    seen.add(ref[1]);
    return resolve(ref[1], seen);
  }
  if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`#rrggbb 아님: --${name}: ${v}`);
  return v;
}
function lum(hex) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const [x, y] = [lum(resolve(a)), lum(resolve(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const STEP = 1.2; // FR-210a [제안값, R-206]
const UI = 3.0; // FR-210b·c
const TEXT = 4.5; // FR-210c
const checks = [
  // 면 단계
  ['bg', 'surface', STEP, '면 단계'],
  ['surface', 'surface-2', STEP, '면 단계'],
  // 테두리·UI 요소
  ['line-strong', 'surface', UI, '테두리'],
  ['line-strong', 'surface-2', UI, '테두리'],
  ...['hold-border', 'warn-border', 'ok-border', 'info-border', 'gate-border', 'fallback-border'].map((b) => [
    b,
    'surface',
    UI,
    '상태 테두리',
  ]),
  // 글자
  ...['fg', 'fg-2', 'fg-3'].flatMap((f) => ['bg', 'surface', 'surface-2'].map((s) => [f, s, TEXT, '본문 글자'])),
  ['accent', 'surface', TEXT, '링크 글자'],
  ['fg-inverse', 'accent', TEXT, '주 버튼 글자'],
  ['fg-inverse', 'accent-hover', TEXT, '주 버튼 글자(hover)'],
  ['fg-inverse', 'gate-border', TEXT, '차단 표시 글자'],
  ['fg-inverse', 'ok-fg', TEXT, '완료 표시 글자'],
  ['gate-fg', 'gate-bg', TEXT, '차단 블록'],
  ['ok-fg', 'ok-bg', TEXT, '상태 글자'],
  ['warn-fg', 'warn-bg', TEXT, '상태 글자'],
  ['hold-fg', 'hold-bg', TEXT, '상태 글자'],
  ['info-fg', 'info-bg', TEXT, '상태 글자'],
  ['fallback-fg', 'fallback-bg', TEXT, '우회 안내'],
];

let fail = 0;
console.log('다크 테마 대비 (WCAG 2.2)');
console.log('구분'.padEnd(12) + '쌍'.padEnd(34) + '대비'.padStart(7) + '  기준  결과');
for (const [a, b, min, kind] of checks) {
  const r = ratio(a, b);
  const ok = r >= min;
  if (!ok) fail++;
  console.log(`${kind.padEnd(12)}${`--${a} ↔ --${b}`.padEnd(34)}${r.toFixed(2).padStart(7)}  ${min.toFixed(1)}   ${ok ? '✓' : '✗'}`);
}
console.log(`\n${checks.length}쌍 · 통과 ${checks.length - fail} · 미달 ${fail}`);
process.exit(fail ? 1 : 0);
