-- Откат 20270130157000_gimmi_removed_offers.sql: обратно только собственные изменения функций.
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
select pg_temp.patch('gimmi_outbox.notice(jsonb)',
  E'  if p ->> ''title'' = ''Пора решить: выбираешь это предложение?'' and (gimmi_market.removed((p ->> ''offer'')::uuid) or not exists (select 1 from gimmi_market.holds h where h.offer_id = (p ->> ''offer'')::uuid and h.answer is distinct from false and h.reminded_at is not null and (not (p ? ''hold_until'') or h.until = (p ->> ''hold_until'')::timestamptz))) then return ''просьба придержать уже закрыта''; end if;\n  if not exists (select 1 from auth.users u where u.id = (p ->> ''user'')::uuid) then return ''аккаунта уже нет''; end if;',
  '  if not exists (select 1 from auth.users u where u.id = (p ->> ''user'')::uuid) then return ''аккаунта уже нет''; end if;');
select pg_temp.patch('gimmi_market.hold_tick()',
  '''title'', ''Пора решить: выбираешь это предложение?'', ''hold_until'', x.until,',
  '''title'', ''Пора решить: выбираешь это предложение?'',');
select pg_temp.patch('gimmi_market.hold_tick()',
  'returning h.offer_id, h.request_id, h.answer, h.until',
  'returning h.offer_id, h.request_id, h.answer');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  E'if r.created_at > now() - interval ''24 hours'' and not (exists (select 1 from public.offers o where o.request_id = r.id and gimmi_market.removed(o.id)) and not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))) then',
  'if r.created_at > now() - interval ''24 hours'' then');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  E'(r.created_at <= now() - interval ''24 hours'' or (exists (select 1 from public.offers o where o.request_id = r.id and gimmi_market.removed(o.id)) and not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id)))));',
  'r.created_at <= now() - interval ''24 hours'');');
select pg_temp.patch('gimmi_outbox.request_match(public.requests,jsonb)',
  'exists (select 1 from public.offers o where o.request_id = n.id and not gimmi_market.removed(o.id))',
  'exists (select 1 from public.offers o where o.request_id = n.id)');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  'count(*) from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))',
  'count(*) from public.offers o where o.request_id = r.id)');
select pg_temp.patch('gimmi_v156_private.matching_sellers(uuid)',
  'o.request_id = r.id and o.seller_id = s.seller_id and not gimmi_market.removed(o.id))',
  'o.request_id = r.id and o.seller_id = s.seller_id)');
select pg_temp.patch('gimmi_v156_private.no_offer_tick()',
  'not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))',
  'not exists (select 1 from public.offers o where o.request_id = r.id)');
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  'and gimmi_market.offer_open(mo.id) and not gimmi_market.removed(mo.id)) else null end)',
  'and gimmi_market.offer_open(mo.id)) else null end)');
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  'left join public.offers o on o.request_id=r.id and not gimmi_market.removed(o.id) and not exists',
  'left join public.offers o on o.request_id=r.id and not exists');
select pg_temp.patch('public.gimmi_offer_counts_v158(uuid[])',
  '  left join public.offers o on o.request_id = r.id and not gimmi_market.removed(o.id) and not exists',
  '  left join public.offers o on o.request_id = r.id and not exists');
select pg_temp.patch('public.gimmi_offer_price_answer(uuid,boolean)',
  E'  v_hold := exists (select 1 from gimmi_market.holds h where h.offer_id = o.id);\n  v_was_removed := gimmi_market.removed(o.id);\n  v_leader := o.id = (select x.id from public.offers x where x.request_id = r.id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id) order by x.price,x.created_at,x.id limit 1);\n  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at = now() where offer_id = o.id;\n  if not p_ok and not v_was_removed then\n    v_suffix := hochu_auction_private.successor_notice(r.id,o.id,r.buyer_id,v_leader);\n    perform gimmi_ops_v151.enqueue(''outbox:notice'', jsonb_build_object(''user'',r.buyer_id,''offer'',o.id,''request'',r.id,''title'',''Предложение уже не в силе'',''body'',''Продавец ответил, что предложение уже не в силе.'' || case when v_hold then '' Обещание придержать снято.'' else '''' end || v_suffix));\n  end if;',
  '  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at = now() where offer_id = o.id;');
select pg_temp.patch('public.gimmi_offer_price_answer(uuid,boolean)',
  'v_until timestamptz; v_hold boolean; v_leader boolean; v_was_removed boolean; v_suffix text;',
  'v_until timestamptz;');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  '''. Выбрать это предложение нельзя, переписка сохранена.'' || case when v_hold then '' Обещание придержать снято.'' else '''' end || v_suffix',
  '''. Выбрать это предложение нельзя, переписка сохранена.''');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  E'  v_suffix := hochu_auction_private.successor_notice(r.id,o.id,r.buyer_id,v_leader);\n  perform gimmi_ops_v151.enqueue(''outbox:notice''',
  '  perform gimmi_ops_v151.enqueue(''outbox:notice''');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  E'  v_hold := exists (select 1 from gimmi_market.holds h where h.offer_id = o.id);\n  v_leader := o.id = (select x.id from public.offers x where x.request_id = r.id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id) order by x.price,x.created_at,x.id limit 1);\n  insert into gimmi_market.price_asks as p',
  '  insert into gimmi_market.price_asks as p');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  'a gimmi_market.price_asks%rowtype; v_hold boolean; v_leader boolean; v_suffix text;',
  'a gimmi_market.price_asks%rowtype;');
select pg_temp.patch('hochu_auction_private.state(uuid)',
  E'   when gimmi_market.removed(own.id) then ''offer_removed''\n   when not public.gimmi_offer_visible_v151(own.id) then ''review''',
  '   when not public.gimmi_offer_visible_v151(own.id) then ''review''');
select pg_temp.patch('hochu_auction_private.counts(uuid,uuid,uuid)',
  E'    and not gimmi_market.removed(p_offer)\n    and public.gimmi_offer_visible_v151(p_offer)',
  '    and public.gimmi_offer_visible_v151(p_offer)');
select pg_temp.patch('gimmi_market.hold_tick()',
  E'       and not gimmi_market.removed(o.id)\n       and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = o.id and f.active);',
  '       and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = o.id and f.active);');
select pg_temp.patch('public.gimmi_offer_hold(uuid,text,timestamptz,text)',
  E'  if gimmi_market.removed(o.id) then raise exception ''Предложение снято'' using errcode = ''55000''; end if;\n  select * into h from gimmi_market.holds where offer_id = o.id;',
  '  select * into h from gimmi_market.holds where offer_id = o.id;');
-- Маркер одноразового уведомления оставляем под RLS — при повторной установке не тревожим продавца вторично.
-- Закрытые просьбы и удалённые устаревшие задания не восстанавливаем: обещание уже снято.
drop trigger close_removed_hold on gimmi_market.price_asks;
drop function gimmi_market.close_removed_hold();
drop function hochu_auction_private.successor_notice(uuid,uuid,uuid,boolean);
drop function gimmi_market.removed(uuid);
