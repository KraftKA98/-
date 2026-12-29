set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_growth_private.can_deal(uuid)', $new$or (public.hochu_is_admin() and public.hochu_account_active_v10() and hochu_growth_private.staff_deal_context(p_deal))$new$, $old$or (public.hochu_is_admin() and public.hochu_account_active_v10())$old$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $new$elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid; perform hochu_growth_private.log_deal_view(id,p->>'reason');$new$, $old$elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;$old$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $new$elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;
  if p_action='protection_get' then perform hochu_growth_private.log_deal_view(id,p->>'reason');
  elsif not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;$new$, $old$elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;$old$);
select pg_temp.patch('public.gimi_data_export_v144()', $new$where c.target_id = v and c.deal_id is null order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотры моих сделок модераторами', coalesce((select jsonb_agg(jsonb_build_object('дата',x.at,'сделка',x.deal_id) order by x.at)
          from (select c.at,c.deal_id from gimmi_v156_private.card_views c where c.target_id=v and c.deal_id is not null order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотренные желания'$new$, $old$where c.target_id = v order by c.at desc limit 2000) x), '[]'::jsonb),
    'Просмотренные желания'$old$);

drop function hochu_growth_private.log_deal_view(uuid,text);
drop function hochu_growth_private.staff_deal_context(uuid);
-- История просмотров остаётся в журнале при откате.
alter table gimmi_v156_private.card_views drop column deal_id, drop column reason;
