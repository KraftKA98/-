-- Откат миграции 20270110090000_gimmi_security_db_v156.sql.
-- ВНИМАНИЕ: перед возвратом права anon на gimi_push_hook_v67 нужно вернуть edge-функцию gimi-push-v67 к версии 2
-- (ключ SUPABASE_ANON_KEY) — или оставить версию 3: со служебным ключом она работает при любых правах.
create or replace function public.gimi_push_hook_v67(p_secret text, p_gone text[] default '{}'::text[])
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v text;
begin
  select value into v from gimi_private.push_config_v67 where key = 'hook_secret';
  if v is null or p_secret is null or v <> p_secret then return false; end if;
  if coalesce(array_length(p_gone, 1), 0) > 0 then
    delete from gimi_private.push_subscriptions_v67 where endpoint = any(p_gone);
  end if;
  return true;
end $function$;
revoke all on function public.gimi_push_hook_v67(text, text[]) from public;
grant execute on function public.gimi_push_hook_v67(text, text[]) to anon, service_role;

update gimmi_ops_v151.tasks set enabled = false, every = interval '1 day',
       description = 'Журнал pg_cron: удаление записей старше 7 дней порциями по 50 000 (ВЫКЛЮЧЕНО до одобрения)'
 where name = 'gimmi-cron-log-cleanup-v151';
update gimmi_ops_v151.tasks set every = interval '1 minute' where name = 'hochu-account-deletion-v31';

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['hochu_crowd_bids_v200', 'hochu_crowd_members_v200'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

drop index if exists gimmi_pure.bids_seller_idx_v156;
drop index if exists gimmi_v151_biz.onec_sessions_integration_idx_v156;
drop index if exists gimmi_v151_biz.programs_network_idx_v156;
drop index if exists gimmi_v151_safety.rules_section_idx_v156;
drop index if exists gimmi_v151_safety.rules_updated_by_idx_v156;
