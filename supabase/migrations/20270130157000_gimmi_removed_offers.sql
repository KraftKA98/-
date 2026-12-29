-- Аудит 900–902: снятое предложение остаётся в истории, но не в живых ответах, обещаниях и итогах торгов.
set local lock_timeout = '2s';

create function gimmi_market.removed(p_offer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from gimmi_market.price_asks where offer_id = p_offer and answer is false)
$$;
revoke all on function gimmi_market.removed(uuid) from public, anon, authenticated;

-- Починить уже существующие записи; историю предложений и отправленные прежде уведомления не удаляем.
delete from gimmi_market.holds h where gimmi_market.removed(h.offer_id);
delete from gimmi_ops_v151.jobs j where j.kind = 'outbox:notice' and j.status in ('pending','failed')
  and j.payload->>'title' = 'Пора решить: выбираешь это предложение?'
  and exists (select 1 from gimmi_market.price_asks p where p.offer_id::text = j.payload->>'offer' and p.answer is false);

-- Новые отказы закрывают просьбу, а возвращённое предложение можно придержать заново.
create function gimmi_market.close_removed_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.answer is false then
    delete from gimmi_market.holds h where h.offer_id = new.offer_id;
    delete from gimmi_ops_v151.jobs j where j.kind = 'outbox:notice' and j.status in ('pending','failed')
      and j.payload->>'title' = 'Пора решить: выбираешь это предложение?' and j.payload->>'offer' = new.offer_id::text;
  end if;
  if (tg_op = 'INSERT' and new.answer is false) or (tg_op = 'UPDATE' and (old.answer is false) is distinct from (new.answer is false)) then
    update hochu_auction_private.auctions a set revision = revision + 1
     where a.request_id = (select o.request_id from public.offers o where o.id = new.offer_id);
  end if;
  return new;
end $$;
revoke all on function gimmi_market.close_removed_hold() from public, anon, authenticated;
create trigger close_removed_hold after insert or update of answer on gimmi_market.price_asks
for each row execute function gimmi_market.close_removed_hold();

-- Патчим ровно ожидаемые места актуальных функций; при расхождении миграция останавливается целиком.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $$;

select pg_temp.patch('public.gimmi_offer_hold(uuid,text,timestamptz,text)',
  '  select * into h from gimmi_market.holds where offer_id = o.id;',
  E'  if gimmi_market.removed(o.id) then raise exception ''Предложение снято'' using errcode = ''55000''; end if;\n  select * into h from gimmi_market.holds where offer_id = o.id;');
select pg_temp.patch('gimmi_market.hold_tick()',
  '       and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = o.id and f.active);',
  E'       and not gimmi_market.removed(o.id)\n       and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = o.id and f.active);');
select pg_temp.patch('hochu_auction_private.counts(uuid,uuid,uuid)',
  '    and public.gimmi_offer_visible_v151(p_offer)',
  E'    and not gimmi_market.removed(p_offer)\n    and public.gimmi_offer_visible_v151(p_offer)');
select pg_temp.patch('hochu_auction_private.state(uuid)',
  '   when not public.gimmi_offer_visible_v151(own.id) then ''review''',
  E'   when gimmi_market.removed(own.id) then ''offer_removed''\n   when not public.gimmi_offer_visible_v151(own.id) then ''review''');

-- Лидер сменился после окончания торгов. У каждого следующего предложения — максимум одно такое уведомление.
create table if not exists hochu_auction_private.successor_notices (
  offer_id uuid primary key references public.offers(id) on delete cascade
);
alter table hochu_auction_private.successor_notices enable row level security;
revoke all on table hochu_auction_private.successor_notices from public, anon, authenticated;
create function hochu_auction_private.successor_notice(p_request uuid, p_offer uuid, p_buyer uuid, p_was_leader boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare nxt public.offers%rowtype;
begin
  if not exists (select 1 from hochu_auction_private.auctions a where a.request_id = p_request and a.ends_at <= clock_timestamp()) then return ''; end if;
  select * into nxt from public.offers o where o.request_id = p_request
    and hochu_auction_private.counts(o.id,o.seller_id,p_buyer)
    order by o.price,o.created_at,o.id limit 1;
  if nxt.id is null then return ' Доступных ставок больше нет.'; end if;
  if p_was_leader then
    insert into hochu_auction_private.successor_notices (offer_id) values (nxt.id) on conflict do nothing;
    if found then
      insert into public.notifications (recipient_id,request_id,offer_id,title,body)
      values (nxt.seller_id,p_request,nxt.id,'Победитель торгов отказался','Теперь лучшая цена твоя. Окончательный выбор делает покупатель.');
    end if;
  end if;
  return ' Лучшая цена сейчас — ' || gimmi_market.rub(nxt.price) || '.';
end $$;
revoke all on function hochu_auction_private.successor_notice(uuid,uuid,uuid,boolean) from public, anon, authenticated;

select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  'a gimmi_market.price_asks%rowtype;',
  'a gimmi_market.price_asks%rowtype; v_hold boolean; v_leader boolean; v_suffix text;');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  '  insert into gimmi_market.price_asks as p',
  E'  v_hold := exists (select 1 from gimmi_market.holds h where h.offer_id = o.id);\n  v_leader := o.id = (select x.id from public.offers x where x.request_id = r.id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id) order by x.price,x.created_at,x.id limit 1);\n  insert into gimmi_market.price_asks as p');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  '  perform gimmi_ops_v151.enqueue(''outbox:notice''',
  E'  v_suffix := hochu_auction_private.successor_notice(r.id,o.id,r.buyer_id,v_leader);\n  perform gimmi_ops_v151.enqueue(''outbox:notice''');
select pg_temp.patch('public.gimmi_offer_withdraw(uuid,text)',
  '''. Выбрать это предложение нельзя, переписка сохранена.''',
  '''. Выбрать это предложение нельзя, переписка сохранена.'' || case when v_hold then '' Обещание придержать снято.'' else '''' end || v_suffix');

-- Ответ «уже не в силе» и возврат предложения проходят тот же общий фильтр.
select pg_temp.patch('public.gimmi_offer_price_answer(uuid,boolean)',
  'v_until timestamptz;',
  'v_until timestamptz; v_hold boolean; v_leader boolean; v_was_removed boolean; v_suffix text;');
select pg_temp.patch('public.gimmi_offer_price_answer(uuid,boolean)',
  '  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at = now() where offer_id = o.id;',
  E'  v_hold := exists (select 1 from gimmi_market.holds h where h.offer_id = o.id);\n  v_was_removed := gimmi_market.removed(o.id);\n  v_leader := o.id = (select x.id from public.offers x where x.request_id = r.id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id) order by x.price,x.created_at,x.id limit 1);\n  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at = now() where offer_id = o.id;\n  if not p_ok and not v_was_removed then\n    v_suffix := hochu_auction_private.successor_notice(r.id,o.id,r.buyer_id,v_leader);\n    perform gimmi_ops_v151.enqueue(''outbox:notice'', jsonb_build_object(''user'',r.buyer_id,''offer'',o.id,''request'',r.id,''title'',''Предложение уже не в силе'',''body'',''Продавец ответил, что предложение уже не в силе.'' || case when v_hold then '' Обещание придержать снято.'' else '''' end || v_suffix));\n  end if;');

select pg_temp.patch('public.gimmi_offer_counts_v158(uuid[])',
  '  left join public.offers o on o.request_id = r.id and not exists',
  '  left join public.offers o on o.request_id = r.id and not gimmi_market.removed(o.id) and not exists');
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  'left join public.offers o on o.request_id=r.id and not exists',
  'left join public.offers o on o.request_id=r.id and not gimmi_market.removed(o.id) and not exists');
select pg_temp.patch('hochu_guidance_private.api(text,jsonb)',
  'and gimmi_market.offer_open(mo.id)) else null end)',
  'and gimmi_market.offer_open(mo.id) and not gimmi_market.removed(mo.id)) else null end)');
select pg_temp.patch('gimmi_v156_private.no_offer_tick()',
  'not exists (select 1 from public.offers o where o.request_id = r.id)',
  'not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))');
select pg_temp.patch('gimmi_v156_private.matching_sellers(uuid)',
  'o.request_id = r.id and o.seller_id = s.seller_id)',
  'o.request_id = r.id and o.seller_id = s.seller_id and not gimmi_market.removed(o.id))');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  'count(*) from public.offers o where o.request_id = r.id)',
  'count(*) from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))');
select pg_temp.patch('gimmi_outbox.request_match(public.requests,jsonb)',
  'exists (select 1 from public.offers o where o.request_id = n.id)',
  'exists (select 1 from public.offers o where o.request_id = n.id and not gimmi_market.removed(o.id))');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  'r.created_at <= now() - interval ''24 hours'');',
  E'(r.created_at <= now() - interval ''24 hours'' or (exists (select 1 from public.offers o where o.request_id = r.id and gimmi_market.removed(o.id)) and not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id)))));');
select pg_temp.patch('public.gimmi_no_offer_v156(text,jsonb)',
  'if r.created_at > now() - interval ''24 hours'' then',
  E'if r.created_at > now() - interval ''24 hours'' and not (exists (select 1 from public.offers o where o.request_id = r.id and gimmi_market.removed(o.id)) and not exists (select 1 from public.offers o where o.request_id = r.id and not gimmi_market.removed(o.id))) then');
-- Уже взятая диспетчером задача тоже не должна отправить устаревшее напоминание.
select pg_temp.patch('gimmi_market.hold_tick()',
  'returning h.offer_id, h.request_id, h.answer',
  'returning h.offer_id, h.request_id, h.answer, h.until');
select pg_temp.patch('gimmi_market.hold_tick()',
  '''title'', ''Пора решить: выбираешь это предложение?'',',
  '''title'', ''Пора решить: выбираешь это предложение?'', ''hold_until'', x.until,');
select pg_temp.patch('gimmi_outbox.notice(jsonb)',
  '  if not exists (select 1 from auth.users u where u.id = (p ->> ''user'')::uuid) then return ''аккаунта уже нет''; end if;',
  E'  if p ->> ''title'' = ''Пора решить: выбираешь это предложение?'' and (gimmi_market.removed((p ->> ''offer'')::uuid) or not exists (select 1 from gimmi_market.holds h where h.offer_id = (p ->> ''offer'')::uuid and h.answer is distinct from false and h.reminded_at is not null and (not (p ? ''hold_until'') or h.until = (p ->> ''hold_until'')::timestamptz))) then return ''просьба придержать уже закрыта''; end if;\n  if not exists (select 1 from auth.users u where u.id = (p ->> ''user'')::uuid) then return ''аккаунта уже нет''; end if;');
