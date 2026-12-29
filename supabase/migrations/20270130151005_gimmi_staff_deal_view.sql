-- 916: только связанное обращение, либо причина владельца, с журналом просмотра.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

alter table gimmi_v156_private.card_views add column deal_id uuid, add column reason text check (char_length(reason) <= 500);
create function hochu_growth_private.staff_deal_context(p_deal uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.deals d where d.id = p_deal and (
      exists(select 1 from hochu_growth_private.cases c where c.deal_id = d.id)
      or exists(select 1 from public.hochu_reports r where r.reporter_id in (d.buyer_id, d.seller_id)
        and ((r.target_type='deal' and r.target_id=d.id) or (r.target_type='offer' and r.target_id=d.offer_id)
          or (r.target_type='request' and r.target_id=d.request_id)))
      or exists(select 1 from gimi_v123_private.deal_tickets t where t.deal_id=d.id and t.owner_id in (d.buyer_id,d.seller_id))
    )
  )
$$;
revoke all on function hochu_growth_private.staff_deal_context(uuid) from public, anon, authenticated;

-- Log one line per affected participant in the existing journal; a user sees exactly one line for each such access.
create function hochu_growth_private.log_deal_view(p_deal uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); d public.deals; why text;
begin
  select * into d from public.deals where id = p_deal;
  if a is null or not found then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if a in (d.buyer_id,d.seller_id) then return; end if;
  if not (public.hochu_account_active_v10() and (public.hochu_is_admin() or exists(select 1 from public.hochu_owners o where o.user_id=a))) then
    raise exception 'Сделка недоступна' using errcode = '42501';
  end if;
  if hochu_growth_private.staff_deal_context(p_deal) then
    why := 'Спор, жалоба или обращение по сделке';
  elsif exists(select 1 from public.hochu_owners o where o.user_id=a) then
    why := btrim(coalesce(p_reason,''));
    if char_length(why) not between 5 and 500 then
      raise exception 'Укажи причину просмотра сделки' using errcode = '42501', hint = 'owner_deal_reason';
    end if;
  else
    raise exception 'Сделка недоступна' using errcode = '42501';
  end if;
  insert into gimmi_v156_private.card_views(admin_id,target_id,deal_id,reason)
    select a, x, p_deal, why from (select distinct unnest(array[d.buyer_id,d.seller_id]) as x) t where x is not null;
end $$;
revoke all on function hochu_growth_private.log_deal_view(uuid,text) from public, anon, authenticated;
select pg_temp.patch('hochu_growth_private.can_deal(uuid)', $old$or (public.hochu_is_admin() and public.hochu_account_active_v10())$old$, $new$or (public.hochu_is_admin() and public.hochu_account_active_v10() and hochu_growth_private.staff_deal_context(p_deal))$new$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $old$elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;$old$, $new$elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid; perform hochu_growth_private.log_deal_view(id,p->>'reason');$new$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $old$elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;$old$, $new$elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;
  if p_action='protection_get' then perform hochu_growth_private.log_deal_view(id,p->>'reason');
  elsif not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;$new$);
select pg_temp.patch('public.gimi_data_export_v144()', $old$where c.target_id = v order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотренные желания'$old$, $new$where c.target_id = v and c.deal_id is null order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотры моих сделок модераторами', coalesce((select jsonb_agg(jsonb_build_object('дата',x.at,'сделка',x.deal_id) order by x.at)
          from (select c.at,c.deal_id from gimmi_v156_private.card_views c where c.target_id=v and c.deal_id is not null order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотренные желания'$new$);
