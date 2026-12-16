-- ГИММИ 156: безопасность и обслуживание базы по итогам аудита (AUD-002, AUD-028, AUD-029, AUD-030, AUD-031).
-- Откат: supabase/rollback/20270110090000_gimmi_security_db_v156_rollback.sql

-- AUD-002. Служебная проверка секрета push-уведомлений: только для сервера.
-- Секрет сравнивается по SHA-256 (одинаковая длина и время сравнения), вызвать функцию с публичным ключом больше нельзя.
-- Edge-функция gimi-push-v67 (версия 3) обращается к ней служебным ключом.
create or replace function public.gimi_push_hook_v67(p_secret text, p_gone text[] default '{}'::text[])
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v text;
begin
  select value into v from gimi_private.push_config_v67 where key = 'hook_secret';
  if v is null or p_secret is null or length(p_secret) > 512
     or pg_catalog.sha256(convert_to(p_secret, 'UTF8')) <> pg_catalog.sha256(convert_to(v, 'UTF8')) then
    return false;
  end if;
  if coalesce(array_length(p_gone, 1), 0) > 0 then
    delete from gimi_private.push_subscriptions_v67 where endpoint = any(p_gone[1:50]);
  end if;
  return true;
end $function$;
revoke all on function public.gimi_push_hook_v67(text, text[]) from public, anon, authenticated;
grant execute on function public.gimi_push_hook_v67(text, text[]) to service_role;

-- AUD-028. Журнал pg_cron: задача диспетчера, подготовленная в 151 и выключенная до одобрения, включается.
-- Удаляет записи старше 7 дней порциями по 50 000. Раз в час: накопленный хвост (~176 тыс. строк) уйдёт за несколько часов,
-- дальше каждый проход удаляет около 60 строк.
update gimmi_ops_v151.tasks
   set enabled = true, every = interval '1 hour', next_run_at = now(),
       description = 'Журнал pg_cron: удаление записей старше 7 дней порциями по 50 000 (включено в 156, AUD-028)'
 where name = 'gimmi-cron-log-cleanup-v151';

-- AUD-029. Сам диспетчер должен оставаться ежеминутным: по минутам работают сроки желаний, групп и аукционов.
-- Реже запускается самая тяжёлая минутная задача — HTTP-пинок функции удаления аккаунтов (каждый вызов — запрос pg_net
-- и строка журнала): раз в 5 минут вместо каждой минуты. Удаление аккаунта завершается не позже чем через 5 минут.
update gimmi_ops_v151.tasks set every = interval '5 minutes'
 where name = 'hochu-account-deletion-v31' and every = interval '1 minute';

-- AUD-030. Realtime: клиент подписывается только на messages, offers, notifications, deals, requests,
-- hochu_direct_messages_v237 и gimi_population_v57. Таблицы групп «Вместе дешевле» (участники и ставки) из публикации
-- убираются: на них никто не подписан, а каждая их запись разбирается сервером Realtime.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['hochu_crowd_bids_v200', 'hochu_crowd_members_v200'] loop
      if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime drop table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- AUD-031. Индексы на внешние ключи без индекса (советник производительности).
do $$
declare r record;
begin
  for r in select * from (values
      ('bids_seller_idx_v156', 'gimmi_pure.bids', 'seller'),
      ('onec_sessions_integration_idx_v156', 'gimmi_v151_biz.onec_sessions', 'integration_id'),
      ('programs_network_idx_v156', 'gimmi_v151_biz.programs', 'network'),
      ('rules_section_idx_v156', 'gimmi_v151_safety.rules', 'section'),
      ('rules_updated_by_idx_v156', 'gimmi_v151_safety.rules', 'updated_by')) v(idx, tbl, col)
  loop
    if to_regclass(r.tbl) is not null then
      execute format('create index if not exists %I on %s (%I)', r.idx, r.tbl, r.col);
    end if;
  end loop;
end $$;
