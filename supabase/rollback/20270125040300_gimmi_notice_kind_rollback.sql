-- Откат 20270125040300_gimmi_notice_kind.sql (новый аудит, п. 475): уведомления снова пишутся без вида и номера объекта.
-- Записанные kind и ref остаются в строках (поля убирает откат 20270125040100).
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
create or replace function pg_temp.patch_re(p_fn regprocedure, p_re text, p_to text, p_times integer)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  select count(*) into v_n from regexp_matches(v_def, p_re, 'g');
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute regexp_replace(v_def, p_re, p_to, 'g');
end $function$;

-- совместная покупка: записи снова без вида и номера группы
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  $$    recipient_id,
    kind,
    ref,
    title,
    body
  )
  SELECT
    m.buyer_id,
    'crowd',
    p_campaign_id,
    '👥 ТОЛПОЙ · Новая доступная цена',$$,
  $$    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',$$);
select pg_temp.patch('public.gimmi_crowd_close_bid(uuid,text)',
  $$  insert into public.notifications (recipient_id, kind, ref, title, body)
  select v_bid.seller_id, 'crowd', v_campaign.id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),$$,
  $$  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),$$);
select pg_temp.patch('gimmi_crowd.tell(uuid,text,text,uuid,uuid,text)',
  $$  insert into public.notifications (recipient_id, kind, ref, title, body) values (p_user, 'crowd', p_campaign, left(p_title, 200), left(p_body, 1000)) returning id into v_id;$$,
  $$  insert into public.notifications (recipient_id, title, body) values (p_user, left(p_title, 200), left(p_body, 1000)) returning id into v_id;$$);
select pg_temp.patch('gimmi_ops_v151.alert(text,text,text)',
  $$    insert into public.notifications (recipient_id, kind, title, body)
    select h.user_id, 'ops', left(p_title, 120), left(p_body, 400)$$,
  $$    insert into public.notifications (recipient_id, title, body)
    select h.user_id, left(p_title, 120), left(p_body, 400)$$);
select pg_temp.patch('gimmi_alerts.tell(text,text,uuid)',
  $$  insert into public.notifications (recipient_id, kind, title, body)
  select o.user_id, 'owner', left(p_title, 120), left(p_body, 500)$$,
  $$  insert into public.notifications (recipient_id, title, body)
  select o.user_id, left(p_title, 120), left(p_body, 500)$$);
select pg_temp.patch('gimmi_outbox.report_notify(public.hochu_reports)',
  $$  insert into public.notifications (recipient_id, kind, ref, title, body)
  select s.user_id, 'report', n.id,
$$,
  $$  insert into public.notifications (recipient_id, title, body)
  select s.user_id,
$$);
select pg_temp.patch('gimmi_outbox.notice(jsonb)',
  $$  insert into public.notifications (recipient_id, kind, ref, title, body, offer_id, request_id, created_at)
  values ((p ->> 'user')::uuid, l ->> 'kind', (l ->> 'ref')::uuid, p ->> 'title', p ->> 'body',$$,
  $$  insert into public.notifications (recipient_id, title, body, offer_id, request_id, created_at)
  values ((p ->> 'user')::uuid, p ->> 'title', p ->> 'body',$$);

select pg_temp.patch_re(p.oid::regprocedure, $$(perform gimi_meet_private\.say\([^;]*'), pay\.meet_id\);$$, $$\1);$$, n)
  from (values ('provider_event', 4), ('refund', 1)) x(name, n)
  join pg_proc p on p.proname = x.name and p.pronamespace = 'gimi_meet_private'::regnamespace;
select pg_temp.patch_re('public.gimmi_meet_outcome(uuid,boolean)', $$(perform gimi_meet_private\.say\([^;]*'), m\.id\);$$, $$\1);$$, 1);
select pg_temp.patch_re('public.gimi_meet_v101(text,jsonb)', $$(perform gimi_meet_private\.say\([^;]*'), m\.id\);$$, $$\1);$$, 4);
select pg_temp.patch('gimi_meet_private.tell(uuid,uuid,text,text,text)',
  $$perform gimi_meet_private.say(r.user_id, p_title, p_body, p_meet);$$,
  $$perform gimi_meet_private.say(r.user_id, p_title, p_body);$$);
drop function gimi_meet_private.say(uuid, text, text, uuid);
create function gimi_meet_private.say(p_user uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $function$
begin
  if p_user is null then return; end if;
  begin
    insert into public.notifications (recipient_id, title, body) values (p_user, left(p_title, 120), left(p_body, 500));
  exception when others then
    perform gimmi_outbox.notice_later(p_user, p_title, p_body, null, null, sqlerrm); -- уведомление не должно срывать основное действие
  end;
end $function$;
revoke all on function gimi_meet_private.say(uuid, text, text) from public, anon, authenticated;

create or replace function gimmi_outbox.notice_shape() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.subject is null then
    if new.request_id is not null then
      select r.title into new.subject from public.requests r where r.id = new.request_id;
    elsif new.offer_id is not null then
      select r.title into new.subject from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
    end if;
  end if;
  new.subject := nullif(left(btrim(regexp_replace(new.subject, '\s+', ' ', 'g')), 80), '');
  new.title := gimmi_outbox.money_text(new.title);
  new.body := gimmi_outbox.money_text(new.body);
  return new;
end $$;
drop function if exists gimmi_outbox.notice_kind(text);
