-- Откат 20270130157001_gimmi_closed_auction_nudge.sql: обратно только собственные изменения функций.
-- Снятые предложения, уже закрытые просьбы и отправленные уведомления остаются в истории.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $$;
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  E'  if p_action <> ''call'' then raise exception ''Неизвестное действие'' using errcode = ''22023''; end if;\n  if exists (select 1 from hochu_auction_private.auctions a where a.request_id = r.id and a.ends_at <= now()) then raise exception ''Торги завершены. Новые предложения не принимаются'' using errcode = ''55000''; end if;',
  '  if p_action <> ''call'' then raise exception ''Неизвестное действие'' using errcode = ''22023''; end if;');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  '''can_call'', g.called_at is null and not exists (select 1 from hochu_auction_private.auctions a where a.request_id = r.id and a.ends_at <= now()) and r.status = ''open''',
  '''can_call'', g.called_at is null and r.status = ''open''');
select pg_temp.patch('gimmi_absence.matches(public.requests,uuid)',
  E'where n.status = ''open'' and not n.is_hidden\n     and not exists (select 1 from hochu_auction_private.auctions a where a.request_id = n.id and a.ends_at <= now())',
  'where n.status = ''open'' and not n.is_hidden');
select pg_temp.patch('gimmi_v156_private.no_offer_tick()',
  E'and not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))\n      and not exists (select 1 from hochu_auction_private.auctions a where a.request_id = r.id and a.ends_at <= now())',
  'and not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))');
