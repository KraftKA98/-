-- 915/877: корпоративные файлы и запись условий нельзя обойти вторым RPC.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_corp_save_v145(uuid,jsonb)', $old$select * into r from public.requests where id = p_request;$old$, $new$select * into r from public.requests where id = p_request for update;$new$);
select pg_temp.patch('public.gimi_corp_save_v145(uuid,jsonb)', $old$  if r.status <> 'open' then$old$, $new$  if gimmi_v157_private.gimmi_consent_off(a) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;
  if exists(select 1 from public.deals d where d.request_id=r.id and d.status is distinct from 'cancelled') then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode='55000';
  end if;
  if r.status <> 'open' then$new$);
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)', $old$perform 1 from public.requests r where r.id = o.request_id for update;$old$, $new$if gimmi_v157_private.gimmi_consent_off(a) then
    raise exception 'Ты отозвал согласие. Чтобы продолжить, прими его снова или удали аккаунт' using errcode='42501',hint='consent_revoked';
  end if;
  perform 1 from public.requests r where r.id = o.request_id for update;$new$);
