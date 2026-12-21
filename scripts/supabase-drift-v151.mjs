// ГИММИ 151 (CL-055): проверка, что развёрнутое в Supabase совпадает с GitHub.
// 1) Каждая развёрнутая Edge Function есть в supabase/functions/<slug> и её отпечаток (ezbr_sha256) равен записанному
//    в supabase/functions/deployed.lock.json при контролируемом развёртывании. Чужое развёртывание мимо репозитория
//    меняет отпечаток — проверка падает.
// 2) Журнал миграций рабочей базы (supabase_migrations.schema_migrations) содержит все миграции из supabase/migrations.
// Нужен секрет SUPABASE_ACCESS_TOKEN (личный токен Supabase, только в секретах GitHub). Без него — пропуск с пометкой.
// Запуск: SUPABASE_ACCESS_TOKEN=... node scripts/supabase-drift-v151.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const REF = process.env.SUPABASE_PROJECT_REF || 'vpgzqrwjttyasympoxjm';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN || '';
const IGNORE = new Set(); // 164.3.29 (аудит, п. 117): заглушка gimmi-backup-v151 тоже сверяется — её повторные развёртывания должны быть видны
// ГИММИ 157 (CL2-SEC-05): пропуск больше не тихий — предупреждение в сводке запуска; с переменной REQUIRE_DRIFT=1 — ошибка.
if (!TOKEN) {
  const msg = 'нет SUPABASE_ACCESS_TOKEN — сверка с Supabase не выполнялась. Добавьте секрет (Settings → Secrets → Actions).';
  if (process.env.GITHUB_ACTIONS) console.log('::warning title=Сверка с Supabase пропущена::' + msg);
  if (process.env.GITHUB_STEP_SUMMARY) { try { (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, '⚠️ Сверка GitHub ↔ Supabase пропущена: ' + msg + '\n'); } catch {} }
  if (process.env.REQUIRE_DRIFT === '1') { console.error('skip запрещён: ' + msg); process.exit(1); }
  console.log('skip: ' + msg); process.exit(0);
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
const applied = new Set(rows.map(r => r.name));
const appliedVersions = new Set(rows.map(r => r.version));
for (const file of readdirSync('supabase/migrations').filter(x => x.endsWith('.sql'))) {
  const [version, ...rest] = file.replace(/\.sql$/, '').split('_');
  const name = rest.join('_');
  // миграция могла быть применена частями: gimi_meet_v101 → gimi_meet_v101_schema_and_read, …_actions
  if (!applied.has(name) && !appliedVersions.has(version) && ![...applied].some(n => n.startsWith(name + '_'))) problems.push(`миграция ${file} не применена в рабочей базе`);
}
if (problems.length) { console.error('Расхождения GitHub ↔ Supabase:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`ok: ${deployed.length - IGNORE.size} функций и ${applied.size} миграций совпадают с репозиторием`);
