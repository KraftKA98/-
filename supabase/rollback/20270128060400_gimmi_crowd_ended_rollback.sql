-- Откат 20270128060400_gimmi_crowd_ended: сообщений об окончании сбора и продления нет.
-- Уже продлённые сроки и пришедшие уведомления остаются.
delete from gimmi_ops_v151.tasks where name = 'gimmi-crowd-ended';
delete from gimmi_ops_v151.jobs where kind = 'outbox:crowd' and payload->>'event' in ('ended', 'late') and status in ('pending', 'failed');

CREATE OR REPLACE FUNCTION gimmi_crowd.notify(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.hochu_crowd_deals_v210; c public.hochu_crowd_campaigns_v200;
  v_event text := p->>'event'; v_by uuid := nullif(p->>'by', '')::uuid;
  v_total integer; v_yes integer; v_no integer; v_sent integer := 0; v_price text; v_until text; v_seller text; v_closed boolean;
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
        when v_closed then 'Организатор закрыл предложение продавца (' || v_price || '), подтверждение отменено. Группа набирает дальше.'
        else 'Не хватило ' || gimmi_crowd.people(greatest(d.min_buyers - v_yes, 1)) || ': подтвердили ' || v_yes || ' из ' || d.min_buyers
          || ' нужных по цене ' || v_price || '. Группа набирает дальше.' end,
        c.id, d.id, 'done') then v_sent := v_sent + 1; end if;
    end loop;
    if not v_closed then
      if gimmi_crowd.tell(d.seller_id,
        case when d.status = 'completed' then 'Совместная покупка состоялась: ' else 'Совместная покупка не состоялась: ' end || c.title,
        case when d.status = 'completed' then
          'Состоялась: ' || gimmi_v151_stars.word_buyers(v_yes) || ', ' || v_price || '. Имена покупателей и кнопка «Написать всем» — на странице группы.'
        else 'Не хватило ' || gimmi_crowd.people(greatest(d.min_buyers - v_yes, 1)) || ': подтвердили ' || v_yes || ' из ' || d.min_buyers
          || ' нужных по цене ' || v_price || '. Группа набирает дальше — можно предложить другую цену.' end,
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
declare c public.hochu_crowd_campaigns_v200; b record; v_sent integer := 0;
begin
  select * into c from public.hochu_crowd_campaigns_v200 where id = (p->>'campaign')::uuid;
  if not found then return 'группы уже нет'; end if;
  if p->>'event' = 'ready' then
    for b in select * from gimmi_crowd.ready_bids(c.id) loop
      if gimmi_crowd.tell_once(b.seller_id, 'Совместная покупка: набралось ' || b.have || ' из ' || b.min_buyers || ' — открой подтверждение',
        '«' || c.title || '»: людей для твоей цены ' || gimmi_market.rub(b.unit_price) || ' за штуку хватает. Открой подтверждение на странице группы — участники ответят за 48 часов.',
        c.id, 'ready', b.id) then v_sent := v_sent + 1; end if;
    end loop;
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
      'confirming', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status = 'confirming')) end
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

drop function if exists public.gimmi_crowd_extend(uuid);
drop function if exists gimmi_crowd.end_due();
drop function if exists gimmi_crowd.extend_refusal(public.hochu_crowd_campaigns_v200);
drop function if exists gimmi_crowd.late(public.hochu_crowd_campaigns_v200, uuid);
drop function if exists gimmi_crowd.late_ok(public.hochu_crowd_campaigns_v200, integer);
drop function if exists gimmi_crowd.over(public.hochu_crowd_campaigns_v200);
drop table if exists gimmi_crowd.ends;
