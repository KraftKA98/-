// ГИММИ 151 · safety: правила чата в браузере (safety-v151.js) совпадают с серверной проверкой (gimmi_v151_safety.scan).
// Берёт правила, контрольные фразы и фразы из safety_v151_test.sql со стенда и сравнивает нормализацию и срабатывания.
//   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres STAND_DB=gimi_safety node supabase/tests/safety_v151_dbtest.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const db = process.env.STAND_DB || 'gimi_safety';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres' };
const sql = text => execFileSync('psql', ['-X', '-At', '-d', db, '-c', text], { env, encoding: 'utf8', maxBuffer: 64 << 20 }).trim();
const lit = s => "'" + s.replace(/'/g, "''") + "'";

const sandbox = {}; vm.createContext(sandbox);
vm.runInContext(readFileSync(path.join(root, 'safety-v151.js'), 'utf8'), sandbox);
const S = sandbox.gimmiSafetyV151;
const data = JSON.parse(sql(`select json_build_object(
  'rules', (select json_agg(json_build_object('code', code, 'kind', kind, 'severity', severity, 'title', title, 'message', message, 'advice', advice, 'pattern', pattern, 'allow', allow_pattern) order by code) from gimmi_v151_safety.rules where scope = 'chat' and enabled),
  'allow', (select json_agg(pattern order by id) from gimmi_v151_safety.allowlist where scope = 'chat' and enabled))`));
if (!S.setRules(data)) throw Error('правила не загрузились');

const test = readFileSync(path.join(root, 'supabase/tests/safety_v151_test.sql'), 'utf8');
const block = name => { const a = test.indexOf(`insert into ${name} values`); const b = test.indexOf(';\n', a); return [...test.slice(a, b).matchAll(/\('((?:[^']|'')*)'\)/g)].map(m => m[1].replace(/''/g, "'")); };
const bad = block('t_chat_bad'), good = [...block('t_chat_good'), ...JSON.parse(sql(`select json_agg(body) from gimmi_v151_safety.samples where scope = 'chat' and expect = 'allow'`))];
const extra = JSON.parse(sql(`select json_agg(body) from gimmi_v151_safety.samples where scope = 'listing'`));
const corpus = [...new Set([...bad, ...good, ...extra, 'П и с т o л е т', 'к.о.д и.з с.м.с', 'Н а з о в и т е  к о д  и з  с м с', 'пр0дам ВОДКУ ёлка', 'iPhone 15 Pro', 'Скиньте кoд из cмc'])];

const server = JSON.parse(sql(`select json_agg(json_build_object('t', t, 'n', gimmi_v151_safety.norm(t), 'c', (select coalesce(json_agg(code order by code), '[]') from gimmi_v151_safety.scan(t, 'chat'))))
  from unnest(array[${corpus.map(lit).join(',')}]::text[]) t`));
let fail = 0, pass = 0;
const check = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL ' + label); } };
for (const row of server) {
  check(S.norm(row.t) === row.n, `нормализация «${row.t}»: браузер «${S.norm(row.t)}», сервер «${row.n}»`);
  const mine = S.scan(row.t).map(h => h.code).sort();
  check(JSON.stringify(mine) === JSON.stringify(row.c), `срабатывания «${row.t}»: браузер ${mine}, сервер ${row.c}`);
}
for (const t of bad) check(S.scan(t).length > 0, 'браузер не поймал опасное: ' + t);
for (const t of good) check(S.scan(t).length === 0, 'браузер пометил безопасное: ' + t + ' → ' + S.scan(t).map(h => h.code));
// Новый аудит, п. 513: открытая страница «Проверить сообщение» собирается из docs-src/safety-rules.json — файл не расходится с базой.
{
  const { QUERY, text } = await import('../../scripts/safety-rules-v164.mjs');
  check(readFileSync(path.join(root, 'docs-src/safety-rules.json'), 'utf8') === text(JSON.parse(sql(QUERY))), 'docs-src/safety-rules.json отличается от правил чата в базе: STAND_DB=<стенд> node scripts/safety-rules-v164.mjs');
  for (const [t, code] of [['Скачайте наш APK и оформите заказ там', 'chat_apk'], ['Нужен депозит 1500 рублей, потом отправлю', 'chat_deposit']])
    check(S.scan(t).some(h => h.code === code && h.severity === 'high') && sql(`select count(*) from gimmi_v151_safety.scan(${lit(t)}, 'chat') where code = ${lit(code)}`) === '1', 'п. 513: пропущенный признак теперь ловится: ' + t);
  check(sql(`select count(*) from gimmi_v151_safety.rules where scope = 'chat' and (advice || ' ' || message) ~* '(провер(ь|яй)те|вводите|переходите|сообщайте|переводите|открывайте|сканируйте|устанавливайте|соглашайтесь|оформляйте|платите|[^а-я]ва(с|м|ш[а-я]*)[^а-я])'`) === '0', 'п. 513: советы правил чата — на «ты»');
}
console.log(`опасных ${bad.length}, безопасных ${good.length}, всего фраз ${corpus.length}; passed ${pass} | failed ${fail}`);
process.exit(fail ? 1 : 0);
