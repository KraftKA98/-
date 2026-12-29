// ГИММИ 157 (CL2-FIX-04): манифест тестов supabase/tests/tests.json.
//   node scripts/ci/tests-manifest-v157.mjs check          — каждый файл теста записан ровно в одном списке, все записи существуют
//                                                          и у каждого SQL-теста из ci_db_sql есть остановка с ошибкой
//   node scripts/ci/tests-manifest-v157.mjs list <список>  — имена файлов списка (ci_unit, ci_db_sql, ci_db_node, ci_browser)
//   node scripts/ci/tests-manifest-v157.mjs waits          — счётчик waitForTimeout не больше записанного (только вниз)
import { readFileSync, readdirSync } from 'node:fs';
const T = 'supabase/tests';
const m = JSON.parse(readFileSync(T + '/tests.json', 'utf8'));
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'list') { console.log((m[arg] || []).join('\n')); process.exit(m[arg] ? 0 : 2); }
const files = readdirSync(T).filter(f => /\.(cjs|mjs|py|sql)$/.test(f));
if (cmd === 'waits') {
  const n = files.filter(f => /\.(cjs|mjs|py)$/.test(f)).reduce((a, f) => a + (readFileSync(T + '/' + f, 'utf8').match(/waitForTimeout|wait_for_timeout/g) || []).length, 0);
  console.log(`waitForTimeout в тестах: ${n} (предел ${m.waitsMax})`);
  if (n > m.waitsMax) { console.error('Новые ожидания по времени: используйте ожидание события или элемента.'); process.exit(1); }
  process.exit(0);
}
const lists = ['ci_unit', 'ci_db_sql', 'ci_db_node', 'ci_browser'];
const seen = new Map();
const add = (f, where) => seen.set(f, [...(seen.get(f) || []), where]);
for (const l of lists) for (const f of m[l]) add(f, l);
for (const k of ['special', 'helpers', 'manual']) for (const f of Object.keys(m[k])) add(f, k);
const problems = [];
for (const f of files) if (!seen.has(f)) problems.push(`${f}: нет в tests.json — укажите список (ci_*) или manual с причиной`);
for (const [f, w] of seen) {
  if (!files.includes(f)) problems.push(`${f}: записан в ${w.join(', ')}, но файла нет`);
  if (w.length > 1) problems.push(`${f}: записан дважды (${w.join(', ')})`);
}
for (const [f, r] of Object.entries(m.manual)) if (!String(r).trim()) problems.push(`${f}: manual без причины`);
/* Аудит 119, п. 860: прогон смотрит только на код выхода psql. SQL-тест, который лишь печатает «FAIL», пропускал бы поломку.
   Итог с подсчётом непройденных («not ok») обязан стоять до остановки: raise exception или assert в самом конце. */
for (const f of m.ci_db_sql.filter(x => files.includes(x))) {
  const text = readFileSync(T + '/' + f, 'utf8').replace(/--.*$|\/\*[\s\S]*?\*\//gm, ''), stops = [...text.matchAll(/\braise\s+exception\b|\bassert\b/gi)].map(x => x.index);
  const total = Math.max(text.lastIndexOf('where not ok'), text.lastIndexOf('(where not ok)'));
  if (!stops.length || stops.at(-1) < total) problems.push(`${f}: нет остановки при ошибке — в конце нужен raise exception (или assert), если есть непройденное условие`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`tests.json: ${files.length} файлов, в CI ${lists.reduce((a, l) => a + m[l].length, 0)}, вручную ${Object.keys(m.manual).length}`);
