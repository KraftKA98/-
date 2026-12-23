-- ГИММИ 164.3.85 (аудит, п. 113, шаг 3): у панели владельца одна функция данных и одна функция обслуживания вместо пар v156/v157 и v151/v157.
-- Прежние функции пока остаются: их вызывают страницы, открытые до обновления. Следующий выпуск убирает их из public.
-- Доступ не меняется: право администратора и владельца проверяют сами части.
create or replace function public.gimmi_control(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if p_action in ('today', 'concierge', 'concierge_log', 'sellers', 'retention') then
    return public.gimmi_control_v157(p_action, p_data);
  end if;
  return public.gimmi_control_v156(p_action, p_data);
end $function$;
revoke all on function public.gimmi_control(text, jsonb) from public, anon;
grant execute on function public.gimmi_control(text, jsonb) to authenticated;
comment on function public.gimmi_control(text, jsonb) is 'ГИММИ 164 (п. 113): панель владельца — «Сегодня», ручной подбор, продавцы, удержание, воронка, источники, оценки, состояние, фото';

create or replace function public.gimmi_ops_admin(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
begin
  if p_action in ('state', 'rule') then
    return public.gimmi_ops_admin_v157(p_action, p_data);
  end if;
  return public.gimmi_ops_admin_v151(p_action, p_data);
end $function$;
revoke all on function public.gimmi_ops_admin(text, jsonb) from public, anon;
grant execute on function public.gimmi_ops_admin(text, jsonb) to authenticated;
comment on function public.gimmi_ops_admin(text, jsonb) is 'ГИММИ 164 (п. 113): обслуживание — фоновые задачи, копии, сроки хранения';
