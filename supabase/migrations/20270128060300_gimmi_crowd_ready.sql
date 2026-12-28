-- ГИММИ: аудит 116, пп. 674 и 671 — чей ход в совместной покупке.
-- 674. Было: людей хватило, а продавцу об этом не сообщали; покупка ждала его кнопку. Стало: вступил человек, порог набран, автозапуск
--      выключен — продавцу одно уведомление «набралось 2 из 2 — открой подтверждение» (шаг очереди outbox:crowd) и дело crowdopen.
-- 671. Было: дело «Подтверди совместную покупку» собиралось из непрочитанного уведомления и висело после ответа и отмены.
--      Стало: дело crowd в hochu_outcomes_v33('actions') — пока подтверждение идёт, срок не вышел и ответа нет; уведомление об этой же
--      покупке гаснет при ответе и при закрытии. Поле crowd = true говорит сайту, что сервер такие дела знает.
-- Совместимость: незнакомые виды дел и поля выложенный сайт пропускает. Настройка автозапуска у созданных цен не меняется.

set local lock_timeout = '2s';
alter table gimmi_crowd.notice_links add column if not exists bid_id uuid references public.hochu_crowd_bids_v200(id) on delete cascade;
create index if not exists notice_links_bid_idx on gimmi_crowd.notice_links (bid_id) where bid_id is not null;
alter table gimmi_crowd.notice_links drop constraint if exists notice_links_stage_check;
alter table gimmi_crowd.notice_links add constraint notice_links_stage_check
  check (stage in ('opened', 'opened_seller', 'remind', 'done', 'price', 'closed', 'ready', 'ended', 'late'));

-- Предложения, по которым людей уже хватает, а подтверждение не открыто: по одному (самому дешёвому) на продавца.
-- Цену, по которой подтверждение уже не состоялось, не считаем: по ней нужен новый шаг продавца, а не напоминание.
create or replace function gimmi_crowd.ready_bids(p_campaign uuid)
returns table (id uuid, seller_id uuid, unit_price numeric, min_buyers integer, have integer)
language sql stable security definer set search_path = '' as $function$
  select distinct on (b.seller_id) b.id, b.seller_id, b.unit_price, b.min_buyers, m.n
    from public.hochu_crowd_campaigns_v200 c
    cross join lateral (select count(*)::integer as n from public.hochu_crowd_members_v200 x where x.campaign_id = c.id) m
    join public.hochu_crowd_bids_v200 b on b.campaign_id = c.id and b.min_buyers <= m.n
   where c.id = p_campaign and c.status = 'open' and c.ends_at > now() and not gimmi_v151_stars.is_star(c.id)
     and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in ('confirming', 'completed'))
     and gimmi_crowd.bid_state(b, c) = 'ok' and gimmi_crowd.failed(c.id, b.seller_id) < 2
     and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.bid_id = b.id and d.locked_price = b.unit_price)
   order by b.seller_id, b.unit_price, b.min_buyers, b.id
$function$;

create or replace function gimmi_crowd.ready(p_campaign uuid)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  if exists (select 1 from gimmi_crowd.ready_bids(p_campaign)) then
    perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('campaign', p_campaign, 'event', 'ready'), now(), 'crowd-ready:' || p_campaign);
  end if;
end $function$;

-- Одно сообщение на человека, группу, повод и предложение (p_since — не раньше какого времени считать прежнее).
create or replace function gimmi_crowd.tell_once(p_user uuid, p_title text, p_body text, p_campaign uuid, p_stage text, p_bid uuid default null, p_since timestamptz default null)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare v_id uuid;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then return false; end if;
  if exists (select 1 from gimmi_crowd.notice_links l join public.notifications n on n.id = l.notification_id
              where l.campaign_id = p_campaign and l.stage = p_stage and l.bid_id is not distinct from p_bid
                and n.recipient_id = p_user and (p_since is null or n.created_at >= p_since)) then
    return false;
  end if;
  insert into public.notifications (recipient_id, kind, ref, title, body) values (p_user, 'crowd', p_campaign, left(p_title, 200), left(p_body, 1000)) returning id into v_id;
  insert into gimmi_crowd.notice_links (notification_id, campaign_id, stage, bid_id) values (v_id, p_campaign, p_stage, p_bid);
  return true;
end $function$;

-- Уведомления о самой группе (не о подтверждении): шаг очереди outbox:crowd с полем campaign.
create or replace function gimmi_crowd.notify_group(p jsonb)
returns text language plpgsql security definer set search_path = '' as $function$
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

-- Просьба ответить по подтверждению больше не ждёт: человек ответил или подтверждение закрыто.
create or replace function gimmi_crowd.hush(p_deal uuid, p_user uuid)
returns void language sql security definer set search_path = '' as $function$
  update public.notifications n set read_at = now() from gimmi_crowd.notice_links l
   where l.notification_id = n.id and l.deal_id = p_deal and l.stage in ('opened', 'remind') and n.read_at is null
     and (p_user is null or n.recipient_id = p_user)
$function$;

-- Дела человека по совместным покупкам — по состоянию покупки: crowd — ответить на подтверждение, crowdopen — открыть его (продавец).
create or replace function gimmi_crowd.waiting(p_user uuid)
returns table (id uuid, title text, category text, kind text, at timestamptz, info jsonb)
language sql stable security definer set search_path = '' as $function$
  select d.id, c.title, c.category, 'crowd'::text, d.confirmation_deadline,
         jsonb_build_object('campaign', c.id, 'price', d.locked_price, 'min', d.min_buyers)
    from public.hochu_crowd_deal_buyers_v214 b
    join public.hochu_crowd_deals_v210 d on d.id = b.deal_id and d.status = 'confirming' and d.confirmation_deadline > now()
    join public.hochu_crowd_campaigns_v200 c on c.id = d.campaign_id
   where b.buyer_id = p_user and not gimmi_v151_stars.is_star(c.id) and hochu_crowd_media_private.visible(c)
     and not exists (select 1 from public.hochu_crowd_confirmations_v210 k where k.deal_id = d.id and k.buyer_id = p_user)
  union all
  select r.id, c.title, c.category, 'crowdopen', c.ends_at,
         jsonb_build_object('campaign', c.id, 'price', r.unit_price, 'min', r.min_buyers, 'have', r.have)
    from (select distinct x.campaign_id from public.hochu_crowd_bids_v200 x where x.seller_id = p_user) s
    join public.hochu_crowd_campaigns_v200 c on c.id = s.campaign_id and hochu_crowd_media_private.visible(c)
    cross join lateral gimmi_crowd.ready_bids(c.id) r
   where r.seller_id = p_user
$function$;
revoke all on function gimmi_crowd.ready_bids(uuid), gimmi_crowd.ready(uuid), gimmi_crowd.tell_once(uuid, text, text, uuid, text, uuid, timestamptz),
  gimmi_crowd.notify_group(jsonb), gimmi_crowd.hush(uuid, uuid), gimmi_crowd.waiting(uuid) from public, anon, authenticated;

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

CREATE OR REPLACE FUNCTION gimmi_crowd.opened(p_deal uuid, p_by uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d public.hochu_crowd_deals_v210;
begin
  select * into d from public.hochu_crowd_deals_v210 where id = p_deal;
  if not found then return; end if;
  -- «Открой подтверждение» продавцам больше не ждёт ответа
  update public.notifications n set read_at = now() from gimmi_crowd.notice_links l
   where l.notification_id = n.id and l.campaign_id = d.campaign_id and l.stage = 'ready' and n.read_at is null;
  perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('deal', p_deal, 'event', 'opened', 'by', p_by), now(), 'crowd-opened:' || p_deal);
  perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('deal', p_deal, 'event', 'remind'),
    d.confirmation_deadline - interval '12 hours', 'crowd-remind:' || p_deal);
end $function$;

CREATE OR REPLACE FUNCTION gimmi_crowd.closed(p_deal uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select gimmi_crowd.hush(p_deal, null);
  select gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('deal', p_deal, 'event', 'done'), now(), 'crowd-done:' || p_deal)
$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_respond_deal_v211(p_deal_id uuid, p_decision text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_deal public.hochu_crowd_deals_v210%ROWTYPE;
  v_confirmation_id uuid;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Требуется авторизация'
      USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL
     OR p_decision NOT IN ('confirmed', 'declined')
  THEN
    RAISE EXCEPTION 'Недопустимое решение';
  END IF;

  -- Блокировка сделки предотвращает гонку ответов
  SELECT *
  INTO v_deal
  FROM public.hochu_crowd_deals_v210
  WHERE id = p_deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Сделка не найдена';
  END IF;

  IF v_deal.status IS DISTINCT FROM 'confirming'
     OR v_deal.confirmation_deadline IS NULL
     OR v_deal.confirmation_deadline <= now()
  THEN
    RAISE EXCEPTION 'Подтверждение закрыто';
  END IF;

  -- Только покупатель из снимка на момент открытия
  IF NOT EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deal_buyers_v214 AS b
    WHERE b.deal_id = p_deal_id
      AND b.buyer_id = v_uid
  ) THEN
    RAISE EXCEPTION
      'Тебя не было в составе сделки при открытии'
      USING ERRCODE = '42501';
  END IF;

  -- Запрет повторного решения
  IF EXISTS (
    SELECT 1
    FROM public.hochu_crowd_confirmations_v210 AS c
    WHERE c.deal_id = p_deal_id
      AND c.buyer_id = v_uid
  ) THEN
    RAISE EXCEPTION
      'Окончательное решение уже принято';
  END IF;

  -- Только INSERT, без ON CONFLICT DO UPDATE
  INSERT INTO public.hochu_crowd_confirmations_v210 (
    deal_id,
    buyer_id,
    decision
  )
  VALUES (
    p_deal_id,
    v_uid,
    p_decision
  )
  RETURNING id INTO v_confirmation_id;

  PERFORM gimmi_crowd.hush(p_deal_id, v_uid);

  RETURN v_confirmation_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_member_auto_trigger_v212()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- не открылось само (автозапуск выключен) — сказать продавцу, что людей хватает
  IF public.hochu_crowd_auto_open_internal_v212(NEW.campaign_id) IS NULL THEN
    PERFORM gimmi_crowd.ready(NEW.campaign_id);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION hochu_guidance_private.outcomes_v33(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();r public.requests%rowtype;rid uuid;result jsonb;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action in ('seen','watch_get','watch_set') then
  rid:=(p_data->>'id')::uuid;select * into r from public.requests where id=rid;
  if not found or r.is_hidden or hochu_workspace_private.blocked(a,r.buyer_id) or exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) or (r.buyer_id<>a and (r.status<>'open' or (r.expires_at is not null and r.expires_at<=now()))) then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='seen' then
   if r.buyer_id<>a and (exists(select 1 from public.offers where seller_id=a) or exists(select 1 from public.profiles where id=a and seller_type='business')) then insert into hochu_guidance_private.seller_views(request_id,viewer_id) values(r.id,a) on conflict do nothing;end if;return '{}'::jsonb;
  end if;
  if r.buyer_id<>a then raise exception 'Только владелец желания' using errcode='42501';end if;
  if p_action='watch_set' then insert into hochu_guidance_private.offer_watches(request_id,buyer_id,enabled) values(r.id,a,coalesce((p_data->>'enabled')::boolean,false)) on conflict(request_id) do update set buyer_id=excluded.buyer_id,enabled=excluded.enabled,updated_at=now();end if;
  return jsonb_build_object('enabled',coalesce((select enabled from hochu_guidance_private.offer_watches where request_id=r.id and buyer_id=a),true),'viewers',(select count(*) from hochu_guidance_private.seller_views v where request_id=r.id and not hochu_workspace_private.blocked(a,v.viewer_id) and not exists(select 1 from public.hochu_suspensions where user_id=v.viewer_id)));
 elsif p_action='prior' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 предложений';end if;
  return coalesce((select jsonb_agg(o.id) from public.offers o join public.requests q on q.id=o.request_id where o.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and q.buyer_id=a and not q.is_hidden and not hochu_workspace_private.blocked(a,o.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id) and exists(select 1 from public.deals d where d.buyer_id=a and d.seller_id=o.seller_id and d.status='completed')),'[]'::jsonb);
 elsif p_action='actions' then
  -- Новый аудит, пп. 469, 476, 503, 454: у строки есть раздел и первое фото желания (category, photo) и подробности (info);
  -- новые дела: terms — продавец просит изменить условия (покупателю, пока не ответит), staff — задача сотрудника магазина;
  -- chats — непрочитанное в переписках по предложениям. Прежний сайт незнакомые строки и ключи пропускает.
  with base as(select d.id,d.request_id,d.offer_id,q.title,q.category,q.image_paths[1] as photo,d.buyer_id=a as buyer,coalesce(f.stage,case when d.status in ('completed','cancelled') then d.status else 'selected' end) as stage,coalesce(f.buyer_agreed,false) as ba,coalesce(f.seller_agreed,false) as sa,s.proposal_at,s.proposed_by,s.agreed_at,s.revision as srev,coalesce(f.revision,0) as frev,d.selected_at,
    exists(select 1 from hochu_growth_private.cases c where c.deal_id=d.id and c.status='open' and c.opened_by=d.buyer_id) as held,d.buyer_id=a and gimmi_market.deal_ask(d.id) as ask,
    (select jsonb_build_object('change',t.id,'old',t.old_price,'new',t.new_price,'at',t.created_at) from gimi_v122_private.term_changes t where t.deal_id=d.id and t.status='pending') as pend
   from public.deals d join public.requests q on q.id=d.request_id left join hochu_workspace_private.flow f on f.deal_id=d.id left join hochu_guidance_private.schedule s on s.deal_id=d.id
   where a in(d.buyer_id,d.seller_id) and d.status not in('completed','cancelled') and not q.is_hidden and not hochu_workspace_private.blocked(d.buyer_id,d.seller_id) and not exists(select 1 from public.hochu_suspensions where user_id in(d.buyer_id,d.seller_id))),items as(
  select id,request_id,offer_id,title,category,photo,'date'::text as kind,0 as priority,proposal_at as at,jsonb_build_object('rev',srev) as info from base where proposal_at>now() and proposed_by<>a and stage not in('received','completed','cancelled')
  -- п. 476: пока покупатель не ответил на просьбу об условиях, «Подтвердить условия» ему не показываем (сервер всё равно откажет);
  -- пока идёт спор, открытый покупателем, продавцу не показываем «Указать передачу» — сначала спор.
  union all select id,request_id,offer_id,title,category,photo,case when stage='selected' then 'agree' when not buyer and stage='agreed' then 'handover' when not buyer and stage='started' then 'work_done' when buyer and stage='received' then 'complete' when buyer then 'receive' end,1,selected_at,jsonb_build_object('rev',frev) from base where (stage='selected' and not(case when buyer then ba else sa end) and not(buyer and pend is not null)) or (not buyer and not held and stage in('agreed','started')) or (buyer and not held and (ask or stage in('ready','shipped','work_done','received')))
  union all select id,request_id,offer_id,title,category,photo,'terms',0,(pend->>'at')::timestamptz,pend-'at' from base where buyer and pend is not null and stage in('selected','agreed','ready','shipped','started','work_done')
  -- п. 452: открытый спор — дело обеих сторон, в том числе по завершённой сделке; п. 476: он стоит первым.
  union all select d.id,d.request_id,d.offer_id,q.title,q.category,q.image_paths[1],'case',-1,c.created_at,jsonb_build_object('mine',c.opened_by=a,'by',case when c.opened_by=d.buyer_id then 'buyer' else 'seller' end) from hochu_growth_private.cases c join public.deals d on d.id=c.deal_id join public.requests q on q.id=d.request_id where c.status='open' and a in(d.buyer_id,d.seller_id) and not q.is_hidden
  union all select c.id,null::uuid,null::uuid,'Личный чат: непрочитанные сообщения',null::text,null::text,'chat',0,min(m.created_at),null::jsonb from public.hochu_direct_chats_v237 c join public.hochu_direct_messages_v237 m on m.chat_id=c.id and m.sender_id<>a and m.read_at is null where a in(c.user_low,c.user_high) and not hochu_workspace_private.blocked(c.user_low,c.user_high) and not exists(select 1 from public.hochu_suspensions where user_id in(c.user_low,c.user_high)) group by c.id
  union all select id,request_id,offer_id,title,category,photo,'due',2,agreed_at,null::jsonb from base where agreed_at<=now() and stage not in('received','completed','cancelled')
  -- п. 503: задача сотрудника магазина — только своё действующее назначение (те же условия, что у gimi_v120_private.assigned)
  -- и только пока по ней есть что отметить (те же шаги, что в окне сотрудника, gimi_v120_private.employee_view).
  union all select dl.id,dl.request_id,dl.offer_id,rq.title,rq.category,rq.image_paths[1],'staff',1,g.assigned_at,jsonb_build_object('shop',sh.name,'step',w.step)
   from gimi_v120_private.assignments g
   join public.deals dl on dl.id=g.deal_id and dl.status='selected'
   join public.requests rq on rq.id=dl.request_id
   join hochu_growth_private.shops sh on sh.id=g.shop_id and sh.owner_id=dl.seller_id
   join hochu_workspace_private.flow fl on fl.deal_id=g.deal_id
   left join hochu_workspace_private.category_map cm on cm.category=rq.category
   cross join lateral(select case
     when 'prepare'=any(g.tasks) and fl.stage='agreed' then case when coalesce(cm.service,false) then 'started' else 'ready' end
     when 'handout'=any(g.tasks) and not coalesce(cm.service,false) and fl.stage in('agreed','ready') then 'shipped'
     when 'handout'=any(g.tasks) and coalesce(cm.service,false) and fl.stage='started' then 'work_done' end as step) w
   where g.employee_id=a and g.ended_at is null and a not in(dl.buyer_id,dl.seller_id) and gimi_v120_private.member_ok(g.shop_id,a) and w.step is not null
  -- пп. 479, 480: встреча перенесена — «Ты идёшь?»; место из резерва ждёт до срока.
  union all select w.id,null::uuid,null::uuid,w.title,null::text,null::text,w.kind,0,w.at,w.info from gimi_meet_private.waiting(a) w
  -- аудит 116, пп. 671, 674: совместная покупка — ответ участника и «открой подтверждение» продавцу; флаг crowd: сайту не нужно собирать это дело из уведомления
  union all select w.id,null::uuid,null::uuid,w.title,w.category,null::text,w.kind,0,w.at,w.info from gimmi_crowd.waiting(a) w),
  paged as(select * from items order by priority,at,id,kind offset off limit 31)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from paged order by priority,at,id,kind limit 30)x),'[]'::jsonb),'more',(select count(*)>30 from paged),'chats',gimmi_market.chat_unread(a),'crowd',true) into result;return result;
 end if;
 raise exception 'Неизвестное действие';
end$function$;
