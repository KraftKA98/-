-- Новый аудит, пп. 471 и 472: участники совместной покупки узнают о подтверждении и после итога находят друг друга.
--
-- п. 471. Было: подтверждение открывалось молча — участники узнавали о нём, только зайдя в группу; об итоге не сообщалось.
--   Стало (через очередь gimmi_outbox, вид задания outbox:crowd — без новых триггеров):
--     1) подтверждение открыто — каждому участнику «Подтверди совместную покупку до 26 декабря, 14:00 (МСК)»;
--     2) за 12 часов до конца — напоминание только тем, кто не ответил;
--     3) итог — участникам и продавцу: «Совместная покупка состоялась: …» / «…не состоялась: …» («Не хватило 1 человека»).
--   Об одном этапе человеку приходит одно сообщение (не больше трёх на подтверждение). Ночью телефон не беспокоим:
--   тихие часы соблюдает доставка на телефон (gimmi_push), запись в списке уведомлений появляется сразу.
--   Уведомление помнит свою группу (gimmi_crowd.notice_links) — для кнопки «Открыть группу»; то же у «Новой доступной цены».
--   Группы «Вместе дешевле» не затронуты: у них свои уведомления (gimmi_v151_stars).
-- п. 472. Экран подтверждения отдаёт: продавца (имя из профиля, оценка, проверка) — и до ответа; способ получения;
--   после состоявшейся покупки продавцу — имена подтвердивших (только имя из профиля, без телефона и почты, без тех,
--   с кем продавец в чёрном списке). «Написать всем» — одно сообщение каждому подтвердившему в личный чат.
--
-- Совместимость: выложенный сайт новые поля не читает; новые уведомления показывает как обычные (без кнопки).
-- Откат: supabase/rollback/20270125010400_gimmi_crowd_after_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Какой группе и какому этапу принадлежит уведомление. Людей здесь нет: строка уходит вместе с уведомлением.
create table if not exists gimmi_crowd.notice_links (
  notification_id uuid primary key references public.notifications(id) on delete cascade,
  campaign_id uuid not null references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  deal_id uuid references public.hochu_crowd_deals_v210(id) on delete cascade,
  stage text not null check (stage in ('opened', 'opened_seller', 'remind', 'done', 'price', 'closed'))
);
create index if not exists notice_links_deal_idx on gimmi_crowd.notice_links (deal_id, stage);
create index if not exists notice_links_campaign_idx on gimmi_crowd.notice_links (campaign_id);
alter table gimmi_crowd.notice_links enable row level security;
revoke all on gimmi_crowd.notice_links from public, anon, authenticated;
drop policy if exists deny_clients on gimmi_crowd.notice_links;
create policy deny_clients on gimmi_crowd.notice_links to anon, authenticated using (false) with check (false);

-- Рассылки «Написать всем»: не чаще трёх в сутки на покупку. Людей здесь нет.
create table if not exists gimmi_crowd.broadcasts (
  id bigint generated always as identity primary key,
  deal_id uuid not null references public.hochu_crowd_deals_v210(id) on delete cascade,
  sent integer not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists broadcasts_deal_idx on gimmi_crowd.broadcasts (deal_id, created_at desc);
alter table gimmi_crowd.broadcasts enable row level security;
revoke all on gimmi_crowd.broadcasts from public, anon, authenticated;
drop policy if exists deny_clients on gimmi_crowd.broadcasts;
create policy deny_clients on gimmi_crowd.broadcasts to anon, authenticated using (false) with check (false);

-- «26 декабря, 14:00 (МСК)»
create or replace function gimmi_crowd.when_text(p_at timestamptz) returns text
language sql stable set search_path = '' as $$
  select gimmi_market.day_text(p_at) || ', ' || to_char(p_at at time zone 'Europe/Moscow', 'HH24:MI') || ' (МСК)'
$$;
-- «1 человека», «2 человек», «5 человек»
create or replace function gimmi_crowd.people(n integer) returns text
language sql immutable set search_path = '' as $$
  select n || case when n % 10 = 1 and n % 100 <> 11 then ' человека' else ' человек' end
$$;

-- Одно уведомление человеку об одном этапе одного подтверждения.
create or replace function gimmi_crowd.tell(p_user uuid, p_title text, p_body text, p_campaign uuid, p_deal uuid, p_stage text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then return false; end if;
  if p_deal is not null and exists (select 1 from gimmi_crowd.notice_links l join public.notifications n on n.id = l.notification_id
                                     where l.deal_id = p_deal and l.stage = p_stage and n.recipient_id = p_user) then
    return false;
  end if;
  insert into public.notifications (recipient_id, title, body) values (p_user, left(p_title, 200), left(p_body, 1000)) returning id into v_id;
  insert into gimmi_crowd.notice_links (notification_id, campaign_id, deal_id, stage) values (v_id, p_campaign, p_deal, p_stage);
  return true;
end $$;

-- Обработчик очереди: событие подтверждения → уведомления.
create or replace function gimmi_crowd.notify(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  d public.hochu_crowd_deals_v210; c public.hochu_crowd_campaigns_v200;
  v_event text := p->>'event'; v_by uuid := nullif(p->>'by', '')::uuid;
  v_total integer; v_yes integer; v_no integer; v_sent integer := 0; v_price text; v_until text; v_seller text; v_closed boolean;
  b record;
begin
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
    for b in select x.buyer_id from public.hochu_crowd_deal_buyers_v214 x where x.deal_id = d.id loop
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
end $$;

insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts)
values ('outbox:crowd', 'gimmi_crowd.notify(jsonb)', interval '30 seconds', 15, 5)
on conflict (kind) do nothing;

-- Подтверждение открыто: сообщение сразу и напоминание за 12 часов до конца.
create or replace function gimmi_crowd.opened(p_deal uuid, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.hochu_crowd_deals_v210;
begin
  select * into d from public.hochu_crowd_deals_v210 where id = p_deal;
  if not found then return; end if;
  perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('deal', p_deal, 'event', 'opened', 'by', p_by), now(), 'crowd-opened:' || p_deal);
  perform gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('deal', p_deal, 'event', 'remind'),
    d.confirmation_deadline - interval '12 hours', 'crowd-remind:' || p_deal);
end $$;
create or replace function gimmi_crowd.closed(p_deal uuid) returns void
language sql security definer set search_path = '' as $$
  select gimmi_ops_v151.enqueue('outbox:crowd', jsonb_build_object('deal', p_deal, 'event', 'done'), now(), 'crowd-done:' || p_deal)
$$;

select pg_temp.patch('public.hochu_crowd_open_deal_v211(uuid)',
  $$  returning id into v_deal_id;
  return v_deal_id;$$,
  $$  returning id into v_deal_id;
  perform gimmi_crowd.opened(v_deal_id, v_uid);
  return v_deal_id;$$);
select pg_temp.patch('public.hochu_crowd_auto_open_internal_v212(uuid)',
  $$  returning id into v_deal_id;
  return v_deal_id;$$,
  $$  returning id into v_deal_id;
  if v_deal_id is not null then perform gimmi_crowd.opened(v_deal_id, null); end if;
  return v_deal_id;$$);
select pg_temp.patch('public.hochu_crowd_finalize_internal_v215(uuid)',
  $$   where id = p_deal_id and status = 'confirming';
  return v_next_status;$$,
  $$   where id = p_deal_id and status = 'confirming';
  perform gimmi_crowd.closed(p_deal_id);
  return v_next_status;$$);
select pg_temp.patch('public.gimmi_crowd_close_bid(uuid,text)',
  $$  get diagnostics v_cancelled = row_count;$$,
  $$  get diagnostics v_cancelled = row_count;
  perform gimmi_crowd.closed(x.id) from public.hochu_crowd_deals_v210 x where x.bid_id = p_bid_id and x.status = 'cancelled' and x.updated_at = now();$$);

-- Уведомление продавцу о закрытии предложения тоже помнит группу.
select pg_temp.patch('public.gimmi_crowd_close_bid(uuid,text)',
  $$  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),
    left('В совместной покупке «' || v_campaign.title || '» закрыто твоё предложение ' || gimmi_market.rub(v_bid.unit_price)
      || ' за штуку от ' || v_bid.min_buyers || ' покупателей. Причина: ' || v_reason || '.', 1000)
   where exists (select 1 from auth.users u where u.id = v_bid.seller_id)
     and not hochu_workspace_private.blocked(v_uid, v_bid.seller_id);$$,
  $$  with sent as (
  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),
    left('В совместной покупке «' || v_campaign.title || '» закрыто твоё предложение ' || gimmi_market.rub(v_bid.unit_price)
      || ' за штуку от ' || v_bid.min_buyers || ' покупателей. Причина: ' || v_reason || '.', 1000)
   where exists (select 1 from auth.users u where u.id = v_bid.seller_id)
     and not hochu_workspace_private.blocked(v_uid, v_bid.seller_id)
  returning id)
  insert into gimmi_crowd.notice_links (notification_id, campaign_id, stage) select id, v_campaign.id, 'closed' from sent;$$);

-- «Новая доступная цена»: уведомление помнит группу (для кнопки «Открыть группу»).
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  $$  INSERT INTO public.notifications (
    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',
    'В закупке «' || left(v_title, 120)
    || '» доступна цена '
    || v_bid.unit_price::text
    || ' ₽ за штуку при '
    || v_bid.min_buyers::text
    || ' покупателях. '
    || 'Предложение не является подтверждённой сделкой.'
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id));$$,
  $$  WITH sent AS (
  INSERT INTO public.notifications (
    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',
    'В закупке «' || left(v_title, 120)
    || '» доступна цена '
    || v_bid.unit_price::text
    || ' ₽ за штуку при '
    || v_bid.min_buyers::text
    || ' покупателях. '
    || 'Предложение не является подтверждённой сделкой.'
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id))
  RETURNING id)
  INSERT INTO gimmi_crowd.notice_links (notification_id, campaign_id, stage) SELECT id, p_campaign_id, 'price' FROM sent;$$);

-- Кнопка «Открыть группу»: группа своего уведомления.
create or replace function public.gimmi_crowd_notice_target(p_notification_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.campaign_id from gimmi_crowd.notice_links l join public.notifications n on n.id = l.notification_id
   where l.notification_id = p_notification_id and n.recipient_id = auth.uid()
$$;
revoke all on function public.gimmi_crowd_notice_target(uuid) from public, anon;
grant execute on function public.gimmi_crowd_notice_target(uuid) to authenticated;

-- ── п. 472: кто продавец, как получать, кто подтвердил ──
create or replace function gimmi_crowd.seller_card(p_seller uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'Продавец'),
    'rating', (select round(avg(sr.rating)::numeric, 1) from public.seller_reviews sr
                where sr.seller_id = p.id and sr.rating between 1 and 5 and sr.hidden_at is null and gimmi_v157_private.review_counted(sr.id)),
    'reviews', (select count(*) from public.seller_reviews sr
                 where sr.seller_id = p.id and sr.rating between 1 and 5 and sr.hidden_at is null and gimmi_v157_private.review_counted(sr.id)),
    'verified', p.seller_type = 'business' and exists (select 1 from public.hochu_business_verifications_v181 bv
                 where bv.seller_id = p.id and bv.status = 'verified' and bv.kind <> 'self'))
  from public.profiles p where p.id = p_seller
$$;

create or replace function gimmi_crowd.deal_extra(p_deal uuid, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'seller', case when hochu_workspace_private.blocked(p_viewer, d.seller_id) then null else gimmi_crowd.seller_card(d.seller_id) end,
    'my_delivery', (select ch.method from gimi_v117_private.delivery_choices ch where ch.campaign_id = d.campaign_id and ch.buyer_id = p_viewer),
    'receive_terms', (select nullif(btrim(t.receive_terms), '') from gimi_v117_private.delivery_terms t where t.campaign_id = d.campaign_id and t.seller_id = d.seller_id),
    -- имена подтвердивших — только продавцу и только после того, как покупка состоялась
    'buyers', case when d.status = 'completed' and d.seller_id = p_viewer then coalesce((
        select jsonb_agg(jsonb_build_object('id', k.buyer_id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'Покупатель')) order by k.responded_at)
          from public.hochu_crowd_confirmations_v210 k join public.profiles p on p.id = k.buyer_id
         where k.deal_id = d.id and k.decision = 'confirmed' and not hochu_workspace_private.blocked(p_viewer, k.buyer_id)), '[]'::jsonb) end)
  from public.hochu_crowd_deals_v210 d where d.id = p_deal
$$;

select pg_temp.patch('public.hochu_crowd_deal_status_v213(uuid)',
  $$    'failed_count', gimmi_crowd.failed(v_deal.campaign_id, v_deal.seller_id)
  );$$,
  $$    'failed_count', gimmi_crowd.failed(v_deal.campaign_id, v_deal.seller_id)
  ) || gimmi_crowd.deal_extra(v_deal.id, v_user);$$);

-- Имя продавца у каждого предложения — и до подтверждения.
select pg_temp.patch('hochu_crowd_media_private.row_json(public.hochu_crowd_campaigns_v200,boolean)',
  $$'auto_open_enabled',b.auto_open_enabled,'low',b.state='low')$$,
  $$'auto_open_enabled',b.auto_open_enabled,'low',b.state='low','seller_name',(select coalesce(nullif(btrim(p.display_name),''),'Продавец') from public.profiles p where p.id=b.seller_id))$$);

-- «Написать всем»: продавец состоявшейся покупки — одно сообщение каждому подтвердившему, в личный чат.
create or replace function public.gimmi_crowd_tell_buyers(p_campaign_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_body text := btrim(coalesce(p_body, ''));
  d public.hochu_crowd_deals_v210; b record; v_chat uuid; v_sent integer := 0;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode = '42501'; end if;
  select * into d from public.hochu_crowd_deals_v210 where campaign_id = p_campaign_id and status = 'completed' order by created_at desc limit 1 for update;
  if not found or d.seller_id <> v_uid then
    raise exception 'Написать всем может продавец состоявшейся покупки' using errcode = '42501';
  end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'Длина сообщения: от 1 до 2000 символов' using errcode = '22023'; end if;
  if (select count(*) from gimmi_crowd.broadcasts x where x.deal_id = d.id and x.created_at > clock_timestamp() - interval '24 hours') >= 3 then
    raise exception 'Написать всем можно три раза в сутки. Дальше — каждому в его чате' using errcode = '55000';
  end if;
  for b in select k.buyer_id from public.hochu_crowd_confirmations_v210 k
            where k.deal_id = d.id and k.decision = 'confirmed' and not hochu_workspace_private.blocked(v_uid, k.buyer_id)
              and not exists (select 1 from public.hochu_suspensions s where s.user_id = k.buyer_id)
              and exists (select 1 from public.profiles p where p.id = k.buyer_id)
            order by k.responded_at limit 100 loop
    select ch.id into v_chat from public.hochu_direct_chats_v237 ch where ch.user_low = least(v_uid, b.buyer_id) and ch.user_high = greatest(v_uid, b.buyer_id);
    if v_chat is null then
      insert into public.hochu_direct_chats_v237 (user_low, user_high, opened_by) values (least(v_uid, b.buyer_id), greatest(v_uid, b.buyer_id), v_uid)
      on conflict (user_low, user_high) do update set user_low = excluded.user_low returning id into v_chat;
    end if;
    insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (v_chat, v_uid, v_body);
    update public.hochu_direct_chats_v237 set last_message_at = now() where id = v_chat;
    v_sent := v_sent + 1;
  end loop;
  insert into gimmi_crowd.broadcasts (deal_id, sent) values (d.id, v_sent);
  return jsonb_build_object('sent', v_sent);
end $$;
revoke all on function public.gimmi_crowd_tell_buyers(uuid, text) from public, anon;
grant execute on function public.gimmi_crowd_tell_buyers(uuid, text) to authenticated;

revoke all on function gimmi_crowd.when_text(timestamptz), gimmi_crowd.people(integer), gimmi_crowd.tell(uuid, text, text, uuid, uuid, text),
  gimmi_crowd.notify(jsonb), gimmi_crowd.opened(uuid, uuid), gimmi_crowd.closed(uuid), gimmi_crowd.seller_card(uuid),
  gimmi_crowd.deal_extra(uuid, uuid) from public, anon, authenticated;
