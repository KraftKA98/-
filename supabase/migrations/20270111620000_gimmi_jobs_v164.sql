-- ГИММИ 164.3.68 (аудит, п. 084): список применённых миграций для сверки GitHub ↔ Supabase в CI.
-- Вызывает только серверная функция gimmi-jobs (по пропуску GitHub OIDC); гостю и вошедшему недоступна.
-- Возвращает лишь метки и имена миграций — те же, что лежат в открытом репозитории. На стенде без журнала — null.
-- Откат: supabase/rollback/20270111620000_gimmi_jobs_v164_rollback.sql
create or replace function public.gimmi_applied_migrations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_list jsonb;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    return null;
  end if;
  execute 'select coalesce(jsonb_agg(jsonb_build_object(''version'', version, ''name'', name) order by version), ''[]''::jsonb) from supabase_migrations.schema_migrations' into v_list;
  return v_list;
end;
$function$;

comment on function public.gimmi_applied_migrations() is 'ГИММИ 164.3.68: метки применённых миграций для сверки в CI (только service_role через gimmi-jobs)';
revoke all on function public.gimmi_applied_migrations() from public, anon, authenticated;
grant execute on function public.gimmi_applied_migrations() to service_role;
