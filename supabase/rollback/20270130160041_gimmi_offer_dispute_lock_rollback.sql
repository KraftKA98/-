set local lock_timeout = '2s';
create or replace function gimmi_market.offer_photo_mutable(p_offer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_request uuid;
begin
  select o.request_id into v_request from public.offers o where o.id = p_offer;
  if v_request is null then return; end if;
  perform 1 from public.requests r where r.id = v_request for update;
  if exists (select 1 from public.deals d where d.request_id = v_request and d.status is distinct from 'cancelled') then
    raise exception 'После выбора продавца фотографии предложения менять нельзя' using errcode = '55000';
  end if;
end $$;
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)',
 $old$if gimmi_market.offer_protection(o.id) = 'chosen' then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode = '55000';
  elsif gimmi_market.offer_protection(o.id) = 'claim' then
    raise exception 'По этому предложению может быть открыт спор: фото и условия пока не меняются' using errcode = '55000';
  end if;$old$,
 $new$if exists (select 1 from public.deals d where d.request_id = o.request_id and d.status is distinct from 'cancelled') then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode = '55000';
  end if;$new$);
drop function gimmi_market.offer_protection(uuid);
