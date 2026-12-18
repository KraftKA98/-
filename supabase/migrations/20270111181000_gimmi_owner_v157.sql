-- ГИММИ 157.10 · CL2-ADM-07 (части 4–5) и CL2-ADM-02 (пилотная ниша).
-- 1) gimmi_owner_v157('usage'): занятое место базы и хранилища к лимитам бесплатного тарифа (500 МБ и 1 ГБ),
--    вызовы функций с сервера за последние часы (журнал pg_net) и ошибки фоновых задач за сутки.
-- 2) Раз в сутки задача диспетчера сверяет место с лимитами и при 70 % и выше присылает уведомление администраторам.
-- 3) Пилотная ниша: владелец выбирает категорию, желания этой категории помечаются в очереди «Без предложений».
-- Откат: supabase/rollback/20270111181000_gimmi_owner_v157_rollback.sql

create schema if not exists gimmi_own157_private;
revoke all on schema gimmi_own157_private from public, anon, authenticated;

create table if not exists gimmi_own157_private.settings (
  key text primary key check (key in ('pilot_niche')),
  value text not null check (char_length(value) between 1 and 80),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
comment on table gimmi_own157_private.settings is 'CL2-ADM-02: настройки владельца (пилотная ниша).';

create or replace function gimmi_own157_private.usage() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_db bigint := pg_database_size(current_database()); v_st bigint := 0; v_http int; v_http_err int;
begin
  begin
    select coalesce(sum((o.metadata->>'size')::bigint), 0) into v_st from storage.objects o;
  exception when others then v_st := null;
  end;
  if to_regclass('net._http_response') is not null then
    execute 'select count(*)::int, count(*) filter (where status_code is null or status_code >= 400)::int from net._http_response'
      into v_http, v_http_err;
  end if;
  return jsonb_build_object(
    'db_bytes', v_db, 'db_limit', 500 * 1024 * 1024,
    'storage_bytes', v_st, 'storage_limit', 1024 * 1024 * 1024,
    'http_calls', v_http, 'http_errors', v_http_err,
    'task_errors_24h', (select count(*) from gimmi_ops_v151.log l where l.at > now() - interval '24 hours' and l.status = 'error'));
end $$;
revoke all on function gimmi_own157_private.usage() from public, anon, authenticated;

-- Ежедневная сверка с лимитами: уведомление администраторам при 70 % и выше.
create or replace function gimmi_own157_private.check_limits() returns int
language plpgsql security definer set search_path = '' as $$
declare u jsonb := gimmi_own157_private.usage(); n int := 0; v_pct int;
begin
  v_pct := round(100.0 * (u->>'db_bytes')::bigint / (u->>'db_limit')::bigint);
  if v_pct >= 70 and gimmi_ops_v151.alert('limits-db-v157', 'База заполнена на ' || v_pct || ' %',
       'Занято ' || round((u->>'db_bytes')::bigint / 1048576.0) || ' МБ из 500 МБ бесплатного тарифа. Открой CONTROL → Здоровье.') then n := n + 1; end if;
  if (u->>'storage_bytes') is not null then
    v_pct := round(100.0 * (u->>'storage_bytes')::bigint / (u->>'storage_limit')::bigint);
    if v_pct >= 70 and gimmi_ops_v151.alert('limits-storage-v157', 'Хранилище фото заполнено на ' || v_pct || ' %',
         'Занято ' || round((u->>'storage_bytes')::bigint / 1048576.0) || ' МБ из 1 ГБ бесплатного тарифа. Открой CONTROL → Здоровье.') then n := n + 1; end if;
  end if;
  return n;
end $$;
revoke all on function gimmi_own157_private.check_limits() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, description)
values ('gimmi-limits-v157', 'gimmi_own157_private.check_limits()', interval '1 day', 80, true, '2026-01-01 03:41:00+00',
        'CL2-ADM-07: сверить место базы и хранилища с лимитами тарифа, при 70 % — уведомить администраторов')
on conflict (name) do nothing;

create or replace function public.gimmi_owner_v157(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_level text := gimmi_v156_private.admin_level(); v_val text;
begin
  p_data := coalesce(p_data, '{}'::jsonb);
  if p_action = 'usage' then
    return gimmi_own157_private.usage();
  elsif p_action = 'niche' then
    return jsonb_build_object('niche', (select s.value from gimmi_own157_private.settings s where s.key = 'pilot_niche'));
  elsif p_action = 'niche_set' then
    if v_level <> 'owner' then raise exception 'Пилотную нишу выбирает владелец' using errcode = '42501'; end if;
    v_val := nullif(btrim(coalesce(p_data->>'niche', '')), '');
    if v_val is null then
      delete from gimmi_own157_private.settings where key = 'pilot_niche';
    else
      insert into gimmi_own157_private.settings (key, value, updated_by) values ('pilot_niche', left(v_val, 80), auth.uid())
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
    end if;
    return jsonb_build_object('niche', v_val);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;
revoke all on function public.gimmi_owner_v157(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_owner_v157(text, jsonb) to authenticated;
comment on function public.gimmi_owner_v157(text, jsonb) is 'CL2-ADM-07/02: место к лимитам тарифа, пилотная ниша. Доступ — через admin_level().';
