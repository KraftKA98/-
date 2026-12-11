-- Гими 123 — текст голосового сообщения («Показать текст»): серверная часть.
-- Сервис распознавания речи НЕ выбран и НЕ подключён. Эта миграция готовит только учёт:
--   • одна запись на одно голосовое сообщение (первичный ключ = сообщение): одновременные запросы не приводят
--     к двойной обработке и двойной оплате, готовый текст хранится и повторно не распознаётся;
--   • права проверяются теми же функциями, что и доступ к самой записи (участник переписки, аккаунт не ограничен,
--     не удаляется) — и перед обработкой, и перед выдачей текста; сотрудники магазина (v120) доступа не получают;
--   • клиент передаёт только вид переписки и идентификатор сообщения — путь к файлу и ссылки сервер берёт сам;
--   • ограничения: формат, длительность, размер, число запросов пользователя в час и в сутки, общий суточный
--     бюджет секунд аудио на весь сайт;
--   • удаление сообщения удаляет запись голосового (существующий триггер v55) и вместе с ней — текст (внешний ключ);
--   • обработка выключена (settings.enabled = false), пока владелец не выберет сервис и не утвердит расходы.
-- Функция для пользователей: public.gimi_voice_text_v123 (только чтение состояния и готового текста).
-- Функция для серверной функции распознавания: public.gimi_voice_text_worker_v123 — только роль service_role.
-- Зависимости (есть на рабочем проекте): hochu_trade_private.voices, hochu_comfort_private.access,
-- public.hochu_account_active_v10, hochu_deletion_private.allowed, gimi_launch_private.consume, auth.uid.
-- От миграции «Помощь по сделке» не зависит. Откат: supabase/rollback/20261220130000_gimi_voice_text_v123_rollback.sql

create schema if not exists gimi_v123_voice_private;
revoke all on schema gimi_v123_voice_private from public, anon, authenticated;

-- ───────────────────────── Настройки (одна строка) ─────────────────────────

create table gimi_v123_voice_private.settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,                                                          -- включает владелец после выбора сервиса и утверждения расходов
  max_duration_ms integer not null default 180000 check (max_duration_ms between 1000 and 180000), -- не длиннее, чем допускает запись голосовых
  max_bytes bigint not null default 10485760 check (max_bytes between 1024 and 10485760),
  user_hour_limit integer not null default 10 check (user_hour_limit between 1 and 1000),          -- новых распознаваний на пользователя в час
  user_day_limit integer not null default 30 check (user_day_limit between 1 and 10000),           -- и в сутки
  daily_seconds_cap integer not null default 3600 check (daily_seconds_cap between 0 and 8640000), -- общий бюджет: секунд аудио в сутки на весь сайт
  max_attempts smallint not null default 2 check (max_attempts between 1 and 5),                   -- попыток на одно сообщение в сутки
  lease_seconds integer not null default 240 check (lease_seconds between 60 and 900),             -- сколько ждём ответа сервиса
  retention_days integer check (retention_days is null or retention_days between 1 and 3650),      -- срок хранения текста; пусто — пока существует сообщение
  updated_at timestamptz not null default now()
);
insert into gimi_v123_voice_private.settings default values;

-- ───────────────────────── Тексты ─────────────────────────

create table gimi_v123_voice_private.texts (
  kind text not null,
  message_id uuid not null,
  status text not null check (status in ('pending', 'ready', 'failed')),
  body text check (body is null or char_length(body) <= 8000),
  language text check (language is null or char_length(language) <= 12),
  provider text not null check (provider ~ '^[a-z0-9_-]{2,40}$'),
  provider_title text not null check (char_length(provider_title) between 2 and 80),
  requested_by uuid references auth.users(id) on delete set null,
  attempts smallint not null default 1 check (attempts between 1 and 5),
  lease_token uuid,
  lease_until timestamptz,
  error_code text check (error_code is null or error_code ~ '^[a-z0-9_]{1,40}$'),
  duration_ms integer not null check (duration_ms between 1 and 180000),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (kind, message_id),
  -- Удалено сообщение → удалена запись голосового → удалён текст.
  foreign key (kind, message_id) references hochu_trade_private.voices (kind, message_id) on delete cascade,
  check ((status = 'ready') = (body is not null)),
  check ((status = 'pending') = (lease_token is not null and lease_until is not null)),
  check ((status = 'pending') = (finished_at is null))
);
create index texts_finished_v123 on gimi_v123_voice_private.texts (finished_at) where status = 'ready';
create index texts_requested_v123 on gimi_v123_voice_private.texts (requested_by) where requested_by is not null;

-- Расход бюджета по дням (UTC).
create table gimi_v123_voice_private.usage (
  day date primary key,
  seconds integer not null default 0 check (seconds >= 0),
  requests integer not null default 0 check (requests >= 0)
);

alter table gimi_v123_voice_private.settings enable row level security;
alter table gimi_v123_voice_private.texts enable row level security;
alter table gimi_v123_voice_private.usage enable row level security;
revoke all on all tables in schema gimi_v123_voice_private from public, anon, authenticated;

-- ───────────────────────── Вспомогательные функции ─────────────────────────

create function gimi_v123_voice_private.as_uuid(p_text text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

-- Может ли текущий пользователь слушать запись: то же условие, что и у политики чтения файлов голосовых.
create function gimi_v123_voice_private.readable(p_kind text, p_context uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and public.hochu_account_active_v10()
     and hochu_deletion_private.allowed()
     and coalesce(hochu_comfort_private.access(p_kind, p_context, auth.uid()), false)
$$;

-- То же условие для пользователя, от имени которого работает серверная функция распознавания.
-- Проверки доступа читают пользователя из параметров запроса, поэтому на время проверки подставляем его,
-- а затем возвращаем прежние значения. Подстановка действует только внутри текущей транзакции.
create function gimi_v123_voice_private.readable_as(p_user uuid, p_kind text, p_context uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_ok boolean := false;
begin
  if p_user is null then return false; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  begin
    v_ok := coalesce(gimi_v123_voice_private.readable(p_kind, p_context), false);
  exception when others then
    v_ok := false;
  end;
  perform set_config('request.jwt.claims', coalesce(nullif(v_claims, ''), '{}'), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_ok;
end $$;

-- Срок хранения: готовые тексты старше срока удаляются; старая статистика расхода тоже.
create function gimi_v123_voice_private.expire() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer := 0;
begin
  delete from gimi_v123_voice_private.texts t using gimi_v123_voice_private.settings s
   where s.retention_days is not null and t.status = 'ready' and t.finished_at < now() - make_interval(days => s.retention_days);
  get diagnostics v_count = row_count;
  delete from gimi_v123_voice_private.usage where day < (now() at time zone 'utc')::date - 400;
  return v_count;
end $$;

revoke all on function gimi_v123_voice_private.as_uuid(text) from public, anon, authenticated;
revoke all on function gimi_v123_voice_private.readable(text, uuid) from public, anon, authenticated;
revoke all on function gimi_v123_voice_private.readable_as(uuid, text, uuid) from public, anon, authenticated;
revoke all on function gimi_v123_voice_private.expire() from public, anon, authenticated;

-- ───────────────────────── Для пользователей: состояние и готовый текст ─────────────────────────

create function public.gimi_voice_text_v123(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_kind text := p_data ->> 'kind';
  v_msg uuid := gimi_v123_voice_private.as_uuid(p_data ->> 'message_id');
  v record; t record; s record;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  if p_action = 'get' then
    if v_msg is null or v_kind is null or v_kind not in ('direct', 'offer') then raise exception 'Запись недоступна' using errcode = '42501'; end if;
    perform gimi_launch_private.consume(v_uid, 'voice_text_get', 60, 120);
    select * into v from hochu_trade_private.voices x where x.kind = v_kind and x.message_id = v_msg;
    -- Один и тот же ответ для «нет такой записи» и «нет доступа»: по ответу нельзя узнать, существует ли сообщение.
    if not found or not gimi_v123_voice_private.readable(v.kind, v.context_id) then raise exception 'Запись недоступна' using errcode = '42501'; end if;
    select * into s from gimi_v123_voice_private.settings;
    select * into t from gimi_v123_voice_private.texts x where x.kind = v_kind and x.message_id = v_msg;
    if not found then return jsonb_build_object('status', 'none'); end if;
    if t.status = 'ready' then
      if s.retention_days is not null and t.finished_at < now() - make_interval(days => s.retention_days) then
        delete from gimi_v123_voice_private.texts x where x.kind = v_kind and x.message_id = v_msg and x.status = 'ready';
        return jsonb_build_object('status', 'none');
      end if;
      return jsonb_build_object('status', 'ready', 'text', t.body, 'language', t.language, 'provider_title', t.provider_title, 'auto', true, 'ready_at', t.finished_at);
    end if;
    if t.status = 'pending' and t.lease_until > now() then return jsonb_build_object('status', 'pending'); end if;
    -- Не удалось либо обработка оборвалась. Повтор возможен, пока не исчерпаны попытки; через сутки — снова.
    return jsonb_build_object('status', 'failed', 'can_retry',
      t.attempts < s.max_attempts or coalesce(t.finished_at, t.lease_until) < now() - interval '1 day');
  end if;
  raise exception 'Неизвестное действие';
end $$;

revoke all on function public.gimi_voice_text_v123(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimi_voice_text_v123(text, jsonb) to authenticated;

-- ───────────────────────── Для серверной функции распознавания ─────────────────────────
-- claim  — проверить права пользователя и ограничения и занять сообщение под обработку (или вернуть, что делать не нужно);
-- finish — записать результат; принимается только с меткой, выданной при claim;
-- settings — текущие настройки и расход за сегодня; purge — удалить тексты с истёкшим сроком хранения.

create function public.gimi_voice_text_worker_v123(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
  v_user uuid := gimi_v123_voice_private.as_uuid(p_data ->> 'user_id');
  v_kind text := p_data ->> 'kind';
  v_msg uuid := gimi_v123_voice_private.as_uuid(p_data ->> 'message_id');
  v_token uuid := gimi_v123_voice_private.as_uuid(p_data ->> 'token');
  v_provider text := p_data ->> 'provider';
  v_title text := btrim(coalesce(p_data ->> 'provider_title', ''));
  v_day date := (now() at time zone 'utc')::date;
  v_seconds integer; v_attempt integer; v_new uuid; v_limit_ms integer; v_limit_bytes bigint; v_text text;
  v record; t record; s record; u record;
begin
  -- Право выполнения выдано только service_role; вторая проверка — на случай ошибочной выдачи прав.
  -- Запрос без параметров входа — прямое подключение владельца базы (обслуживание, расписание).
  if v_role is not null and v_role <> 'service_role' then raise exception 'Недоступно' using errcode = '42501'; end if;
  select * into s from gimi_v123_voice_private.settings;

  if p_action = 'settings' then
    return jsonb_build_object('enabled', s.enabled, 'max_duration_ms', s.max_duration_ms, 'max_bytes', s.max_bytes,
      'user_hour_limit', s.user_hour_limit, 'user_day_limit', s.user_day_limit, 'daily_seconds_cap', s.daily_seconds_cap,
      'used_seconds_today', coalesce((select x.seconds from gimi_v123_voice_private.usage x where x.day = v_day), 0),
      'requests_today', coalesce((select x.requests from gimi_v123_voice_private.usage x where x.day = v_day), 0),
      'max_attempts', s.max_attempts, 'lease_seconds', s.lease_seconds, 'retention_days', s.retention_days);
  elsif p_action = 'purge' then
    return jsonb_build_object('removed', gimi_v123_voice_private.expire());
  end if;

  if v_msg is null or v_kind is null or v_kind not in ('direct', 'offer') then return jsonb_build_object('result', 'forbidden'); end if;

  if p_action = 'claim' then
    if v_user is null then return jsonb_build_object('result', 'forbidden'); end if;
    if v_provider is null or v_provider !~ '^[a-z0-9_-]{2,40}$' or char_length(v_title) not between 2 and 80 or jsonb_typeof(p_data -> 'formats') is distinct from 'array' then
      raise exception 'Не указан сервис распознавания';
    end if;
    select * into v from hochu_trade_private.voices x where x.kind = v_kind and x.message_id = v_msg;
    if not found or not gimi_v123_voice_private.readable_as(v_user, v.kind, v.context_id) then return jsonb_build_object('result', 'forbidden'); end if;
    -- Одно сообщение обрабатывает один запрос: остальные ждут здесь и получают «уже готовится» или готовый результат.
    perform pg_advisory_xact_lock(hashtextextended('voice_text_v123:' || v_kind || ':' || v_msg::text, 0));
    perform gimi_v123_voice_private.expire();
    select * into t from gimi_v123_voice_private.texts x where x.kind = v_kind and x.message_id = v_msg;
    v_attempt := 1;
    if found then
      if t.status = 'ready' then return jsonb_build_object('result', 'ready'); end if;
      if t.status = 'pending' and t.lease_until > now() then return jsonb_build_object('result', 'pending'); end if;
      if t.status = 'pending' then   -- сервис не ответил вовремя
        update gimi_v123_voice_private.texts x set status = 'failed', error_code = 'timeout', lease_token = null, lease_until = null, finished_at = now()
         where x.kind = v_kind and x.message_id = v_msg;
        t.finished_at := now();
      end if;
      if t.attempts >= s.max_attempts and t.finished_at > now() - interval '1 day' then return jsonb_build_object('result', 'failed', 'final', true); end if;
      v_attempt := case when t.attempts >= s.max_attempts then 1 else t.attempts + 1 end;
    end if;
    if not s.enabled then return jsonb_build_object('result', 'disabled'); end if;
    -- Формат, длительность, размер: по сведениям, записанным сервером при отправке голосового.
    v_limit_ms := least(s.max_duration_ms, coalesce(nullif(p_data ->> 'max_duration_ms', '')::integer, s.max_duration_ms));
    v_limit_bytes := least(s.max_bytes, coalesce(nullif(p_data ->> 'max_bytes', '')::bigint, s.max_bytes));
    if not (p_data -> 'formats') ? v.mime then return jsonb_build_object('result', 'unsupported', 'reason', 'format'); end if;
    if v.duration_ms > v_limit_ms then return jsonb_build_object('result', 'unsupported', 'reason', 'duration', 'limit_seconds', v_limit_ms / 1000); end if;
    if v.size > v_limit_bytes then return jsonb_build_object('result', 'unsupported', 'reason', 'size'); end if;
    -- Общий суточный бюджет.
    v_seconds := ceil(v.duration_ms / 1000.0)::integer;
    insert into gimi_v123_voice_private.usage (day) values (v_day) on conflict (day) do nothing;
    select * into u from gimi_v123_voice_private.usage x where x.day = v_day for update;
    if u.seconds + v_seconds > s.daily_seconds_cap then return jsonb_build_object('result', 'budget'); end if;
    -- Ограничения пользователя: считаются только запросы, которые действительно уходят в обработку.
    begin
      perform gimi_launch_private.consume(v_user, 'voice_text_hour', 3600, s.user_hour_limit);
      perform gimi_launch_private.consume(v_user, 'voice_text_day', 86400, s.user_day_limit);
    exception when sqlstate 'P0001' then
      return jsonb_build_object('result', 'limited');
    end;
    update gimi_v123_voice_private.usage x set seconds = x.seconds + v_seconds, requests = x.requests + 1 where x.day = v_day;
    v_new := gen_random_uuid();
    insert into gimi_v123_voice_private.texts as x (kind, message_id, status, provider, provider_title, requested_by, attempts, lease_token, lease_until, duration_ms)
    values (v_kind, v_msg, 'pending', v_provider, v_title, v_user, v_attempt, v_new, now() + make_interval(secs => s.lease_seconds), v.duration_ms)
    on conflict (kind, message_id) do update set status = 'pending', body = null, language = null, provider = excluded.provider,
      provider_title = excluded.provider_title, requested_by = excluded.requested_by, attempts = excluded.attempts,
      lease_token = excluded.lease_token, lease_until = excluded.lease_until, error_code = null, finished_at = null, duration_ms = excluded.duration_ms;
    return jsonb_build_object('result', 'process', 'token', v_new, 'bucket', 'hochu-voice-v55', 'path', v.path, 'mime', v.mime,
      'size', v.size, 'duration_ms', v.duration_ms, 'max_bytes', v_limit_bytes, 'timeout_ms', greatest(s.lease_seconds - 30, 30) * 1000);

  elsif p_action = 'finish' then
    perform pg_advisory_xact_lock(hashtextextended('voice_text_v123:' || v_kind || ':' || v_msg::text, 0));
    select * into t from gimi_v123_voice_private.texts x where x.kind = v_kind and x.message_id = v_msg;
    -- Сообщение удалили, пока шла обработка: результат не сохраняется.
    if not found then return jsonb_build_object('result', 'gone'); end if;
    if t.status <> 'pending' or v_token is null or t.lease_token is distinct from v_token then return jsonb_build_object('result', 'stale'); end if;
    if coalesce((p_data ->> 'ok')::boolean, false) then
      v_text := left(btrim(regexp_replace(coalesce(p_data ->> 'text', ''), '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g')), 8000);
      update gimi_v123_voice_private.texts x set status = 'ready', body = v_text, language = left(nullif(btrim(coalesce(p_data ->> 'language', '')), ''), 12),
        lease_token = null, lease_until = null, error_code = null, finished_at = now()
       where x.kind = v_kind and x.message_id = v_msg;
    else
      update gimi_v123_voice_private.texts x set status = 'failed', body = null,
        error_code = case when p_data ->> 'error' ~ '^[a-z0-9_]{1,40}$' then p_data ->> 'error' else 'error' end,
        lease_token = null, lease_until = null, finished_at = now()
       where x.kind = v_kind and x.message_id = v_msg;
    end if;
    return jsonb_build_object('result', 'saved');
  end if;
  raise exception 'Неизвестное действие';
end $$;

revoke all on function public.gimi_voice_text_worker_v123(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimi_voice_text_worker_v123(text, jsonb) to service_role;
