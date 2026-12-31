// ГИММИ 151 (CL-055): проверка, что контролируемые развёртывания Supabase совпадают с GitHub.
// Сигнатуры Edge Functions сверяются с deployed.lock.json через Management API (только чтение).
// Миграции сверяются по журналу рабочей базы через GitHub OIDC и gimmi-jobs.
// Режимы: --edge, --migrations или обе проверки (без аргументов).
// Для --edge: секрет SUPABASE_EDGE_READ_TOKEN, PAT с правом Edge Functions Read только этого проекта.
// Прежний SUPABASE_ACCESS_TOKEN поддерживается для обратной совместимости; не кладём токены в исходники.
import { readFileSync, existsSync } from 'node:fs';
import { jobsAvailable, jobsRpc } from './ci/jobs-client-v164.mjs';
import { missingMigrations } from './ci/migrations-applied-v164.mjs';
import { edgeProblems } from './ci/edge-drift-v164.mjs';

const REF = process.env.SUPABASE_PROJECT_REF || 'vpgzqrwjttyasympoxjm';
const EDGE = process.env.SUPABASE_EDGE_READ_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || '';
const DB = process.env.SUPABASE_ACCESS_TOKEN || '';
const mode = process.argv[2] || '';
if (!['', '--edge', '--migrations'].includes(mode) || process.argv.length > 3) {
  console.error('режим: --edge, --migrations или без аргументов');
  process.exit(1);
}

const api = async (token, path, init = {}) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}${path}`, { ...init,
    signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
  // Тела ответов Management API и токены не выводим в журнал CI.
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
};
const problems = [];
try {
  if (mode !== '--migrations') {
    if (!EDGE) throw new Error('нужен секрет SUPABASE_EDGE_READ_TOKEN: сверка функций НЕ выполнена');
    const lock = JSON.parse(readFileSync('supabase/functions/deployed.lock.json', 'utf8'));
    if (lock.project !== REF) throw new Error('проект lock не совпадает с проверяемым проектом');
    const deployed = await api(EDGE, '/functions');
    const mismatches = edgeProblems(lock, deployed, slug => existsSync(`supabase/functions/${slug}/index.ts`));
    problems.push(...mismatches);
    if (!mismatches.length) console.log(`ok: ${deployed.length} серверных функций совпадают с lock (отпечаток, версия, verify_jwt)`);
  }
  if (mode !== '--edge') {
    // CI всегда использует OIDC. Прежняя ручная команда с management token сохранена для обслуживания.
    if (!jobsAvailable() && !DB) throw new Error('нет пропуска GitHub или SUPABASE_ACCESS_TOKEN: сверка миграций НЕ выполнена');
    let rows;
    if (jobsAvailable()) {
      // Клиент OIDC может включать тело ответа при ошибке; в CI нужен только факт отказа, не его содержимое.
      try { rows = await jobsRpc()('gimmi_applied_migrations'); }
      catch { throw new Error('журнал миграций по OIDC недоступен'); }
    } else {
      rows = await api(DB, '/database/query', { method: 'POST', body: JSON.stringify({ query: 'select version, name from supabase_migrations.schema_migrations' }) });
    }
    if (!Array.isArray(rows) || rows.length < 100) throw new Error('журнал миграций рабочей базы не прочитан');
    const missing = missingMigrations(rows);
    problems.push(...missing);
    if (!missing.length) console.log(`ok: миграции репозитория применены в рабочей базе (в её журнале ${rows.length})`);
  }
} catch (e) {
  // Не выводим объект ошибки, заголовки запроса или тело ответа.
  console.error('Ошибка сверки: ' + (e instanceof Error ? e.message : 'неизвестная ошибка'));
  process.exit(1);
}
if (problems.length) {
  console.error('Расхождения GitHub ↔ Supabase:\n- ' + problems.join('\n- '));
  process.exit(1);
}
