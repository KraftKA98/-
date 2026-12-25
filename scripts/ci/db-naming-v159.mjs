// ГИММИ 159.2 (AUDIT-022): заморозка «версий в именах» базы.
// В миграциях начиная с FREEZE:
//   * новая схема — только предметная, без номера: gimmi_<слово> (gimmi_core, gimmi_outbox, gimmi_notify…);
//     её нужно внести в реестр gimmi_core.modules (проверяет тест modules_v159_test.sql);
//   * новая функция (имени нет в снимке и в более ранних миграциях) — без номера версии в конце (_v151, _v2…);
//     менять существующие функции с номером можно (create or replace).
// Запуск из корня: node scripts/ci/db-naming-v159.mjs
import { readFileSync, readdirSync } from 'node:fs';

const FREEZE = '20270111320000';
const DIR = 'supabase/migrations';
const files = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
const stamp = f => f.split('_')[0];
// Комментарии убираются разбором по порядку, а не двумя заменами: замена «-- до конца строки» съедала конец заголовка
// вида «/* ---- раздел ---- */», блочный комментарий тянулся до следующего «*/» и прятал функции между ними.
// Так семь функций из 20270107128000_gimmi_biz_v151.sql считались неизвестными, и их правка (create or replace)
// выглядела «новой функцией с номером версии» (новый аудит, п. 540). Строки в кавычках не трогаем: в них «--» — не комментарий.
function strip(sql) {
  let out = '', i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i], d = sql[i + 1];
    if (c === '-' && d === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') {
      let depth = 1;
      for (i += 2; i < n && depth; ) {
        if (sql[i] === '/' && sql[i + 1] === '*') { depth++; i += 2; }
        else if (sql[i] === '*' && sql[i + 1] === '/') { depth--; i += 2; }
        else i++;
      }
      out += ' ';
      continue;
    }
    if (c === "'") {
      let j = i + 1;
      for (; j < n; j++) { if (sql[j] !== "'") continue; if (sql[j + 1] === "'") j++; else break; }
      out += sql.slice(i, j + 1); i = j + 1;
      continue;
    }
    out += c; i++;
  }
  return out;
}
const id = '(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)';
const unq = s => s.replace(/"/g, '').toLowerCase();
const fnRe = new RegExp(`create\\s+(?:or\\s+replace\\s+)?(?:function|procedure)\\s+(${id})\\s*\\.\\s*(${id})\\s*\\(`, 'gi');
const schemaRe = new RegExp(`create\\s+schema\\s+(?:if\\s+not\\s+exists\\s+)?(${id})`, 'gi');

const known = { fns: new Set(), schemas: new Set(['public']) };
const learn = sql => {
  for (const m of sql.matchAll(fnRe)) known.fns.add(unq(m[1]) + '.' + unq(m[2]));
  for (const m of sql.matchAll(schemaRe)) known.schemas.add(unq(m[1]));
};
learn(strip(readFileSync('supabase/schema/baseline-v150.1.sql', 'utf8')));

const errors = [];
let checked = 0;
for (const f of files) {
  const sql = strip(readFileSync(`${DIR}/${f}`, 'utf8'));
  if (stamp(f) >= FREEZE) {
    checked++;
    for (const m of sql.matchAll(schemaRe)) {
      const s = unq(m[1]);
      if (!known.schemas.has(s) && !/^gimmi_[a-z]+$/.test(s)) errors.push(`${f}: новая схема «${s}» — нужно предметное имя gimmi_<слово> без номера версии`);
    }
    for (const m of sql.matchAll(fnRe)) {
      const name = unq(m[1]) + '.' + unq(m[2]);
      if (!known.fns.has(name) && /_v\d+$/.test(unq(m[2]))) errors.push(`${f}: новая функция «${name}» с номером версии в имени — назови по смыслу, без _vNNN`);
    }
  }
  learn(sql);
}
if (errors.length) {
  console.error('Имена в базе (AUDIT-022):\n' + errors.map(e => ' - ' + e).join('\n'));
  process.exit(1);
}
console.log(`Имена в базе без номеров версий: проверено миграций с ${FREEZE} — ${checked}.`);
