-- ГИММИ, новый аудит, пп. 549, 591, 552 (и часть п. 551): кого и когда зовём на новое желание.
--
-- Было: о желании узнавали первые 250 подписанных продавцов по внутреннему номеру — всегда одни и те же; остальные не
-- узнавали никогда. Продавец из чёрного списка автора получал «Подходящая заявка». PRO-оповещение приходило отдельной
-- задачей раз в 15 минут, начиная с самых старых желаний, и сбрасывало отметку «прочитано».
--
-- Стало:
--   * п. 549 — волны. Сразу зовём до 250 продавцов, начиная с тех, кого дольше всех не звали. Нет предложений через
--     час — следующие 250, через сутки — ещё 250. Кого уже позвали, записано в gimmi_outbox.wish_calls: об одном
--     желании человек узнаёт один раз, повтор задания никого не зовёт дважды.
--   * п. 591 — продавца, с которым у автора блокировка в любую сторону, не зовём (уведомление, письмо, PRO).
--   * п. 552 — PRO-оповещение уходит в том же задании, что и обычное, первым и по силе совпадения. Прежняя задача раз
--     в 15 минут осталась страховкой: новые желания первыми, «прочитано» не сбрасывает.
--   * п. 551 (часть) — «сообщить продавцам» — отдельное задание с повторами; подбор «Вместе дешевле» и письма — следом,
--     своим заданием с меньшей важностью: их сбой или долгая работа уведомления не отменяют.
--   * сохранённые поиски: желание уходит из очереди, только когда уведомлены все совпавшие (раньше — первые 500).

-- 1. Кого уже позвали на желание.
create table gimmi_outbox.wish_calls (
  request_id uuid not null references public.requests(id) on delete cascade,
  seller_id  uuid not null references auth.users(id) on delete cascade,
  wave       smallint not null,
  pro        boolean not null default false,
  score      smallint,
  mailed     boolean not null default false,
  called_at  timestamptz not null default now(),
  primary key (request_id, seller_id)
);
comment on table gimmi_outbox.wish_calls is 'Кого позвали на желание по подписке: волна (0 — страховочная рассылка PRO), PRO ли, поставлено ли письмо. Хранится 30 дней';
create index wish_calls_seller on gimmi_outbox.wish_calls (seller_id, called_at desc);
create index wish_calls_old on gimmi_outbox.wish_calls (called_at);
alter table gimmi_outbox.wish_calls enable row level security;
revoke all on gimmi_outbox.wish_calls from public, anon, authenticated;

-- Сохранённые поиски: место, на котором остановилась рассылка по желанию.
alter table hochu_search_private.pending_v158 add column after_user uuid;
comment on column hochu_search_private.pending_v158.after_user is 'Уведомлены владельцы поисков с номером до этого включительно; пусто — рассылка ещё не начата';

-- 2. Кому подходит желание — одно правило для уведомления, письма, PRO и подписи «сколько продавцов узнает».
-- Без предела: порции отбирает request_match. Закрытое, скрытое, просроченное желание и желание ограниченного автора
-- не подходит никому. Блокировка в любую сторону (то же условие, что в hochu_workspace_private.blocked) — не зовём.
drop function gimmi_outbox.request_sellers(public.requests);
create function gimmi_outbox.request_sellers(n public.requests)
returns table (seller_id uuid, score integer)
language sql stable security definer set search_path = '' as $function$
  select s.seller_id,
         least(100, max(70 + case when btrim(s.city) <> '' then 15 else 0 end
                           + case when s.min_budget is not null or s.max_budget is not null then 10 else 0 end))::integer
    from public.seller_subscriptions s
   where n.status = 'open' and not n.is_hidden and (n.expires_at is null or n.expires_at > now())
     and not exists (select 1 from public.hochu_suspensions h where h.user_id = n.buyer_id)
     and s.enabled and s.category = any (public.gimmi_category_keys_v158(n.category))
     and s.seller_id <> n.buyer_id
     and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
     and (s.min_budget is null or n.budget >= s.min_budget)
     and (s.max_budget is null or n.budget <= s.max_budget)
     and not exists (select 1 from hochu_workspace_private.blocks b
                      where (b.owner_id = n.buyer_id and b.other_id = s.seller_id) or (b.owner_id = s.seller_id and b.other_id = n.buyer_id))
     and not exists (select 1 from hochu_deletion_private.markers k where k.user_id in (s.seller_id, n.buyer_id))
   group by s.seller_id;
$function$;
revoke all on function gimmi_outbox.request_sellers(public.requests) from public, anon, authenticated;

-- 3. Волна: PRO — первыми и по силе совпадения, затем до 250 остальных, начиная с тех, кого дольше всех не звали.
drop function gimmi_outbox.request_match(public.requests);
create function gimmi_outbox.request_match(n public.requests, p_ctx jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  c_wave constant integer := 250;   -- обычных продавцов за волну
  c_pro constant integer := 1000;   -- продавцов с PRO за волну; остальных дошлёт страховочная задача
  c_waves constant integer := 3;    -- сразу, через час, через сутки
  v_wave integer := greatest(coalesce((p_ctx ->> 'wave')::integer, 1), 1);
  v_fresh integer := case when n.created_at >= now() - interval '1 hour' then 5 else 0 end;
  -- Время волны — по часам, а не по началу транзакции: у следующего желания в той же транзакции очередь уже другая.
  v_now timestamptz := clock_timestamp();
  v_called integer; v_all integer;
begin
  -- Повтор задания: эта волна уже разослана.
  if exists (select 1 from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave >= v_wave) then return; end if;
  -- Следующие волны — только пока на желание никто не ответил.
  if v_wave > 1 and exists (select 1 from public.offers o where o.request_id = n.id) then return; end if;

  with aud as materialized (
    select a.seller_id, a.score,
           exists (select 1 from public.hochu_pro_entitlements_v19 e where e.seller_id = a.seller_id and e.valid_until > now()) as pro
      from gimmi_outbox.request_sellers(n) a
     where not exists (select 1 from gimmi_outbox.wish_calls c where c.request_id = n.id and c.seller_id = a.seller_id)
  ), pick as (
    (select a.seller_id, least(100, a.score + v_fresh) as score, true as pro from aud a where a.pro
      order by a.score desc, a.seller_id limit c_pro)
    union all
    (select a.seller_id, null::integer, false from aud a where not a.pro
      order by (select max(c.called_at) from gimmi_outbox.wish_calls c where c.seller_id = a.seller_id) nulls first,
               md5(a.seller_id::text || n.id::text) limit c_wave)
  ), ins as (
    insert into gimmi_outbox.wish_calls (request_id, seller_id, wave, pro, score, called_at)
    select n.id, p.seller_id, v_wave, p.pro, p.score, v_now from pick p
    on conflict do nothing returning 1
  )
  select (select count(*) from ins), (select count(*) from aud) into v_called, v_all;

  -- PRO: одно оповещение на желание; кому его уже прислала страховочная задача, второе не уходит.
  with pro as (
    select c.seller_id, c.score, gen_random_uuid() as notice
      from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave = v_wave and c.pro
  ), sent as (
    insert into public.hochu_pro_alert_deliveries_v192 (seller_id, request_id, score, notification_id)
    select p.seller_id, n.id, p.score, p.notice from pro p
    on conflict (seller_id, request_id) do nothing
    returning seller_id, score, notification_id
  )
  insert into public.notifications (id, recipient_id, request_id, title, body)
  select s.notification_id, s.seller_id, n.id, '⭐ PRO · Умное совпадение',
         'Совпадение ' || s.score || '/100 · «' || left(n.title, 80) || '» · ' || left(n.city, 65)
           || ' · бюджет ' || to_char(n.budget, 'FM999999999990') || ' ₽'
    from sent s order by s.score desc, s.seller_id;

  insert into public.notifications (recipient_id, request_id, title, body)
  select c.seller_id, n.id, 'Подходящая заявка', 'Новый запрос: «' || left(n.title, 80) || '», ' || left(n.city, 70)
    from gimmi_outbox.wish_calls c where c.request_id = n.id and c.wave = v_wave and not c.pro;

  -- Письма позванным — следом, своим заданием: письмо не задерживает уведомления.
  if v_called > 0 then
    perform gimmi_ops_v151.enqueue('outbox:requests.after',
      jsonb_build_object('t', 'requests', 'op', 'MAIL', 'id', n.id, 'q', 'after'), now(), 'wish-mail:' || n.id || ':' || v_wave);
  end if;
  -- Остались те, кого ещё не звали: следующая волна — через час, потом через сутки после публикации.
  if v_all > v_called and v_wave < c_waves then
    perform gimmi_ops_v151.enqueue('outbox:requests',
      jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', n.id, 'ctx', jsonb_build_object('wave', v_wave + 1)),
      now() + case v_wave when 1 then interval '1 hour' else interval '23 hours' end, 'wish-wave:' || n.id || ':' || (v_wave + 1));
  end if;
end $function$;
revoke all on function gimmi_outbox.request_match(public.requests, jsonb) from public, anon, authenticated;

-- 4. Письмо — тем, кого позвали и кому письмо ещё не ставили. Повтор шага ничего не добавляет.
create or replace function gimmi_outbox.request_mail(n public.requests)
returns void language plpgsql security definer set search_path = '' as $function$
declare s record; v_items uuid[]; m record; v_last timestamptz;
begin
  for s in
    select c.seller_id as id, coalesce(p.wishes, 'hour') as pace from gimmi_outbox.wish_calls c
      join auth.users u on u.id = c.seller_id and coalesce(u.email, '') <> '' and u.email not like '%@login.xn--c1akap.xn--p1ai'
      left join gimmi_mailpref157_private.prefs p on p.user_id = c.seller_id
     where c.request_id = n.id and not c.mailed
       and coalesce(p.wishes, 'hour') <> 'off' and not exists (select 1 from public.hochu_suspensions h where h.user_id = c.seller_id)
  loop
    -- Письмо, которое ещё ждёт отправки, дополняем: одно ожидающее письмо на человека.
    select o.items into v_items from gimmi_mail157_private.outbox o where o.recipient = s.id and o.kind = 'wishes' and o.sent_at is null;
    if n.id = any (v_items) then continue; end if;
    v_items := (array_remove(coalesce(v_items, '{}'), null) || n.id);
    v_items := v_items[greatest(1, cardinality(v_items) - 9):];
    select * into m from gimmi_outbox.wish_mail_text(v_items);
    if m.body is null then continue; end if;
    delete from gimmi_mail157_private.outbox o where o.recipient = s.id and o.kind = 'wishes' and o.sent_at is null returning o.send_after into v_last;
    if not found then
      select max(o.sent_at) into v_last from gimmi_mail157_private.outbox o where o.recipient = s.id and o.kind = 'wishes';
      v_last := greatest(now(), v_last + case s.pace when 'day' then interval '1 day' else interval '1 hour' end);
      -- Раз в день — в 10 утра по Москве.
      if s.pace = 'day' then
        v_last := (date_trunc('day', v_last at time zone 'Europe/Moscow') + interval '10 hours'
          + case when (v_last at time zone 'Europe/Moscow')::time > time '10:00' then interval '1 day' else interval '0' end) at time zone 'Europe/Moscow';
      end if;
    end if;
    -- request_id не ставим: удаление одного желания не должно стирать письмо об остальных.
    insert into gimmi_mail157_private.outbox (recipient, kind, subject, body, link, items, send_after)
    values (s.id, 'wishes', m.subject, m.body, m.link, v_items, v_last);
  end loop;
  update gimmi_outbox.wish_calls c set mailed = true where c.request_id = n.id and not c.mailed;
end $function$;

-- 5. Задания. Публикация ставит два: «сообщить продавцам» (важность 15, до трёх попыток) и «следом» (важность 60) —
-- подбор «Вместе дешевле». Письма ставит сама волна, когда кого-то позвала.
insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts)
values ('outbox:requests.after', 'gimmi_outbox.run(jsonb)', interval '30 seconds', 60, 2)
on conflict (kind) do nothing;
update gimmi_ops_v151.handlers set max_attempts = 3 where kind = 'outbox:requests';

create or replace function gimmi_outbox.steps(p_table text, p_op text)
returns text[] language sql immutable set search_path = '' as $function$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor']
    when 'requests:WAVE' then array['requests.match']
    when 'requests:AFTER' then array['requests.stars']
    when 'requests:MAIL' then array['requests.mail']
    when 'offers:INSERT' then array['offers.notify', 'offers.mail', 'offers.biz', 'offers.price']
    when 'offers:UPDATE' then array['offers.price']
    when 'deals:INSERT' then array['deals.lost', 'deals.mail', 'deals.biz']
    when 'hochu_reports:INSERT' then array['reports.notify']
    else '{}'::text[] end
$function$;

create or replace function gimmi_outbox.capture()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_ctx jsonb := '{}'::jsonb;
begin
  -- Тесты и массовая загрузка могут отключить поиск «созвездий» на время своей транзакции.
  if tg_table_name = 'requests' and coalesce(pg_catalog.current_setting('gimmi_v151.skip_detect', true), '') = 'on' then
    v_ctx := '{"skip_stars": true}'::jsonb;
  end if;
  perform gimmi_ops_v151.enqueue('outbox:' || tg_table_name,
    jsonb_build_object('t', tg_table_name, 'op', tg_op, 'id', new.id, 'ctx', v_ctx));
  -- Новый аудит, п. 551: подбор «Вместе дешевле» — отдельным заданием после уведомлений продавцам.
  if tg_table_name = 'requests' and tg_op = 'INSERT' and not (v_ctx ? 'skip_stars') then
    perform gimmi_ops_v151.enqueue('outbox:requests.after',
      jsonb_build_object('t', 'requests', 'op', 'AFTER', 'id', new.id, 'ctx', v_ctx, 'q', 'after'));
  end if;
  return null;
end $function$;

create or replace function gimmi_outbox.run(p jsonb)
returns text language plpgsql security definer set search_path = '' as $function$
declare
  v_t text := p->>'t'; v_id uuid := (p->>'id')::uuid; v_try int := coalesce((p->>'try')::int, 0);
  -- Задание «следом» (подбор групп, письма) живёт в своей очереди с меньшей важностью; повтор шага остаётся в ней же.
  v_kind text := 'outbox:' || (p->>'t') || coalesce('.' || nullif(p->>'q', ''), '');
  v_steps text[]; v_failed text[] := '{}'; v_errs text[] := '{}'; v_done int := 0; s text;
  r public.requests; o public.offers; d public.deals; h public.hochu_reports;
begin
  if p ? 'steps' then
    select coalesce(array_agg(x), '{}') into v_steps from jsonb_array_elements_text(p->'steps') x;
  else
    v_steps := gimmi_outbox.steps(v_t, p->>'op');
  end if;
  -- Текущая строка: удалённое к моменту обработки не рассылаем.
  case v_t
    when 'requests' then select * into r from public.requests where id = v_id;
    when 'offers' then select * into o from public.offers where id = v_id;
    when 'deals' then select * into d from public.deals where id = v_id;
    when 'hochu_reports' then select * into h from public.hochu_reports where id = v_id;
    else raise exception 'Неизвестная таблица outbox: %', v_t;
  end case;
  if not found then return 'строки уже нет'; end if;

  foreach s in array v_steps loop
    begin
      case s
        when 'requests.match' then perform gimmi_outbox.request_match(r, coalesce(p->'ctx', '{}'::jsonb));
        when 'requests.monitor' then perform gimmi_outbox.request_monitor(r);
        when 'requests.stars' then perform gimmi_outbox.request_stars(r, coalesce(p->'ctx', '{}'::jsonb));
        when 'requests.mail' then perform gimmi_outbox.request_mail(r);
        when 'offers.notify' then perform gimmi_outbox.offer_notify(o);
        when 'offers.mail' then perform gimmi_outbox.offer_mail(o);
        when 'offers.biz' then perform gimmi_outbox.offer_biz(o);
        when 'offers.price' then perform hochu_trade_private.check_price(o.id);
        when 'deals.lost' then perform gimmi_outbox.deal_lost(d);
        when 'deals.mail' then perform gimmi_outbox.deal_mail(d);
        when 'deals.biz' then perform gimmi_outbox.deal_biz(d);
        when 'reports.notify' then perform gimmi_outbox.report_notify(h);
        else raise exception 'Неизвестный шаг outbox: %', s;
      end case;
      v_done := v_done + 1;
    exception when others then
      v_failed := v_failed || s;
      v_errs := v_errs || left(s || ': ' || sqlerrm, 200);
    end;
  end loop;

  if cardinality(v_failed) = 0 then return 'шагов: ' || v_done; end if;
  if v_try < 4 then
    -- Повторяем только неудавшиеся шаги — удачные не дублируются.
    perform gimmi_ops_v151.enqueue(v_kind,
      jsonb_build_object('t', v_t, 'op', p->>'op', 'id', v_id, 'ctx', coalesce(p->'ctx', '{}'::jsonb),
                         'steps', to_jsonb(v_failed), 'try', v_try + 1)
        || case when nullif(p->>'q', '') is null then '{}'::jsonb else jsonb_build_object('q', p->>'q') end,
      now() + gimmi_ops_v151.backoff(v_try + 1));
  else
    perform gimmi_ops_v151.alert(v_kind, 'Побочное действие не выполнено',
      'Задание ' || v_kind || ' (' || v_id || '): ' || array_to_string(v_errs, '; '));
  end if;
  return 'шагов: ' || v_done || '; ошибки: ' || array_to_string(v_errs, '; ');
end $function$;

-- 6. Желание, одобренное после проверки: та же первая волна, что и при обычной публикации (раньше — свои «первые 250»).
create or replace function gimmi_v151_safety.release(p_q gimmi_v151_safety.queue)
returns void language plpgsql security definer set search_path = '' as $function$
declare r public.requests%rowtype; o public.offers%rowtype;
begin
  if p_q.kind = 'request' then
    update public.requests set is_hidden = false where id = p_q.request_id and is_hidden returning * into r;
    if r.id is not null and r.status = 'open' then
      perform gimmi_ops_v151.enqueue('outbox:requests',
        jsonb_build_object('t', 'requests', 'op', 'WAVE', 'id', r.id, 'ctx', jsonb_build_object('wave', 1)), now(), 'wish-wave:' || r.id || ':1');
      perform gimmi_ops_v151.enqueue('outbox:requests.after',
        jsonb_build_object('t', 'requests', 'op', 'AFTER', 'id', r.id, 'ctx', '{}'::jsonb, 'q', 'after'), now(), 'wish-after:' || r.id);
    end if;
  elsif p_q.kind = 'offer' then
    select * into o from public.offers where id = p_q.offer_id;
    if o.id is not null then
      insert into public.notifications(recipient_id, title, body, offer_id, request_id)
      select r2.buyer_id, 'Новое предложение по твоему желанию', 'Продавец предложил вариант. Сравни цену, доставку и условия.', o.id, r2.id
        from public.requests r2 left join hochu_guidance_private.offer_watches w on w.request_id = r2.id and w.buyer_id = r2.buyer_id
       where coalesce(w.enabled, true) and r2.id = o.request_id and r2.status = 'open' and not r2.is_hidden
         and o.seller_id <> r2.buyer_id and not hochu_workspace_private.blocked(r2.buyer_id, o.seller_id);
    end if;
  end if;
end $function$;

-- 7. «Сколько продавцов узнает о желании» — с учётом волн: все с PRO и до 750 остальных (три волны по 250).
create or replace function public.gimmi_wish_reach(p_request uuid)
returns integer language sql stable security definer set search_path = '' as $function$
  select (select (count(*) filter (where x.pro) + least(count(*) filter (where not x.pro), 750))::integer
            from (select exists (select 1 from public.hochu_pro_entitlements_v19 e
                                  where e.seller_id = a.seller_id and e.valid_until > now()) as pro
                    from gimmi_outbox.request_sellers(r) a) x)
    from public.requests r
   where r.id = p_request and r.buyer_id = (select auth.uid()) and r.status = 'open' and not r.is_hidden;
$function$;

-- 8. Сохранённые поиски: порциями по 500 владельцев, с места остановки; желание уходит из очереди, когда уведомлены все.
create or replace function hochu_search_private.process_pending_v158()
returns void language plpgsql security definer set search_path = '' as $function$
declare c_part constant integer := 500; p record; r public.requests; v_n integer; v_last uuid;
begin
 for p in select q.request_id, q.after_user from hochu_search_private.pending_v158 q order by q.queued_at limit 50 for update skip locked loop
  select * into r from public.requests where id = p.request_id;
  v_n := 0;
  if found and r.status = 'open' and not r.is_hidden then
   with recipients as (
    select distinct s.user_id from public.saved_searches s
    where s.enabled and s.user_id <> r.buyer_id and (s.category = '' or s.categories @> array[r.category])
      and s.created_at <= r.created_at and (p.after_user is null or s.user_id > p.after_user)
      and not hochu_workspace_private.blocked(s.user_id, r.buyer_id)
      and hochu_search_private.matches(s, r)
    order by s.user_id limit c_part
   ), fresh as (
    insert into hochu_search_private.notified_requests (user_id, request_id)
    select user_id, r.id from recipients on conflict do nothing returning user_id
   ), told as (
    insert into public.notifications (recipient_id, request_id, title, body)
    select f.user_id, r.id, 'Совпадение с сохранённым поиском', 'Новый запрос: «' || left(r.title, 80) || '», ' || left(r.city, 70)
    from fresh f where not exists (select 1 from public.notifications n where n.recipient_id = f.user_id and n.request_id = r.id)
    returning 1
   )
   select count(*), (array_agg(user_id order by user_id desc))[1] into v_n, v_last from recipients;
  end if;
  if v_n >= c_part then
   -- Порция полная — совпавшие могли остаться: продолжим со следующего владельца в следующем проходе.
   update hochu_search_private.pending_v158 set after_user = v_last where request_id = p.request_id;
  else
   delete from hochu_search_private.pending_v158 where request_id = p.request_id;
  end if;
 end loop;
end;$function$;

-- 9. PRO-оповещения: страховочная задача. Новые желания — первыми, внутри желания — по силе совпадения; кому волна уже
-- прислала оповещение, второе не уходит; отметка «прочитано» не сбрасывается; блокировки учитываются.
create or replace function public.hochu_pro_alert_batch_v192(p_limit integer default 250)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_max integer := least(greatest(coalesce(p_limit, 250), 1), 500);
  r public.requests; v_row record; v_notification_id uuid; v_inserted integer;
  v_processed integer := 0; v_enriched integer := 0; v_created integer := 0; v_text text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  -- Защита от параллельных запусков расписания.
  if not pg_catalog.pg_try_advisory_xact_lock(192, 192) then
    return pg_catalog.jsonb_build_object('busy', true, 'processed', 0);
  end if;

  for r in
    select q.* from public.requests q
     where q.status = 'open' and q.is_hidden is not true
       and q.created_at >= now() - interval '48 hours' and q.created_at <= now()
     order by q.created_at desc, q.id
  loop
    exit when v_processed >= v_max;
    for v_row in
      select a.seller_id, least(100, a.score + case when r.created_at >= now() - interval '1 hour' then 5 else 0 end)::integer as score
        from gimmi_outbox.request_sellers(r) a
        join public.hochu_pro_entitlements_v19 e on e.seller_id = a.seller_id and e.valid_until > now()
       where not exists (select 1 from public.hochu_pro_alert_deliveries_v192 d where d.seller_id = a.seller_id and d.request_id = r.id)
       order by 2 desc, a.seller_id
       limit v_max - v_processed
    loop
      insert into public.hochu_pro_alert_deliveries_v192 (seller_id, request_id, score)
      values (v_row.seller_id, r.id, v_row.score)
      on conflict (seller_id, request_id) do nothing;
      get diagnostics v_inserted = row_count;
      if v_inserted = 0 then continue; end if;
      insert into gimmi_outbox.wish_calls (request_id, seller_id, wave, pro, score)
      values (r.id, v_row.seller_id, 0, true, v_row.score) on conflict do nothing;

      v_text := 'Совпадение ' || v_row.score::text || '/100 · «' || pg_catalog.left(r.title, 80) || '» · '
        || pg_catalog.left(r.city, 65) || ' · бюджет ' || pg_catalog.to_char(r.budget, 'FM999999999990') || ' ₽';

      -- Обычное уведомление о том же желании уже пришло (PRO куплен позже) — дополняем его, а не шлём второе.
      select n.id into v_notification_id from public.notifications n
       where n.recipient_id = v_row.seller_id and n.request_id = r.id and n.title = 'Подходящая заявка'
       order by n.created_at desc limit 1;

      if v_notification_id is not null then
        -- Новый аудит, п. 552: прочитанное остаётся прочитанным.
        update public.notifications set title = '⭐ PRO · Умное совпадение', body = v_text where id = v_notification_id;
        v_enriched := v_enriched + 1;
      else
        insert into public.notifications (recipient_id, request_id, title, body)
        values (v_row.seller_id, r.id, '⭐ PRO · Умное совпадение', v_text)
        returning id into v_notification_id;
        v_created := v_created + 1;
      end if;

      update public.hochu_pro_alert_deliveries_v192 set notification_id = v_notification_id
       where seller_id = v_row.seller_id and request_id = r.id;
      v_notification_id := null;
      v_processed := v_processed + 1;
    end loop;
  end loop;

  return pg_catalog.jsonb_build_object('busy', false, 'processed', v_processed, 'enriched_existing', v_enriched,
    'created_missing', v_created, 'window_hours', 48);
end;
$function$;

-- Пока PRO ни у кого нет, страховочная задача не запускается вовсе.
update gimmi_ops_v151.tasks set guard = 'exists (select 1 from public.hochu_pro_entitlements_v19 where valid_until > now())'
 where name = 'hochu-pro-alerts-v157' and guard is null;

create or replace function gimmi_ops_v151.task_pro_alerts_v157()
returns jsonb language plpgsql set search_path = '' as $function$
declare v jsonb; v_prev text := pg_catalog.current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.hochu_pro_alert_batch_v192(500);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_prev, ''), true);
  return v;
end $function$;

-- 10. На телефон PRO-оповещение идёт по тому же правилу, что «Подходящая заявка»: не чаще раза в час, остальные копятся
-- (раньше PRO получал обычное уведомление, а потом оно переименовывалось — правило часа действовало и на него).
create or replace function gimi_private.push_on_notification_v67()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  v_title text := new.title;
  v_body text := new.body;
  v_price numeric; v_budget numeric; v_wish text;
begin
  begin
    -- 164.3.74: вызов нужен сразу или не нужен вовсе — в тихие часы он не ждёт утра (в колокольчике останется «Пропущенный звонок»).
    if new.title = 'Входящий звонок' and gimmi_push.quiet_now(new.recipient_id) then return new; end if;
    -- Новый аудит, п. 485: человек выключил этот вид уведомлений на телефон или приглушил переписку. Событие остаётся
    -- в колокольчике, на устройство (и в мессенджер) не уходит. Деньги, спор, безопасность и незнакомые виды идут всегда.
    if gimmi_push.skip(new.recipient_id, new.title, new.offer_id) then return new; end if;
    if new.offer_id is not null and new.title = 'Новое предложение по твоему желанию' then
      select o.price, r.budget, r.title into v_price, v_budget, v_wish
      from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      if v_price is not null and v_price > 0 then
        v_title := 'Новое предложение: ' || replace(to_char(round(v_price), 'FM999,999,999,990'), ',', ' ') || ' ₽';
        v_body := left(coalesce(v_wish, ''), 80) || case
          when v_budget is null or v_budget <= 0 then ''
          when v_price < v_budget then ' — на ' || greatest(1, round((1 - v_price / v_budget) * 100))::text || '% ниже бюджета'
          when v_price > v_budget then ' — выше бюджета'
          else ' — в пределах бюджета' end;
      end if;
    end if;
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title in ('Подходящая заявка', '⭐ PRO · Умное совпадение'));
  exception when others then
    null; -- доставка на телефон никогда не должна мешать записи уведомления
  end;
  return new;
end $function$;

-- 11. Журнал «кого звали» нужен, пока идут волны и чтобы знать, кого давно не звали: старше 30 дней — удаляем.
create or replace function gimmi_ops_v151.cleanup()
returns jsonb language plpgsql set search_path = '' as $function$
declare a int; b int; c int; d int;
begin
  delete from gimmi_ops_v151.log where (at < now() - interval '3 days' and kind in ('task', 'job', 'tick') and error is null)
    or at < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from gimmi_ops_v151.jobs where (status = 'done' and finished_at < now() - interval '7 days')
    or (status = 'dead' and finished_at < now() - interval '30 days');
  get diagnostics b = row_count;
  delete from gimmi_ops_v151.alerts where last_at < now() - interval '2 days';
  get diagnostics c = row_count;
  delete from gimmi_outbox.wish_calls where called_at < now() - interval '30 days';
  get diagnostics d = row_count;
  return jsonb_build_object('log', a, 'jobs', b, 'alerts', c, 'wish_calls', d);
end $function$;

-- 12. П. 591: групповое предложение «Вместе дешевле». Участнику, у которого с продавцом блокировка (в любую сторону),
-- не шлём ни «Групповое предложение», ни «Предложение отозвано», ни «Новая доступная цена» прежнего механизма.
-- Большая функция правится на месте: берётся её действующее тело, меняется ровно один отрывок (не найден — ошибка).
create function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_stars_v151(text,jsonb)',
  'union all select x.buyer_id, x.request_id, 1 from gimmi_v151_stars.candidates x where x.star_id = s.id) z order by z.buyer_id, z.pri loop',
  'union all select x.buyer_id, x.request_id, 1 from gimmi_v151_stars.candidates x where x.star_id = s.id) z
               where not hochu_workspace_private.blocked(z.buyer_id, a) order by z.buyer_id, z.pri loop');
select pg_temp.patch('public.gimmi_stars_v151(text,jsonb)',
  'for t in select m.buyer_id, m.request_id from gimmi_v151_stars.members m where m.star_id = s.id loop
        perform gimmi_v151_stars.notify(t.buyer_id, ''✨ Вместе дешевле · Предложение отозвано'',',
  'for t in select m.buyer_id, m.request_id from gimmi_v151_stars.members m where m.star_id = s.id
                 and not hochu_workspace_private.blocked(m.buyer_id, a) loop
        perform gimmi_v151_stars.notify(t.buyer_id, ''✨ Вместе дешевле · Предложение отозвано'',');
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  'WHERE m.campaign_id = p_campaign_id;',
  'WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id));');
drop function pg_temp.patch(regprocedure, text, text);
