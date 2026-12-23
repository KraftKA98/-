-- Откат 20270111810000_gimmi_old_names_v164: четыре функции возвращаются в public под прежними именами.
alter function gimmi_core.gimmi_control_market(text, jsonb) rename to gimmi_control_v156;
alter function gimmi_core.gimmi_control_v156(text, jsonb) set schema public;
alter function gimmi_core.gimmi_control_today(text, jsonb) rename to gimmi_control_v157;
alter function gimmi_core.gimmi_control_v157(text, jsonb) set schema public;
alter function gimmi_core.gimmi_ops_tasks(text, jsonb) rename to gimmi_ops_admin_v151;
alter function gimmi_core.gimmi_ops_admin_v151(text, jsonb) set schema public;
alter function gimmi_core.gimmi_ops_rules(text, jsonb) rename to gimmi_ops_admin_v157;
alter function gimmi_core.gimmi_ops_admin_v157(text, jsonb) set schema public;
grant execute on function public.gimmi_control_v156(text, jsonb), public.gimmi_control_v157(text, jsonb),
  public.gimmi_ops_admin_v151(text, jsonb), public.gimmi_ops_admin_v157(text, jsonb) to authenticated;
create or replace function public.gimmi_control(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if p_action in ('today', 'concierge', 'concierge_log', 'sellers', 'retention') then
    return public.gimmi_control_v157(p_action, p_data);
  end if;
  return public.gimmi_control_v156(p_action, p_data);
end $function$;
create or replace function public.gimmi_ops_admin(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if p_action in ('state', 'rule') then
    return public.gimmi_ops_admin_v157(p_action, p_data);
  end if;
  return public.gimmi_ops_admin_v151(p_action, p_data);
end $function$;
