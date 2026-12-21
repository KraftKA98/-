#!/usr/bin/env node
// ГИММИ 164.3.32 (аудит, п. 093): проверка типов серверных функций (deno check, нестрогий режим).
// В развёрнутом коде уже есть ошибки типов, в том числе в платежах и SMS, которые сейчас не трогаем, —
// поэтому, как и архитектурный бюджет, число ошибок по каждой функции может только уменьшаться.
//   node scripts/ci/deno-check-v164.mjs          — проверка против scripts/ci/deno-check-v164.json
//   node scripts/ci/deno-check-v164.mjs --write  — записать текущие значения (после исправлений)
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const FN = join(ROOT, 'supabase/functions');
const FILE = join(ROOT, 'scripts/ci/deno-check-v164.json');
const names = readdirSync(FN, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(join(FN, d.name, 'index.ts'))).map(d => d.name).sort();
const now = {};
for (const name of names) {
  const r = spawnSync('npx', ['-y', 'deno@2.9.6', 'check', '--quiet', '--config', join(ROOT, 'scripts/ci/deno-check-v164.config.json'), join(FN, name, 'index.ts')],
    { cwd: FN, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, timeout: 300000 });
  const out = (r.stdout || '') + (r.stderr || '');
  if (r.status !== 0 && !/\[ERROR\]/.test(out)) { console.error('deno check не запустился для ' + name + ':\n' + out.slice(-2000)); process.exit(2); }
  now[name] = (out.match(/^TS\d+ \[ERROR\]/gm) || []).length;
}
if (process.argv.includes('--write')) {
  writeFileSync(FILE, JSON.stringify({ comment: 'Ошибки deno check по функциям (аудит, п. 093): значения могут только уменьшаться. Обновлять: node scripts/ci/deno-check-v164.mjs --write', ...now }, null, 2) + '\n');
  console.log('Записано:', now); process.exit(0);
}
const base = JSON.parse(readFileSync(FILE, 'utf8')), bad = [];
for (const [k, v] of Object.entries(now)) {
  if (!(k in base)) { if (v > 0) bad.push(`${k}: новая функция с ошибками типов (${v})`); continue; }
  if (v > base[k]) bad.push(`${k}: ${v} > ${base[k]}`);
}
console.log('deno check:', Object.entries(now).map(([k, v]) => `${k} ${v}/${base[k] ?? 0}`).join(', '));
if (bad.length) { console.error('Ошибок типов стало больше:\n' + bad.join('\n')); process.exit(1); }
