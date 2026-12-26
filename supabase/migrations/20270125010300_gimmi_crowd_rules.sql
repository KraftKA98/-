-- Новый аудит, пп. 459 и 590: совместная покупка считается по порогу продавца, ложная цена её не срывает.
--
-- п. 459. Было: один отказ отменял покупку для всех, «состоялась» — только если ответили все до одного; после отмены
--   вступление в группу и новая цена падали с ошибкой (на предложение разрешалась одна сделка за всё время).
--   Стало: покупка состоялась, если к сроку согласных не меньше порога продавца; раньше срока — когда ответили все.
--   Если набрать порог уже нельзя (осталось меньше людей, чем нужно) — подтверждение закрывается сразу, группа набирает
--   дальше. Отменённый запуск не мешает новому: вступление, новая цена и повторный ручной запуск работают; сам сайт ту
--   же цену второй раз не запускает.
-- п. 590. Было: цену 1 ₽ мог поставить кто угодно, включая человека из чёрного списка организатора; она становилась
--   лучшей, и сделку по ней открывал сам шутник — сколько угодно раз.
--   Стало: чёрный список организатора действует на ставку и на открытие сделки; цена ниже трети желаемой лучшей не
--   считается, сама не запускается, и подтверждение по ней открывает только организатор; организатор может закрыть
--   предложение с причиной; после двух несостоявшихся подтверждений продавец в этой группе сделку больше не открывает;
--   свою цену продавец исправляет повторной отправкой, пока её не подтверждают.
-- п. 472 (часть): после состоявшейся покупки набор закрыт — вступить и предложить цену нельзя.
--
-- Совместимость: выложенный сайт читает прежние поля; новые (low, done, closed_bids, total_count…) не мешают.
-- Откат: supabase/rollback/20270125010300_gimmi_crowd_rules_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

create schema if not exists gimmi_crowd;
revoke all on schema gimmi_crowd from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_crowd', 'market', 'cascade', 'Совместные покупки: правила цен, подтверждений и уведомлений')
on conflict (schema_name) do nothing;

-- Закрытое организатором предложение остаётся в базе (история), но в группе не участвует.
alter table public.hochu_crowd_bids_v200 add column if not exists closed_at timestamptz, add column if not exists closed_reason text;
alter table public.hochu_crowd_bids_v200 drop constraint if exists hochu_crowd_bids_closed_check;
alter table public.hochu_crowd_bids_v200 add constraint hochu_crowd_bids_closed_check
  check ((closed_at is null) = (closed_reason is null) and char_length(closed_reason) <= 300);

-- На одно предложение — сколько угодно запусков подтверждения (одновременно в группе по-прежнему идёт только одно).
alter table public.hochu_crowd_deals_v210 drop constraint if exists hochu_crowd_deals_v210_bid_id_key;
create index if not exists hochu_crowd_deals_bid_idx on public.hochu_crowd_deals_v210 (bid_id);

-- Состояние предложения в группе: ok — участвует; low — цена ниже трети желаемой (ждёт организатора);
-- closed — закрыто организатором; blocked — продавец и организатор в чёрном списке друг у друга; gone — продавец
-- заблокирован или удаляется. В группах «Вместе дешевле» организатора нет: там только ok и gone.
create or replace function gimmi_crowd.bid_state(b public.hochu_crowd_bids_v200, c public.hochu_crowd_campaigns_v200) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.hochu_suspensions s where s.user_id = b.seller_id)
      or exists (select 1 from hochu_deletion_private.markers m where m.user_id = b.seller_id) then 'gone'
    when exists (select 1 from gimmi_v151_stars.stars s where s.campaign_id = c.id) then 'ok'
    when b.closed_at is not null then 'closed'
    when hochu_workspace_private.blocked(c.creator_id, b.seller_id) then 'blocked'
    when c.wanted_price is not null and b.unit_price < c.wanted_price / 3 then 'low'
    else 'ok' end
$$;

-- Сколько подтверждений по ценам этого продавца в группе не состоялось.
create or replace function gimmi_crowd.failed(p_campaign uuid, p_seller uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.hochu_crowd_deals_v210 d
   where d.campaign_id = p_campaign and d.seller_id = p_seller and d.status in ('cancelled', 'expired')
$$;
revoke all on function gimmi_crowd.bid_state(public.hochu_crowd_bids_v200, public.hochu_crowd_campaigns_v200), gimmi_crowd.failed(uuid, uuid) from public, anon, authenticated;

-- ── п. 459: итог подтверждения — по порогу ──
create or replace function public.hochu_crowd_finalize_internal_v215(p_deal_id uuid) returns text
language plpgsql security definer set search_path to '' as $function$
declare
  v_deal public.hochu_crowd_deals_v210%rowtype;
  v_total bigint; v_confirmed bigint; v_declined bigint; v_next_status text;
begin
  select * into v_deal from public.hochu_crowd_deals_v210 where id = p_deal_id for update;
  if not found then raise exception 'Deal not found'; end if;
  if v_deal.status <> 'confirming' then return v_deal.status; end if;

  select count(*) into v_total from public.hochu_crowd_deal_buyers_v214 where deal_id = p_deal_id;
  select count(*) filter (where decision = 'confirmed'), count(*) filter (where decision = 'declined')
    into v_confirmed, v_declined
    from public.hochu_crowd_confirmations_v210 where deal_id = p_deal_id;

  if v_deal.confirmation_deadline <= now() then
    -- Срок вышел: состоялась, если согласных не меньше порога продавца; молчание — не согласие и не отказ.
    v_next_status := case when v_confirmed >= v_deal.min_buyers then 'completed' else 'expired' end;
  elsif v_total > 0 and v_confirmed + v_declined >= v_total then
    -- Ответили все: ждать срока незачем.
    v_next_status := case when v_confirmed >= v_deal.min_buyers then 'completed' else 'cancelled' end;
  elsif v_total - v_declined < v_deal.min_buyers then
    -- Порог уже не набрать: закрываем сразу, группа набирает дальше.
    v_next_status := 'cancelled';
  else
    return 'confirming';
  end if;

  update public.hochu_crowd_deals_v210 set status = v_next_status, updated_at = now()
   where id = p_deal_id and status = 'confirming';
  return v_next_status;
end;
$function$;

-- Автозапуск: только участвующие предложения, не та же цена второй раз, не продавец с двумя срывами.
create or replace function public.hochu_crowd_auto_open_internal_v212(p_campaign_id uuid) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare
  v_campaign public.hochu_crowd_campaigns_v200%rowtype;
  v_bid public.hochu_crowd_bids_v200%rowtype;
  v_members integer; v_deal_id uuid;
begin
  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id = p_campaign_id for update;
  if not found then return null; end if;
  if v_campaign.status <> 'open' or v_campaign.ends_at <= now() then return null; end if;
  if exists (select 1 from public.hochu_crowd_deals_v210
              where campaign_id = p_campaign_id and status in ('confirming', 'completed')) then
    return null;
  end if;

  select count(*)::integer into v_members from public.hochu_crowd_members_v200 where campaign_id = p_campaign_id;

  select b.* into v_bid
    from public.hochu_crowd_bids_v200 b
   where b.campaign_id = p_campaign_id
     and b.auto_open_enabled is true
     and b.min_buyers <= v_members
     and gimmi_crowd.bid_state(b, v_campaign) = 'ok'
     and gimmi_crowd.failed(p_campaign_id, b.seller_id) < 2
     -- эту же цену сайт сам второй раз не запускает: нужна новая цена или ручной запуск продавца
     and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.bid_id = b.id and d.locked_price = b.unit_price)
   order by b.unit_price asc, b.min_buyers asc, b.id asc
   limit 1;
  if not found then return null; end if;

  insert into public.hochu_crowd_deals_v210 (campaign_id, bid_id, seller_id, locked_price, min_buyers, status, confirmation_deadline)
  values (p_campaign_id, v_bid.id, v_bid.seller_id, v_bid.unit_price, v_bid.min_buyers, 'confirming', now() + interval '48 hours')
  returning id into v_deal_id;
  return v_deal_id;
end;
$function$;

-- Ручной запуск: продавец — своё предложение; организатор — предложение с ценой ниже трети желаемой.
create or replace function public.hochu_crowd_open_deal_v211(p_bid_id uuid) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := auth.uid();
  v_bid public.hochu_crowd_bids_v200%rowtype;
  v_campaign public.hochu_crowd_campaigns_v200%rowtype;
  v_state text; v_members integer; v_deal_id uuid;
begin
  if not public.hochu_account_active_v10() then raise exception 'Account suspended' using errcode = '42501'; end if;
  if v_uid is null then raise exception 'Требуется авторизация'; end if;

  select * into v_bid from public.hochu_crowd_bids_v200 where id = p_bid_id;
  if not found then raise exception 'Предложение не найдено'; end if;

  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id = v_bid.campaign_id for update;
  if not found or v_campaign.status <> 'open' or v_campaign.ends_at <= now() then raise exception 'Закупка закрыта'; end if;

  -- цену могли исправить, пока ждали замок группы
  select * into v_bid from public.hochu_crowd_bids_v200 where id = p_bid_id;
  v_state := gimmi_crowd.bid_state(v_bid, v_campaign);

  if v_bid.seller_id <> v_uid and not (v_campaign.creator_id = v_uid and v_state = 'low') then
    raise exception 'Нет прав продавца';
  end if;
  if v_state = 'closed' then raise exception 'Организатор закрыл это предложение' using errcode = '42501'; end if;
  if v_state = 'blocked' then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501'; end if;
  if v_state = 'gone' then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if v_state = 'low' and v_campaign.creator_id <> v_uid then
    raise exception 'Цена намного ниже желаемой: подтверждение по ней открывает организатор группы' using errcode = '42501';
  end if;

  if exists (select 1 from public.hochu_crowd_deals_v210
              where campaign_id = v_bid.campaign_id and status in ('confirming', 'completed')) then
    raise exception 'В этой закупке уже есть активная или завершённая сделка';
  end if;
  if gimmi_crowd.failed(v_bid.campaign_id, v_bid.seller_id) >= 2 then
    raise exception 'Два подтверждения по ценам этого продавца в группе уже не состоялись — третье открыть нельзя' using errcode = 'P0001';
  end if;

  select count(*)::integer into v_members from public.hochu_crowd_members_v200 where campaign_id = v_bid.campaign_id;
  if v_members < v_bid.min_buyers then raise exception 'Недостаточно участников'; end if;

  insert into public.hochu_crowd_deals_v210 (campaign_id, bid_id, seller_id, locked_price, min_buyers, status, confirmation_deadline)
  values (v_bid.campaign_id, v_bid.id, v_bid.seller_id, v_bid.unit_price, v_bid.min_buyers, 'confirming', now() + interval '48 hours')
  returning id into v_deal_id;
  return v_deal_id;
end;
$function$;

-- Цена продавца: чёрный список организатора; повторная отправка для того же числа покупателей — исправление цены.
create or replace function public.hochu_crowd_bid_v200(p_campaign_id uuid, p_min_buyers integer, p_unit_price numeric, p_details text default ''::text) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := auth.uid();
  v_campaign public.hochu_crowd_campaigns_v200%rowtype;
  v_old public.hochu_crowd_bids_v200%rowtype;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Account suspended' using errcode = '42501'; end if;

  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id = p_campaign_id for update;
  if not found or v_campaign.status <> 'open' or v_campaign.ends_at <= now() then
    raise exception 'Group not open' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign_id and d.status = 'completed') then
    raise exception 'Покупка уже состоялась — набор закрыт' using errcode = 'P0001';
  end if;

  if v_campaign.creator_id = v_uid
     or exists (select 1 from public.hochu_crowd_members_v200 where campaign_id = p_campaign_id and buyer_id = v_uid) then
    raise exception 'Group buyer cannot bid' using errcode = '42501';
  end if;
  if not exists (select 1 from gimmi_v151_stars.stars s where s.campaign_id = p_campaign_id)
     and hochu_workspace_private.blocked(v_campaign.creator_id, v_uid) then
    raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501';
  end if;

  if p_min_buyers not between 2 and v_campaign.target_size
     or p_unit_price is null or p_unit_price < 1 or p_unit_price > 1000000000
     or length(coalesce(p_details, '')) > 500 then
    raise exception 'Invalid offer' using errcode = '22023';
  end if;

  select * into v_old from public.hochu_crowd_bids_v200
   where campaign_id = p_campaign_id and seller_id = v_uid and min_buyers = p_min_buyers for update;
  if found then
    if v_old.closed_at is not null then
      raise exception 'Организатор закрыл твоё предложение для этого числа покупателей' using errcode = '42501';
    end if;
    if exists (select 1 from public.hochu_crowd_deals_v210 d where d.bid_id = v_old.id and d.status = 'confirming') then
      raise exception 'Эту цену сейчас подтверждают — изменить её нельзя' using errcode = '55000';
    end if;
    update public.hochu_crowd_bids_v200 set unit_price = p_unit_price, details = coalesce(p_details, '') where id = v_old.id;
    return v_old.id;
  end if;

  insert into public.hochu_crowd_bids_v200 (campaign_id, seller_id, min_buyers, unit_price, details)
  values (p_campaign_id, v_uid, p_min_buyers, p_unit_price, coalesce(p_details, ''))
  returning id into v_id;
  return v_id;
end;
$function$;

-- Организатор закрывает предложение с причиной: оно уходит из группы, идущее по нему подтверждение отменяется,
-- и сайт сразу пробует запустить следующее подходящее предложение.
create or replace function public.gimmi_crowd_close_bid(p_bid_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_bid public.hochu_crowd_bids_v200%rowtype;
  v_campaign public.hochu_crowd_campaigns_v200%rowtype;
  v_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  v_cancelled integer; v_next uuid;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode = '42501'; end if;
  select * into v_bid from public.hochu_crowd_bids_v200 where id = p_bid_id;
  if not found then raise exception 'Предложение не найдено' using errcode = '42501'; end if;
  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id = v_bid.campaign_id for update;
  if v_campaign.creator_id is distinct from v_uid
     or exists (select 1 from gimmi_v151_stars.stars s where s.campaign_id = v_campaign.id) then
    raise exception 'Закрыть предложение может только организатор группы' using errcode = '42501';
  end if;
  select * into v_bid from public.hochu_crowd_bids_v200 where id = p_bid_id for update;
  if v_bid.closed_at is not null then raise exception 'Это предложение уже закрыто' using errcode = '55000'; end if;
  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.bid_id = p_bid_id and d.status = 'completed') then
    raise exception 'По этому предложению покупка уже состоялась' using errcode = '55000';
  end if;
  if char_length(v_reason) not between 5 and 300 then
    raise exception 'Напиши причину: от 5 до 300 знаков' using errcode = '22023';
  end if;

  update public.hochu_crowd_deals_v210 set status = 'cancelled', updated_at = now()
   where bid_id = p_bid_id and status = 'confirming';
  get diagnostics v_cancelled = row_count;
  update public.hochu_crowd_bids_v200 set closed_at = now(), closed_reason = v_reason, auto_open_enabled = false where id = p_bid_id;

  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),
    left('В совместной покупке «' || v_campaign.title || '» закрыто твоё предложение ' || gimmi_market.rub(v_bid.unit_price)
      || ' за штуку от ' || v_bid.min_buyers || ' покупателей. Причина: ' || v_reason || '.', 1000)
   where exists (select 1 from auth.users u where u.id = v_bid.seller_id)
     and not hochu_workspace_private.blocked(v_uid, v_bid.seller_id);

  -- следующее подходящее предложение запускается сразу (если его ещё не запустило изменение строки выше)
  perform public.hochu_crowd_auto_open_internal_v212(v_campaign.id);
  select d.id into v_next from public.hochu_crowd_deals_v210 d where d.campaign_id = v_campaign.id and d.status = 'confirming';
  return jsonb_build_object('closed', true, 'deal_cancelled', v_cancelled > 0, 'next_deal_id', v_next);
end $$;
revoke all on function public.gimmi_crowd_close_bid(uuid, text) from public, anon;
grant execute on function public.gimmi_crowd_close_bid(uuid, text) to authenticated;

-- Чтение группы: лучшая цена и «следующая скидка» — только по участвующим предложениям; закрытые видят
-- организатор и автор; done — покупка состоялась, набор закрыт.
create or replace function hochu_crowd_media_private.row_json(c public.hochu_crowd_campaigns_v200, details boolean default true) returns jsonb
language sql stable security definer set search_path to '' as $function$
 with m as (select count(*) n from public.hochu_crowd_members_v200 where campaign_id = c.id),
 live as materialized (select b.*, gimmi_crowd.bid_state(b, c) state from public.hochu_crowd_bids_v200 b where b.campaign_id = c.id),
 best as (select min(b.unit_price) price from live b, m where b.state = 'ok' and b.min_buyers <= m.n)
 select jsonb_build_object('id',c.id,'title',c.title,'category',c.category,'city',c.city,'description',c.description,'target_size',c.target_size,'ends_at',c.ends_at,'status',c.status,'created_at',c.created_at,'wanted_price',c.wanted_price,'image_paths',c.image_paths,
 'creator',coalesce(c.creator_id=auth.uid(),false),'joined',exists(select 1 from public.hochu_crowd_members_v200 x where x.campaign_id=c.id and x.buyer_id=auth.uid()),'members',(select n from m),
 'best_price',(select price from best),
 'next_discount',(select jsonb_build_object('unit_price',b.unit_price,'min_buyers',b.min_buyers,'missing',b.min_buyers-m.n,'saving',case when best.price is not null then best.price-b.unit_price else null end) from live b cross join m cross join best where b.state='ok' and b.min_buyers>m.n and (best.price is null or b.unit_price<best.price) order by b.min_buyers,b.unit_price,b.id limit 1),
 'bids',case when details then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'seller_id',b.seller_id,'min_buyers',b.min_buyers,'unit_price',b.unit_price,'details',b.details,'created_at',b.created_at,'auto_open_enabled',b.auto_open_enabled,'low',b.state='low') order by b.unit_price,b.min_buyers) from live b where b.state in('ok','low')),'[]'::jsonb) else '[]'::jsonb end,
 'done',exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=c.id and d.status='completed'),
 'closed_bids',case when details and auth.uid() is not null then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'min_buyers',b.min_buyers,'unit_price',b.unit_price,'reason',b.closed_reason,'closed_at',b.closed_at,'mine',b.seller_id=auth.uid()) order by b.closed_at desc) from live b where b.state='closed' and auth.uid() in(c.creator_id,b.seller_id)),'[]'::jsonb) else '[]'::jsonb end)
$function$;

-- Лента групп: состоявшаяся покупка в открытых не показывается.
select pg_temp.patch('hochu_crowd_media_private.api(text,jsonb)',
  $$case when p_action='feed' then x.status='open' and x.ends_at>clock_timestamp() else$$,
  $$case when p_action='feed' then x.status='open' and x.ends_at>clock_timestamp() and not exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=x.id and d.status='completed') else$$);

-- «Новая доступная цена»: только по участвующим предложениям.
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  $$  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers <= v_count
  ORDER BY$$,
  $$  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers <= v_count
    AND (SELECT gimmi_crowd.bid_state(b, c) FROM public.hochu_crowd_campaigns_v200 c WHERE c.id = p_campaign_id) = 'ok'
  ORDER BY$$);
select pg_temp.patch('public.hochu_crowd_bid_event_v203()',
  $$    AND b.id <> NEW.id
    AND b.min_buyers <= v_count;$$,
  $$    AND b.id <> NEW.id
    AND b.min_buyers <= v_count
    AND (SELECT gimmi_crowd.bid_state(b, c) FROM public.hochu_crowd_campaigns_v200 c WHERE c.id = NEW.campaign_id) = 'ok';$$);

-- п. 472: после состоявшейся покупки вступить нельзя.
select pg_temp.patch('public.hochu_crowd_membership_v200(uuid,boolean)',
  $$  IF p_join THEN
$$,
  $$  IF p_join THEN

    IF EXISTS (SELECT 1 FROM public.hochu_crowd_deals_v210 d WHERE d.campaign_id = p_campaign_id AND d.status = 'completed')
       AND NOT EXISTS (SELECT 1 FROM public.hochu_crowd_members_v200 x WHERE x.campaign_id = p_campaign_id AND x.buyer_id = v_uid) THEN
      RAISE EXCEPTION 'Покупка уже состоялась — набор закрыт' USING ERRCODE = 'P0001';
    END IF;
$$);

-- п. 459: экран подтверждения — сколько человек в составе, сколько не ответило, закрыто ли предложение организатором.
select pg_temp.patch('public.hochu_crowd_deal_status_v213(uuid)',
  $$    'declined_count', v_declined
  );$$,
  $$    'declined_count', v_declined,
    'total_count', (SELECT count(*) FROM public.hochu_crowd_deal_buyers_v214 b WHERE b.deal_id = v_deal.id),
    'bid_closed', EXISTS (SELECT 1 FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_deal.bid_id AND b.closed_at IS NOT NULL),
    'failed_count', gimmi_crowd.failed(v_deal.campaign_id, v_deal.seller_id)
  );$$);
