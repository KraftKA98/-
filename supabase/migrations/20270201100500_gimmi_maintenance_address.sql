-- Аудит 164.3.136. MIG-019: «новый адрес» в режиме работ. Сайт переехал — открытые вкладки старого сайта показывают
-- «ГИММИ переехал» и кнопку, а не вечное «чуть позже». Адрес задаёт только владелец, только пока идут работы; кончились работы — стирается.
set local lock_timeout = '2s';

alter table gimmi_maintenance.state add column moved_to text
  constraint state_moved_to_https check (char_length(moved_to) <= 200 and moved_to ~ '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9](/[A-Za-z0-9._~-]*)*$');

create or replace function gimmi_maintenance.forget_address() returns trigger
language plpgsql security definer set search_path = '' as $$ begin new.moved_to := null; return new; end $$;
revoke all on function gimmi_maintenance.forget_address() from public, anon, authenticated;
create trigger forget_address before update on gimmi_maintenance.state for each row when (not new.enabled) execute function gimmi_maintenance.forget_address();

create or replace function public.gimmi_maintenance_status() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('enabled',enabled,'until_at',until_at,'changed_at',changed_at,'overdue',enabled and until_at < now(),'moved_to',moved_to) from gimmi_maintenance.state where singleton
$$;

-- Пустая строка — убрать адрес.
create or replace function public.gimmi_maintenance_address(p_url text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if gimmi_v156_private.admin_level() is distinct from 'owner' then
    raise exception 'Только владелец может менять режим работ' using errcode = '42501';
  end if;
  begin
    update gimmi_maintenance.state set moved_to = v_url, changed_at = now() where singleton and enabled;
  exception when check_violation then
    raise exception 'Нужен адрес вида https://gimmi.ru — без пробелов, вопросов и решёток' using errcode = '22023';
  end;
  if not found then raise exception 'Новый адрес задают, пока идут работы' using errcode = '55000'; end if;
  return public.gimmi_maintenance_status();
end $$;
revoke all on function public.gimmi_maintenance_address(text) from public, anon, authenticated;
grant execute on function public.gimmi_maintenance_address(text) to authenticated;
