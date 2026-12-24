-- ГИММИ 164.3.87 (аудит, п. 113, шаг 4): прежние имена функций панели владельца уходят из public.
-- С 164.3.85 сайт вызывает только gimmi_control и gimmi_ops_admin; прежние четыре функции остаются их частями,
-- но из браузера больше не вызываются: переезжают в gimmi_core, право вызова у authenticated отозвано.
-- Поведение, проверки администратора и владельца — без изменений.
alter function public.gimmi_control_v156(text, jsonb) set schema gimmi_core;
alter function gimmi_core.gimmi_control_v156(text, jsonb) rename to gimmi_control_market;
alter function public.gimmi_control_v157(text, jsonb) set schema gimmi_core;
alter function gimmi_core.gimmi_control_v157(text, jsonb) rename to gimmi_control_today;
alter function public.gimmi_ops_admin_v151(text, jsonb) set schema gimmi_core;
alter function gimmi_core.gimmi_ops_admin_v151(text, jsonb) rename to gimmi_ops_tasks;
alter function public.gimmi_ops_admin_v157(text, jsonb) set schema gimmi_core;
alter function gimmi_core.gimmi_ops_admin_v157(text, jsonb) rename to gimmi_ops_rules;
revoke all on function gimmi_core.gimmi_control_market(text, jsonb), gimmi_core.gimmi_control_today(text, jsonb),
  gimmi_core.gimmi_ops_tasks(text, jsonb), gimmi_core.gimmi_ops_rules(text, jsonb) from public, anon, authenticated;

create or replace function public.gimmi_control(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if p_action in ('today', 'concierge', 'concierge_log', 'sellers', 'retention') then
    return gimmi_core.gimmi_control_today(p_action, p_data);
  end if;
  return gimmi_core.gimmi_control_market(p_action, p_data);
end $function$;
revoke all on function public.gimmi_control(text, jsonb) from public, anon;
grant execute on function public.gimmi_control(text, jsonb) to authenticated;

create or replace function public.gimmi_ops_admin(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if p_action in ('state', 'rule') then
    return gimmi_core.gimmi_ops_rules(p_action, p_data);
  end if;
  return gimmi_core.gimmi_ops_tasks(p_action, p_data);
end $function$;
revoke all on function public.gimmi_ops_admin(text, jsonb) from public, anon;
grant execute on function public.gimmi_ops_admin(text, jsonb) to authenticated;
