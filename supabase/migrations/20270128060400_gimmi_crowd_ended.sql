-- ГИММИ: аудит 116, п. 675 — сбор закончился: итог словами и второй шанс.
-- Было: срок вышел — тишина, продлить нельзя. Стало:
--  1) задача gimmi-crowd-ended раз в пять минут берёт вышедший срок один раз: участникам, организатору и продавцам с ценой — по одному сообщению;
--  2) gimmi_crowd_extend(группа) — организатор продлевает закончившийся сбор на неделю, не больше трёх раз;
--  3) две недели после срока продавец может предложить цену на тех, кто собрался; организатору — «есть цена, продли сбор»;
--  4) карточка группы отдаёт зрителю can_extend и can_offer; «группа набирает дальше» в итоге подтверждения — только пока срок идёт.
-- Совместимость: выложенный сайт новых полей не читает и новую функцию не вызывает. Группы, закончившиеся раньше, не рассылаются.

-- Окончания сбора: строка — срок группы, по которому итог уже разослан (или решено не слать). Личных данных нет.
set local lock_timeout = '2s';
create table if not exists gimmi_crowd.ends (
  campaign_id uuid not null references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  ends_at timestamptz not null,
  seen_at timestamptz not null default now(),
  extended_at timestamptz,            -- организатор продлил сбор после этого срока
  primary key (campaign_id, ends_at)
);
alter table gimmi_crowd.ends enable row level security;
revoke all on table gimmi_crowd.ends from public, anon, authenticated;
drop policy if exists deny_clients on gimmi_crowd.ends;
create policy deny_clients on gimmi_crowd.ends for all to anon, authenticated using (false) with check (false);
-- Группы, которые закончились до этого выпуска: сообщение о них опоздало бы, поэтому помечаем без рассылки.
insert into gimmi_crowd.ends (campaign_id, ends_at) select id, ends_at from public.hochu_crowd_campaigns_v200 where ends_at <= now() on conflict do nothing;

-- Сбор закончился сам: срок вышел, покупка не состоялась и подтверждение не идёт.
create or replace function gimmi_crowd.over(c public.hochu_crowd_campaigns_v200)
returns boolean language sql stable security definer set search_path = '' as $function$
  select c.status = 'open' and c.ends_at <= now() and not gimmi_v151_stars.is_star(c.id)
    and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in ('confirming', 'completed'))
$function$;

-- Две недели после срока продавец может предложить цену на тех, кто уже собрался: подтвердить её можно, когда организатор продлит сбор.
create or replace function gimmi_crowd.late_ok(c public.hochu_crowd_campaigns_v200, p_min integer)
returns boolean language sql stable security definer set search_path = '' as $function$
  select gimmi_crowd.over(c) and c.ends_at > now() - interval '14 days'
    and p_min <= (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = c.id)
$function$;

create or replace function gimmi_crowd.late(c public.hochu_crowd_campaigns_v200, p_bid uuid)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  if c.ends_at > now() then return; end if;
  perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('campaign', c.id, 'event', 'late', 'bid', p_bid), now(), 'crowd-late:' || p_bid);
end $function$;

-- Почему продлить нельзя; null — можно.
create or replace function gimmi_crowd.extend_refusal(c public.hochu_crowd_campaigns_v200)
returns text language sql stable security definer set search_path = '' as $function$
  select case
    when c.ends_at > now() and c.status = 'open' then 'Сбор ещё идёт: продлить можно, когда срок выйдет'
    when not gimmi_crowd.over(c) then 'Продлить нельзя: идёт подтверждение или покупка уже состоялась'
    when c.ends_at <= now() - interval '30 days' then 'Прошло больше месяца — собери группу заново'
    when (select count(*) from gimmi_crowd.ends e where e.campaign_id = c.id and e.extended_at is not null) >= 3 then 'Сбор уже продлевали три раза — собери группу заново'
  end
$function$;

create or replace function public.gimmi_crowd_extend(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v uuid := auth.uid(); c public.hochu_crowd_campaigns_v200; v_no text; v_end timestamptz := now() + interval '7 days';
begin
  if v is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode = '42501'; end if;
  select * into c from public.hochu_crowd_campaigns_v200 where id = p_campaign_id for update;
  if not found or c.creator_id <> v then raise exception 'Продлить сбор может только организатор группы' using errcode = '42501'; end if;
  v_no := gimmi_crowd.extend_refusal(c);
  if v_no is not null then raise exception '%', v_no using errcode = 'P0001'; end if;
  insert into gimmi_crowd.ends (campaign_id, ends_at, extended_at) values (c.id, c.ends_at, now())
  on conflict (campaign_id, ends_at) do update set extended_at = excluded.extended_at;
  update public.hochu_crowd_campaigns_v200 set ends_at = v_end where id = c.id;
  -- людей для чьей-то цены уже хватает: автозапуск, где он включён, или уведомление продавцу
  if public.hochu_crowd_auto_open_internal_v212(c.id) is null then perform gimmi_crowd.ready(c.id); end if;
  return jsonb_build_object('ends_at', v_end);
end $function$;
comment on function public.gimmi_crowd_extend(uuid) is 'Аудит 116, п. 675: организатор продлевает закончившийся сбор на неделю, не больше трёх раз.';
revoke all on function public.gimmi_crowd_extend(uuid) from public, anon;
grant execute on function public.gimmi_crowd_extend(uuid) to authenticated, service_role;

-- Фоновая проверка: каждый вышедший срок берётся один раз. Если подтверждение ещё идёт — ждём его итога; если оно закончилось
-- после срока (или покупка состоялась), люди уже получили итог подтверждения, второго сообщения нет.
create or replace function gimmi_crowd.end_due()
returns integer language plpgsql security definer set search_path = '' as $function$
declare c record; n integer := 0;
begin
  for c in select x.id, x.ends_at from public.hochu_crowd_campaigns_v200 x
            where x.status = 'open' and x.ends_at <= now() and not exists (select 1 from gimmi_crowd.ends e where e.campaign_id = x.id and e.ends_at = x.ends_at)
              and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = x.id and d.status = 'confirming')
            order by x.ends_at limit 200 for update skip locked loop
    insert into gimmi_crowd.ends (campaign_id, ends_at) values (c.id, c.ends_at) on conflict do nothing;
    if not found or gimmi_v151_stars.is_star(c.id) or exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id
         and (d.status = 'completed' or d.updated_at >= c.ends_at)) then continue; end if;
    perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('campaign', c.id, 'event', 'ended', 'ends_at', c.ends_at), now(),
      'crowd-ended:' || c.id || ':' || extract(epoch from c.ends_at)::bigint);
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function gimmi_crowd.over(public.hochu_crowd_campaigns_v200), gimmi_crowd.late_ok(public.hochu_crowd_campaigns_v200, integer),
  gimmi_crowd.late(public.hochu_crowd_campaigns_v200, uuid), gimmi_crowd.extend_refusal(public.hochu_crowd_campaigns_v200), gimmi_crowd.end_due() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_crowd.notify(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.hochu_crowd_deals_v210; c public.hochu_crowd_campaigns_v200;
  v_event text := p->>'event'; v_by uuid := nullif(p->>'by', '')::uuid;
  v_total integer; v_yes integer; v_no integer; v_sent integer := 0; v_price text; v_until text; v_seller text; v_closed boolean; v_next text;
  b record;
begin
  if p ? 'campaign' then return gimmi_crowd.notify_group(p); end if;
  select * into d from public.hochu_crowd_deals_v210 where id = (p->>'deal')::uuid;
  if not found then return 'подтверждения уже нет'; end if;
  select * into c from public.hochu_crowd_campaigns_v200 where id = d.campaign_id;
  if exists (select 1 from gimmi_v151_stars.stars s where s.campaign_id = c.id) then return 'группа «Вместе дешевле»: свои уведомления'; end if;
  select count(*) into v_total from public.hochu_crowd_deal_buyers_v214 where deal_id = d.id;
  select count(*) filter (where decision = 'confirmed'), count(*) filter (where decision = 'declined') into v_yes, v_no
    from public.hochu_crowd_confirmations_v210 where deal_id = d.id;
  v_price := gimmi_market.rub(d.locked_price) || ' за штуку';
  v_until := gimmi_crowd.when_text(d.confirmation_deadline);
  v_next := case when c.ends_at > now() then 'Группа набирает дальше.' else 'Срок набора вышел: организатор может продлить его на странице группы.' end;

  if v_event = 'opened' then
    if d.status <> 'confirming' then return 'подтверждение уже закрыто'; end if;
    for b in select x.buyer_id from public.hochu_crowd_deal_buyers_v214 x where x.deal_id = d.id
               and not exists (select 1 from public.hochu_crowd_confirmations_v210 k where k.deal_id = d.id and k.buyer_id = x.buyer_id) loop
      if gimmi_crowd.tell(b.buyer_id, 'Подтверди совместную покупку до ' || v_until,
        '«' || c.title || '»: ' || v_price || ', если согласятся не меньше ' || gimmi_crowd.people(d.min_buyers)
        || '. Подтверди или откажись на странице группы. ГИММИ деньги не списывает.', c.id, d.id, 'opened') then v_sent := v_sent + 1; end if;
    end loop;
    if v_by is distinct from d.seller_id then
      if gimmi_crowd.tell(d.seller_id, 'Открыто подтверждение совместной покупки: ' || c.title,
        'По твоей цене ' || v_price || ' в группе «' || c.title || '», в составе ' || gimmi_v151_stars.word_buyers(v_total)
        || '. Ответы принимаются до ' || v_until || '.', c.id, d.id, 'opened_seller') then v_sent := v_sent + 1; end if;
    end if;

  elsif v_event = 'remind' then
    if d.status <> 'confirming' or d.confirmation_deadline <= now() then return 'подтверждение уже закрыто'; end if;
    for b in select x.buyer_id from public.hochu_crowd_deal_buyers_v214 x where x.deal_id = d.id
               and not exists (select 1 from public.hochu_crowd_confirmations_v210 k where k.deal_id = d.id and k.buyer_id = x.buyer_id) loop
      if gimmi_crowd.tell(b.buyer_id, 'Совместная покупка ждёт твоего ответа до ' || v_until,
        '«' || c.title || '»: ' || v_price || '. Подтвердили ' || v_yes || ', нужно не меньше ' || d.min_buyers
        || '. Без ответа ты в покупку не попадёшь.', c.id, d.id, 'remind') then v_sent := v_sent + 1; end if;
    end loop;

  elsif v_event = 'done' then
    if d.status = 'confirming' then return 'подтверждение ещё идёт'; end if;
    select p2.display_name into v_seller from public.profiles p2 where p2.id = d.seller_id;
    v_closed := exists (select 1 from public.hochu_crowd_bids_v200 x where x.id = d.bid_id and x.closed_at is not null);
    for b in select x.buyer_id, (select k.decision from public.hochu_crowd_confirmations_v210 k where k.deal_id = d.id and k.buyer_id = x.buyer_id) decision
               from public.hochu_crowd_deal_buyers_v214 x where x.deal_id = d.id loop
      if gimmi_crowd.tell(b.buyer_id,
        case when d.status = 'completed' then 'Совместная покупка состоялась: ' else 'Совместная покупка не состоялась: ' end || c.title,
        case when d.status = 'completed' then
          'Состоялась: ' || gimmi_v151_stars.word_buyers(v_yes) || ', ' || v_price || '.'
          || case when b.decision = 'confirmed' then ' Продавец — ' || coalesce(nullif(btrim(v_seller), ''), 'продавец') || '. Напиши ему со страницы группы и договорись об оплате и получении.'
                  else ' Ты участие не подтверждал — для тебя покупка не оформлена.' end
        when v_closed then 'Организатор закрыл предложение продавца (' || v_price || '), подтверждение отменено. ' || v_next
        else 'Не хватило ' || gimmi_crowd.people(greatest(d.min_buyers - v_yes, 1)) || ': подтвердили ' || v_yes || ' из ' || d.min_buyers
          || ' нужных по цене ' || v_price || '. ' || v_next end,
        c.id, d.id, 'done') then v_sent := v_sent + 1; end if;
    end loop;
    if not v_closed then
      if gimmi_crowd.tell(d.seller_id,
        case when d.status = 'completed' then 'Совместная покупка состоялась: ' else 'Совместная покупка не состоялась: ' end || c.title,
        case when d.status = 'completed' then
          'Состоялась: ' || gimmi_v151_stars.word_buyers(v_yes) || ', ' || v_price || '. Имена покупателей и кнопка «Написать всем» — на странице группы.'
        else 'Не хватило ' || gimmi_crowd.people(greatest(d.min_buyers - v_yes, 1)) || ': подтвердили ' || v_yes || ' из ' || d.min_buyers
          || ' нужных по цене ' || v_price || case when c.ends_at > now() then '. Группа набирает дальше — можно предложить другую цену.' else '. ' || v_next end end,
        c.id, d.id, 'done') then v_sent := v_sent + 1; end if;
    end if;
  else
    raise exception 'Неизвестное событие совместной покупки: %', v_event;
  end if;
  return 'уведомлений: ' || v_sent;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_crowd.notify_group(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.hochu_crowd_campaigns_v200; b record; v_sent integer := 0;
  v_n integer; v_price numeric; v_head text; v_text text;
begin
  select * into c from public.hochu_crowd_campaigns_v200 where id = (p->>'campaign')::uuid;
  if not found then return 'группы уже нет'; end if;
  if p->>'event' = 'ready' then
    for b in select * from gimmi_crowd.ready_bids(c.id) loop
      if gimmi_crowd.tell_once(b.seller_id, 'Совместная покупка: набралось ' || b.have || ' из ' || b.min_buyers || ' — открой подтверждение',
        '«' || c.title || '»: людей для твоей цены ' || gimmi_market.rub(b.unit_price) || ' за штуку хватает. Открой подтверждение на странице группы — участники ответят за 48 часов.',
        -- сбор продлили — напоминание по той же цене можно повторить один раз
        c.id, 'ready', b.id, (select max(e.extended_at) from gimmi_crowd.ends e where e.campaign_id = c.id)) then v_sent := v_sent + 1; end if;
    end loop;
  elsif p->>'event' = 'ended' then
    if c.ends_at is distinct from (p->>'ends_at')::timestamptz then return 'срок группы изменился'; end if;
    select count(*) into v_n from public.hochu_crowd_members_v200 where campaign_id = c.id;
    select min(x.unit_price) into v_price from public.hochu_crowd_bids_v200 x where x.campaign_id = c.id and x.min_buyers <= v_n and gimmi_crowd.bid_state(x, c) = 'ok';
    v_head := case when v_price is null then 'Совместная покупка не набралась: ' else 'Срок совместной покупки вышел: ' end || c.title;
    v_text := case when v_price is null then 'Не набралось: ' || v_n || ' из ' || c.target_size || '.'
      else 'Собралось ' || v_n || ' из ' || c.target_size || '. Для цены ' || gimmi_market.rub(v_price) || ' за штуку людей хватало, но подтверждение продавец не открыл.' end
      || ' Никто никому не должен.';
    for b in select m.buyer_id as id from public.hochu_crowd_members_v200 m where m.campaign_id = c.id union select c.creator_id loop
      if gimmi_crowd.tell_once(b.id, v_head, v_text || case when b.id = c.creator_id then ' На странице группы можно продлить сбор на неделю или собрать заново.' else '' end,
        c.id, 'ended', null, c.ends_at) then v_sent := v_sent + 1; end if;
    end loop;
    for b in select distinct x.seller_id as id from public.hochu_crowd_bids_v200 x where x.campaign_id = c.id and gimmi_crowd.bid_state(x, c) in ('ok', 'low') loop
      if gimmi_crowd.tell_once(b.id, 'Набор в совместную покупку закончился: ' || c.title,
        'Собралось ' || v_n || ' из ' || c.target_size || '.' || case when v_n > 1 then ' На странице группы можно предложить цену на ' || v_n || ' — тогда организатор решит, продлить ли сбор.' else '' end,
        c.id, 'ended', null, c.ends_at) then v_sent := v_sent + 1; end if;
    end loop;
  elsif p->>'event' = 'late' then
    if not gimmi_crowd.over(c) then return 'сбор уже продлён или покупка идёт'; end if;
    select x.* into b from public.hochu_crowd_bids_v200 x where x.id = (p->>'bid')::uuid and x.closed_at is null;
    if found and gimmi_crowd.tell_once(c.creator_id, 'Совместная покупка: есть цена на ' || gimmi_crowd.people(b.min_buyers) || ' — ' || c.title,
      'Продавец даёт ' || gimmi_market.rub(b.unit_price) || ' за штуку, людей для неё уже хватает. Продли сбор на неделю на странице группы — тогда покупку можно будет подтвердить.',
      c.id, 'late', b.id) then v_sent := 1; end if;
  else
    raise exception 'Неизвестное событие группы: %', p->>'event';
  end if;
  return 'уведомлений: ' || v_sent;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_crowd.viewer(c hochu_crowd_campaigns_v200)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when auth.uid() is null then '{}'::jsonb
    else jsonb_build_object('needs_reply', gimmi_crowd.needs_reply(c.id, auth.uid()),
      'confirming', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status = 'confirming'),
      'can_extend', c.creator_id = auth.uid() and gimmi_crowd.extend_refusal(c) is null,
      'can_offer', c.creator_id <> auth.uid() and gimmi_crowd.late_ok(c, 2)
        and not exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = c.id and m.buyer_id = auth.uid())) end
$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_bid_v200(p_campaign_id uuid, p_min_buyers integer, p_unit_price numeric, p_details text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_campaign public.hochu_crowd_campaigns_v200%rowtype;
  v_old public.hochu_crowd_bids_v200%rowtype;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Account suspended' using errcode = '42501'; end if;

  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id = p_campaign_id for update;
  if not found or v_campaign.status <> 'open' or (v_campaign.ends_at <= now() and not gimmi_crowd.late_ok(v_campaign, p_min_buyers)) then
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
    perform gimmi_crowd.late(v_campaign, v_old.id);
    return v_old.id;
  end if;

  insert into public.hochu_crowd_bids_v200 (campaign_id, seller_id, min_buyers, unit_price, details)
  values (p_campaign_id, v_uid, p_min_buyers, p_unit_price, coalesce(p_details, ''))
  returning id into v_id;
  perform gimmi_crowd.late(v_campaign, v_id);
  return v_id;
end;
$function$;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-crowd-ended', 'gimmi_crowd.end_due()', interval '5 minutes', 45, true,
  'exists (select 1 from public.hochu_crowd_campaigns_v200 x where x.status = ''open'' and x.ends_at <= now() and not exists (select 1 from gimmi_crowd.ends e where e.campaign_id = x.id and e.ends_at = x.ends_at) and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = x.id and d.status = ''confirming''))',
  'аудит 116, п. 675: срок сбора вышел — один итог участникам, организатору и продавцам')
on conflict (name) do nothing;
