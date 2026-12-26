-- Откат 20270122060100_gimmi_wish_waves.sql (новый аудит, пп. 549, 591, 552, часть п. 551): рассылка о новом желании —
-- в прежнем виде: первые 250 подписанных по номеру, без учёта чёрного списка, PRO — только задачей раз в 15 минут.
-- Задания новых видов (волны, письма, «следом») из очереди убираются: прежний обработчик их не знает.
delete from gimmi_ops_v151.jobs where status in ('pending', 'failed')
   and (kind = 'outbox:requests.after' or (kind = 'outbox:requests' and payload ->> 'op' in ('WAVE', 'AFTER', 'MAIL')));
delete from gimmi_ops_v151.handlers where kind = 'outbox:requests.after';
update gimmi_ops_v151.handlers set max_attempts = 1 where kind = 'outbox:requests';
update gimmi_ops_v151.tasks set guard = null where name = 'hochu-pro-alerts-v157';

drop function if exists gimmi_outbox.request_match(public.requests, jsonb);
drop function if exists gimmi_outbox.request_sellers(public.requests);

CREATE OR REPLACE FUNCTION gimmi_outbox.request_sellers(n requests)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct s.seller_id from public.seller_subscriptions s
   where n.status = 'open' and not n.is_hidden and s.enabled and s.category = any (public.gimmi_category_keys_v158(n.category))
     and s.seller_id <> n.buyer_id
     and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
     and (s.min_budget is null or n.budget >= s.min_budget)
     and (s.max_budget is null or n.budget <= s.max_budget)
   order by s.seller_id limit 250;
$function$
;

CREATE OR REPLACE FUNCTION gimmi_outbox.request_match(n requests)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.notifications (recipient_id, request_id, title, body)
  select x, n.id, 'Подходящая заявка', 'Новый запрос: «' || left(n.title, 80) || '», ' || left(n.city, 70)
    from gimmi_outbox.request_sellers(n) x;
$function$
;

revoke all on function gimmi_outbox.request_sellers(public.requests) from public, anon, authenticated;
revoke all on function gimmi_outbox.request_match(public.requests) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_outbox.request_mail(n requests)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s record; v_items uuid[]; m record; v_last timestamptz;
begin
  for s in
    select x.id, coalesce(p.wishes, 'hour') as pace from gimmi_outbox.request_sellers(n) x(id)
      join auth.users u on u.id = x.id and coalesce(u.email, '') <> '' and u.email not like '%@login.xn--c1akap.xn--p1ai'
      left join gimmi_mailpref157_private.prefs p on p.user_id = x.id
     where coalesce(p.wishes, 'hour') <> 'off' and not exists (select 1 from public.hochu_suspensions h where h.user_id = x.id)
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
end $function$
;

CREATE OR REPLACE FUNCTION gimmi_outbox.steps(p_table text, p_op text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor', 'requests.stars', 'requests.mail']
    when 'offers:INSERT' then array['offers.notify', 'offers.mail', 'offers.biz', 'offers.price']
    when 'offers:UPDATE' then array['offers.price']
    when 'deals:INSERT' then array['deals.lost', 'deals.mail', 'deals.biz']
    when 'hochu_reports:INSERT' then array['reports.notify']
    else '{}'::text[] end
$function$
;

CREATE OR REPLACE FUNCTION gimmi_outbox.capture()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_ctx jsonb := '{}'::jsonb;
begin
  -- Тесты и массовая загрузка могут отключить поиск «созвездий» на время своей транзакции.
  if tg_table_name = 'requests' and coalesce(pg_catalog.current_setting('gimmi_v151.skip_detect', true), '') = 'on' then
    v_ctx := '{"skip_stars": true}'::jsonb;
  end if;
  perform gimmi_ops_v151.enqueue('outbox:' || tg_table_name,
    jsonb_build_object('t', tg_table_name, 'op', tg_op, 'id', new.id, 'ctx', v_ctx));
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION gimmi_outbox.run(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_t text := p->>'t'; v_id uuid := (p->>'id')::uuid; v_try int := coalesce((p->>'try')::int, 0);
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
        when 'requests.match' then perform gimmi_outbox.request_match(r);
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
    perform gimmi_ops_v151.enqueue('outbox:' || v_t,
      jsonb_build_object('t', v_t, 'op', p->>'op', 'id', v_id, 'ctx', coalesce(p->'ctx', '{}'::jsonb),
                         'steps', to_jsonb(v_failed), 'try', v_try + 1),
      now() + gimmi_ops_v151.backoff(v_try + 1));
  else
    perform gimmi_ops_v151.alert('outbox:' || v_t, 'Побочное действие не выполнено',
      'Задание outbox:' || v_t || ' (' || v_id || '): ' || array_to_string(v_errs, '; '));
  end if;
  return 'шагов: ' || v_done || '; ошибки: ' || array_to_string(v_errs, '; ');
end $function$
;

CREATE OR REPLACE FUNCTION gimmi_v151_safety.release(p_q gimmi_v151_safety.queue)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; o public.offers%rowtype;
begin
  if p_q.kind = 'request' then
    update public.requests set is_hidden = false where id = p_q.request_id and is_hidden returning * into r;
    if r.id is not null and r.status = 'open' then
      insert into public.notifications (recipient_id, request_id, title, body)
      select distinct s.seller_id, r.id, 'Подходящая заявка', 'Новый запрос: «' || left(r.title, 80) || '», ' || left(r.city, 70)
        from public.seller_subscriptions s
       where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category)) and s.seller_id <> r.buyer_id
         and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
         and (s.min_budget is null or r.budget >= s.min_budget) and (s.max_budget is null or r.budget <= s.max_budget)
       order by s.seller_id limit 250;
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
end $function$
;

CREATE OR REPLACE FUNCTION public.gimmi_wish_reach(p_request uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select least(count(distinct s.seller_id), 250)::integer
            from public.seller_subscriptions s
           where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))
             and s.seller_id <> r.buyer_id
             and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
             and (s.min_budget is null or r.budget >= s.min_budget)
             and (s.max_budget is null or r.budget <= s.max_budget))
    from public.requests r
   where r.id = p_request and r.buyer_id = (select auth.uid()) and r.status = 'open' and not r.is_hidden;
$function$
;

CREATE OR REPLACE FUNCTION hochu_search_private.process_pending_v158()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; r public.requests;
begin
 for p in select q.request_id from hochu_search_private.pending_v158 q order by q.queued_at limit 50 for update skip locked loop
  select * into r from public.requests where id = p.request_id;
  if found and r.status = 'open' and not r.is_hidden then
   with recipients as (
    select distinct s.user_id from public.saved_searches s
    where s.enabled and s.user_id <> r.buyer_id and (s.category = '' or s.categories @> array[r.category])
      and s.created_at <= r.created_at and hochu_search_private.matches(s, r)
    limit 500
   ), fresh as (
    insert into hochu_search_private.notified_requests (user_id, request_id)
    select user_id, r.id from recipients on conflict do nothing returning user_id
   )
   insert into public.notifications (recipient_id, request_id, title, body)
   select f.user_id, r.id, 'Совпадение с сохранённым поиском', 'Новый запрос: «' || left(r.title, 80) || '», ' || left(r.city, 70)
   from fresh f where not exists (select 1 from public.notifications n where n.recipient_id = f.user_id and n.request_id = r.id);
  end if;
  delete from hochu_search_private.pending_v158 where request_id = p.request_id;
 end loop;
end;$function$
;

CREATE OR REPLACE FUNCTION public.hochu_pro_alert_batch_v192(p_limit integer DEFAULT 250)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_max integer := LEAST(GREATEST(COALESCE(p_limit, 250), 1), 500);
  v_row record;
  v_notification_id uuid;
  v_inserted integer;
  v_processed integer := 0;
  v_enriched integer := 0;
  v_created integer := 0;
  v_text text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required'
      USING ERRCODE = '42501';
  END IF;

  -- Защита от параллельных запусков расписания.
  IF NOT pg_catalog.pg_try_advisory_xact_lock(192, 192) THEN
    RETURN pg_catalog.jsonb_build_object(
      'busy', true,
      'processed', 0
    );
  END IF;

  FOR v_row IN
    SELECT
      r.id AS request_id,
      r.title,
      r.city,
      r.budget,
      r.created_at,
      s.seller_id,

      LEAST(
        100,
        MAX(
          70
          + CASE
              WHEN pg_catalog.btrim(s.city) <> '' THEN 15
              ELSE 0
            END
          + CASE
              WHEN s.min_budget IS NOT NULL
                OR s.max_budget IS NOT NULL
              THEN 10
              ELSE 0
            END
          + CASE
              WHEN r.created_at >= now() - interval '1 hour'
              THEN 5
              ELSE 0
            END
        )
      )::integer AS score

    FROM public.requests r

    JOIN public.seller_subscriptions s
      ON s.enabled = true
      AND s.category = any(public.gimmi_category_keys_v158(r.category))
      AND s.seller_id <> r.buyer_id
      AND (
        pg_catalog.btrim(s.city) = ''
        OR pg_catalog.lower(pg_catalog.btrim(s.city))
          = pg_catalog.lower(pg_catalog.btrim(r.city))
      )
      AND (
        s.min_budget IS NULL
        OR r.budget >= s.min_budget
      )
      AND (
        s.max_budget IS NULL
        OR r.budget <= s.max_budget
      )

    JOIN public.hochu_pro_entitlements_v19 e
      ON e.seller_id = s.seller_id
      AND e.valid_until > now()

    WHERE r.status = 'open'
      AND r.is_hidden IS NOT TRUE
      AND r.created_at >= now() - interval '48 hours'
      AND r.created_at <= now()

      AND NOT EXISTS (
        SELECT 1
        FROM public.hochu_pro_alert_deliveries_v192 d
        WHERE d.seller_id = s.seller_id
          AND d.request_id = r.id
      )

    GROUP BY
      r.id,
      r.title,
      r.city,
      r.budget,
      r.created_at,
      s.seller_id

    ORDER BY
      r.created_at ASC,
      r.id,
      s.seller_id

    LIMIT v_max

  LOOP
    INSERT INTO public.hochu_pro_alert_deliveries_v192
      (seller_id, request_id, score)
    VALUES (
      v_row.seller_id,
      v_row.request_id,
      v_row.score
    )
    ON CONFLICT (seller_id, request_id) DO NOTHING;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted = 0 THEN
      CONTINUE;
    END IF;

    v_text :=
      'Совпадение ' || v_row.score::text
      || '/100 · «'
      || pg_catalog.left(v_row.title, 80)
      || '» · '
      || pg_catalog.left(v_row.city, 65)
      || ' · бюджет '
      || pg_catalog.to_char(v_row.budget, 'FM999999999990')
      || ' ₽';

    -- Старый триггер v9 присылает ровно такую тему.
    SELECT n.id INTO v_notification_id
    FROM public.notifications n
    WHERE n.recipient_id = v_row.seller_id
      AND n.request_id = v_row.request_id
      AND n.title = 'Подходящая заявка'
    ORDER BY n.created_at DESC
    LIMIT 1;

    IF v_notification_id IS NOT NULL THEN
      UPDATE public.notifications
      SET
        title = '⭐ PRO · Умное совпадение',
        body = v_text,
        read_at = NULL
      WHERE id = v_notification_id;

      v_enriched := v_enriched + 1;

    ELSE
      INSERT INTO public.notifications (
        recipient_id,
        request_id,
        title,
        body
      )
      VALUES (
        v_row.seller_id,
        v_row.request_id,
        '⭐ PRO · Умное совпадение',
        v_text
      )
      RETURNING id INTO v_notification_id;

      v_created := v_created + 1;
    END IF;

    UPDATE public.hochu_pro_alert_deliveries_v192
    SET notification_id = v_notification_id
    WHERE seller_id = v_row.seller_id
      AND request_id = v_row.request_id;

    v_notification_id := NULL;
    v_processed := v_processed + 1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'busy', false,
    'processed', v_processed,
    'enriched_existing', v_enriched,
    'created_missing', v_created,
    'window_hours', 48
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_pro_alerts_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v jsonb; v_prev text := pg_catalog.current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.hochu_pro_alert_batch_v192(250);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_prev, ''), true);
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION gimi_private.push_on_notification_v67()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title = 'Подходящая заявка');
  exception when others then
    null; -- доставка на телефон никогда не должна мешать записи уведомления
  end;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION gimmi_ops_v151.cleanup()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a int; b int; c int;
begin
  delete from gimmi_ops_v151.log where (at < now() - interval '3 days' and kind in ('task', 'job', 'tick') and error is null)
    or at < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from gimmi_ops_v151.jobs where (status = 'done' and finished_at < now() - interval '7 days')
    or (status = 'dead' and finished_at < now() - interval '30 days');
  get diagnostics b = row_count;
  delete from gimmi_ops_v151.alerts where last_at < now() - interval '2 days';
  get diagnostics c = row_count;
  return jsonb_build_object('log', a, 'jobs', b, 'alerts', c);
end $function$
;

-- П. 591, «Вместе дешевле»: проверка блокировки убирается из трёх рассылок — обратная замена тех же отрывков.
create function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_stars_v151(text,jsonb)',
  'union all select x.buyer_id, x.request_id, 1 from gimmi_v151_stars.candidates x where x.star_id = s.id) z
               where not hochu_workspace_private.blocked(z.buyer_id, a) order by z.buyer_id, z.pri loop',
  'union all select x.buyer_id, x.request_id, 1 from gimmi_v151_stars.candidates x where x.star_id = s.id) z order by z.buyer_id, z.pri loop');
select pg_temp.patch('public.gimmi_stars_v151(text,jsonb)',
  'for t in select m.buyer_id, m.request_id from gimmi_v151_stars.members m where m.star_id = s.id
                 and not hochu_workspace_private.blocked(m.buyer_id, a) loop',
  'for t in select m.buyer_id, m.request_id from gimmi_v151_stars.members m where m.star_id = s.id loop');
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  'WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id));',
  'WHERE m.campaign_id = p_campaign_id;');
drop function pg_temp.patch(regprocedure, text, text);

alter table hochu_search_private.pending_v158 drop column if exists after_user;
drop table if exists gimmi_outbox.wish_calls;
