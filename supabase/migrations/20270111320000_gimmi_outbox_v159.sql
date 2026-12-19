-- ГИММИ 159.1 (AUDIT-076): побочные действия записи — в очередь диспетчера (outbox).
-- Было: при публикации желания, предложения и выборе продавца в той же транзакции
-- пользователя выполнялись рассылки «Подходящая заявка» (до 250 продавцов), мониторинг магазинов, поиск
-- «созвездий», письма, выгрузка в CRM, порог цены, уведомление о проигравших предложениях.
-- Латентность записи = сумма всех эффектов, ошибка любого откатывала саму запись.
-- Стало: на таблице одна AFTER-запись в gimmi_ops_v151.jobs (вид outbox:<таблица>), диспетчер выполняет шаги
-- в течение минуты. Каждый шаг — в своей подтранзакции: сбой одного не мешает остальным; неудавшиеся шаги
-- ставятся отдельным заданием с задержкой (до 5 попыток), затем — уведомление администраторам.
-- В транзакции остаются проверки (BEFORE), ревизии, история, снимки условий сделки, отметка кэша доверия,
-- всё по сообщениям чата (уведомление и проверка на мошенничество должны срабатывать сразу — предупреждение
-- получатель видит под самим сообщением) и всё, что зависит от auth.uid().
-- Шаги читают текущую строку: удалённое или скрытое к моменту обработки не рассылается.
-- Прежние триггерные функции не удаляются — их использует откат.

create schema if not exists gimmi_outbox;
revoke all on schema gimmi_outbox from public, anon, authenticated;

-- Какие шаги у события «таблица + операция».
create or replace function gimmi_outbox.steps(p_table text, p_op text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor', 'requests.stars']
    when 'offers:INSERT' then array['offers.notify', 'offers.mail', 'offers.biz', 'offers.price']
    when 'offers:UPDATE' then array['offers.price']
    when 'deals:INSERT' then array['deals.lost', 'deals.mail', 'deals.biz']
    else '{}'::text[] end
$$;

-- Единственный AFTER-триггер побочных действий: только запись задания.
create or replace function gimmi_outbox.capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_ctx jsonb := '{}'::jsonb;
begin
  -- Тесты и массовая загрузка могут отключить поиск «созвездий» на время своей транзакции.
  if tg_table_name = 'requests' and coalesce(pg_catalog.current_setting('gimmi_v151.skip_detect', true), '') = 'on' then
    v_ctx := '{"skip_stars": true}'::jsonb;
  end if;
  perform gimmi_ops_v151.enqueue('outbox:' || tg_table_name,
    jsonb_build_object('t', tg_table_name, 'op', tg_op, 'id', new.id, 'ctx', v_ctx));
  return null;
end $$;

-- ===== Шаги. Логика перенесена из прежних триггерных функций без изменений (NEW → текущая строка).

-- requests.match ← public.hochu_notify_matching_sellers_v9
create or replace function gimmi_outbox.request_match(n public.requests)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if n.status <> 'open' or n.is_hidden then return; end if;
  insert into public.notifications (recipient_id, request_id, title, body)
  select distinct s.seller_id, n.id, 'Подходящая заявка',
         'Новый запрос: «' || left(n.title, 80) || '», ' || left(n.city, 70)
  from public.seller_subscriptions s
  where s.enabled and s.category = any(public.gimmi_category_keys_v158(n.category))
    and s.seller_id <> n.buyer_id
    and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
    and (s.min_budget is null or n.budget >= s.min_budget)
    and (s.max_budget is null or n.budget <= s.max_budget)
  order by s.seller_id limit 250;
end $$;

-- requests.monitor ← hochu_social_private.immediate_monitor
create or replace function gimmi_outbox.request_monitor(n public.requests)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if n.status <> 'open' or n.is_hidden then return; end if;
  with matched as (
    insert into hochu_social_private.monitor_seen(shop_id, request_id)
    select rr.shop_id, n.id from hochu_social_private.rules rr join hochu_growth_private.shops s on s.id = rr.shop_id
    where rr.monitor and s.active and hochu_social_private.plan(s.owner_id) >= 1 and s.owner_id <> n.buyer_id
      and not hochu_workspace_private.blocked(s.owner_id, n.buyer_id) and (s.city = '' or s.city = n.city)
      and (rr.min_budget is null or n.budget >= rr.min_budget) and (rr.max_budget is null or n.budget <= rr.max_budget)
      and exists (select 1 from hochu_growth_private.products p
                  join hochu_workspace_private.category_map pc on pc.category = p.category
                  join hochu_workspace_private.category_map rc on rc.category = n.category
                  where p.shop_id = s.id and p.active and p.stock > 0 and p.updated_at > now() - interval '24 hours'
                    and pc.parent = rc.parent and p.price <= n.budget)
    on conflict do nothing returning shop_id)
  insert into public.notifications(recipient_id, request_id, title, body)
  select s.owner_id, n.id, 'Расширенный мониторинг · новая заявка',
         'Найдено соответствие правилам и актуальному каталогу. Контакты покупателя не раскрываются.'
  from matched mm join hochu_growth_private.shops s on s.id = mm.shop_id;
end $$;

-- requests.stars ← gimmi_v151_stars.on_wish (у диспетчера нет JWT — подменять заявки не нужно)
create or replace function gimmi_outbox.request_stars(n public.requests, p_ctx jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if n.status <> 'open' or n.is_hidden or coalesce((p_ctx->>'skip_stars')::boolean, false) then return; end if;
  perform gimmi_v151_stars.detect(n.category, true);
end $$;

-- offers.notify ← hochu_guidance_private.offer_notice_v33
create or replace function gimmi_outbox.offer_notify(n public.offers)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications(recipient_id, title, body, offer_id, request_id)
  select r.buyer_id, 'Новое предложение по вашему желанию', 'Продавец предложил вариант. Сравните цену, доставку и условия.', n.id, r.id
  from public.requests r
  left join hochu_guidance_private.offer_watches w on w.request_id = r.id and w.buyer_id = r.buyer_id
  where coalesce(w.enabled, true) and r.id = n.request_id and r.status = 'open' and not r.is_hidden
    and (r.expires_at is null or r.expires_at > now()) and n.seller_id <> r.buyer_id
    and not hochu_workspace_private.blocked(r.buyer_id, n.seller_id)
    and not exists (select 1 from public.hochu_suspensions where user_id in (r.buyer_id, n.seller_id))
    and public.gimmi_offer_visible_v151(n.id);
end $$;

-- offers.mail ← gimmi_mail157_private.on_offer
create or replace function gimmi_outbox.offer_mail(n public.offers)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_n int; v_min numeric;
begin
  select q.id, q.buyer_id, q.title into r from public.requests q where q.id = n.request_id;
  if not found or r.buyer_id = n.seller_id then return; end if;
  if exists (select 1 from gimmi_mail157_private.outbox o where o.recipient = r.buyer_id and o.request_id = r.id and o.kind = 'offers'
             and o.created_at > now() - interval '3 hours') then return; end if;
  select count(*), min(o.price) into v_n, v_min from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id;
  insert into gimmi_mail157_private.outbox (recipient, kind, request_id, subject, body, link)
  values (r.buyer_id, 'offers', r.id,
    left('По желанию «' || r.title || '» — ' || v_n || case when v_n % 10 = 1 and v_n % 100 <> 11 then ' предложение' when v_n % 10 between 2 and 4 and v_n % 100 not between 12 and 14 then ' предложения' else ' предложений' end, 200),
    'Продавцы ответили на твоё желание «' || left(r.title, 120) || '». ' || case when v_min is not null then 'Цена — от ' || regexp_replace(trunc(v_min)::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g') || ' ₽. ' else '' end || 'Сравни предложения и выбери лучшее.',
    'https://kraftka98.github.io/-/?wish=' || r.id || '&utm_source=email&utm_medium=offers');
end $$;

-- offers.biz ← gimmi_v151_biz.enqueue_offer
create or replace function gimmi_outbox.offer_biz(n public.offers)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
  select i.id, 'offer', n.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
  where i.seller_id = n.seller_id and p.enabled and i.active and i.status = 'ok' and i.provider in ('amocrm', 'bitrix24')
    and coalesce((i.config->>'export')::boolean, false)
  on conflict (integration_id, kind, ref_id) do nothing;
end $$;

-- deals.lost ← gimmi_v157_private.notify_lost_offers
create or replace function gimmi_outbox.deal_lost(n public.deals)
returns void language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select left(r.title, 80) into v_title from public.requests r where r.id = n.request_id;
  insert into public.notifications (recipient_id, offer_id, request_id, title, body)
  select o.seller_id, o.id, n.request_id, 'Покупатель выбрал другое предложение',
         'По желанию «' || coalesce(v_title, 'без названия') || '» покупатель выбрал другого продавца. Спасибо за предложение — посмотрите похожие открытые желания.'
  from public.offers o
  where o.request_id = n.request_id and o.id <> n.offer_id and o.seller_id <> n.seller_id
    and not exists (select 1 from public.notifications x where x.offer_id = o.id and x.title = 'Покупатель выбрал другое предложение');
end $$;

-- deals.mail ← gimmi_mail157_private.on_deal
create or replace function gimmi_outbox.deal_mail(n public.deals)
returns void language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select q.title into v_title from public.requests q where q.id = n.request_id;
  insert into gimmi_mail157_private.outbox (recipient, kind, request_id, subject, body, link)
  values (n.seller_id, 'chosen', n.request_id, left('Покупатель выбрал твоё предложение: «' || coalesce(v_title, 'желание') || '»', 200),
    'Твоё предложение выбрали. Открой сделку, договорись о передаче и ответь покупателю в переписке.',
    'https://kraftka98.github.io/-/?wish=' || n.request_id || '&utm_source=email&utm_medium=chosen');
end $$;

-- deals.biz ← gimmi_v151_biz.enqueue_deal
create or replace function gimmi_outbox.deal_biz(n public.deals)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
  select i.id, 'deal', n.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
  where i.seller_id = n.seller_id and p.enabled and i.active and i.status = 'ok'
    and ((i.provider in ('amocrm', 'bitrix24') and coalesce((i.config->>'export')::boolean, false))
      or (i.provider in ('moysklad', 'onec') and coalesce((i.config->>'orders')::boolean, false)))
  on conflict (integration_id, kind, ref_id) do nothing;
end $$;

-- ===== Обработчик задания outbox:<таблица>. Payload: t, op, id, ctx, steps (только при повторе), try.
create or replace function gimmi_outbox.run(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t text := p->>'t'; v_id uuid := (p->>'id')::uuid; v_try int := coalesce((p->>'try')::int, 0);
  v_steps text[]; v_failed text[] := '{}'; v_errs text[] := '{}'; v_done int := 0; s text;
  r public.requests; o public.offers; d public.deals;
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
    else raise exception 'Неизвестная таблица outbox: %', v_t;
  end case;
  if not found then return 'строки уже нет'; end if;

  foreach s in array v_steps loop
    begin
      case s
        when 'requests.match' then perform gimmi_outbox.request_match(r);
        when 'requests.monitor' then perform gimmi_outbox.request_monitor(r);
        when 'requests.stars' then perform gimmi_outbox.request_stars(r, coalesce(p->'ctx', '{}'::jsonb));
        when 'offers.notify' then perform gimmi_outbox.offer_notify(o);
        when 'offers.mail' then perform gimmi_outbox.offer_mail(o);
        when 'offers.biz' then perform gimmi_outbox.offer_biz(o);
        when 'offers.price' then perform hochu_trade_private.check_price(o.id);
        when 'deals.lost' then perform gimmi_outbox.deal_lost(d);
        when 'deals.mail' then perform gimmi_outbox.deal_mail(d);
        when 'deals.biz' then perform gimmi_outbox.deal_biz(d);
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
end $$;

-- Немедленная обработка очереди outbox (для тестов и ручного запуска владельцем через SQL).
create or replace function gimmi_outbox.drain(p_limit int default 1000)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v_id bigint; n int := 0;
begin
  loop
    exit when n >= p_limit;
    update gimmi_ops_v151.jobs j set status = 'running', locked_at = clock_timestamp(), attempts = j.attempts + 1
     where j.id = (select x.id from gimmi_ops_v151.jobs x
                    where x.kind like 'outbox:%' and x.status in ('pending', 'failed') and x.run_at <= now()
                    order by x.id limit 1 for update skip locked)
    returning j.id into v_id;
    exit when v_id is null;
    perform gimmi_ops_v151.run_job(v_id, now());
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on all functions in schema gimmi_outbox from public, anon, authenticated;
grant usage on schema gimmi_outbox to service_role;
grant execute on function gimmi_outbox.drain(int) to service_role;

-- Обработчики диспетчера: высокий приоритет (раньше чисток), одна попытка — повторы шагов делает сам run.
insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts) values
  ('outbox:requests', 'gimmi_outbox.run(jsonb)', interval '30 seconds', 15, 1),
  ('outbox:offers',   'gimmi_outbox.run(jsonb)', interval '30 seconds', 15, 1),
  ('outbox:deals',    'gimmi_outbox.run(jsonb)', interval '30 seconds', 15, 1)
on conflict (kind) do update set fn = excluded.fn, timeout = excluded.timeout, priority = excluded.priority, max_attempts = excluded.max_attempts;

-- ===== Перестановка триггеров: побочные AFTER-триггеры снимаются, вместо них — один gimmi_outbox.capture().
drop trigger if exists hochu_notify_matching_sellers_v9 on public.requests;
drop trigger if exists social_instant_monitor on public.requests;
drop trigger if exists zzz_stars_wish_v151 on public.requests;
create trigger zz_outbox_v159 after insert on public.requests for each row execute function gimmi_outbox.capture();

drop trigger if exists hochu_offer_notify on public.offers;
drop trigger if exists zz_mail_offer_v157 on public.offers;
drop trigger if exists gimmi_biz_offer_v151 on public.offers;
drop trigger if exists zz_trade_price_v55 on public.offers;
create trigger zz_outbox_v159 after insert or update of price on public.offers for each row execute function gimmi_outbox.capture();

drop trigger if exists zz_lost_offers_v157 on public.deals;
drop trigger if exists zz_mail_deal_v157 on public.deals;
drop trigger if exists gimmi_biz_deal_v151 on public.deals;
create trigger zz_outbox_v159 after insert on public.deals for each row execute function gimmi_outbox.capture();
