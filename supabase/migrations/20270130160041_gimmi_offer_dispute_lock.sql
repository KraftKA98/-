-- 950: защищаем доказательства только по тому предложению, которое было выбрано.
set local lock_timeout = '2s';
create or replace function gimmi_market.offer_protection(p_offer uuid)
returns text language sql stable security definer set search_path = '' as $$
 select case
   when exists(select 1 from public.deals d where d.offer_id=p_offer and d.status is distinct from 'cancelled') then 'chosen'
   when exists(select 1 from public.deals d where d.offer_id=p_offer and (
     exists(select 1 from hochu_growth_private.cases c where c.deal_id=d.id and c.status='open')
     or (d.status='cancelled' and coalesce(
       (select e.created_at from hochu_workspace_private.events e where e.deal_id=d.id and e.stage='cancelled' order by e.id desc limit 1),
       (select f.updated_at from hochu_workspace_private.flow f where f.deal_id=d.id and f.stage='cancelled')) > now()-interval '14 days')
   )) then 'claim'
 end
$$;
revoke all on function gimmi_market.offer_protection(uuid) from public,anon,authenticated;
create or replace function gimmi_market.offer_photo_mutable(p_offer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_request uuid; v_protection text;
begin
 select o.request_id into v_request from public.offers o where o.id=p_offer;
 if v_request is null then return; end if;
 perform 1 from public.requests r where r.id=v_request for update;
 v_protection:=gimmi_market.offer_protection(p_offer);
 if v_protection='chosen' then
   raise exception 'После выбора продавца фотографии предложения менять нельзя' using errcode='55000';
 elsif v_protection='claim' then
   raise exception 'По этому предложению может быть открыт спор: фото и условия пока не меняются' using errcode='55000';
 end if;
end $$;
revoke all on function gimmi_market.offer_photo_mutable(uuid) from public,anon,authenticated;
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)',
 $old$if exists (select 1 from public.deals d where d.request_id = o.request_id and d.status is distinct from 'cancelled') then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode = '55000';
  end if;$old$,
 $new$if gimmi_market.offer_protection(o.id) = 'chosen' then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode = '55000';
  elsif gimmi_market.offer_protection(o.id) = 'claim' then
    raise exception 'По этому предложению может быть открыт спор: фото и условия пока не меняются' using errcode = '55000';
  end if;$new$);
