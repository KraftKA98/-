// ГИММИ 151 (CL-055): проверка, что развёрнутое в Supabase совпадает с GitHub.
// 1) Каждая развёрнутая Edge Function есть в supabase/functions/<slug> и её отпечаток (ezbr_sha256) равен записанному
//    в supabase/functions/deployed.lock.json при контролируемом развёртывании. Чужое развёртывание мимо репозитория
//    меняет отпечаток — проверка падает.
// 2) Журнал миграций рабочей базы (supabase_migrations.schema_migrations) содержит все миграции из supabase/migrations.
// Секрет SUPABASE_ACCESS_TOKEN (личный токен Supabase, только в секретах GitHub) нужен для пункта 1.
// 164.3.68 (аудит, п. 084): пункт 2 в CI работает и без него — задача предъявляет пропуск GitHub (OIDC) функции gimmi-jobs.
// Запуск: SUPABASE_ACCESS_TOKEN=... node scripts/supabase-drift-v151.mjs
import { appendFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { jobsAvailable, jobsRpc } from './ci/jobs-client-v164.mjs';
import { missingMigrations } from './ci/migrations-applied-v164.mjs';

const REF = process.env.SUPABASE_PROJECT_REF || 'vpgzqrwjttyasympoxjm';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN || '';
const IGNORE = new Set(); // 164.3.29 (аудит, п. 117): заглушка gimmi-backup-v151 тоже сверяется — её повторные развёртывания должны быть видны
// ГИММИ 157 (CL2-SEC-05): пропуск не тихий — предупреждение в сводке запуска; с переменной REQUIRE_DRIFT=1 — ошибка.
if (!TOKEN) {
  const warn = msg => {
    if (process.env.GITHUB_ACTIONS) console.log('::warning title=Сверка с Supabase неполная::' + msg);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '⚠️ ' + msg + '\n');
    if (process.env.REQUIRE_DRIFT === '1') { console.error('пропуск запрещён: ' + msg); process.exit(1); }
    console.log(msg);
  };
  if (!jobsAvailable()) { warn('нет ни SUPABASE_ACCESS_TOKEN, ни пропуска GitHub — сверка с Supabase не выполнялась.'); process.exit(0); }
  const rows = await jobsRpc()('gimmi_applied_migrations');
  if (!Array.isArray(rows) || rows.length < 100) { console.error('Журнал миграций рабочей базы не прочитан: ' + JSON.stringify(rows).slice(0, 200)); process.exit(1); }
  const missing = missingMigrations(rows);
  if (missing.length) { console.error('Расхождения GitHub ↔ Supabase:\n- ' + missing.join('\n- ')); process.exit(1); }
  console.log(`ok: миграции репозитория применены в рабочей базе (в её журнале ${rows.length})`);
  warn('серверные функции не сверялись: для них нужен секрет SUPABASE_ACCESS_TOKEN (Settings → Secrets → Actions).');
  process.exit(0);
}

const api = async (path, init = {}) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
};
const problems = [];
const lock = JSON.parse(readFileSync('supabase/functions/deployed.lock.json', 'utf8'));
const deployed = await api('/functions');
for (const f of deployed) {
  if (IGNORE.has(f.slug)) continue;
  if (!existsSync(`supabase/functions/${f.slug}`)) problems.push(`функция ${f.slug} развёрнута, но её нет в репозитории`);
  const want = lock.functions?.[f.slug];
  if (!want) problems.push(`функции ${f.slug} нет в deployed.lock.json`);
  else if (want.ezbr_sha256 !== f.ezbr_sha256) problems.push(`функция ${f.slug} развёрнута мимо репозитория (версия ${f.version}, отпечаток не совпадает с lock)`);
  else if (want.verify_jwt !== f.verify_jwt) problems.push(`функция ${f.slug}: verify_jwt=${f.verify_jwt}, в lock ${want.verify_jwt}`);
}
for (const slug of Object.keys(lock.functions || {})) if (!deployed.some(f => f.slug === slug)) problems.push(`функция ${slug} есть в lock, но не развёрнута`);
for (const slug of Object.keys(lock.not_deployed || {})) if (deployed.some(f => f.slug === slug)) problems.push(`функция ${slug} отмечена в lock как неразвёрнутая (${lock.not_deployed[slug]}), но развёрнута`);

const rows = await api('/database/query', { method: 'POST', body: JSON.stringify({ query: 'select version, name from supabase_migrations.schema_migrations' }) });
problems.push(...missingMigrations(rows));
if (problems.length) { console.error('Расхождения GitHub ↔ Supabase:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`ok: ${deployed.length - IGNORE.size} функций и ${rows.length} миграций совпадают с репозиторием`);
