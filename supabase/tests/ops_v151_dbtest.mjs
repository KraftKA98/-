// ГИММИ 151 (CL-053, CL-054): проверки диспетчера фоновых задачи и миграции 122000 на тестовой базе (стенд).
//   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres supabase/tests/ci/make-stand.sh gimi_ops
//   STAND_DB=gimi_ops node supabase/tests/ops_v151_dbtest.mjs
// Почти все проверки идут в транзакции с откатом (заглушки-счётчики вместо настоящих функций задач); проверка
// «зависшей» задачи использует настоящий обрыв сеанса и после себя убирает свои объекты.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DB = process.env.STAND_DB || 'gimi_ops';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres', PGDATABASE: DB };
const CRON = JSON.parse(readFileSync(process.env.CRON_JSON || path.join(ROOT, 'supabase/tests/fixtures/cron_jobs_v150.json'), 'utf8'));
const MIG = f => readFileSync(path.join(ROOT, 'supabase', f), 'utf8');
const q = s => s === null || s === undefined ? 'null' : "'" + String(s).replace(/'/g, "''") + "'";
let passed = 0;
const ok = (name, cond, detail = '') => { if (!cond) { console.log('FAIL ' + name + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); process.exitCode = 1; return; } passed++; console.log('ok   ' + name); };
function psql(sql) {
  try { return execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1'], { env, input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim(); }
  catch (e) { throw Error(String(e.stderr || e).slice(0, 1500)); }
}
/* Сценарий в одной транзакции с откатом; строки вида «ключ=значение» собираются в объект. */
function tx(body) {
  const out = psql(`begin;\n${body}\nrollback;`), r = {};
  for (const line of out.split('\n')) { const i = line.indexOf('='); if (i > 0 && /^[\w.:-]+$/.test(line.slice(0, i))) r[line.slice(0, i)] = line.slice(i + 1); }
  return r;
}
const as = id => id ? `set local role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: id, role: 'authenticated' }))}, true);`
  : `set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);`;

/* ---------- подготовка: пользователи стенда (владелец, администратор, обычный) ---------- */
const n = Date.now() % 1e7;
const mkUser = (tag, { adm = false, own = false } = {}) => {
  const id = psql(`insert into auth.users (email) values (${q(`ops${tag}${n}@test.local`)}) returning id;`).split('\n').pop();
  psql(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + tag)}, 'Екатеринбург') on conflict (id) do nothing;`);
  if (adm || own) psql(`insert into public.hochu_admins (user_id) values (${q(id)}) on conflict do nothing;`);
  if (own) psql(`insert into public.hochu_owners (user_id) values (${q(id)}) on conflict do nothing;`);
  return id;
};
const OWNER = mkUser('own', { own: true }), ADMIN = mkUser('adm', { adm: true }), USER = mkUser('usr'), OTHER = mkUser('oth');
psql(`delete from gimmi_ops_v151.alerts; update gimmi_ops_v151.state set budget_ms = 50000, max_jobs = 500;`);
/* Вызов RPC от имени пользователя: возвращает JSON или «err:код». */
function rpcAs(id, action, data = {}, pre = '') {
  const out = psql(`begin; ${pre} ${as(id)}
    do $t$ begin perform set_config('ops.res', public.gimmi_ops_admin_v151(${q(action)}, ${q(JSON.stringify(data))}::jsonb)::text, true);
    exception when others then perform set_config('ops.res', 'err:' || sqlstate, true); end $t$;
    select current_setting('ops.res', true); commit;`);
  const last = out.split('\n').pop();
  return last.startsWith('err:') ? last : JSON.parse(last);
}

/* Заглушки-счётчики: настоящие функции задач подменяются на запись в public.ops_test_calls (только в транзакции). */
const TARGETS = [['public', 'hochu_crowd_expire_batch_v215'], ['hochu_auction_private', 'process_end_notices'], ['hochu_lifetime_private', 'expire_due'],
  ['hochu_social_private', 'tick'], ['net', 'http_post'], ['hochu_guidance_private', 'remind'], ['hochu_calls_private', 'clean'], ['gimi_journey_private', 'remind'],
  ['gimi_launch_private', 'clean'], ['gimi_v143_private', 'remind_expiring'], ['gimi_v147_private', 'sweep'], ['gimi_v148_private', 'match'], ['gimmi_market', 'tick'], ['gimmi_market', 'check_site']];
const STUBS = `
-- 164.3.10 (п. 115): здесь проверяется само расписание, поэтому «проверка работы» у задач снята; она покрыта ops_guard_v164_test.sql
update gimmi_ops_v151.tasks set guard = null;
create table public.ops_test_calls (fn text, sim text, at timestamptz default clock_timestamp(), arg text);
create function public.ops_test_count() returns trigger language plpgsql as $f$ begin insert into public.ops_test_calls (fn, sim) values ('hochu_deletion_private.jobs:delete', current_setting('ops.sim', true)); return null; end $f$;
create trigger ops_test_count after delete on hochu_deletion_private.jobs for each statement execute function public.ops_test_count();
do $s$ declare r record; begin
  for r in select p.oid, n.nspname, p.proname, pg_get_function_arguments(p.oid) args, pg_get_function_result(p.oid) res from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname, p.proname) in (${TARGETS.map(([s, f]) => `(${q(s)}, ${q(f)})`).join(', ')}) loop
    execute format('create or replace function %I.%I(%s) returns %s language plpgsql as %L', r.nspname, r.proname, r.args, r.res,
      'begin insert into public.ops_test_calls (fn, sim, arg) values (' || quote_literal(r.nspname || '.' || r.proname) || ', current_setting(''ops.sim'', true), '
      || case when r.proname = 'http_post' then 'url || '' '' || body::text' when r.proname = 'match' then 'p_limit::text' else 'null' end || '); return' || case when r.res = 'void' then '' else ' null' end || '; end');
  end loop;
end $s$;`;

/* ---------- 1. Перенос: те же команды, те же периоды ---------- */
console.log('\n== 1. Перенос задач pg_cron');
const MIGRATED = CRON.filter(j => j.jobname !== 'gimmi-health-v149');
const tasks = JSON.parse(psql(`select json_agg(json_build_object('name', t.name, 'fn', t.fn, 'every', extract(epoch from t.every), 'anchor', t.anchor_at, 'src', p.prosrc, 'cmd', t.source_command, 'enabled', t.enabled, 'priority', t.priority)) from gimmi_ops_v151.tasks t left join pg_proc p on p.oid = to_regprocedure(t.fn);`));
const byName = Object.fromEntries(tasks.map(t => [t.name, t]));
ok(`перенесено ${MIGRATED.length} из ${CRON.length} задач pg_cron (gimmi-health-v149 оставлена в cron как сторож)`, MIGRATED.every(j => byName[j.jobname]) && !byName['gimmi-health-v149']);
// ГИММИ 157.9 (CL2-ADM-07): удаление аккаунтов вызывается только при незавершённой заявке — тело то же, плюс условие where exists.
const sameBody = j => byName[j.jobname]?.src === j.command || (j.jobname === 'hochu-account-deletion-v31' && /net\.http_post\(url:='https:\/\/vpgzqrwjttyasympoxjm\.supabase\.co\/functions\/v1\/hochu-delete-account-v31'/.test(byName[j.jobname]?.src || '') && /where exists \(select 1 from hochu_deletion_private\.jobs where stage <> 'done'\)/.test(byName[j.jobname]?.src || ''));
ok('у каждой перенесённой задачи тело функции task_<имя>() дословно равно cron.job.command (удаление аккаунтов — с условием «есть заявка», 157.9)', MIGRATED.every(j => sameBody(j) && byName[j.jobname]?.cmd === j.command && byName[j.jobname]?.fn === `gimmi_ops_v151.task_${j.jobname.replace(/-/g, '_')}()`),
  MIGRATED.filter(j => !sameBody(j)).map(j => j.jobname));
// Мини-разбор cron: минута и час вида «*», «*/n», «n».
const field = (f, v) => f === '*' || (f.startsWith('*/') ? v % Number(f.slice(2)) === 0 : f.split(',').map(Number).includes(v));
const fires = (sched, minuteOfDay) => { const [mi, h] = sched.split(' '); return field(mi, minuteOfDay % 60) && field(h, Math.floor(minuteOfDay / 60)); };
const cronMinutes = sched => Array.from({ length: 1440 }, (_, i) => i).filter(i => fires(sched, i));
const perDay = CRON.map(j => [j.jobname, cronMinutes(j.schedule).length]);
const before = perDay.reduce((a, [, c]) => a + c, 0), kept = perDay.filter(([nm]) => nm === 'gimmi-health-v149').reduce((a, [, c]) => a + c, 0);
console.log(`     расчёт по расписанию: запусков pg_cron в сутки сейчас ${before} (${perDay.map(([nm, c]) => nm + ':' + c).join(', ')})`);
console.log(`     после переключения: ${1440 + kept} запусков pg_cron в сутки (диспетчер 1440 + gimmi-health-v149 ${kept}); те же ${before - kept} выполнений задач идут внутри проходов диспетчера`);
ok('расчёт запусков: сейчас 9 841 в сутки, после — 1 728 (−82%)', before === 9841 && 1440 + kept === 1728, { before, after: 1440 + kept });

/* ---------- 2. Эквивалентность: тот же вызов, тот же период (сутки смоделированного времени) ---------- */
console.log('\n== 2. Эквивалентность через диспетчер (заглушки-счётчики, 1440 смоделированных минут)');
{
  const r = tx(`${STUBS}
    insert into hochu_deletion_private.jobs (token_hash, stage, finished_at) values ('ops-test', 'done', now() - interval '40 days');
    insert into hochu_deletion_private.jobs (token_hash, stage) values ('ops-test-pending', 'prepare');   -- 157.9: пинок уходит только при незавершённой заявке
    update gimmi_ops_v151.tasks set enabled = (source_cron is not null or name = 'gimmi-ops-cleanup-v151');
    do $d$ declare t0 timestamptz := date_trunc('day', now()) + interval '1 day'; k int; begin
      update gimmi_ops_v151.tasks set next_run_at = gimmi_ops_v151.next_slot(anchor_at, every, t0 - interval '1 microsecond'), last_status = null, fail_count = 0;
      for k in 0..1439 loop perform set_config('ops.sim', k::text, true); perform gimmi_ops_v151.tick_at(t0 + make_interval(mins => k)); end loop;
    end $d$;
    select 'calls=' || coalesce(json_object_agg(fn, mins), '{}') from (select fn, json_agg(sim::int order by sim::int) mins from public.ops_test_calls group by fn) x;
    select 'http=' || (select arg from public.ops_test_calls where fn = 'net.http_post' limit 1);
    select 'match=' || (select arg from public.ops_test_calls where fn = 'gimi_v148_private.match' limit 1);
    select 'receipt_left=' || count(*) from hochu_deletion_private.jobs where token_hash = 'ops-test';
    select 'health=' || count(*) from public.ops_test_calls where fn = 'gimmi_market.check_site';
    select 'errors=' || count(*) from gimmi_ops_v151.tasks where last_status = 'error';`);
  const calls = JSON.parse(r.calls || '{}');
  const target = { 'hochu-crowd-expire-v215': 'public.hochu_crowd_expire_batch_v215', 'hochu-auction-notifications-v246': 'hochu_auction_private.process_end_notices', 'hochu-request-expiry-v248': 'hochu_lifetime_private.expire_due',
    'hochu-social-business-v27': 'hochu_social_private.tick', 'hochu-account-deletion-v31': 'net.http_post', 'hochu-deletion-receipts-v31': 'hochu_deletion_private.jobs:delete', 'hochu-deal-schedule-v32': 'hochu_guidance_private.remind',
    'hochu-calls-clean-v38': 'hochu_calls_private.clean', 'gimi-stalled-deals-v59': 'gimi_journey_private.remind', 'gimi-launch-clean-v62': 'gimi_launch_private.clean', 'gimi-request-expiring-v143': 'gimi_v143_private.remind_expiring',
    'gimi-photo-sweep-v147': 'gimi_v147_private.sweep', 'gimi-shops-match-v148': 'gimi_v148_private.match', 'gimmi-watch-v149': 'gimmi_market.tick' };
  // ГИММИ 156 (AUD-029): HTTP-пинок удаления аккаунтов — раз в 5 минут вместо каждой минуты (миграция gimmi_security_db_v156).
  // ГИММИ 158 (AUDIT-127): очистка звонков — раз в 10 минут вместо каждой минуты.
  const SCHEDULE_156 = { 'hochu-account-deletion-v31': '*/5 * * * *', 'hochu-calls-clean-v38': '*/10 * * * *' };
  for (const j of MIGRATED) {
    const got = calls[target[j.jobname]] || [], want = cronMinutes(SCHEDULE_156[j.jobname] || j.schedule);
    ok(`${j.jobname} («${j.schedule}»): за сутки ${got.length} вызовов той же функции в те же минуты, что у pg_cron (${want.length})`, JSON.stringify(got) === JSON.stringify(want), { got: got.slice(0, 8), want: want.slice(0, 8) });
  }
  ok('удаление аккаунтов: тот же адрес и тело запроса net.http_post', r.http === 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31 {"op": "tick"}', r.http);
  ok('подбор магазинов вызывается с тем же аргументом (300)', r.match === '300', r.match);
  ok('чистка квитанций удаления (03:23) действительно удаляет квитанцию старше 30 дней', r.receipt_left === '0', r.receipt_left);
  ok('сторожевая проверка gimmi_market.check_site диспетчером не вызывается', r.health === '0');
  ok('за сутки ни одной ошибки', r.errors === '0', r.errors);
}

/* ---------- 3. Ошибка одной задачи не мешает другим; повтор с паузой; уведомления не чаще раза в час ---------- */
console.log('\n== 3. Ошибки, повтор, уведомления');
{
  const r = tx(`${STUBS}
    create or replace function hochu_calls_private.clean() returns void language plpgsql as $f$ begin if current_setting('ops.fail', true) = '1' then raise exception 'сбой для проверки'; end if; insert into public.ops_test_calls (fn) values ('calls'); end $f$;
    update gimmi_ops_v151.tasks set enabled = source_cron is not null, last_status = null, fail_count = 0;
    create temp table t0 as select date_trunc('hour', now()) + interval '1 hour 2 minutes' as p; -- ГИММИ 158: минута :02 — расписание «раз в 10 минут» даёт следующий слот ровно через 8 минут после исправления
    update gimmi_ops_v151.tasks set next_run_at = (select p from t0) where enabled;
    select set_config('ops.fail', '1', true);
    select 'n0=' || (select count(*) from public.notifications where recipient_id in (${q(OWNER)}, ${q(ADMIN)}));
    select 'tick1=' || gimmi_ops_v151.tick_at((select p from t0))::text;
    select 'others_ok=' || count(*) from gimmi_ops_v151.tasks where enabled and name <> 'hochu-calls-clean-v38' and last_status = 'ok';
    select 'enabled=' || count(*) from gimmi_ops_v151.tasks where enabled;
    select 'st1=' || last_status || '|' || fail_count || '|' || (next_run_at - (select p from t0))::text || '|' || (last_error like '%сбой для проверки%') from gimmi_ops_v151.tasks where name = 'hochu-calls-clean-v38';
    select 'crowd_next=' || (next_run_at - (select p from t0))::text from gimmi_ops_v151.tasks where name = 'hochu-crowd-expire-v215';
    select 'tick_early=' || (gimmi_ops_v151.tick_at((select p from t0) + interval '30 seconds') ->> 'tasks');
    select 'tick2=' || (gimmi_ops_v151.tick_at((select p from t0) + interval '1 minute') ->> 'errors');
    select 'st2=' || fail_count || '|' || (next_run_at - (select p from t0))::text from gimmi_ops_v151.tasks where name = 'hochu-calls-clean-v38';
    select 'tick3=' || (gimmi_ops_v151.tick_at((select p from t0) + interval '3 minutes') ->> 'errors');
    select 'st3=' || fail_count || '|' || (next_run_at - (select p from t0))::text from gimmi_ops_v151.tasks where name = 'hochu-calls-clean-v38';
    select 'n1=' || (select count(*) from public.notifications where recipient_id in (${q(OWNER)}, ${q(ADMIN)}) and title = 'Фоновая задача: ошибка');
    select 'n_user=' || (select count(*) from public.notifications where recipient_id = ${q(USER)} and title = 'Фоновая задача: ошибка');
    select set_config('ops.fail', '0', true);
    select 'tick4=' || (gimmi_ops_v151.tick_at((select p from t0) + interval '7 minutes') ->> 'errors');
    select 'st4=' || last_status || '|' || fail_count || '|' || (next_run_at - (select p from t0))::text from gimmi_ops_v151.tasks where name = 'hochu-calls-clean-v38';
    select 'log_err=' || count(*) from gimmi_ops_v151.log where name = 'hochu-calls-clean-v38' and status = 'error';`);
  ok('ошибка задачи «звонки» не помешала остальным 13 задачам того же прохода', r.others_ok === String(Number(r.enabled) - 1) && Number(r.enabled) === 14, r);
  ok('упавшая задача: статус error, fail_count 1, повтор через 1 мин, текст ошибки сохранён', r.st1 === 'error|1|00:01:00|true', r.st1);
  ok('здоровая задача встаёт на свой следующий слот (+1 мин)', r.crowd_next === '00:01:00', r.crowd_next);
  ok('до наступления next_run_at повтор не выполняется', r.tick_early === '0', r.tick_early);
  ok('экспоненциальная пауза: 2-я ошибка → +2 мин, 3-я → +4 мин', r.st2 === '2|00:03:00' && r.st3 === '3|00:07:00', [r.st2, r.st3]);
  ok('уведомление администраторам и владельцу — одно на задачу за час (3 ошибки → 1 уведомление каждому)', r.n1 === '2' && r.n0 === '0', [r.n0, r.n1]);
  ok('обычный пользователь уведомлений об ошибках не получает', r.n_user === '0');
  ok('после исправления: ok, fail_count 0, задача возвращается в свою фазу (+8 мин)', r.st4 === 'ok|0|00:08:00', r.st4);
  ok('каждая ошибка записана в журнал', r.log_err === '3', r.log_err);
}

/* ---------- 4. Пропущенные запуски догоняются один раз; бюджет прохода ---------- */
console.log('\n== 4. Восстановление пропущенного и бюджет');
{
  const r = tx(`${STUBS}
    update gimmi_ops_v151.tasks set enabled = source_cron is not null, last_status = null, fail_count = 0;
    create temp table t0 as select date_trunc('hour', now()) + interval '5 hours' as p;
    update gimmi_ops_v151.tasks set next_run_at = gimmi_ops_v151.next_slot(anchor_at, every, (select p from t0) - interval '25 hours') where enabled;
    select 'tick=' || (gimmi_ops_v151.tick_at((select p from t0) + interval '10 seconds') ->> 'tasks');
    select 'max_calls=' || max(c) from (select fn, count(*) c from public.ops_test_calls group by fn) x;
    select 'aligned=' || bool_and(next_run_at > (select p from t0) and gimmi_ops_v151.next_slot(anchor_at, every, next_run_at - interval '1 microsecond') = next_run_at) from gimmi_ops_v151.tasks where enabled;
    select 'tick_again=' || (gimmi_ops_v151.tick_at((select p from t0) + interval '20 seconds') ->> 'tasks');
    -- бюджет: 5 «медленных» задач по 0,2 с при бюджете 0,3 с
    update gimmi_ops_v151.tasks set enabled = false;
    update gimmi_ops_v151.state set budget_ms = 300;
    create function public.ops_test_slow() returns void language sql as $f$ select pg_sleep(0.2) $f$;
    insert into gimmi_ops_v151.tasks (name, fn, every) select 'ops-test-slow-' || i, 'public.ops_test_slow()', interval '1 minute' from generate_series(1, 5) i;
    select 'b1=' || gimmi_ops_v151.tick_at(now() + interval '1 second')::text;
    select 'b2=' || gimmi_ops_v151.tick_at(now() + interval '2 seconds')::text;
    select 'b_log=' || count(*) from gimmi_ops_v151.log where kind = 'tick' and status = 'budget';`);
  ok('диспетчер не работал 25 часов: каждая задача выполнена ровно один раз (без лавины)', r.tick === '14' && r.max_calls === '1', r);
  ok('после догоняющего запуска каждая задача стоит в своём слоте расписания', r.aligned === 'true', r.aligned);
  ok('повторный проход в ту же минуту ничего не запускает', r.tick_again === '0', r.tick_again);
  const b1 = JSON.parse(r.b1), b2 = JSON.parse(r.b2);
  ok('бюджет прохода: после исчерпания новые задачи не берутся (отмечено в журнале)', b1.budget_hit === true && b1.tasks >= 1 && b1.tasks < 5 && r.b_log === '2', [b1, r.b_log]);
  ok('оставшиеся задачи выполняются следующим проходом', b1.tasks + b2.tasks >= 4, [b1, b2]);
}

/* ---------- 5. Разовые задания: дедупликация, повтор, dead, обработчики ---------- */
console.log('\n== 5. Разовые задания');
{
  const r = tx(`
    create table public.ops_test_calls (fn text, arg text);
    create function public.ops_test_ok(p jsonb) returns text language sql as $f$ insert into public.ops_test_calls values ('ok', p::text) returning 'принято' $f$;
    create function public.ops_test_fail(p jsonb) returns void language plpgsql as $f$ begin raise exception 'обработчик упал'; end $f$;
    update gimmi_ops_v151.tasks set enabled = false;
    insert into gimmi_ops_v151.handlers (kind, fn) values ('ops-test-ok', 'public.ops_test_ok(jsonb)');
    insert into gimmi_ops_v151.handlers (kind, fn, max_attempts) values ('ops-test-fail', 'public.ops_test_fail(jsonb)', 3);
    create temp table ids as select gimmi_ops_v151.enqueue('ops-test-ok', '{"a":1}', now(), 'k1') a, gimmi_ops_v151.enqueue('ops-test-ok', '{"a":2}', now(), 'k1') b, gimmi_ops_v151.enqueue('ops-test-ok', '{"a":3}') c;
    select 'dedupe=' || (a = b) || '|' || (a <> c) || '|' || (select count(*) from gimmi_ops_v151.jobs where dedupe_key = 'k1') from ids;
    select 'run1=' || gimmi_ops_v151.tick_at(now())::text;
    select 'payloads=' || string_agg(arg, ',' order by arg) from public.ops_test_calls;
    select 'done=' || string_agg(status, ',' order by id) from gimmi_ops_v151.jobs where kind = 'ops-test-ok';
    select 'result=' || (select result from gimmi_ops_v151.log where kind = 'job' and name = 'ops-test-ok' limit 1);
    select 'again=' || (gimmi_ops_v151.enqueue('ops-test-ok', '{"a":4}', now(), 'k1') <> (select a from ids));
    create temp table f as select gimmi_ops_v151.enqueue('ops-test-fail', '{}') id;
    select 'f1t=' || (gimmi_ops_v151.tick_at(now()) ->> 'errors');
    select 'f1=' || status || ':' || attempts || ':' || (run_at > now() + interval '59 seconds') from gimmi_ops_v151.jobs where id = (select id from f);
    select 'f_wait=' || (gimmi_ops_v151.tick_at(now() + interval '30 seconds') ->> 'jobs');
    select 'f2t=' || (gimmi_ops_v151.tick_at(now() + interval '61 seconds') ->> 'errors');
    select 'f2=' || status || ':' || attempts from gimmi_ops_v151.jobs where id = (select id from f);
    select 'f3t=' || (gimmi_ops_v151.tick_at(now() + interval '10 minutes') ->> 'errors');
    select 'f3=' || status || ':' || attempts || ':' || (finished_at is not null) from gimmi_ops_v151.jobs where id = (select id from f);
    select 'f_after=' || (gimmi_ops_v151.tick_at(now() + interval '2 hours') ->> 'jobs');
    select 'dead_notice=' || (select count(*) from public.notifications where recipient_id = ${q(OWNER)} and title = 'Фоновое задание не выполнено');
    select 'nh0=' || (gimmi_ops_v151.enqueue('ops-test-none', '{}') is not null);
    select 'nh1=' || (gimmi_ops_v151.tick_at(now() + interval '3 hours') ->> 'errors');
    select 'nohandler=' || status || ':' || (last_error like 'Нет обработчика%') from gimmi_ops_v151.jobs where kind = 'ops-test-none';
    create temp table lt as select gimmi_ops_v151.enqueue('ops-test-ok', '{"a":9}', now() + interval '5 hours') id;
    select 'l0=' || (select id is not null from lt);
    select gimmi_ops_v151.tick_at(now() + interval '4 hours') is not null;
    select 'l1=' || status from gimmi_ops_v151.jobs where id = (select id from lt);
    select gimmi_ops_v151.tick_at(now() + interval '5 hours 1 second') is not null;
    select 'l2=' || status from gimmi_ops_v151.jobs where id = (select id from lt);
    -- зависшее задание: захвачено (running), проход прервался → вернуть в очередь
    create temp table s as select gimmi_ops_v151.enqueue('ops-test-ok', '{"a":7}', now() - interval '1 day') id;
    update gimmi_ops_v151.jobs set status = 'running', locked_at = now() - interval '2 minutes', attempts = 1 where id = (select id from s);
    select 'st0=' || gimmi_ops_v151.recover(now());
    select 'stuck=' || status || ':' || attempts || ':' || (last_error like 'Прервано%') from gimmi_ops_v151.jobs where id = (select id from s);
    update gimmi_ops_v151.jobs set status = 'running', locked_at = now() - interval '2 minutes', attempts = max_attempts where id = (select id from s);
    select 'st1=' || gimmi_ops_v151.recover(now());
    select 'stuck_dead=' || status from gimmi_ops_v151.jobs where id = (select id from s);
    -- «Повторить» владельцем: dead → pending; конфликт с ожидающим таким же заданием
    select 'k2a=' || gimmi_ops_v151.enqueue('ops-test-fail', '{}', now(), 'k2');
    update gimmi_ops_v151.jobs set status = 'dead', finished_at = now() where dedupe_key = 'k2';
    select 'k2b=' || gimmi_ops_v151.enqueue('ops-test-fail', '{}', now() + interval '1 day', 'k2');`);
  ok('дедупликация: тот же ключ среди незавершённых → то же задание, без ключа → новое', r.dedupe === 'true|true|1', r.dedupe);
  ok('задания выполнены, обработчик получил свой payload', r.payloads === '{"a": 1},{"a": 3}' && r.done === 'done,done', [r.payloads, r.done]);
  ok('результат обработчика записан в журнал', r.result === 'принято', r.result);
  ok('после выполнения тот же ключ даёт новое задание', r.again === 'true');
  ok('упавшее задание: failed, попытка 1, повтор не раньше чем через минуту', r.f1t === '1' && r.f1 === 'failed:1:true' && r.f_wait === '0', [r.f1t, r.f1, r.f_wait]);
  ok('повторы до max_attempts, затем dead с отметкой времени и больше не запускается', r.f2 === 'failed:2' && r.f3 === 'dead:3:true' && r.f_after === '0', [r.f2, r.f3, r.f_after]);
  ok('о невыполненном задании владельцу/админам — уведомление', r.dead_notice === '1', r.dead_notice);
  ok('вид без обработчика: ошибка «Нет обработчика», повтор по общим правилам', r.nh0 === 'true' && r.nh1 === '1' && r.nohandler === 'failed:true', [r.nh1, r.nohandler]);
  ok('отложенное задание не выполняется раньше run_at', r.l0 === 'true' && r.l1 === 'pending' && r.l2 === 'done', [r.l1, r.l2]);
  ok('зависшее задание (running дольше тайм-аута) возвращается в очередь', r.st0 === '1' && r.stuck === 'failed:1:true', [r.st0, r.stuck]);
  ok('зависшее после последней попытки → dead', r.st1 === '1' && r.stuck_dead === 'dead', [r.st1, r.stuck_dead]);
  ok('после dead тот же ключ снова можно поставить', r.k2a && r.k2b && r.k2a !== r.k2b, [r.k2a, r.k2b]);
}

/* ---------- 6. Настоящий обрыв прохода (процедура dispatch с COMMIT) и защита от параллельного запуска ---------- */
console.log('\n== 6. Зависание при обрыве сеанса, параллельный запуск');
{
  psql(`create or replace function public.ops_test_sleep() returns void language sql as $f$ select pg_sleep(30) $f$;
    delete from gimmi_ops_v151.alerts where key like 'task:ops-test%';
    create temp table keep as select name from gimmi_ops_v151.tasks where enabled;
    insert into gimmi_ops_v151.tasks (name, fn, every, priority, timeout, next_run_at) values ('ops-test-sleep', 'public.ops_test_sleep()', interval '1 minute', -1000, interval '1 second', now() - interval '1 second');`);
  const child = spawn('psql', ['-X', '-q', '-c', "set application_name = 'ops-test-dispatch'; ", '-c', 'call gimmi_ops_v151.dispatch()'], { env, stdio: 'ignore' });
  await new Promise(res => setTimeout(res, 2500));
  const mid = psql(`select last_status from gimmi_ops_v151.tasks where name = 'ops-test-sleep';`);
  const busyTick = psql(`select gimmi_ops_v151.tick()->>'busy';`);
  psql(`select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'ops-test-dispatch';`);
  await new Promise(res => child.on('exit', res));
  await new Promise(res => setTimeout(res, 300));
  const after = psql(`select gimmi_ops_v151.recover(now());
    select last_status || '|' || fail_count || '|' || (last_error like 'Прервана%') || '|' || (next_run_at > now()) from gimmi_ops_v151.tasks where name = 'ops-test-sleep';
    select count(*) from public.notifications where recipient_id = ${q(OWNER)} and body like '%ops-test-sleep%';
    select pg_try_advisory_lock(151, 7001); select pg_advisory_unlock(151, 7001);`).split('\n');
  psql(`delete from gimmi_ops_v151.tasks where name = 'ops-test-sleep'; drop function public.ops_test_sleep(); delete from gimmi_ops_v151.alerts where key like 'task:ops-test%';`);
  ok('dispatch фиксирует захват задачи до её выполнения (видно из другого сеанса: running)', mid === 'running', mid);
  ok('пока идёт проход, второй запуск сразу выходит (advisory lock)', busyTick === 'true', busyTick);
  ok('после обрыва сеанса задача помечена как прерванная: error, fail_count 1, повтор позже', after[1] === 'error|1|true|true', after);
  ok('о прерванной задаче уведомлены администраторы', after[2] === '1', after[2]);
  ok('блокировка диспетчера освобождена вместе с сеансом', after[3] === 't', after[3]);
}

/* ---------- 7. Права: схема закрыта, RPC — только админам, менять — только владельцу ---------- */
console.log('\n== 7. Права');
{
  const probe = (id, expr) => psql(`begin; ${as(id)} do $t$ begin perform ${expr}; perform set_config('ops.r', 'ok', true); exception when others then perform set_config('ops.r', 'err:' || sqlstate, true); end $t$; select current_setting('ops.r', true); rollback;`).split('\n').pop();
  ok('гость: таблицы диспетчера недоступны', probe(null, '(select count(*) from gimmi_ops_v151.tasks)') === 'err:42501');
  ok('пользователь: таблицы и очередь недоступны', probe(USER, '(select count(*) from gimmi_ops_v151.jobs)') === 'err:42501');
  ok('пользователь: enqueue/tick вызвать нельзя', probe(USER, "gimmi_ops_v151.enqueue('x', '{}')") === 'err:42501' && probe(USER, 'gimmi_ops_v151.tick()') === 'err:42501');
  ok('гость: RPC админки недоступен', rpcAs(null, 'list') === 'err:42501');
  ok('обычный пользователь: RPC админки отклоняется', rpcAs(USER, 'list') === 'err:42501');
  const la = rpcAs(ADMIN, 'list'), lo = rpcAs(OWNER, 'list');
  ok('администратор видит задачи и очередь, менять не может (can_manage=false)', la.can_manage === false && la.tasks.length >= 16 && la.jobs_count && Array.isArray(la.jobs), la.can_manage);
  ok('владелец: can_manage=true', lo.can_manage === true);
  ok('в ответе нет payload заданий', !JSON.stringify(la.jobs).includes('payload'));
  ok('администратор: выключить задачу нельзя', rpcAs(ADMIN, 'toggle', { name: 'hochu-calls-clean-v38', enabled: false }) === 'err:42501');
  ok('администратор: «Повторить» нельзя', rpcAs(ADMIN, 'run', { name: 'hochu-calls-clean-v38' }) === 'err:42501');
  const off = rpcAs(OWNER, 'toggle', { name: 'gimmi-ops-cleanup-v151', enabled: false });
  const st1 = psql(`select enabled from gimmi_ops_v151.tasks where name = 'gimmi-ops-cleanup-v151';`);
  const on = rpcAs(OWNER, 'toggle', { name: 'gimmi-ops-cleanup-v151', enabled: true });
  const st2 = psql(`select enabled || '|' || (next_run_at > now()) from gimmi_ops_v151.tasks where name = 'gimmi-ops-cleanup-v151';`);
  ok('владелец выключает и включает задачу; включённая встаёт в ближайший слот', off.ok && st1 === 'f' && on.ok && st2 === 'true|true', [off, st1, on, st2]);
  const run = rpcAs(OWNER, 'run', { name: 'gimmi-ops-cleanup-v151' });
  ok('владелец: «Повторить» ставит задачу на ближайший проход', run.ok && psql(`select next_run_at <= now() from gimmi_ops_v151.tasks where name = 'gimmi-ops-cleanup-v151';`) === 't');
  ok('включить перенесённую, но не переключённую задачу нельзя (двойной запуск)', rpcAs(OWNER, 'toggle', { name: 'hochu-calls-clean-v38', enabled: true }, "delete from gimmi_ops_v151.switches where task = 'hochu-calls-clean-v38'; update gimmi_ops_v151.tasks set enabled = false where name = 'hochu-calls-clean-v38';") === 'err:55000');
  ok('действия админки записаны в журнал с автором', psql(`select count(*) >= 3 from gimmi_ops_v151.log where kind = 'admin' and actor = ${q(OWNER)};`) === 't');
  const jid = psql(`insert into gimmi_ops_v151.jobs (kind, status, attempts, finished_at, last_error) values ('ops-test-dead', 'dead', 5, now(), 'проверка') returning id;`).split('\n').pop();
  ok('администратор: «Повторить» задание нельзя', rpcAs(ADMIN, 'retry_job', { id: Number(jid) }) === 'err:42501');
  const rj = rpcAs(OWNER, 'retry_job', { id: Number(jid) });
  ok('владелец: «Повторить» возвращает невыполненное задание в очередь', rj.ok && psql(`select status || ':' || attempts from gimmi_ops_v151.jobs where id = ${jid};`) === 'pending:0');
  psql(`delete from gimmi_ops_v151.jobs where kind = 'ops-test-dead'; delete from gimmi_ops_v151.log where kind = 'admin' and actor = ${q(OWNER)}; update gimmi_ops_v151.tasks set next_run_at = gimmi_ops_v151.next_slot(anchor_at, every, now()) where name = 'gimmi-ops-cleanup-v151';`);
}

/* ---------- 8. Миграция переключения и её откат (с заглушкой pg_cron) ---------- */
console.log('\n== 8. Переключение pg_cron → диспетчер');
{
  const cronRows = CRON.map(j => `(${j.jobid}, ${q(j.schedule)}, ${q(j.command)}, ${q(j.jobname)}, true)`).join(',\n');
  const r = tx(`
    create function cron.alter_job(job_id bigint, schedule text default null, command text default null, database text default null, username text default null, active boolean default null)
      returns void language sql as $f$ update cron.job set active = coalesce(alter_job.active, cron.job.active) where jobid = job_id $f$;
    insert into cron.job (jobid, schedule, command, jobname, active) values ${cronRows}, (900, '* * * * *', 'call gimmi_ops_v151.dispatch()', 'gimmi-dispatch-v151', true);
    ${MIG('rollback/20270107129000_gimmi_ops_switch_v151_rollback.sql')}
    select 'r0=' || count(*) filter (where enabled) || '|' || (select count(*) from gimmi_ops_v151.switches) from gimmi_ops_v151.tasks where source_cron is not null;
    update cron.job set command = command || ' ' where jobname = 'gimi-shops-match-v148';
    ${MIG('migrations/20270107129000_gimmi_ops_switch_v151.sql')}
    select 'cron_active=' || string_agg(jobname, ',' order by jobname) from cron.job where active;
    select 'enabled=' || count(*) filter (where enabled) || '|' || (select count(*) from gimmi_ops_v151.switches) from gimmi_ops_v151.tasks where source_cron is not null;
    select 'unchanged_shops=' || enabled from gimmi_ops_v151.tasks where name = 'gimi-shops-match-v148';
    select 'future=' || bool_and(next_run_at > now()) from gimmi_ops_v151.tasks where enabled and source_cron is not null;
    ${MIG('migrations/20270107129000_gimmi_ops_switch_v151.sql')}
    select 'again=' || (select count(*) from gimmi_ops_v151.switches) || '|' || (select count(*) from cron.job where active);
    ${MIG('rollback/20270107129000_gimmi_ops_switch_v151_rollback.sql')}
    select 'rb=' || (select count(*) from cron.job where active) || '|' || (select count(*) filter (where enabled) from gimmi_ops_v151.tasks where source_cron is not null) || '|' || (select count(*) from gimmi_ops_v151.switches);
    update cron.job set active = false where jobname = 'gimmi-dispatch-v151';
    do $x$ begin
      begin ${MIG('migrations/20270107129000_gimmi_ops_switch_v151.sql').replace(/^--.*$/gm, '').replace(/\$switch\$/g, '$sw$')}
        perform set_config('ops.nodisp', 'switched', true);
      exception when others then perform set_config('ops.nodisp', 'refused', true); end;
    end $x$;
    select 'nodisp=' || current_setting('ops.nodisp', true) || '|' || (select count(*) from gimmi_ops_v151.switches);`);
  ok('откат переключения на стенде: все 14 задач выключены в диспетчере', r.r0 === '0|0', r.r0);
  ok('переключение выключает в pg_cron ровно перенесённые задачи (alter_job active=false); остаются сторож, диспетчер и изменённая задача', r.cron_active === 'gimi-shops-match-v148,gimmi-dispatch-v151,gimmi-health-v149', r.cron_active);
  ok('в диспетчере включены 13 задач, записано 13 переключений; задача с изменённой командой не переключена', r.enabled === '13|13' && r.unchanged_shops === 'false', [r.enabled, r.unchanged_shops]);
  ok('первый запуск после переключения — в ближайший слот, без немедленного догоняющего запуска', r.future === 'true');
  ok('повторное применение переключения ничего не меняет', r.again === '13|3', r.again);
  ok('откат возвращает задачи pg_cron (active=true) и выключает их двойники в диспетчере', r.rb === '16|0|0', r.rb);
  ok('без работающей задачи gimmi-dispatch-v151 переключение отказывается выполняться', r.nodisp === 'refused|0', r.nodisp);
}

/* ---------- 9. Миграция 122000: индексы и неизменность политик ---------- */
console.log('\n== 9. Оптимизация базы (122000)');
{
  const IDX = ['gimmi_crowd_deals_due_v151', 'gimmi_calls_created_v151', 'gimmi_watches_created_v151', 'gimmi_deletion_jobs_open_v151', 'gimmi_deletion_jobs_done_v151', 'gimmi_recurring_due_v151'];
  ok('все 6 индексов на месте', psql(`select count(*) from pg_indexes where indexname in (${IDX.map(q).join(',')});`) === '6');
  const fp = `(select md5(string_agg(schemaname||tablename||policyname||permissive||roles::text||cmd||coalesce(qual,'')||coalesce(with_check,''), ';' order by schemaname, tablename, policyname)) from pg_policies)`;
  /* Видимость строк ключевых таблиц для автора, чужого и гостя. */
  const TABLES = ['requests', 'offers', 'notifications', 'messages', 'deals', 'profiles'];
  const vis = tag => ['A', 'B', 'G'].map(w => TABLES.map(t => `${w === 'G' ? as(null) : as(w === 'A' ? OWNER : OTHER)} do $v$ begin perform set_config('ops.v', (select count(*) || ':' || coalesce(md5(string_agg(id::text, ',' order by id)), '-') from public.${t}), true);
      exception when insufficient_privilege then perform set_config('ops.v', 'нет доступа', true); end $v$; select '${tag}.${w}.${t}=' || current_setting('ops.v'); reset role;`).join('\n')).join('\n');
  const r = tx(`
    select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: USER, role: 'authenticated' }))}, true);
    truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15;
    ${as(USER)}
    insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(USER)}, 'Наушники для проверки политик', 'Нужны новые, с гарантией и чеком, цвет чёрный.', 'Электроника', 'Екатеринбург', 9000) returning 'req=' || id;
    reset role;
    create temp table rq as select id from public.requests where buyer_id = ${q(USER)} order by created_at desc limit 1;
    grant select on rq to authenticated;
    select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: OWNER, role: 'authenticated' }))}, true);
    insert into public.offers (request_id, seller_id, price, description) select id, ${q(OWNER)}, 8500, 'Новые, гарантия год, привезу сам' from rq;
    select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: USER, role: 'authenticated' }))}, true);
    insert into public.messages (offer_id, sender_id, body) select o.id, ${q(USER)}, 'Здравствуйте! Есть в чёрном цвете?' from public.offers o join rq on rq.id = o.request_id;
    insert into public.notifications (recipient_id, title, body) values (${q(USER)}, 'Проверка', 'Для проверки политик'), (${q(OWNER)}, 'Проверка', 'Для проверки политик');
    select 'pol0=' || ${fp};
    ${vis('a')}
    ${MIG('rollback/20270107122000_gimmi_db_v151_rollback.sql')}
    select 'idx_after_rb=' || count(*) from pg_indexes where indexname in (${IDX.map(q).join(',')});
    ${vis('b')}
    ${MIG('migrations/20270107122000_gimmi_db_v151.sql')}
    ${MIG('migrations/20270107122000_gimmi_db_v151.sql')}
    select 'idx_again=' || count(*) from pg_indexes where indexname in (${IDX.map(q).join(',')});
    select 'pol1=' || ${fp};
    ${vis('c')}
  `);
  ok('откат 122000 удаляет только свои индексы, повторное применение идемпотентно', r.idx_after_rb === '0' && r.idx_again === '6', [r.idx_after_rb, r.idx_again]);
  ok('политики RLS после миграции те же (отпечаток pg_policies совпадает)', r.pol0 && r.pol0 === r.pol1);
  let same = true, seen = [];
  for (const w of ['A', 'B', 'G']) for (const t of TABLES) { const a = r[`a.${w}.${t}`], b = r[`b.${w}.${t}`], c = r[`c.${w}.${t}`]; if (!(a && a === b && b === c)) same = false; seen.push(`${w}.${t}=${(a || '').split(':')[0]}`); }
  console.log('     видно строк (A — продавец/владелец площадки, B — посторонний, G — гость): ' + seen.join(' '));
  ok(`видимость строк для владельца данных / чужого / гостя одинакова до, без и после 122000 (${TABLES.join(', ')})`, same, seen.join(' '));
  ok('чужой пользователь не видит чужие уведомления, гость — никаких', r['a.B.notifications']?.startsWith('0:') && r['a.G.notifications'] === 'нет доступа' && !r['a.A.notifications']?.startsWith('0:'), [r['a.A.notifications'], r['a.B.notifications'], r['a.G.notifications']]);
  const plan = psql(`set enable_seqscan = off; explain select id from public.hochu_crowd_deals_v210 where status = 'confirming' and confirmation_deadline <= now() order by confirmation_deadline, id limit 100;`);
  ok('ежеминутный запрос совместных покупок может идти по новому индексу', plan.includes('gimmi_crowd_deals_due_v151'), plan.split('\n')[0]);
  const plan2 = psql(`set enable_seqscan = off; explain select * from hochu_deletion_private.jobs where stage <> 'done' and lease_until < clock_timestamp() order by created_at limit 1;`);
  ok('захват задания удаления аккаунта может идти по новому индексу', plan2.includes('gimmi_deletion_jobs_open_v151'), plan2.split('\n')[0]);
}

/* 128500: задача диспетчера ставится и тогда, когда у cron.schedule несколько вариантов (как в настоящем pg_cron).
   На стенде pg_cron — заглушка с двумя перегрузками; внутри транзакции она записывает задачи в cron.job, затем откат. */
{
  const out = psql(`begin;
    delete from cron.job where jobname = 'gimmi-dispatch-v151';
    create or replace function cron.schedule(p_name text, p_sched text, p_cmd text) returns bigint language sql as $f$
      delete from cron.job where jobname = p_name;
      insert into cron.job (jobid, jobname, schedule, command, active) values ((select coalesce(max(jobid), 0) + 1 from cron.job), p_name, p_sched, p_cmd, true) returning jobid $f$;
    create or replace function cron.unschedule(p_name text) returns boolean language sql as $f$ delete from cron.job where jobname = p_name returning true $f$;
    select 'overloads=' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'cron' and p.proname = 'schedule');
    ${MIG('migrations/20270107128500_gimmi_ops_cron_v151.sql')}
    select 'after=' || (select string_agg(jobname || ' ' || schedule || ' ' || command, ';') from cron.job);
    ${MIG('migrations/20270107128500_gimmi_ops_cron_v151.sql')}
    select 'again=' || (select count(*) from cron.job);
    ${MIG('rollback/20270107128500_gimmi_ops_cron_v151_rollback.sql')}
    select 'rb=' || (select count(*) from cron.job);
    rollback;`);
  ok('128500 ставит задачу gimmi-dispatch-v151 раз в минуту при перегруженном cron.schedule', /overloads=2/.test(out) && out.includes('after=gimmi-dispatch-v151 * * * * * call gimmi_ops_v151.dispatch()'), out);
  ok('128500: повторное применение безопасно, откат снимает задачу', /again=1(\D|$)/m.test(out) && /rb=0(\D|$)/m.test(out), out);
  const bad = readdirSync(path.join(ROOT, 'supabase/migrations')).filter(f => /_v151\.sql$/.test(f) && f !== '20270107121000_gimmi_ops_v151.sql')
    .concat(readdirSync(path.join(ROOT, 'supabase/rollback')).filter(f => /_v151_rollback\.sql$/.test(f)).map(f => '../rollback/' + f))
    .filter(f => /to_regproc\(\s*'cron\./.test(MIG('migrations/' + f).replace(/--.*$/gm, '')));
  ok('нигде, кроме уже применённой 121000, нет проверки to_regproc(\'cron.…\') (у функций pg_cron есть перегрузки)', !bad.length, bad);
}

psql(`delete from public.hochu_owners where user_id in (${[OWNER].map(q)}); delete from public.hochu_admins where user_id in (${[OWNER, ADMIN].map(q).join(',')});`);
console.log(`\nпройдено: ${passed}${process.exitCode ? ', есть ошибки' : ', ошибок нет'}`);
