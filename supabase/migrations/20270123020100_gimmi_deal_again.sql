-- Новый аудит, п. 450: сделка сорвалась — покупателю возвращаются остальные предложения.
-- Было: одна сделка на желание за всё время, отменённая тоже считалась: выбрать второго продавца и открыть желание нельзя.
-- Стало: желание занимает только действующая сделка (идёт или завершена). После отмены покупатель открывает желание снова
-- с прежними условиями и выбирает другого продавца; остальные продавцы получают один вопрос «Цена ещё в силе?».
-- Отменённая сделка, её история и отзыв остаются. Открыть желание нельзя, пока по сделке идёт спор и если товар уже получен.
-- Совместимость: ответы функций прежние (добавлено поле again), выложенный сайт работает как раньше.
-- Откат: supabase/rollback/20270123020100_gimmi_deal_again_rollback.sql

-- Точечная правка действующего текста функции: права и остальной код не меняются. Не совпало — миграция останавливается.
-- Возврат каретки в старых функциях убирается: иначе многострочный образец не найти.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ── 1. Одна действующая сделка на желание вместо одной за всё время ──
create unique index if not exists deals_live_request_key on public.deals (request_id) where status <> 'cancelled';
create index if not exists deals_request_idx on public.deals (request_id);
alter table public.deals drop constraint if exists deals_request_id_key;

-- ── 2. Проверки «по желанию уже есть сделка»: отменённая больше не в счёт ──
do $do$
-- Столбец назван вместе с таблицей: у части функций есть своё имя status, и без таблицы запрос двусмысленный.
declare r record; v_def text; v_n integer;
  c_as constant text := '(exists ?\(select 1 from public\.deals d where d\.request_id ?= ?[a-z_]+\.(?:id|request_id))\)';
  c_no constant text := '(exists ?\(select 1 from public\.deals where request_id ?= ?[a-z_]+\.(?:id|request_id))\)';
begin
  for r in select * from (values
    ('gimi_v117_private.match', 1), ('gimi_v117_private.request_status_event', 1), ('gimi_v122_private.blockers', 1),
    ('gimi_v143_private.remind_expiring', 1), ('gimmi_v151_stars.eligible', 1),
    ('hochu_auction_private.feed', 1), ('hochu_auction_private.finish_now_v42', 1), ('hochu_auction_private.guard_offer', 1),
    ('hochu_auction_private.process_end_notices', 1), ('hochu_auction_private.start_auction', 1), ('hochu_auction_private.state', 1),
    ('hochu_growth_private.merchant', 2), ('hochu_growth_private.quote_api', 1), ('hochu_growth_private.reward_api', 1),
    ('hochu_growth_private.shop_api', 1), ('hochu_lifetime_private.expire_due', 1), ('hochu_lifetime_private.guard_request', 1),
    ('hochu_lifetime_private.renew', 1), ('hochu_questions_private.answer_question', 1), ('hochu_questions_private.ask', 1),
    ('hochu_questions_private.list_questions', 1), ('hochu_social_private.tick', 1), ('hochu_trade_private.api', 2),
    ('hochu_workspace_private.api', 1), ('public.gimi_request_alternatives_v117', 1), ('public.gimi_states_v121', 1),
    ('public.gimi_wish_match_v117', 3), ('public.hochu_guard_request_edit_v240', 1)) x(fn, n)
  loop
    v_def := pg_get_functiondef(r.fn::regproc);
    select (select count(*) from regexp_matches(v_def, c_as, 'g')) + (select count(*) from regexp_matches(v_def, c_no, 'g')) into v_n;
    if v_n <> r.n then raise exception '%: ожидалось проверок %, найдено %', r.fn, r.n, v_n; end if;
    execute regexp_replace(regexp_replace(v_def, c_as, '\1 and d.status<>''cancelled'')', 'g'), c_no, '\1 and deals.status<>''cancelled'')', 'g');
  end loop;
end $do$;

select pg_temp.patch('hochu_growth_private.reward_api(text,jsonb)',
  $$exists(select 1 from public.deals where request_id=id)$$, $$exists(select 1 from public.deals where request_id=id and deals.status<>'cancelled')$$);
select pg_temp.patch('public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[])',
  $$exists(select 1 from public.deals where request_id=p_request_id)$$, $$exists(select 1 from public.deals where request_id=p_request_id and deals.status<>'cancelled')$$);
select pg_temp.patch('gimi_v119_private.active(uuid)',
  $$left join public.deals d on d.request_id = r.id$$, $$left join public.deals d on d.request_id = r.id and d.status <> 'cancelled'$$);
select pg_temp.patch('public.gimi_corp_feed_v145()',
  $$where d.request_id = r.id and d.offer_id <> o.id)$$, $$where d.request_id = r.id and d.offer_id <> o.id and d.status <> 'cancelled')$$);
-- Состояния предложений снова открытого желания: у предложения из сорванной сделки своего шага уже нет.
select pg_temp.patch('public.gimi_states_v121()',
  $$and not exists (select 1 from public.deals d where d.request_id = q.id and d.status<>'cancelled')$$,
  $$and not exists (select 1 from public.deals d where d.request_id = q.id and d.status<>'cancelled')
        and not exists (select 1 from public.deals c where c.offer_id = o.id)$$);
-- Мои торги: желание показывается один раз — с действующей сделкой, а если её нет и желание закрыто — с последней отменённой.
select pg_temp.patch('hochu_auction_private.mine(text,integer,integer)',
  $$left join public.deals d on d.request_id=r.id$$,
  $$left join lateral(select x.id,x.offer_id from public.deals x where x.request_id=r.id and (x.status<>'cancelled' or r.status<>'open') order by (x.status='cancelled'),x.selected_at desc limit 1) d on true$$);
-- Итог желания: сначала действующая сделка, потом последняя отменённая.
select pg_temp.patch('public.gimi_request_close_v117(uuid,text,text)',
  $$where d.request_id = r.id order by d.selected_at desc limit 1$$, $$where d.request_id = r.id order by (d.status = 'cancelled'), d.selected_at desc limit 1$$);
select pg_temp.patch('public.gimi_request_outcomes_v117(uuid)',
  $$where d.request_id = p_request_id order by d.selected_at desc limit 1$$, $$where d.request_id = p_request_id order by (d.status = 'cancelled'), d.selected_at desc limit 1$$);
-- «Почему выбрали не тебя»: пока желание снова открыто, выбор ещё не сделан.
select pg_temp.patch('public.gimmi_choice_reason_v156(text,jsonb)',
  $$where dl.request_id = any (v_ids) and dl.seller_id <> v_me$$,
  $$where dl.request_id = any (v_ids) and dl.seller_id <> v_me and (dl.status <> 'cancelled' or not exists (select 1 from public.requests w where w.id = dl.request_id and w.status = 'open'))$$);
-- Фото снова открытого желания (правило хранилища): как и текст, их можно менять, пока нет действующей сделки.
do $do$
declare v_check text;
begin
  select pg_get_expr(polwithcheck, polrelid) into v_check from pg_policy
   where polname = 'hochu_request_files_insert_v240' and polrelid = 'storage.objects'::regclass;
  if v_check is null or v_check not like '%WHERE (d.request_id = r.id)%' then raise exception 'Правило фото желания изменилось: %', v_check; end if;
  execute 'alter policy hochu_request_files_insert_v240 on storage.objects with check ('
    || replace(v_check, 'WHERE (d.request_id = r.id)', 'WHERE ((d.request_id = r.id) AND (d.status <> ''cancelled''::text))') || ')';
end $do$;

-- ── 3. Когда желание можно открыть снова ──
-- Получен ли товар: последнее из событий «получено» и «вернул этап» (returned) — «получено».
create or replace function gimmi_market.deal_received(p_deal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select e.stage = 'received' from hochu_workspace_private.events e
    where e.deal_id = p_deal and e.stage in ('received', 'returned') order by e.id desc limit 1), false)
$$;
-- Почему желание со сделкой нельзя открыть снова; null — можно.
create or replace function gimmi_market.again_why(p_request uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.deals d where d.request_id = p_request and d.status <> 'cancelled') then 'Продавец уже выбран'
    when exists (select 1 from public.deals d join hochu_growth_private.cases c on c.deal_id = d.id where d.request_id = p_request and c.status = 'open')
      then 'По отменённой сделке идёт спор. Выбрать другого продавца можно, когда он закрыт'
    when exists (select 1 from public.deals d where d.request_id = p_request and gimmi_market.deal_received(d.id))
      then 'Товар по этой сделке уже получен. Для новой покупки создай новое желание'
  end
$$;
revoke all on function gimmi_market.deal_received(uuid), gimmi_market.again_why(uuid) from public, anon, authenticated;

create or replace function public.hochu_guard_deal_request_v8() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_why text;
begin
  if new.status = 'open' and old.status = 'closed' then
    v_why := gimmi_market.again_why(new.id);
    if v_why = 'Продавец уже выбран' then raise exception 'Нельзя повторно открыть заявку с выбранным продавцом'; end if;
    if v_why is not null then raise exception '%', v_why using errcode = '55000'; end if;
  end if;
  return new;
end $$;
revoke all on function public.hochu_guard_deal_request_v8() from public, anon, authenticated;

create or replace function public.hochu_request_set_status_v220(p_request_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_request public.requests%rowtype;
begin
  if v_uid is null then raise exception 'Требуется авторизация'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт заблокирован'; end if;
  if p_status not in ('open', 'closed') or p_status is null then raise exception 'Недопустимый статус'; end if;
  select * into v_request from public.requests where id = p_request_id for update;
  if not found then raise exception 'Заявка не найдена'; end if;
  if v_request.buyer_id is distinct from v_uid then raise exception 'Можно изменить только свою заявку'; end if;
  if exists (select 1 from public.deals where request_id = p_request_id and status <> 'cancelled') then
    raise exception 'Нельзя изменить статус заявки со сделкой';
  end if;
  update public.requests set status = p_status where id = p_request_id;
  -- п. 450: после сорванной сделки остальным продавцам — один вопрос «Цена ещё в силе?» (очередь побочных действий).
  if p_status = 'open' and v_request.status = 'closed'
     and exists (select 1 from public.deals where request_id = p_request_id and status = 'cancelled') then
    perform gimmi_ops_v151.enqueue('outbox:requests', jsonb_build_object('t', 'requests', 'op', 'AGAIN', 'id', p_request_id));
  end if;
end $$;
revoke all on function public.hochu_request_set_status_v220(uuid, text) from public, anon;
grant execute on function public.hochu_request_set_status_v220(uuid, text) to authenticated;

-- ── 4. «Цена ещё в силе?» — вопрос продавцу и его ответ ──
create table if not exists gimmi_market.price_asks (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  asked_at timestamptz not null default now(),
  answer boolean,
  answered_at timestamptz
);
alter table gimmi_market.price_asks enable row level security;
revoke all on gimmi_market.price_asks from public, anon, authenticated;

create or replace function gimmi_outbox.request_again(r public.requests) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled') then return; end if;
  -- Один вопрос на одну сорванную сделку: покупатель закрыл и снова открыл желание — второй раз не спрашиваем.
  with ask as (
    insert into gimmi_market.price_asks as a (offer_id)
    select o.id from public.offers o
     where o.request_id = r.id and gimmi_market.offer_open(o.id)
       and not exists (select 1 from public.deals d where d.offer_id = o.id)
       and not exists (select 1 from public.hochu_suspensions s where s.user_id = o.seller_id)
       and not hochu_workspace_private.blocked(o.seller_id, r.buyer_id)
    on conflict (offer_id) do update set asked_at = now(), answer = null, answered_at = null
      where a.asked_at < (select max(greatest(d.selected_at, (select max(e.created_at) from hochu_workspace_private.events e where e.deal_id = d.id and e.stage = 'cancelled')))
                            from public.deals d where d.request_id = r.id and d.status = 'cancelled')
    returning a.offer_id)
  insert into public.notifications (recipient_id, offer_id, request_id, title, body)
  select o.seller_id, o.id, r.id, 'Покупатель снова выбирает',
         'По желанию «' || left(r.title, 80) || '» покупатель снова выбирает продавца. Твоя цена '
         || replace(to_char(o.price, 'FM999G999G999G990'), ',', ' ') || ' ₽ ещё в силе?'
    from ask join public.offers o on o.id = ask.offer_id;
end $$;
revoke all on function gimmi_outbox.request_again(public.requests) from public, anon, authenticated;

select pg_temp.patch('gimmi_outbox.steps(text,text)',
  $$    when 'offers:INSERT' then$$,
  $$    when 'requests:AGAIN' then array['requests.again']
    when 'offers:INSERT' then$$);
select pg_temp.patch('gimmi_outbox.run(jsonb)',
  $$        when 'offers.notify' then$$,
  $$        when 'requests.again' then perform gimmi_outbox.request_again(r);
        when 'offers.notify' then$$);
-- Второй выбор по тому же желанию: проигравшим — новое уведомление (повтор считается в пределах одной сделки), продавцу
-- сорванной сделки — нет.
select pg_temp.patch('gimmi_outbox.deal_lost(public.deals)',
  $$x.offer_id = o.id and x.title = 'Покупатель выбрал другое предложение')$$,
  $$x.offer_id = o.id and x.title = 'Покупатель выбрал другое предложение' and x.created_at >= n.selected_at)
    and not exists (select 1 from public.deals c where c.offer_id = o.id)$$);

create or replace function public.gimmi_offer_price_answer(p_offer_id uuid, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; v_until timestamptz;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode = '42501'; end if;
  if p_ok is null then raise exception 'Ответь: цена в силе или уже нет' using errcode = '22023'; end if;
  select * into o from public.offers where id = p_offer_id;
  if o.id is null or o.seller_id <> v_uid then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  select * into r from public.requests where id = o.request_id for update;
  if not exists (select 1 from gimmi_market.price_asks where offer_id = o.id) then raise exception 'Покупатель не спрашивал о цене' using errcode = '55000'; end if;
  if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals where request_id = r.id and status <> 'cancelled') then
    raise exception 'Покупатель уже выбрал продавца или закрыл желание' using errcode = '55000';
  end if;
  update gimmi_market.price_asks set answer = p_ok, answered_at = now() where offer_id = o.id;
  select coalesce((select valid_until from hochu_trade_private.renewals where offer_id = o.id), o.valid_until) into v_until;
  -- «Да»: если срок цены истёк или вот-вот истечёт, цена действует ещё неделю — иначе покупатель не сможет её выбрать.
  if p_ok and v_until < now() + interval '1 day' then
    v_until := now() + interval '7 days';
    insert into hochu_trade_private.renewals (offer_id, valid_until) values (o.id, v_until)
    on conflict (offer_id) do update set valid_until = excluded.valid_until;
  end if;
  return jsonb_build_object('ok', p_ok, 'valid_until', case when p_ok then v_until end);
end $$;
revoke all on function public.gimmi_offer_price_answer(uuid, boolean) from public, anon;
grant execute on function public.gimmi_offer_price_answer(uuid, boolean) to authenticated;

-- Покупатель видит ответ продавца рядом с ценой (hochu_trade_v55 → meta, поле again).
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$jsonb_build_object('reason',x.reason,'note',x.note) end)) from($$,
  $$jsonb_build_object('reason',x.reason,'note',x.note) end,'again',(select jsonb_build_object('answer',pa.answer,'at',coalesce(pa.answered_at,pa.asked_at)) from gimmi_market.price_asks pa where pa.offer_id=x.id))) from($$);

-- Продавец сам продлил срок цены — это тоже «да».
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$do update set valid_until=excluded.valid_until;
  perform hochu_trade_private.check_price(oid);$$,
  $$do update set valid_until=excluded.valid_until;
  update gimmi_market.price_asks set answer=true,answered_at=now() where offer_id=oid and answer is distinct from true;
  perform hochu_trade_private.check_price(oid);$$);

-- ── 5. Выбор: сорванная сделка второй раз не заключается, «уже нет» — не выбирается ──
create or replace function gimmi_market.offer_gone(p_offer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.deals d where d.offer_id = p_offer and d.status = 'cancelled') then 'Сделка с этим продавцом уже отменена. Выбери другое предложение'
    when exists (select 1 from gimmi_market.price_asks a where a.offer_id = p_offer and a.answer = false) then 'Продавец ответил, что предложение уже не в силе. Выбери другое или напиши ему'
  end
$$;
revoke all on function gimmi_market.offer_gone(uuid) from public, anon, authenticated;
select pg_temp.patch('gimi_v122_private.blockers(uuid)',
  $$  if r.status <> 'open' or r.is_hidden then$$,
  $$  if gimmi_market.offer_gone(o.id) is not null then
    v_out := v_out || jsonb_build_object('code', 'gone', 'text', gimmi_market.offer_gone(o.id) || '.', 'next', 'wish');
  end if;
  if r.status <> 'open' or r.is_hidden then$$);
select pg_temp.patch('public.hochu_select_offer_v8(uuid)',
  $$    WHERE request_id = v_req.id
  ) THEN
    RAISE EXCEPTION
      'Продавец уже выбран';
  END IF;
$$,
  $$    WHERE request_id = v_req.id AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION
      'Продавец уже выбран';
  END IF;

  -- п. 450: после сорванной сделки — только другое предложение, и только то, что ещё в силе
  IF gimmi_market.offer_gone(v_offer.id) IS NOT NULL THEN
    RAISE EXCEPTION '%', gimmi_market.offer_gone(v_offer.id) USING ERRCODE = '55000';
  END IF;
$$);
select pg_temp.patch('public.gimi_selection_v122(text,jsonb)',
  $$select * into d from public.deals where request_id = r.id;$$, $$select * into d from public.deals where request_id = r.id and status <> 'cancelled';$$, 2);

-- ── 6. Окно отменённой сделки: сколько предложений осталось и можно ли выбрать другого ──
create or replace function gimmi_market.deal_again(p_deal uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'open', r.status = 'open',
      'why', case when r.status <> 'open' then gimmi_market.again_why(r.id) end,
      'others', (select count(*) from public.offers o where o.request_id = r.id and gimmi_market.offer_open(o.id)
                   and gimmi_market.offer_gone(o.id) is null
                   and not exists (select 1 from public.hochu_suspensions s where s.user_id = o.seller_id)
                   and not hochu_workspace_private.blocked(o.seller_id, r.buyer_id)))
    from public.deals d join public.requests r on r.id = d.request_id where d.id = p_deal and d.status = 'cancelled' and not r.is_hidden
$$;
revoke all on function gimmi_market.deal_again(uuid) from public, anon, authenticated;
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'can_review',gimmi_reviews.can_review(d.id,actor),$$,
  $$'can_review',gimmi_reviews.can_review(d.id,actor),'again',case when is_buyer then gimmi_market.deal_again(d.id) end,$$);
