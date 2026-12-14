-- ГИММИ 151 (CL-053): единый диспетчер фоновых задач gimmi_ops_v151.
-- Одна задача pg_cron «gimmi-dispatch-v151» раз в минуту вызывает процедуру gimmi_ops_v151.dispatch(), которая:
--   * берёт периодические задачи (tasks) с наступившим next_run_at по приоритету (меньше число — раньше);
--   * выполняет каждую в своём подблоке: ошибка одной задачи записывается и не мешает остальным;
--   * после ошибки — повтор с экспоненциальной паузой (1, 2, 4 … 60 мин), fail_count, уведомление администраторам
--     (public.notifications для public.hochu_admins, не чаще 1 раза в час на задачу/вид задания);
--   * затем разовые задания (jobs) с обработчиками из handlers, с попытками, дедупликацией и статусом dead;
--   * фиксирует захват и результат каждой задачи отдельной транзакцией (COMMIT внутри процедуры), поэтому задача,
--     прерванная вместе с процессом (тайм-аут сервера, перезапуск), видна как running и при следующем проходе
--     возвращается в очередь / помечается dead — «зависшие» не теряются и не повторяются бесконечно;
--   * восстанавливает пропущенное: если диспетчер не работал, каждая задача догоняется ОДИН раз и встаёт в свою фазу
--     расписания (anchor_at + k*every), без лавины повторов;
--   * ограничивает проход бюджетом 50 с — новые задачи после этого не берутся, следующий проход их подхватит.
-- gimmi_ops_v151.tick() — тот же проход целиком в текущей транзакции (ручной запуск, тесты, SELECT).
--
-- Перенос старых задач pg_cron. 14 из 15 задач зарегистрированы здесь как task_<имя>() с телом ровно из cron.job.command
-- и тем же периодом и фазой, но ВЫКЛЮЧЕНЫ (теневой режим): старые задачи pg_cron продолжают работать.
-- Переключение — отдельной миграцией 20270107129000_gimmi_ops_switch_v151.sql (cron.alter_job active=false, обратимо).
-- Не переносится: gimmi-health-v149 (gimmi_market.check_site) — сторожевая проверка сайта и базы должна работать
-- независимо от диспетчера, иначе остановка диспетчера остановит и её уведомление об этом.
--
-- Интерфейс для других потоков (фиксирован):
--   insert into gimmi_ops_v151.tasks(name, fn, every, priority) values (...) on conflict (name) do update ...;
--   select gimmi_ops_v151.enqueue(kind, payload, run_at, dedupe_key);   -- вызывать из функций владельца (security definer)
--   insert into gimmi_ops_v151.handlers(kind, fn) values ('вид', 'схема.функция(jsonb)');
-- Схема закрыта от anon/authenticated. Клиенту — только public.gimmi_ops_admin_v151 (админ смотрит, владелец меняет).

create schema if not exists gimmi_ops_v151;
revoke all on schema gimmi_ops_v151 from public, anon, authenticated;
comment on schema gimmi_ops_v151 is 'ГИММИ 151: единый диспетчер фоновых задач (CL-053)';

-- ---------- Таблицы ----------
create table if not exists gimmi_ops_v151.tasks (
  name text primary key check (char_length(name) between 1 and 80),
  fn text not null,                                   -- 'схема.функция()' без аргументов
  every interval not null check (every >= interval '1 second'),
  priority int not null default 50,                   -- меньше число — раньше в проходе
  enabled boolean not null default true,
  timeout interval not null default interval '55 seconds' check (timeout > interval '0'),
  last_started_at timestamptz,
  last_finished_at timestamptz,
  last_status text,                                   -- running | ok | slow | error
  last_error text,
  last_duration_ms int,
  next_run_at timestamptz not null default now(),
  fail_count int not null default 0,
  anchor_at timestamptz not null default now(),       -- фаза расписания: запуски в anchor_at + k*every
  runs bigint not null default 0,
  failures bigint not null default 0,
  description text,
  source_cron text,                                   -- имя прежней задачи pg_cron (для переноса)
  source_command text,                                -- её команда на момент переноса (проверяется при переключении)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table gimmi_ops_v151.tasks is 'Периодические задачи диспетчера. fn — ''схема.функция()''; priority: меньше — раньше.';

create table if not exists gimmi_ops_v151.handlers (
  kind text primary key check (char_length(kind) between 1 and 80),
  fn text not null,                                   -- 'схема.функция(jsonb)' — принимает payload
  timeout interval not null default interval '55 seconds' check (timeout > interval '0'),
  priority int not null default 50,
  max_attempts int not null default 5 check (max_attempts between 1 and 100),
  created_at timestamptz not null default now()
);

create table if not exists gimmi_ops_v151.jobs (
  id bigserial primary key,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  run_at timestamptz not null default now(),
  priority int not null default 50,
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed', 'dead')),
  attempts int not null default 0,
  max_attempts int not null default 5 check (max_attempts between 1 and 100),
  dedupe_key text,
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
comment on table gimmi_ops_v151.jobs is 'Разовые отложенные задания. failed — попытка не удалась, ждёт повтора; dead — попытки исчерпаны.';
create unique index if not exists jobs_dedupe_open_v151 on gimmi_ops_v151.jobs (dedupe_key)
  where dedupe_key is not null and status in ('pending', 'running', 'failed');
create index if not exists jobs_due_v151 on gimmi_ops_v151.jobs (priority, run_at, id) where status in ('pending', 'failed');
create index if not exists jobs_running_v151 on gimmi_ops_v151.jobs (locked_at) where status = 'running';
create index if not exists jobs_finished_v151 on gimmi_ops_v151.jobs (finished_at) where status in ('done', 'dead');
create index if not exists jobs_kind_v151 on gimmi_ops_v151.jobs (kind, status);

create table if not exists gimmi_ops_v151.log (
  id bigserial primary key,
  at timestamptz not null default clock_timestamp(),
  kind text not null check (kind in ('task', 'job', 'tick', 'admin')),
  name text,
  job_id bigint,
  status text,
  duration_ms int,
  result text,
  error text,
  actor uuid
);
comment on table gimmi_ops_v151.log is 'Журнал запусков. Хранение: успешные — 3 дня, ошибки и действия админов — 30 дней (задача gimmi-ops-cleanup-v151).';
create index if not exists log_at_v151 on gimmi_ops_v151.log (at);
create index if not exists log_name_v151 on gimmi_ops_v151.log (name, at desc);

-- Ограничение частоты уведомлений: не чаще 1 раза в час на ключ (задача или вид задания).
create table if not exists gimmi_ops_v151.alerts (key text primary key, last_at timestamptz not null);

-- Состояние диспетчера (пульс последнего прохода).
create table if not exists gimmi_ops_v151.state (
  id boolean primary key default true check (id),
  last_tick_at timestamptz,
  last_tick_ms int,
  last_summary jsonb,
  ticks bigint not null default 0,
  budget_ms int not null default 50000 check (budget_ms between 100 and 58000),  -- бюджет одного прохода
  max_jobs int not null default 500 check (max_jobs between 1 and 10000)         -- заданий за проход, не больше
);
insert into gimmi_ops_v151.state (id) values (true) on conflict do nothing;

-- Переключения задач pg_cron → диспетчер (заполняет миграция 129000, по ней работает откат).
create table if not exists gimmi_ops_v151.switches (
  task text primary key references gimmi_ops_v151.tasks (name) on delete cascade,
  jobid bigint,
  switched_at timestamptz not null default now()
);

alter table gimmi_ops_v151.tasks enable row level security;
alter table gimmi_ops_v151.handlers enable row level security;
alter table gimmi_ops_v151.jobs enable row level security;
alter table gimmi_ops_v151.log enable row level security;
alter table gimmi_ops_v151.alerts enable row level security;
alter table gimmi_ops_v151.state enable row level security;
alter table gimmi_ops_v151.switches enable row level security;
revoke all on all tables in schema gimmi_ops_v151 from public, anon, authenticated;
revoke all on all sequences in schema gimmi_ops_v151 from public, anon, authenticated;

-- ---------- Вспомогательные функции ----------
-- Следующий слот расписания строго после p_after: anchor + k*every (в секундах, без зависимости от часового пояса).
create or replace function gimmi_ops_v151.next_slot(p_anchor timestamptz, p_every interval, p_after timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select case when p_after < p_anchor then p_anchor
    else pg_catalog.to_timestamp(extract(epoch from p_anchor) + extract(epoch from p_every)
      * (pg_catalog.floor((extract(epoch from p_after) - extract(epoch from p_anchor)) / extract(epoch from p_every)) + 1)) end
$$;

-- Пауза перед повтором после n-й ошибки подряд: 1, 2, 4, 8, 16, 32, 60, 60 … минут.
create or replace function gimmi_ops_v151.backoff(p_n int)
returns interval language sql immutable set search_path = '' as $$
  select least(interval '1 minute' * pg_catalog.power(2, least(greatest(coalesce(p_n, 1), 1) - 1, 10)), interval '1 hour')
$$;

create or replace function gimmi_ops_v151.ms(p interval)
returns int language sql immutable set search_path = '' as $$ select least(greatest(round(extract(epoch from p) * 1000), 0), 2147483647)::int $$;

-- 'схема.функция()' / 'схема.функция(jsonb)' / 'схема.функция' → regprocedure или null (неверная запись / нет функции).
create or replace function gimmi_ops_v151.resolve(p_fn text, p_payload boolean)
returns regprocedure language plpgsql stable set search_path = '' as $$
declare m text[];
begin
  m := pg_catalog.regexp_match(coalesce(p_fn, ''), '^\s*([A-Za-z_][A-Za-z0-9_$]*)\s*\.\s*([A-Za-z_][A-Za-z0-9_$]*)\s*(\(\s*(jsonb)?\s*\))?\s*$');
  if m is null then return null; end if;
  if m[3] is not null and (m[4] is not null) <> p_payload then return null; end if;
  return pg_catalog.to_regprocedure(pg_catalog.quote_ident(m[1]) || '.' || pg_catalog.quote_ident(m[2]) || case when p_payload then '(jsonb)' else '()' end);
end $$;

-- Уведомление администраторам, не чаще 1 раза в час на ключ. Возвращает true, если уведомление отправлено.
create or replace function gimmi_ops_v151.alert(p_key text, p_title text, p_body text)
returns boolean language plpgsql set search_path = '' as $$
declare v_ok boolean;
begin
  insert into gimmi_ops_v151.alerts as a (key, last_at) values (p_key, clock_timestamp())
  on conflict (key) do update set last_at = excluded.last_at where a.last_at < clock_timestamp() - interval '1 hour'
  returning true into v_ok;
  if v_ok then
    insert into public.notifications (recipient_id, title, body)
    select h.user_id, left(p_title, 120), left(p_body, 400) from public.hochu_admins h;
  end if;
  return coalesce(v_ok, false);
exception when others then
  return false;  -- уведомление не должно ломать проход диспетчера
end $$;

-- ---------- Периодические задачи ----------
create or replace function gimmi_ops_v151.claim_task(p_now timestamptz)
returns text language sql set search_path = '' as $$
  update gimmi_ops_v151.tasks t set last_status = 'running', last_started_at = clock_timestamp()
  where t.name = (select x.name from gimmi_ops_v151.tasks x
                  where x.enabled and x.next_run_at <= p_now and x.last_status is distinct from 'running'
                  order by x.priority, x.next_run_at, x.name limit 1 for update skip locked)
  returning t.name
$$;

create or replace function gimmi_ops_v151.run_task(p_name text, p_now timestamptz)
returns text language plpgsql set search_path = '' as $$
declare
  t gimmi_ops_v151.tasks; v_proc regprocedure; v_t0 timestamptz := clock_timestamp(); v_res text; v_err text; v_state text;
  v_ms int; v_lock text := pg_catalog.current_setting('lock_timeout'); v_status text;
begin
  select * into t from gimmi_ops_v151.tasks where name = p_name;
  if not found then return null; end if;
  v_proc := gimmi_ops_v151.resolve(t.fn, false);
  if v_proc is null then
    v_err := 'Функция задачи не найдена или записана неверно: ' || coalesce(t.fn, '');
  else
    -- Ожидание чужих блокировок ограничено тайм-аутом задачи (это прерывает выполнение; общий тайм-аут оператора
    -- внутри процедуры перезапустить нельзя, поэтому долгие задачи ограничены бюджетом прохода и контролем зависших).
    perform pg_catalog.set_config('lock_timeout', gimmi_ops_v151.ms(t.timeout)::text, true);
    begin
      execute pg_catalog.format('select %s()::text', v_proc::regproc) into v_res;
    exception when others then
      get stacked diagnostics v_err = message_text, v_state = returned_sqlstate;
      v_err := left(v_state || ': ' || v_err, 500);
    end;
    perform pg_catalog.set_config('lock_timeout', v_lock, true);
  end if;
  v_ms := gimmi_ops_v151.ms(clock_timestamp() - v_t0);
  if v_err is null then
    v_status := case when v_ms > gimmi_ops_v151.ms(t.timeout) then 'slow' else 'ok' end;
    update gimmi_ops_v151.tasks set last_status = v_status, last_error = null, last_finished_at = clock_timestamp(),
      last_duration_ms = v_ms, fail_count = 0, runs = runs + 1,
      next_run_at = gimmi_ops_v151.next_slot(anchor_at, every, p_now)
    where name = p_name;
  else
    v_status := 'error';
    update gimmi_ops_v151.tasks set last_status = 'error', last_error = v_err, last_finished_at = clock_timestamp(),
      last_duration_ms = v_ms, fail_count = fail_count + 1, failures = failures + 1, runs = runs + 1,
      next_run_at = p_now + gimmi_ops_v151.backoff(fail_count + 1)
    where name = p_name;
    perform gimmi_ops_v151.alert('task:' || p_name, 'Фоновая задача: ошибка',
      '«' || p_name || '»: ' || left(v_err, 250) || '. Повтор — автоматически; подробности в админке, раздел «Фоновые задачи».');
  end if;
  insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result, error)
  values ('task', p_name, v_status, v_ms, left(v_res, 200), v_err);
  return v_status;
end $$;

-- ---------- Разовые задания ----------
create or replace function gimmi_ops_v151.enqueue(kind text, payload jsonb, run_at timestamptz default now(), dedupe_key text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_id bigint; v_kind text := btrim(coalesce(enqueue.kind, '')); v_key text := nullif(btrim(coalesce(enqueue.dedupe_key, '')), '');
  v_prio int; v_max int;
begin
  if v_kind = '' then raise exception 'Не указан вид задания' using errcode = '22023'; end if;
  select h.priority, h.max_attempts into v_prio, v_max from gimmi_ops_v151.handlers h where h.kind = v_kind;
  insert into gimmi_ops_v151.jobs (kind, payload, run_at, priority, max_attempts, dedupe_key)
  values (v_kind, coalesce(enqueue.payload, '{}'::jsonb), coalesce(enqueue.run_at, now()), coalesce(v_prio, 50), coalesce(v_max, 5), v_key)
  on conflict (dedupe_key) where dedupe_key is not null and status in ('pending', 'running', 'failed') do nothing
  returning id into v_id;
  if v_id is null then  -- такое задание уже ждёт: возвращаем его номер, второе не создаётся
    select j.id into v_id from gimmi_ops_v151.jobs j
    where j.dedupe_key = v_key and j.status in ('pending', 'running', 'failed') order by j.id limit 1;
  end if;
  return v_id;
end $$;

create or replace function gimmi_ops_v151.claim_job(p_now timestamptz)
returns bigint language sql set search_path = '' as $$
  update gimmi_ops_v151.jobs j set status = 'running', locked_at = clock_timestamp(), attempts = j.attempts + 1
  where j.id = (select x.id from gimmi_ops_v151.jobs x where x.status in ('pending', 'failed') and x.run_at <= p_now
                order by x.priority, x.run_at, x.id limit 1 for update skip locked)
  returning j.id
$$;

create or replace function gimmi_ops_v151.run_job(p_id bigint, p_now timestamptz)
returns text language plpgsql set search_path = '' as $$
declare
  j gimmi_ops_v151.jobs; h gimmi_ops_v151.handlers; v_proc regprocedure; v_t0 timestamptz := clock_timestamp(); v_res text; v_err text;
  v_state text; v_ms int; v_lock text := pg_catalog.current_setting('lock_timeout'); v_status text;
begin
  select * into j from gimmi_ops_v151.jobs where id = p_id;
  if not found then return null; end if;
  select * into h from gimmi_ops_v151.handlers where kind = j.kind;
  if h.kind is null then
    v_err := 'Нет обработчика для вида «' || j.kind || '»';
  else
    v_proc := gimmi_ops_v151.resolve(h.fn, true);
    if v_proc is null then
      v_err := 'Функция обработчика не найдена или записана неверно: ' || h.fn;
    else
      perform pg_catalog.set_config('lock_timeout', gimmi_ops_v151.ms(h.timeout)::text, true);
      begin
        execute pg_catalog.format('select %s($1)::text', v_proc::regproc) into v_res using j.payload;
      exception when others then
        get stacked diagnostics v_err = message_text, v_state = returned_sqlstate;
        v_err := left(v_state || ': ' || v_err, 500);
      end;
      perform pg_catalog.set_config('lock_timeout', v_lock, true);
    end if;
  end if;
  v_ms := gimmi_ops_v151.ms(clock_timestamp() - v_t0);
  if v_err is null then
    v_status := 'done';
    update gimmi_ops_v151.jobs set status = 'done', finished_at = clock_timestamp(), locked_at = null, last_error = null where id = p_id;
  elsif j.attempts >= j.max_attempts then
    v_status := 'dead';
    update gimmi_ops_v151.jobs set status = 'dead', finished_at = clock_timestamp(), locked_at = null, last_error = v_err where id = p_id;
    perform gimmi_ops_v151.alert('job:' || j.kind, 'Фоновое задание не выполнено',
      'Вид «' || j.kind || '», задание №' || p_id || ': попытки исчерпаны (' || j.attempts || '). ' || left(v_err, 200));
  else
    v_status := 'failed';
    update gimmi_ops_v151.jobs set status = 'failed', locked_at = null, last_error = v_err,
      run_at = p_now + gimmi_ops_v151.backoff(j.attempts) where id = p_id;
  end if;
  insert into gimmi_ops_v151.log (kind, name, job_id, status, duration_ms, result, error)
  values ('job', j.kind, p_id, v_status, v_ms, left(v_res, 200), v_err);
  return v_status;
end $$;

-- ---------- Контроль зависших ----------
-- Вызывается только под блокировкой диспетчера, поэтому running у задачи означает: прошлый проход прервался.
create or replace function gimmi_ops_v151.recover(p_now timestamptz)
returns int language plpgsql set search_path = '' as $$
declare r record; n int := 0; v_err text;
begin
  for r in select * from gimmi_ops_v151.tasks where last_status = 'running' and last_started_at < p_now - timeout
           order by name for update skip locked loop
    v_err := 'Прервана: не завершилась за ' || r.timeout::text || ' (проход диспетчера был остановлен)';
    update gimmi_ops_v151.tasks set last_status = 'error', last_error = v_err, last_finished_at = clock_timestamp(),
      last_duration_ms = gimmi_ops_v151.ms(clock_timestamp() - r.last_started_at), fail_count = fail_count + 1,
      failures = failures + 1, runs = runs + 1, next_run_at = p_now + gimmi_ops_v151.backoff(r.fail_count + 1)
    where name = r.name;
    insert into gimmi_ops_v151.log (kind, name, status, error) values ('task', r.name, 'error', v_err);
    perform gimmi_ops_v151.alert('task:' || r.name, 'Фоновая задача: ошибка', '«' || r.name || '»: ' || v_err || '.');
    n := n + 1;
  end loop;
  for r in select j.*, coalesce(h.timeout, interval '55 seconds') as tmo from gimmi_ops_v151.jobs j
           left join gimmi_ops_v151.handlers h on h.kind = j.kind
           where j.status = 'running' and j.locked_at < p_now - coalesce(h.timeout, interval '55 seconds')
           order by j.id for update of j skip locked loop
    v_err := 'Прервано: не завершилось за ' || r.tmo::text;
    if r.attempts >= r.max_attempts then
      update gimmi_ops_v151.jobs set status = 'dead', finished_at = clock_timestamp(), locked_at = null, last_error = v_err where id = r.id;
      perform gimmi_ops_v151.alert('job:' || r.kind, 'Фоновое задание не выполнено',
        'Вид «' || r.kind || '», задание №' || r.id || ': ' || v_err || ', попытки исчерпаны.');
    else
      update gimmi_ops_v151.jobs set status = 'failed', locked_at = null, last_error = v_err,
        run_at = p_now + gimmi_ops_v151.backoff(r.attempts) where id = r.id;
    end if;
    insert into gimmi_ops_v151.log (kind, name, job_id, status, error)
    values ('job', r.kind, r.id, case when r.attempts >= r.max_attempts then 'dead' else 'failed' end, v_err);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function gimmi_ops_v151.heartbeat(p_ms int, p_summary jsonb)
returns void language sql set search_path = '' as $$
  update gimmi_ops_v151.state set last_tick_at = clock_timestamp(), last_tick_ms = p_ms, last_summary = p_summary, ticks = ticks + 1 where id;
$$;

-- ---------- Проход диспетчера ----------
-- Один проход в текущей транзакции. p_now — «текущее время» расписания (для проверки по смоделированному времени).
create or replace function gimmi_ops_v151.tick_at(p_now timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_t0 timestamptz := clock_timestamp(); v_budget interval; v_max int; v_name text; v_id bigint; v_st text;
  n_tasks int := 0; n_jobs int := 0; n_err int := 0; n_rec int; v_out jsonb; v_cut boolean := false;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(151, 7001) then return jsonb_build_object('busy', true); end if;
  select make_interval(secs => s.budget_ms / 1000.0), s.max_jobs into v_budget, v_max from gimmi_ops_v151.state s where s.id;
  n_rec := gimmi_ops_v151.recover(p_now);
  loop
    if clock_timestamp() - v_t0 > coalesce(v_budget, interval '50 seconds') then v_cut := true; exit; end if;
    v_name := gimmi_ops_v151.claim_task(p_now);
    exit when v_name is null;
    v_st := gimmi_ops_v151.run_task(v_name, p_now);
    n_tasks := n_tasks + 1; if v_st = 'error' then n_err := n_err + 1; end if;
  end loop;
  loop
    if clock_timestamp() - v_t0 > coalesce(v_budget, interval '50 seconds') then v_cut := true; exit; end if;
    exit when n_jobs >= coalesce(v_max, 500);
    v_id := gimmi_ops_v151.claim_job(p_now);
    exit when v_id is null;
    v_st := gimmi_ops_v151.run_job(v_id, p_now);
    n_jobs := n_jobs + 1; if v_st in ('failed', 'dead') then n_err := n_err + 1; end if;
  end loop;
  v_out := jsonb_build_object('tasks', n_tasks, 'jobs', n_jobs, 'errors', n_err, 'recovered', n_rec, 'budget_hit', v_cut);
  perform gimmi_ops_v151.heartbeat(gimmi_ops_v151.ms(clock_timestamp() - v_t0), v_out);
  if v_cut then
    insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result)
    values ('tick', 'dispatch', 'budget', gimmi_ops_v151.ms(clock_timestamp() - v_t0), v_out::text);
  end if;
  return v_out;
end $$;

create or replace function gimmi_ops_v151.tick()
returns jsonb language sql set search_path = '' as $$ select gimmi_ops_v151.tick_at(now()) $$;

-- То же, но захват и результат каждой задачи фиксируются отдельной транзакцией. Это вызывает pg_cron:
--   call gimmi_ops_v151.dispatch()
-- (процедура с COMMIT не может быть security definer и не может иметь SET; все имена — полные.)
create or replace procedure gimmi_ops_v151.dispatch()
language plpgsql as $$
declare
  v_t0 timestamptz := clock_timestamp(); v_budget interval; v_max int; v_name text; v_id bigint; v_st text;
  n_tasks int := 0; n_jobs int := 0; n_err int := 0; n_rec int; v_out jsonb; v_cut boolean := false;
begin
  if not pg_catalog.pg_try_advisory_lock(151, 7001) then return; end if;  -- другой проход ещё идёт
  select make_interval(secs => s.budget_ms / 1000.0), s.max_jobs into v_budget, v_max from gimmi_ops_v151.state s where s.id;
  n_rec := gimmi_ops_v151.recover(now());
  commit;
  loop
    if clock_timestamp() - v_t0 > coalesce(v_budget, interval '50 seconds') then v_cut := true; exit; end if;
    v_name := gimmi_ops_v151.claim_task(now());
    commit;
    exit when v_name is null;
    v_st := gimmi_ops_v151.run_task(v_name, now());
    commit;
    n_tasks := n_tasks + 1; if v_st = 'error' then n_err := n_err + 1; end if;
  end loop;
  loop
    if clock_timestamp() - v_t0 > coalesce(v_budget, interval '50 seconds') then v_cut := true; exit; end if;
    exit when n_jobs >= coalesce(v_max, 500);
    v_id := gimmi_ops_v151.claim_job(now());
    commit;
    exit when v_id is null;
    v_st := gimmi_ops_v151.run_job(v_id, now());
    commit;
    n_jobs := n_jobs + 1; if v_st in ('failed', 'dead') then n_err := n_err + 1; end if;
  end loop;
  v_out := jsonb_build_object('tasks', n_tasks, 'jobs', n_jobs, 'errors', n_err, 'recovered', n_rec, 'budget_hit', v_cut);
  perform gimmi_ops_v151.heartbeat(gimmi_ops_v151.ms(clock_timestamp() - v_t0), v_out);
  if v_cut then
    insert into gimmi_ops_v151.log (kind, name, status, duration_ms, result)
    values ('tick', 'dispatch', 'budget', gimmi_ops_v151.ms(clock_timestamp() - v_t0), v_out::text);
  end if;
  commit;
  perform pg_catalog.pg_advisory_unlock(151, 7001);
end $$;

-- ---------- Обслуживание ----------
create or replace function gimmi_ops_v151.cleanup()
returns jsonb language plpgsql set search_path = '' as $$
declare a int; b int; c int;
begin
  delete from gimmi_ops_v151.log where (at < now() - interval '3 days' and kind in ('task', 'job', 'tick') and error is null)
    or at < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from gimmi_ops_v151.jobs where (status = 'done' and finished_at < now() - interval '7 days')
    or (status = 'dead' and finished_at < now() - interval '30 days');
  get diagnostics b = row_count;
  delete from gimmi_ops_v151.alerts where last_at < now() - interval '2 days';
  get diagnostics c = row_count;
  return jsonb_build_object('log', a, 'jobs', b, 'alerts', c);
end $$;

-- Подготовлено, но ВЫКЛЮЧЕНО (см. supabase/APPROVAL_V151.md): чистка журнала pg_cron старше 7 дней порциями.
create or replace function gimmi_ops_v151.cron_log_cleanup()
returns int language plpgsql set search_path = '' as $$
declare n int := 0;
begin
  if pg_catalog.to_regclass('cron.job_run_details') is null then return 0; end if;
  execute 'delete from cron.job_run_details where ctid = any(array(select ctid from cron.job_run_details '
       || 'where end_time < now() - interval ''7 days'' limit 50000))';
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Перенос задач pg_cron (теневой режим: enabled = false) ----------
-- Каждая команда переносится дословно телом SQL-функции task_<имя>(); search_path — как у сеанса pg_cron
-- (роль postgres: "$user", public, extensions; схемы postgres нет).
do $migrate$
declare r record; v_fn text;
begin
  for r in select * from (values
    ('hochu-crowd-expire-v215', '* * * * *', $c$SELECT public.hochu_crowd_expire_batch_v215();$c$, interval '1 minute', '2026-01-01 00:00:00+00'::timestamptz, 10,
      'Совместные покупки: закрывает сделки, у которых истёк срок подтверждения'),
    ('hochu-auction-notifications-v246', '* * * * *', $c$select hochu_auction_private.process_end_notices();$c$, interval '1 minute', '2026-01-01 00:00:00+00', 20,
      'Аукционы: уведомления об окончании и напоминания о выборе'),
    ('hochu-request-expiry-v248', '* * * * *', $c$select hochu_lifetime_private.expire_due();$c$, interval '1 minute', '2026-01-01 00:00:00+00', 20,
      'Желания: закрытие по сроку жизни'),
    ('hochu-social-business-v27', '*/5 * * * *', $c$select hochu_social_private.tick();$c$, interval '5 minutes', '2026-01-01 00:00:00+00', 50,
      'Бизнес: регулярные покупки, монитор и черновики предложений магазинов'),
    ('hochu-account-deletion-v31', '* * * * *', $c$select net.http_post(url:='https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31',headers:='{"Content-Type":"application/json"}'::jsonb,body:='{"op":"tick"}'::jsonb);$c$, interval '1 minute', '2026-01-01 00:00:00+00', 15,
      'Удаление аккаунтов: пинок серверной функции (асинхронный запрос pg_net)'),
    ('hochu-deletion-receipts-v31', '23 3 * * *', $c$delete from hochu_deletion_private.jobs where stage='done' and finished_at<now()-interval '30 days';$c$, interval '1 day', '2026-01-01 03:23:00+00', 80,
      'Удаление аккаунтов: чистка квитанций старше 30 дней (ежедневно в 03:23 UTC)'),
    ('hochu-deal-schedule-v32', '*/5 * * * *', $c$select hochu_guidance_private.remind();$c$, interval '5 minutes', '2026-01-01 00:00:00+00', 50,
      'Сделки: напоминания о согласованном сроке'),
    ('hochu-calls-clean-v38', '* * * * *', $c$select hochu_calls_private.clean();$c$, interval '1 minute', '2026-01-01 00:00:00+00', 30,
      'Звонки: завершение зависших и чистка старых'),
    ('gimi-stalled-deals-v59', '*/30 * * * *', $c$select gimi_journey_private.remind();$c$, interval '30 minutes', '2026-01-01 00:00:00+00', 60,
      'Сделки: напоминание, если этап не менялся три дня'),
    ('gimi-launch-clean-v62', '17 * * * *', $c$select gimi_launch_private.clean()$c$, interval '1 hour', '2026-01-01 00:17:00+00', 80,
      'Запуск: чистка диагностики и окон частоты (ежечасно в :17)'),
    ('gimi-request-expiring-v143', '*/15 * * * *', $c$select gimi_v143_private.remind_expiring();$c$, interval '15 minutes', '2026-01-01 00:00:00+00', 60,
      'Желания: предупреждение «скоро закроется»'),
    ('gimi-photo-sweep-v147', '*/10 * * * *', $c$select gimi_v147_private.sweep()$c$, interval '10 minutes', '2026-01-01 00:00:00+00', 70,
      'Фото: сверка отпечатков и запуск проверки новых фото (pg_net)'),
    ('gimi-shops-match-v148', '23 * * * *', $c$select gimi_v148_private.match(300)$c$, interval '1 hour', '2026-01-01 00:23:00+00', 90,
      'Магазины: подбор похожих товаров (ежечасно в :23)'),
    ('gimmi-watch-v149', '* * * * *', $c$select gimmi_market.tick()$c$, interval '1 minute', '2026-01-01 00:00:00+00', 40,
      'Рынок: напоминания об откликах и оповещения о группах')
  ) as v(jobname, schedule, command, every, anchor, priority, description) loop
    v_fn := 'task_' || replace(r.jobname, '-', '_');
    execute format('create or replace function gimmi_ops_v151.%I() returns void language sql set search_path = public, extensions as %L',
                   v_fn, r.command);
    execute format('comment on function gimmi_ops_v151.%I() is %L', v_fn,
                   'Перенос задачи pg_cron «' || r.jobname || '» (' || r.schedule || '): тело — дословно cron.job.command');
    insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, next_run_at, description, source_cron, source_command)
    values (r.jobname, 'gimmi_ops_v151.' || v_fn || '()', r.every, r.priority, false, r.anchor,
            gimmi_ops_v151.next_slot(r.anchor, r.every, now()), r.description, r.jobname, r.command)
    on conflict (name) do update set fn = excluded.fn, every = excluded.every, anchor_at = excluded.anchor_at,
      description = excluded.description, source_cron = excluded.source_cron, source_command = excluded.source_command,
      updated_at = now();
  end loop;
end $migrate$;

-- Собственное обслуживание диспетчера — включено сразу (работает только со своими таблицами).
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, next_run_at, description)
values ('gimmi-ops-cleanup-v151', 'gimmi_ops_v151.cleanup()', interval '1 hour', 95, true, '2026-01-01 00:41:00+00',
        gimmi_ops_v151.next_slot('2026-01-01 00:41:00+00', interval '1 hour', now()),
        'Диспетчер: чистка своего журнала (успешные — 3 дня, ошибки — 30) и завершённых заданий')
on conflict (name) do update set fn = excluded.fn, every = excluded.every, description = excluded.description, updated_at = now();

-- Чистка журнала pg_cron — только после одобрения владельца (APPROVAL_V151.md, пункт A3).
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, next_run_at, description)
values ('gimmi-cron-log-cleanup-v151', 'gimmi_ops_v151.cron_log_cleanup()', interval '1 day', 96, false, '2026-01-01 03:41:00+00',
        gimmi_ops_v151.next_slot('2026-01-01 03:41:00+00', interval '1 day', now()),
        'Журнал pg_cron: удаление записей старше 7 дней порциями по 50 000 (ВЫКЛЮЧЕНО до одобрения)')
on conflict (name) do update set fn = excluded.fn, every = excluded.every, description = excluded.description, updated_at = now();

-- ---------- Админка: public.gimmi_ops_admin_v151 ----------
-- Смотреть — администратор или владелец площадки; менять (вкл/выкл, «Повторить») — только владелец (hochu_is_owner_v11).
create or replace function public.gimmi_ops_admin_v151(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_owner boolean; v_admin boolean; v_name text := p_data ->> 'name'; t gimmi_ops_v151.tasks;
  v_id bigint; v_on boolean; n int;
begin
  if v_uid is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  v_owner := public.hochu_is_owner_v11();
  v_admin := v_owner or public.hochu_is_admin();
  if not v_admin then raise exception 'Раздел доступен только администраторам' using errcode = '42501'; end if;

  if p_action = 'list' then
    return jsonb_build_object(
      'can_manage', v_owner,
      'now', now(),
      'state', (select jsonb_build_object('last_tick_at', s.last_tick_at, 'last_tick_ms', s.last_tick_ms, 'summary', s.last_summary, 'ticks', s.ticks)
                from gimmi_ops_v151.state s where s.id),
      'tasks', coalesce((select jsonb_agg(jsonb_build_object(
          'name', x.name, 'description', x.description, 'fn', x.fn, 'every_s', extract(epoch from x.every)::bigint,
          'priority', x.priority, 'enabled', x.enabled, 'timeout_s', extract(epoch from x.timeout)::int,
          'last_started_at', x.last_started_at, 'last_finished_at', x.last_finished_at, 'last_status', x.last_status,
          'last_error', x.last_error, 'last_duration_ms', x.last_duration_ms, 'next_run_at', x.next_run_at,
          'fail_count', x.fail_count, 'runs', x.runs, 'failures', x.failures, 'source_cron', x.source_cron,
          'switched', exists (select 1 from gimmi_ops_v151.switches w where w.task = x.name))
        order by (x.last_status = 'error') desc nulls last, x.enabled desc, x.priority, x.name) from gimmi_ops_v151.tasks x), '[]'::jsonb),
      'jobs_count', (select jsonb_build_object(
          'pending', count(*) filter (where status = 'pending'), 'running', count(*) filter (where status = 'running'),
          'failed', count(*) filter (where status = 'failed'), 'dead', count(*) filter (where status = 'dead'),
          'done_24h', count(*) filter (where status = 'done' and finished_at > now() - interval '24 hours'))
        from gimmi_ops_v151.jobs),
      -- Содержимое payload не отдаём: в нём могут быть идентификаторы пользователей.
      'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'kind', j.kind, 'status', j.status, 'attempts', j.attempts,
          'max_attempts', j.max_attempts, 'run_at', j.run_at, 'last_error', j.last_error, 'created_at', j.created_at,
          'finished_at', j.finished_at) order by j.status = 'dead' desc, j.status = 'failed' desc, j.run_at)
        from (select * from gimmi_ops_v151.jobs where status in ('pending', 'running', 'failed', 'dead')
              order by status = 'dead' desc, status = 'failed' desc, run_at limit 60) j), '[]'::jsonb),
      'errors', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'kind', l.kind, 'name', l.name, 'job_id', l.job_id,
          'status', l.status, 'error', l.error) order by l.at desc)
        from (select * from gimmi_ops_v151.log where error is not null and at > now() - interval '7 days' order by at desc limit 20) l), '[]'::jsonb));
  end if;

  if p_action = 'log' then
    return coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'status', l.status, 'duration_ms', l.duration_ms,
        'result', l.result, 'error', l.error) order by l.at desc)
      from (select * from gimmi_ops_v151.log where name = v_name and kind in ('task', 'job') order by at desc limit 30) l), '[]'::jsonb);
  end if;

  if p_action not in ('toggle', 'run', 'retry_job') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if not v_owner then raise exception 'Менять фоновые задачи может только владелец площадки' using errcode = '42501'; end if;

  if p_action = 'toggle' then
    v_on := (p_data ->> 'enabled')::boolean;
    if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
    select * into t from gimmi_ops_v151.tasks where name = v_name for update;
    if not found then raise exception 'Задача не найдена' using errcode = 'P0002'; end if;
    -- Перенесённую, но ещё не переключённую задачу выполняет прежний pg_cron: включение дало бы двойной запуск.
    if v_on and t.source_cron is not null and not exists (select 1 from gimmi_ops_v151.switches w where w.task = t.name) then
      raise exception 'Эту задачу пока выполняет прежнее расписание pg_cron. Её включает миграция переключения.' using errcode = '55000';
    end if;
    update gimmi_ops_v151.tasks set enabled = v_on, updated_at = now(),
      next_run_at = case when v_on and not t.enabled then gimmi_ops_v151.next_slot(anchor_at, every, now()) else next_run_at end
    where name = v_name;
    insert into gimmi_ops_v151.log (kind, name, status, actor) values ('admin', v_name, case when v_on then 'enabled' else 'disabled' end, v_uid);
    return jsonb_build_object('ok', true, 'enabled', v_on);
  end if;

  if p_action = 'run' then
    update gimmi_ops_v151.tasks set next_run_at = now(), updated_at = now() where name = v_name and enabled;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Задача не найдена или выключена' using errcode = 'P0002'; end if;
    insert into gimmi_ops_v151.log (kind, name, status, actor) values ('admin', v_name, 'run_requested', v_uid);
    return jsonb_build_object('ok', true);
  end if;

  -- retry_job: вернуть упавшее / исчерпавшее попытки задание в очередь
  v_id := (p_data ->> 'id')::bigint;
  begin
    update gimmi_ops_v151.jobs set status = 'pending', run_at = now(), attempts = 0, locked_at = null, finished_at = null
    where id = v_id and status in ('failed', 'dead');
    get diagnostics n = row_count;
  exception when unique_violation then
    raise exception 'Такое же задание уже ждёт в очереди' using errcode = '23505';
  end;
  if n = 0 then raise exception 'Задание не найдено или уже в работе' using errcode = 'P0002'; end if;
  insert into gimmi_ops_v151.log (kind, name, job_id, status, actor) values ('admin', 'retry_job', v_id, 'retry_requested', v_uid);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Права ----------
revoke all on all functions in schema gimmi_ops_v151 from public, anon, authenticated;
revoke all on procedure gimmi_ops_v151.dispatch() from public, anon, authenticated;
revoke all on function public.gimmi_ops_admin_v151(text, jsonb) from public, anon;
grant execute on function public.gimmi_ops_admin_v151(text, jsonb) to authenticated;

-- ---------- Единственная задача pg_cron диспетчера ----------
-- Ставится только там, где есть расширение pg_cron (на стенде его нет). cron.schedule с тем же именем обновляет задачу.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regproc('cron.schedule') is not null then
    perform cron.schedule('gimmi-dispatch-v151', '* * * * *', 'call gimmi_ops_v151.dispatch()');
  end if;
end $$;
