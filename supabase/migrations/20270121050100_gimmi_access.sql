-- ГИММИ (новый аудит, пп. 567, 587): общая проверка входа для каждого запроса к данным.
-- Было: второй код при входе спрашивало только окно на сайте — с одним паролем сервер отдавал переписку, уведомления и
-- принимал действия; после «Выйти» или смены пароля прежний ключ входа работал до конца срока (у Supabase — до часа).
-- Стало: одна функция по ключу входа (JWT) отвечает, можно ли выполнять запрос:
--   • сеанса session_id уже нет в auth.sessions (вышел везде, сменил пароль, сеанс закрыли) — «Сеанс завершён. Войди заново»;
--   • у человека подтверждён второй код, а вошёл он без него (aal1)                        — «Подтверди вход кодом из приложения».
-- Гостя, служебный ключ и вызовы без ключа входа проверка не трогает. У тех, кто защиту не включал, меняется одно:
-- закрытый сеанс перестаёт работать сразу.
--
-- ЭТА МИГРАЦИЯ НИЧЕГО НЕ ВКЛЮЧАЕТ. Проверку включает отдельная последняя миграция 20270121050300_gimmi_access_on.sql
-- (переключатель auth_gate и настройка PostgREST pgrst.db_pre_request). До неё функции отвечают «можно».
--
-- Где действует проверка:
--   • запросы сайта к таблицам и функциям (PostgREST)  — gimmi_access.pre_request() перед каждым запросом;
--   • файлы (Storage) и живые обновления (Realtime)    — pre_request на них не действует (документация Supabase,
--     «Securing your API»), поэтому та же проверка стоит ограничивающим правилом RLS на storage.objects и на таблицах,
--     изменения которых сайт получает подпиской. Правило работает и для PostgREST — второй рубеж.
-- Скорость: поиск по первичному ключу auth.sessions и по индексу auth.mfa_factors(user_id), без блокировок и записи
-- (GET выполняется в транзакции «только чтение»). Замер на стенде — в docs/access-gate.md.
-- Откат: supabase/rollback/20270121050100_gimmi_access_rollback.sql

create schema gimmi_access;
revoke all on schema gimmi_access from public;
-- PostgREST вызывает проверку от имени роли запроса, правила RLS — от имени вошедшего: схема должна быть им видна.
grant usage on schema gimmi_access to anon, authenticated, service_role;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_access', 'core', 'cascade', 'Вход и защита аккаунта: проверка каждого запроса, события безопасности')
on conflict (schema_name) do nothing;

insert into gimmi_v156_private.flags (key, enabled, needs_edition, description) values
  ('auth_gate', false, false, 'пп. 567, 587: проверка каждого запроса — живой сеанс и код второго фактора. Выключатель на случай сбоя: без него «Выйти» и вход с кодом снова проверяет только сайт')
on conflict (key) do nothing;

-- Состояние входа по ключу запроса: 'ok' — можно, 'session' — сеанс закрыт, 'mfa' — нужен второй код.
create function gimmi_access.state()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_raw text := pg_catalog.current_setting('request.jwt.claims', true);
  j jsonb; v_sid text; v_sub text; v text;
begin
  -- Гость, служебный ключ, вызов не через API: ключа входа нет — проверять нечего (и таблицы не читаются).
  if v_raw is null or v_raw = '' or pg_catalog.strpos(v_raw, 'authenticated') = 0 then return 'ok'; end if;
  begin
    j := v_raw::jsonb;
    if j ->> 'role' is distinct from 'authenticated' then return 'ok'; end if;
    v_sid := j ->> 'session_id';
    v_sub := j ->> 'sub';
    -- Ключ без номера сеанса (не от Supabase Auth) по таблице сеансов не проверить; с кодом (aal2) второй шаг уже пройден.
    if pg_catalog.length(v_sid) <> 36 then v_sid := null; end if;
    if pg_catalog.length(v_sub) <> 36 or coalesce(j ->> 'aal', 'aal1') = 'aal2' then v_sub := null; end if;
    -- Один запрос: выключатель, затем сеанс по первичному ключу (587), затем подтверждённый второй код (567).
    select case
      when not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'auth_gate'), false) then 'ok'
      when v_sid is not null and not exists (
        select 1 from auth.sessions s
        where s.id = v_sid::uuid and (s.not_after is null or s.not_after > pg_catalog.now())) then 'session'
      when v_sub is not null and exists (
        select 1 from auth.mfa_factors f where f.user_id = v_sub::uuid and f.status = 'verified') then 'mfa'
      else 'ok' end
    into v;
    return v;
  exception when others then
    -- Сбой самой проверки (нет доступа к таблицам входа, неожиданный ключ) не должен останавливать сайт:
    -- запрос пропускается — права строк (RLS) действуют как раньше, — а причина пишется в журнал базы.
    raise log 'gimmi_access.state: % %', sqlstate, sqlerrm;
    return 'ok';
  end;
end $function$;

-- Для правил RLS (файлы, живые обновления, второй рубеж для таблиц).
create function gimmi_access.allowed()
returns boolean
language sql
stable
set search_path = ''
as $function$ select gimmi_access.state() = 'ok' $function$;

-- Для PostgREST: выполняется перед каждым запросом (pgrst.db_pre_request). Отказ — ошибка 42501 с подсказкой, по которой
-- сайт открывает окно кода (mfa_required) или вход (session_ended).
-- Без кода доступны только: состояние защиты и принятие документов.
create function gimmi_access.pre_request()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v text := gimmi_access.state();
begin
  if v = 'ok' then return; end if;
  if v = 'mfa' then
    if pg_catalog.current_setting('request.path', true) in (
         '/rpc/gimi_mfa_status_v144', '/rpc/gimmi_consent_status_v157', '/rpc/gimmi_consent_accept_v157', '/rpc/gimmi_consent_seen') then
      return;
    end if;
    raise exception 'Подтверди вход кодом из приложения' using errcode = '42501', hint = 'mfa_required';
  end if;
  raise exception 'Сеанс завершён. Войди заново.' using errcode = '42501', hint = 'session_ended';
end $function$;

revoke all on function gimmi_access.state(), gimmi_access.allowed(), gimmi_access.pre_request() from public;
-- Гостю тоже: PostgREST вызывает pre_request от имени роли запроса; без права на вызов гость получил бы отказ на всё.
grant execute on function gimmi_access.state(), gimmi_access.allowed(), gimmi_access.pre_request() to anon, authenticated, service_role;

-- Проверка после применения (для того, кто применяет миграции): select gimmi_access.selfcheck();
create function gimmi_access.selfcheck()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_sessions boolean := true; v_factors boolean := true; v_err text; v_pre text;
begin
  begin perform 1 from auth.sessions limit 1; exception when others then v_sessions := false; v_err := sqlerrm; end;
  begin perform 1 from auth.mfa_factors where status = 'verified' limit 1; exception when others then v_factors := false; v_err := coalesce(v_err || '; ', '') || sqlerrm; end;
  select pg_catalog.split_part(c, '=', 2) into v_pre
  from pg_catalog.pg_db_role_setting s, pg_catalog.unnest(s.setconfig) c
  where s.setrole = (select r.oid from pg_catalog.pg_roles r where r.rolname = 'authenticator')
    and s.setdatabase in (0, (select d.oid from pg_catalog.pg_database d where d.datname = pg_catalog.current_database()))
    and c like 'pgrst.db_pre_request=%'
  order by s.setdatabase desc limit 1;
  return jsonb_build_object(
    'flag', coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'auth_gate'), false),
    'pre_request', v_pre,
    'reads_sessions', v_sessions, 'reads_factors', v_factors, 'error', v_err,
    'policies', (select count(*) from pg_catalog.pg_policies p where p.policyname = 'gimmi_access_gate'),
    'event_triggers', (select count(*) from pg_catalog.pg_trigger t where t.tgname like 'gimmi_access_%' and not t.tgisinternal),
    -- Снятие защиты через поддержку (п. 593) удаляет строки auth.mfa_factors: есть ли на это право у владельца функций.
    'deletes_factors', pg_catalog.has_table_privilege('auth.mfa_factors', 'DELETE'));
end $function$;
revoke all on function gimmi_access.selfcheck() from public, anon, authenticated;
grant execute on function gimmi_access.selfcheck() to service_role;

-- Файлы и живые обновления: то же условие правилом RLS. Только для вошедших; гостя не касается.
do $do$
declare t text;
begin
  foreach t in array array['public.messages', 'public.offers', 'public.notifications', 'public.deals', 'public.requests',
                           'public.hochu_direct_messages_v237', 'public.hochu_direct_chats_v237', 'storage.objects'] loop
    if pg_catalog.to_regclass(t) is null then continue; end if;
    execute pg_catalog.format(
      'create policy gimmi_access_gate on %s as restrictive for all to authenticated using ((select gimmi_access.allowed())) with check ((select gimmi_access.allowed()))', t);
  end loop;
end $do$;
