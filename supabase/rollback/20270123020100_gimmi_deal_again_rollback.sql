-- Откат 20270123020100_gimmi_deal_again.sql (новый аудит, п. 450): желание снова занимает и отменённая сделка.
-- Сделки, заключённые после отмены, остаются. Если у желания их уже две, прежний ключ «одна сделка на желание» вернуть
-- нельзя: остаётся индекс «одна действующая», а проверки в функциях возвращаются прежние.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_workspace_private.api(text,jsonb)',
  $$'can_review',gimmi_reviews.can_review(d.id,actor),'again',case when is_buyer then gimmi_market.deal_again(d.id) end,$$,
  $$'can_review',gimmi_reviews.can_review(d.id,actor),$$);
select pg_temp.patch('public.gimi_selection_v122(text,jsonb)',
  $$select * into d from public.deals where request_id = r.id and status <> 'cancelled';$$,
  $$select * into d from public.deals where request_id = r.id;$$, 2);
select pg_temp.patch('public.hochu_select_offer_v8(uuid)',
  $$    WHERE request_id = v_req.id AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION
      'Продавец уже выбран';
  END IF;

  -- п. 450: после сорванной сделки — только другое предложение, и только то, что ещё в силе
  IF gimmi_market.offer_gone(v_offer.id) IS NOT NULL THEN
    RAISE EXCEPTION '%', gimmi_market.offer_gone(v_offer.id) USING ERRCODE = '55000';
  END IF;
$$,
  $$    WHERE request_id = v_req.id
  ) THEN
    RAISE EXCEPTION
      'Продавец уже выбран';
  END IF;
$$);
select pg_temp.patch('gimi_v122_private.blockers(uuid)',
  $$  if gimmi_market.offer_gone(o.id) is not null then
    v_out := v_out || jsonb_build_object('code', 'gone', 'text', gimmi_market.offer_gone(o.id) || '.', 'next', 'wish');
  end if;
  if r.status <> 'open' or r.is_hidden then$$,
  $$  if r.status <> 'open' or r.is_hidden then$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$do update set valid_until=excluded.valid_until;
  update gimmi_market.price_asks set answer=true,answered_at=now() where offer_id=oid and answer is distinct from true;
  perform hochu_trade_private.check_price(oid);$$,
  $$do update set valid_until=excluded.valid_until;
  perform hochu_trade_private.check_price(oid);$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$jsonb_build_object('reason',x.reason,'note',x.note) end,'again',(select jsonb_build_object('answer',pa.answer,'at',coalesce(pa.answered_at,pa.asked_at)) from gimmi_market.price_asks pa where pa.offer_id=x.id))) from($$,
  $$jsonb_build_object('reason',x.reason,'note',x.note) end)) from($$);
select pg_temp.patch('gimmi_outbox.deal_lost(public.deals)',
  $$x.offer_id = o.id and x.title = 'Покупатель выбрал другое предложение' and x.created_at >= n.selected_at)
    and not exists (select 1 from public.deals c where c.offer_id = o.id)$$,
  $$x.offer_id = o.id and x.title = 'Покупатель выбрал другое предложение')$$);
select pg_temp.patch('gimmi_outbox.run(jsonb)',
  $$        when 'requests.again' then perform gimmi_outbox.request_again(r);
        when 'offers.notify' then$$,
  $$        when 'offers.notify' then$$);
select pg_temp.patch('gimmi_outbox.steps(text,text)',
  $$    when 'requests:AGAIN' then array['requests.again']
    when 'offers:INSERT' then$$,
  $$    when 'offers:INSERT' then$$);
select pg_temp.patch('public.gimmi_choice_reason_v156(text,jsonb)',
  $$where dl.request_id = any (v_ids) and dl.seller_id <> v_me and (dl.status <> 'cancelled' or not exists (select 1 from public.requests w where w.id = dl.request_id and w.status = 'open'))$$,
  $$where dl.request_id = any (v_ids) and dl.seller_id <> v_me$$);
select pg_temp.patch('public.gimi_request_outcomes_v117(uuid)',
  $$where d.request_id = p_request_id order by (d.status = 'cancelled'), d.selected_at desc limit 1$$,
  $$where d.request_id = p_request_id order by d.selected_at desc limit 1$$);
select pg_temp.patch('public.gimi_request_close_v117(uuid,text,text)',
  $$where d.request_id = r.id order by (d.status = 'cancelled'), d.selected_at desc limit 1$$,
  $$where d.request_id = r.id order by d.selected_at desc limit 1$$);
select pg_temp.patch('hochu_auction_private.mine(text,integer,integer)',
  $$left join lateral(select x.id,x.offer_id from public.deals x where x.request_id=r.id and (x.status<>'cancelled' or r.status<>'open') order by (x.status='cancelled'),x.selected_at desc limit 1) d on true$$,
  $$left join public.deals d on d.request_id=r.id$$);
select pg_temp.patch('public.gimi_states_v121()',
  $$and not exists (select 1 from public.deals d where d.request_id = q.id and d.status<>'cancelled')
        and not exists (select 1 from public.deals c where c.offer_id = o.id)$$,
  $$and not exists (select 1 from public.deals d where d.request_id = q.id and d.status<>'cancelled')$$);
select pg_temp.patch('public.gimi_corp_feed_v145()',
  $$where d.request_id = r.id and d.offer_id <> o.id and d.status <> 'cancelled')$$,
  $$where d.request_id = r.id and d.offer_id <> o.id)$$);
select pg_temp.patch('gimi_v119_private.active(uuid)',
  $$left join public.deals d on d.request_id = r.id and d.status <> 'cancelled'$$,
  $$left join public.deals d on d.request_id = r.id$$);
select pg_temp.patch('public.hochu_request_edit_v240(uuid,bigint,text,text,text,text,numeric,text[])',
  $$exists(select 1 from public.deals where request_id=p_request_id and deals.status<>'cancelled')$$,
  $$exists(select 1 from public.deals where request_id=p_request_id)$$);
select pg_temp.patch('hochu_growth_private.reward_api(text,jsonb)',
  $$exists(select 1 from public.deals where request_id=id and deals.status<>'cancelled')$$,
  $$exists(select 1 from public.deals where request_id=id)$$);

do $do$
declare r record; v_def text; v_n integer;
  c_re constant text := '(exists ?\(select 1 from public\.deals( d)? where (d\.)?request_id ?= ?[a-z_]+\.(id|request_id)) and (d|deals)\.status<>''cancelled''\)';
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
    select count(*) into v_n from regexp_matches(v_def, c_re, 'g');
    if v_n <> r.n then raise exception '%: ожидалось проверок %, найдено %', r.fn, r.n, v_n; end if;
    execute regexp_replace(v_def, c_re, '\1)', 'g');
  end loop;
end $do$;

do $do$
declare v_check text;
begin
  select pg_get_expr(polwithcheck, polrelid) into v_check from pg_policy
   where polname = 'hochu_request_files_insert_v240' and polrelid = 'storage.objects'::regclass;
  if v_check not like '%((d.request_id = r.id) AND (d.status <> ''cancelled''::text))%' then raise exception 'Правило фото желания изменилось: %', v_check; end if;
  execute 'alter policy hochu_request_files_insert_v240 on storage.objects with check ('
    || replace(v_check, '((d.request_id = r.id) AND (d.status <> ''cancelled''::text))', '(d.request_id = r.id)') || ')';
end $do$;

CREATE OR REPLACE FUNCTION public.hochu_guard_deal_request_v8()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.status='open' and old.status='closed'
  and exists(select 1 from public.deals where request_id=new.id) then
   raise exception 'Нельзя повторно открыть заявку с выбранным продавцом';
 end if;
 return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.hochu_request_set_status_v220(p_request_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_request public.requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Требуется авторизация';
  END IF;

  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Аккаунт заблокирован';
  END IF;

  IF p_status NOT IN ('open', 'closed') OR p_status IS NULL THEN
    RAISE EXCEPTION 'Недопустимый статус';
  END IF;

  SELECT * INTO v_request
  FROM public.requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Заявка не найдена';
  END IF;

  IF v_request.buyer_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Можно изменить только свою заявку';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.deals
    WHERE request_id = p_request_id
  ) THEN
    RAISE EXCEPTION 'Нельзя изменить статус заявки со сделкой';
  END IF;

  UPDATE public.requests
  SET status = p_status
  WHERE id = p_request_id;
END;
$function$;

-- Ключи: прежний — если вторых сделок ещё нет.
do $do$
begin
  if exists (select 1 from public.deals group by request_id having count(*) > 1) then
    raise notice 'п. 450: у желаний уже есть вторые сделки — остаётся индекс «одна действующая»';
  else
    alter table public.deals add constraint deals_request_id_key unique (request_id);
    drop index if exists public.deals_live_request_key;
    drop index if exists public.deals_request_idx;
  end if;
end $do$;

drop function if exists public.gimmi_offer_price_answer(uuid, boolean);
drop function if exists gimmi_market.deal_again(uuid);
drop function if exists gimmi_market.offer_gone(uuid);
drop function if exists gimmi_outbox.request_again(public.requests);
drop function if exists gimmi_market.again_why(uuid);
drop function if exists gimmi_market.deal_received(uuid);
drop table if exists gimmi_market.price_asks;
