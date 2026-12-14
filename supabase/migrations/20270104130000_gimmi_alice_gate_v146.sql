-- ГИМИ v146: проверка секретного адреса вебхука по отпечатку токена. Сам токен в базе и в репозитории не хранится.
alter table gimi_v146_private.settings add column webhook_hash text;
create function public.gimi_alice_gate_v146(p_hash text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gimi_v146_private.service_only();
  return exists (select 1 from gimi_v146_private.settings where webhook_hash is not null and webhook_hash = p_hash);
end $$;
revoke all on function public.gimi_alice_gate_v146(text) from public, anon, authenticated;
grant execute on function public.gimi_alice_gate_v146(text) to service_role;
