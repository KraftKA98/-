-- Аудит 164.3.118, п. 842: продавец изменил цену в совместной покупке — участники узнают.
-- Раньше сообщение было одно на предложение: 5 000 → 3 000 → 8 000 ₽, а человек помнит 5 000. Теперь:
--   • каждая правка записывается (gimmi_crowd.price_moves) — на странице «было → стало» с датой;
--   • участникам — итог: лучшая доступная группе цена против той, о которой им говорили в последний раз. Правки подряд ждут 10 минут,
--     не чаще одного сообщения в 3 часа на группу; цена вернулась — не пишем;
--   • о новой цене («Совместная покупка: новая цена») сообщает прежний путь, второй раз о ней не пишем.
set local lock_timeout = '2s';

create table gimmi_crowd.price_moves (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.hochu_crowd_campaigns_v200 (id) on delete cascade,
  bid_id uuid not null references public.hochu_crowd_bids_v200 (id) on delete cascade,
  was numeric(12,2) not null,
  price numeric(12,2) not null,
  at timestamptz not null default now()
);
comment on table gimmi_crowd.price_moves is 'П. 842: правки цены продавцом в совместной покупке; хранится последние 20 на предложение, людей в строке нет';
create index price_moves_campaign_idx on gimmi_crowd.price_moves (campaign_id, id);
create index price_moves_bid_idx on gimmi_crowd.price_moves (bid_id, id);
create table gimmi_crowd.price_news (
  campaign_id uuid primary key references public.hochu_crowd_campaigns_v200 (id) on delete cascade,
  known numeric(12,2) not null,
  told_at timestamptz
);
comment on table gimmi_crowd.price_news is 'П. 842: какую цену участники группы знают и когда им писали об изменении';
alter table gimmi_crowd.price_moves enable row level security;
alter table gimmi_crowd.price_news enable row level security;
revoke all on table gimmi_crowd.price_moves, gimmi_crowd.price_news from public, anon, authenticated;
create policy deny_clients on gimmi_crowd.price_moves for all to anon, authenticated using (false) with check (false);
create policy deny_clients on gimmi_crowd.price_news for all to anon, authenticated using (false) with check (false);

-- Лучшая цена, для которой людей уже хватает; p_bid и p_price — «как было бы», если у предложения другая цена.
create function gimmi_crowd.best_price(c public.hochu_crowd_campaigns_v200, p_bid uuid default null, p_price numeric default null)
returns numeric language sql stable security definer set search_path = '' as $function$
  select min(case when b.id = p_bid then p_price else b.unit_price end) from public.hochu_crowd_bids_v200 b
   where b.campaign_id = c.id and gimmi_crowd.bid_state(b, c) = 'ok'
     and b.min_buyers <= (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = c.id)
$function$;

create function gimmi_crowd.price_moved(c public.hochu_crowd_campaigns_v200, p_bid uuid, p_was numeric)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_now numeric; v_before numeric; v_best numeric; v_told timestamptz;
begin
  select b.unit_price into v_now from public.hochu_crowd_bids_v200 b where b.id = p_bid;
  if v_now is null or v_now = p_was then return; end if;
  insert into gimmi_crowd.price_moves (campaign_id, bid_id, was, price) values (c.id, p_bid, p_was, v_now);
  delete from gimmi_crowd.price_moves m where m.bid_id = p_bid
     and m.id <= (select x.id from gimmi_crowd.price_moves x where x.bid_id = p_bid order by x.id desc offset 20 limit 1);
  if gimmi_v151_stars.is_star(c.id) then return; end if;  -- «Вместе дешевле» пишет участникам само
  v_before := gimmi_crowd.best_price(c, p_bid, p_was); v_best := gimmi_crowd.best_price(c);
  if v_before is null or v_best is null or v_before = v_best then return; end if;
  insert into gimmi_crowd.price_news (campaign_id, known) values (c.id, v_before) on conflict do nothing;
  select n.told_at into v_told from gimmi_crowd.price_news n where n.campaign_id = c.id;
  perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('campaign', c.id, 'event', 'price'),
    greatest(now() + interval '10 minutes', v_told + interval '3 hours'), 'crowd-price:' || c.id);
end $function$;

create function gimmi_crowd.price_tell(p_campaign uuid)
returns text language plpgsql security definer set search_path = '' as $function$
declare c public.hochu_crowd_campaigns_v200; n gimmi_crowd.price_news; v_best numeric; v_bid public.hochu_crowd_bids_v200; v_last timestamptz; b record; v_sent integer := 0; v_down boolean;
begin
  select * into c from public.hochu_crowd_campaigns_v200 x where x.id = p_campaign for update;
  if c.id is null or c.status <> 'open' or c.ends_at <= now() or c.hidden_at is not null then return 'набор закончен'; end if;
  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in ('confirming', 'completed')) then return 'цену уже подтверждают'; end if;
  select * into n from gimmi_crowd.price_news x where x.campaign_id = c.id for update;
  v_best := gimmi_crowd.best_price(c);
  if n.campaign_id is null or v_best is null or v_best = n.known then return 'цена прежняя'; end if;
  select * into v_bid from public.hochu_crowd_bids_v200 x where x.campaign_id = c.id and x.unit_price = v_best and gimmi_crowd.bid_state(x, c) = 'ok' order by x.min_buyers, x.id limit 1;
  select max(m.at) into v_last from gimmi_crowd.price_moves m where m.campaign_id = c.id;
  v_down := v_best < n.known;
  -- вступившие после правки видели уже новую цену
  for b in select m.buyer_id from public.hochu_crowd_members_v200 m where m.campaign_id = c.id and (v_last is null or m.joined_at <= v_last)
             and not hochu_workspace_private.blocked(m.buyer_id, v_bid.seller_id) loop
    if gimmi_crowd.tell(b.buyer_id, 'Совместная покупка: цена ' || case when v_down then 'снизилась' else 'выросла' end,
      'Цена ' || case when v_down then 'снизилась: ' else 'выросла: ' end || gimmi_market.rub(v_best) || ' вместо ' || gimmi_market.rub(n.known) || '.'
        || case when v_down then '' else ' Можно остаться или выйти.' end || ' «' || c.title || '», за штуку от ' || gimmi_crowd.people(v_bid.min_buyers) || '.', c.id, null, 'price') then v_sent := v_sent + 1; end if;
  end loop;
  update gimmi_crowd.price_news x set known = v_best, told_at = now() where x.campaign_id = c.id;
  return 'уведомлений: ' || v_sent;
end $function$;
revoke all on function gimmi_crowd.best_price(public.hochu_crowd_campaigns_v200, uuid, numeric), gimmi_crowd.price_moved(public.hochu_crowd_campaigns_v200, uuid, numeric), gimmi_crowd.price_tell(uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.hochu_crowd_bid_v200(uuid,integer,numeric,text)',
  E'    perform gimmi_crowd.late(v_campaign, v_old.id);\n    return v_old.id;', E'    perform gimmi_crowd.price_moved(v_campaign, v_old.id, v_old.unit_price);  -- п. 842\n    perform gimmi_crowd.late(v_campaign, v_old.id);\n    return v_old.id;');
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  E'  WITH sent AS (\n', E'  UPDATE gimmi_crowd.price_news n SET known = v_bid.unit_price WHERE n.campaign_id = p_campaign_id;  -- п. 842: об этой цене говорим здесь\n  WITH sent AS (\n');
select pg_temp.patch('gimmi_crowd.notify_group(jsonb)',
  E'  elsif p->>''event'' = ''late'' then\n', E'  elsif p->>''event'' = ''price'' then\n    return gimmi_crowd.price_tell(c.id);  -- п. 842\n  elsif p->>''event'' = ''late'' then\n');
select pg_temp.patch('hochu_crowd_media_private.row_json(public.hochu_crowd_campaigns_v200,boolean)',
  E' ''done'',exists(', E' ''price_moves'',case when details then coalesce((select jsonb_agg(jsonb_build_object(''bid'',x.bid_id,''was'',x.was,''price'',x.price,''at'',x.at) order by x.id desc) from (select distinct on(m.bid_id) m.* from gimmi_crowd.price_moves m join live b on b.id=m.bid_id and b.state in(''ok'',''low'') where m.campaign_id=c.id order by m.bid_id,m.id desc) x),''[]''::jsonb) else ''[]''::jsonb end,\n ''done'',exists(');
