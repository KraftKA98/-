// ГИММИ, новый аудит, п. 513: правила проверки сообщений для открытой страницы guide/check/.
// Страница собирается без базы (build-seo.mjs), поэтому правила чата лежат в репозитории: docs-src/safety-rules.json.
// Файл — копия правил базы (gimmi_v151_safety.rules, scope = 'chat'); расхождение ловит supabase/tests/safety_v151_dbtest.mjs.
//   STAND_DB=<стенд> node scripts/safety-rules-v164.mjs          — записать файл со стенда (после миграции с правилами)
//   STAND_DB=<стенд> node scripts/safety-rules-v164.mjs --check  — код 1, если файл отличается от базы
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const FILE = fileURLToPath(new URL('../docs-src/safety-rules.json', import.meta.url));
export const QUERY = `select json_build_object(
  'rules', (select json_agg(json_build_object('code', code, 'kind', kind, 'severity', severity, 'title', title, 'message', message, 'advice', advice, 'pattern', pattern, 'allow', allow_pattern) order by code) from gimmi_v151_safety.rules where scope = 'chat' and enabled),
  'allow', coalesce((select json_agg(pattern order by id) from gimmi_v151_safety.allowlist where scope = 'chat' and enabled), '[]'::json))`;
export const text = data => JSON.stringify(data, null, 1) + '\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = process.env.STAND_DB;
  if (!db) { console.error('Укажи стенд: STAND_DB=<база> node scripts/safety-rules-v164.mjs'); process.exit(2); }
  const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres' };
  const fresh = text(JSON.parse(execFileSync('psql', ['-X', '-At', '-d', db, '-c', QUERY], { env, encoding: 'utf8', maxBuffer: 16 << 20 })));
  if (process.argv.includes('--check')) {
    let now = '';
    try { now = readFileSync(FILE, 'utf8'); } catch { /* ignore: файла ещё нет — это и есть расхождение */ }
    if (now !== fresh) { console.error('docs-src/safety-rules.json отличается от правил базы: запусти scripts/safety-rules-v164.mjs без --check и собери страницы (build-seo.mjs)'); process.exit(1); }
    console.log('docs-src/safety-rules.json совпадает с базой');
  } else {
    writeFileSync(FILE, fresh);
    console.log('Записано правил: ' + JSON.parse(fresh).rules.length);
  }
}
