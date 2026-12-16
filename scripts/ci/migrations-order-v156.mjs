// ГИММИ 156 (AUD-025): порядок миграций базы.
// 1) Имя файла: <14 цифр времени>_<имя>.sql, время и имя не повторяются.
// 2) Новые миграции (добавленные относительно BASE, по умолчанию origin/main) — позже всех уже существующих.
// 3) У новой миграции есть откат в supabase/rollback/ с тем же началом имени.
// Запуск: node scripts/ci/migrations-order-v156.mjs [BASE]
import { readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const dir = 'supabase/migrations', problems = [];
const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
const seenV = new Map(), seenN = new Map();
for (const f of files) {
  const m = /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(f);
  if (!m) { problems.push(`имя не по шаблону <14 цифр>_<имя>.sql: ${f}`); continue; }
  if (seenV.has(m[1])) problems.push(`одинаковое время у ${seenV.get(m[1])} и ${f}`);
  if (seenN.has(m[2])) problems.push(`одинаковое имя у ${seenN.get(m[2])} и ${f}`);
  seenV.set(m[1], f); seenN.set(m[2], f);
}
const base = process.argv[2] || process.env.BASE || 'origin/main';
let before = null;
try { before = execFileSync('git', ['ls-tree', '--name-only', base + ':' + dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(f => f.endsWith('.sql')); }
catch { console.log(`Сравнение с ${base} пропущено: ветка недоступна.`); }
if (before) {
  const old = new Set(before), latest = before.sort().at(-1) || '';
  for (const f of files.filter(f => !old.has(f))) {
    if (f < latest) problems.push(`новая миграция ${f} раньше уже существующей ${latest}: возьмите время позже`);
    const rb = readdirSync('supabase/rollback').some(r => r.startsWith(f.slice(0, 14)));
    if (!rb) problems.push(`у новой миграции ${f} нет отката в supabase/rollback/ (файл, начинающийся с ${f.slice(0, 14)})`);
  }
}
if (problems.length) { console.error('Миграции:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`Миграции в порядке: ${files.length} файлов${before ? `, новых относительно ${base}: ${files.filter(f => !before.includes(f)).length}` : ''}.`);
