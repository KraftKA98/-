-- Новый аудит, п. 475: уведомление запоминает, о чём оно, — чтобы у каждого была кнопка.
-- Было: уведомления встреч, PRO, регулярных покупок, жалоб, обращений и служебные записывались без ссылки на объект:
-- сайту не с чем было открыть нужный экран (41 вид из 122 без кнопки).
-- Стало: 1) в поле kind — вид объекта, в ref — его номер (поля добавлены миграцией 20270125040100):
--    • встречи: помощник gimi_meet_private.say получил параметр p_meet — kind 'meet' (для «Освободилось место» — 'seat');
--    • совместная покупка (gimmi_crowd.tell, закрытие предложения, новая цена) — kind 'crowd' и номер группы;
--    • жалоба модератору — kind 'report' и номер жалобы; сигналы владельцу — 'owner'; сигналы о сбоях — 'ops';
--    • записи напрямую без ссылки (PRO, регулярные покупки, скорое удаление, имя, обмен, партнёры, очереди модератора,
--      цена закупки) — вид по таблице gimmi_outbox.notice_kind(заголовок), её применяет общая функция записи;
-- 2) прежние записи не трогаем: у них kind пустой, кнопки — как раньше.
-- Таблица «вид → экран → подпись» — на сайте (notice-go-v164.js); сторож notice_kinds_v164_test.mjs не пропускает вид без строки
-- в ней и запись уведомления без ссылки и без вида.
-- Совместимость: прежняя страница поля kind и ref не читает.
-- Откат: supabase/rollback/20270125040300_gimmi_notice_kind_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
-- То же по образцу: все вызовы помощника в одной функции.
create or replace function pg_temp.patch_re(p_fn regprocedure, p_re text, p_to text, p_times integer)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  select count(*) into v_n from regexp_matches(v_def, p_re, 'g');
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute regexp_replace(v_def, p_re, p_to, 'g');
end $function$;

-- ---------- 1. Вид по заголовку — для записей без ссылки на объект ----------
-- Новая запись уведомления без желания, предложения и вопроса: либо сама передаёт kind, либо её заголовок есть здесь.
create or replace function gimmi_outbox.notice_kind(p_title text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_title ~ '^(⭐ PRO подключён|Деньги за PRO возвращены|⭐ Срок PRO завершился|⏳ PRO скоро закончится)' then 'pro'
    when p_title ~ '^(Пора повторить покупку|Предложение к регулярной покупке)' then 'repeat'
    when p_title ~ '^Скоро удалим старые желания' then 'oldwish'
    when p_title ~ '^Скоро удалим старую переписку' then 'oldchat'
    when p_title ~ '^(Имя изменено, проверяем|Имя в профиле изменено|Имя «)' then 'name'
    when p_title ~ '^Обмен с ' then 'biz'
    when p_title ~ '^Приглашение в ХОЧУ Network' then 'network'
    when p_title ~ '^Поддержка · новое обращение' then 'tickets'
    when p_title ~ '^Споры без движения' then 'cases'
    when p_title ~ '^(Новая заявка продавца на проверку|Проверенный продавец сменил имя)' then 'verify'
    when p_title ~ '^Отзыв согласия на обработку данных' then 'consent'
    when p_title ~ '^👥 ТОЛПОЙ · Новая доступная цена' then 'crowd'
    else null
  end
$$;
revoke all on function gimmi_outbox.notice_kind(text) from public, anon, authenticated;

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
  -- п. 475: о чём уведомление, если ссылки на желание, предложение или вопрос нет
  if new.kind is null and new.request_id is null and new.offer_id is null and new.question_id is null then
    new.kind := gimmi_outbox.notice_kind(new.title);
  end if;
  return new;
end $$;

-- ---------- 2. Встречи ----------
drop function gimi_meet_private.say(uuid, text, text);
create function gimi_meet_private.say(p_user uuid, p_title text, p_body text, p_meet uuid default null) returns void
language plpgsql security definer set search_path = '' as $function$
declare v_kind text := case when p_title = 'Освободилось место' then 'seat' else 'meet' end;
begin
  if p_user is null then return; end if;
  begin
    insert into public.notifications (recipient_id, title, body, kind, ref) values (p_user, left(p_title, 120), left(p_body, 500), v_kind, p_meet);
  exception when others then
    perform gimmi_outbox.notice_later(p_user, p_title, p_body, null, null, sqlerrm, jsonb_build_object('kind', v_kind, 'ref', p_meet)); -- уведомление не должно срывать основное действие
  end;
end $function$;
revoke all on function gimi_meet_private.say(uuid, text, text, uuid) from public, anon, authenticated;

select pg_temp.patch('gimi_meet_private.tell(uuid,uuid,text,text,text)',
  $$perform gimi_meet_private.say(r.user_id, p_title, p_body);$$,
  $$perform gimi_meet_private.say(r.user_id, p_title, p_body, p_meet);$$);
select pg_temp.patch_re('public.gimi_meet_v101(text,jsonb)', $$(perform gimi_meet_private\.say\([^;]*')\);$$, $$\1, m.id);$$, 4);
select pg_temp.patch_re('public.gimmi_meet_outcome(uuid,boolean)', $$(perform gimi_meet_private\.say\([^;]*')\);$$, $$\1, m.id);$$, 1);
select pg_temp.patch_re(p.oid::regprocedure, $$(perform gimi_meet_private\.say\([^;]*')\);$$, $$\1, pay.meet_id);$$, n)
  from (values ('provider_event', 4), ('refund', 1)) x(name, n)
  join pg_proc p on p.proname = x.name and p.pronamespace = 'gimi_meet_private'::regnamespace;

-- Отложенная запись (п. 487) сохраняет вид и номер объекта.
select pg_temp.patch('gimmi_outbox.notice(jsonb)',
  $$  insert into public.notifications (recipient_id, title, body, offer_id, request_id, created_at)
  values ((p ->> 'user')::uuid, p ->> 'title', p ->> 'body',$$,
  $$  insert into public.notifications (recipient_id, kind, ref, title, body, offer_id, request_id, created_at)
  values ((p ->> 'user')::uuid, l ->> 'kind', (l ->> 'ref')::uuid, p ->> 'title', p ->> 'body',$$);

-- ---------- 3. Модератор и владелец ----------
select pg_temp.patch('gimmi_outbox.report_notify(public.hochu_reports)',
  $$  insert into public.notifications (recipient_id, title, body)
  select s.user_id,
$$,
  $$  insert into public.notifications (recipient_id, kind, ref, title, body)
  select s.user_id, 'report', n.id,
$$);
select pg_temp.patch('gimmi_alerts.tell(text,text,uuid)',
  $$  insert into public.notifications (recipient_id, title, body)
  select o.user_id, left(p_title, 120), left(p_body, 500)$$,
  $$  insert into public.notifications (recipient_id, kind, title, body)
  select o.user_id, 'owner', left(p_title, 120), left(p_body, 500)$$);
select pg_temp.patch('gimmi_ops_v151.alert(text,text,text)',
  $$    insert into public.notifications (recipient_id, title, body)
    select h.user_id, left(p_title, 120), left(p_body, 400)$$,
  $$    insert into public.notifications (recipient_id, kind, title, body)
    select h.user_id, 'ops', left(p_title, 120), left(p_body, 400)$$);

-- ---------- 4. Совместная покупка ----------
-- Уведомления совместной покупки (п. 471) получают вид 'crowd' и номер группы: нажатие на телефоне открывает саму группу.
-- Связь gimmi_crowd.notice_links и кнопка по заголовку остаются как были — запись делает тот же код, меняется только её состав.
select pg_temp.patch('gimmi_crowd.tell(uuid,text,text,uuid,uuid,text)',
  $$  insert into public.notifications (recipient_id, title, body) values (p_user, left(p_title, 200), left(p_body, 1000)) returning id into v_id;$$,
  $$  insert into public.notifications (recipient_id, kind, ref, title, body) values (p_user, 'crowd', p_campaign, left(p_title, 200), left(p_body, 1000)) returning id into v_id;$$);
select pg_temp.patch('public.gimmi_crowd_close_bid(uuid,text)',
  $$  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),$$,
  $$  insert into public.notifications (recipient_id, kind, ref, title, body)
  select v_bid.seller_id, 'crowd', v_campaign.id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),$$);
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  $$    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',$$,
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
    '👥 ТОЛПОЙ · Новая доступная цена',$$);
