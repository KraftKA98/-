-- Новый аудит, п. 487: два нажатия сторон в один миг не отменяют друг друга, а уведомление не пропадает.
-- Было: запись уведомления проверяла сначала предложение, потом желание, а остальные действия берут их наоборот — база
-- останавливала одно из двух. Помощники уведомлений такую ошибку скрывали: действие прошло, уведомления нет.
-- Стало: 1) в public.notifications проверка желания идёт раньше проверки предложения (ссылки те же, порядок — по имени
-- служебного триггера, а в нём номер создания, поэтому ссылка на предложение создаётся заново);
-- 2) не записанное уведомление становится заданием outbox:notice и записывается диспетчером (до 5 попыток, потом сигнал владельцу).
-- Совместимость: для сайта ничего не меняется. Запись уведомлений останавливается на время пересоздания ссылки.
-- Откат: supabase/rollback/20270123020600_gimmi_notice_order_rollback.sql

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- ---------- 1. Порядок проверки ссылок ----------
create or replace function pg_temp.fk_order(p_first text, p_second text) returns boolean language sql as $$
  select (select min(t.tgname::text collate "C") from pg_trigger t join pg_constraint c on c.oid = t.tgconstraint
           where t.tgrelid = 'public.notifications'::regclass and c.conname = p_first)
       < (select min(t.tgname::text collate "C") from pg_trigger t join pg_constraint c on c.oid = t.tgconstraint
           where t.tgrelid = 'public.notifications'::regclass and c.conname = p_second)
$$;
do $$
begin
  for i in 1..3 loop
    exit when pg_temp.fk_order('notifications_request_id_fkey', 'notifications_offer_id_fkey');
    if i > 1 then -- номер прибавил разряд между созданиями: имена сравниваются как текст, поэтому обе ссылки — заново
      alter table public.notifications drop constraint notifications_request_id_fkey;
      alter table public.notifications add constraint notifications_request_id_fkey
        foreign key (request_id) references public.requests(id) on delete set null not valid;
    end if;
    alter table public.notifications drop constraint notifications_offer_id_fkey;
    alter table public.notifications add constraint notifications_offer_id_fkey
      foreign key (offer_id) references public.offers(id) on delete set null not valid;
  end loop;
  if not pg_temp.fk_order('notifications_request_id_fkey', 'notifications_offer_id_fkey') then
    raise exception 'Порядок проверки ссылок уведомления не изменился';
  end if;
end $$;
alter table public.notifications validate constraint notifications_request_id_fkey;
alter table public.notifications validate constraint notifications_offer_id_fkey;

-- ---------- 2. Очередь ----------
-- p: user, title, body, offer, request, link — куда вписать номер уведомления (v119 — отметка «уже сообщали», v126 — идея, meet — подписка).
create or replace function gimmi_outbox.notice(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; l jsonb := p -> 'link';
begin
  if not exists (select 1 from auth.users u where u.id = (p ->> 'user')::uuid) then return 'аккаунта уже нет'; end if;
  insert into public.notifications (recipient_id, title, body, offer_id, request_id, created_at)
  values ((p ->> 'user')::uuid, p ->> 'title', p ->> 'body',
          (select o.id from public.offers o where o.id = (p ->> 'offer')::uuid),
          (select r.id from public.requests r where r.id = (p ->> 'request')::uuid), now())
  returning id into v_id;
  case l ->> 'to'
    when 'v119' then
      update gimi_v119_private.notices n set notification_id = v_id
       where n.offer_id = (p ->> 'offer')::uuid and n.recipient_id = (p ->> 'user')::uuid and n.kind = l ->> 'kind' and n.term_revision = (l ->> 'term')::integer;
    when 'v126' then
      insert into gimi_v126_private.notices (notification_id, idea_id) select v_id, i.id from gimi_v126_private.ideas i where i.id = (l ->> 'id')::uuid;
    when 'meet' then
      update gimi_meet_private.next_subs s set notification_id = v_id where s.id = (l ->> 'id')::uuid;
    else null;
  end case;
  return 'уведомление записано';
end $$;

-- Уведомление не записалось: само действие не срываем, а уведомление ставим в очередь. Своя ошибка — только предупреждение.
create or replace function gimmi_outbox.notice_later(p_user uuid, p_title text, p_body text, p_offer uuid, p_request uuid, p_error text, p_link jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', p_user, 'title', left(p_title, 120), 'body', left(p_body, 500),
    'offer', p_offer, 'request', p_request, 'link', p_link));
  raise warning 'уведомление поставлено в очередь: %', p_error;
exception when others then
  raise warning 'уведомление потеряно: % (%)', p_error, sqlerrm;
end $$;
revoke all on function gimmi_outbox.notice(jsonb), gimmi_outbox.notice_later(uuid, text, text, uuid, uuid, text, jsonb) from public, anon, authenticated;
insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts)
values ('outbox:notice', 'gimmi_outbox.notice(jsonb)', interval '30 seconds', 10, 5)
on conflict (kind) do update set fn = excluded.fn, timeout = excluded.timeout, priority = excluded.priority, max_attempts = excluded.max_attempts;

-- ---------- 3. Помощники, которые скрывали ошибку ----------
select pg_temp.patch('gimi_meet_private.say(uuid,text,text)',
  $$null; -- уведомление не должно срывать основное действие$$,
  $$perform gimmi_outbox.notice_later(p_user, p_title, p_body, null, null, sqlerrm); -- уведомление не должно срывать основное действие$$);
select pg_temp.patch('gimi_v117_private.notify(uuid,text,text,uuid)',
  $$raise warning 'gimi v117: уведомление пропущено: %', sqlerrm;$$,
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, null, p_request, sqlerrm);$$);
select pg_temp.patch('gimi_v119_private.notify_once(uuid,uuid,uuid,uuid,text,integer,text,text,text)',
  $$raise warning 'gimi v119: уведомление пропущено: %', sqlerrm;$$,
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, p_offer, p_request, sqlerrm, jsonb_build_object('to', 'v119', 'kind', p_kind, 'term', p_term));$$);
select pg_temp.patch('gimi_v120_private.note(uuid,uuid,text,text,boolean)',
  $$raise warning 'gimi v120: уведомление пропущено: %', sqlerrm;$$,
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, d.offer_id, d.request_id, sqlerrm);$$);
select pg_temp.patch('gimi_v122_private.note(uuid,uuid,text,text)',
  $$raise warning 'gimi v122: уведомление пропущено: %', sqlerrm;$$,
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, d.offer_id, d.request_id, sqlerrm);$$);
select pg_temp.patch('gimi_v126_private.note(uuid,uuid,text,text)',
  $$raise warning 'gimi v126: уведомление пропущено: %', sqlerrm;$$,
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, null, null, sqlerrm, jsonb_build_object('to', 'v126', 'id', p_idea));$$);
select pg_temp.patch('public.gimi_deal_team_v120(text,jsonb)',
  $$'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.');
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;$$,
  $$'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.');
    exception when others then perform gimmi_outbox.notice_later(d.buyer_id, 'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.', d.offer_id, null, sqlerrm);$$);
select pg_temp.patch('public.gimi_deal_team_v120(text,jsonb)',
  $$подтверди получение в сделке.' end);
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;$$,
  $$подтверди получение в сделке.' end);
    exception when others then perform gimmi_outbox.notice_later(d.buyer_id,
      case when v_need = 'prepare' then 'Магазин подготовил заказ' else 'Магазин отметил передачу заказа' end,
      case when v_need = 'prepare' then 'Заказ собран. Договорись о получении в чате.' else 'Если заказ у тебя — подтверди получение в сделке.' end, d.offer_id, d.request_id, sqlerrm);$$);
select pg_temp.patch('public.gimmi_biz_svc_v151(text,jsonb)',
  $$raise warning 'gimmi biz: уведомление о сбое обмена не создано: %', sqlerrm;$$,
  $$perform gimmi_outbox.notice_later(v.seller_id, 'Обмен с сервисом остановился',
          'Подключение перешло в «Ошибку». Открой «Интеграции» в кабинете продавца, обнови доступ и нажми «Проверить».', null, null, sqlerrm);$$);
-- Подписка «позови на следующую встречу»: сбой одного уведомления не останавливает остальные.
select pg_temp.patch('gimi_meet_private.next_notify()',
  $$      insert into public.notifications (recipient_id, title, body)
      values (s.user_id, 'Идём вместе: новый сбор',
              left('Появился новый сбор — ' || gimi_meet_private.format_label(new.format) || ', ' || new.city || ': «' || new.title || '». Ты в списке на следующую встречу. Место не занято — открой карточку и прими решение.', 500))
      returning id into v_notice;
$$,
  $$      v_notice := null;
      begin
      insert into public.notifications (recipient_id, title, body)
      values (s.user_id, 'Идём вместе: новый сбор',
              left('Появился новый сбор — ' || gimi_meet_private.format_label(new.format) || ', ' || new.city || ': «' || new.title || '». Ты в списке на следующую встречу. Место не занято — открой карточку и прими решение.', 500))
      returning id into v_notice;
      exception when others then
        perform gimmi_outbox.notice_later(s.user_id, 'Идём вместе: новый сбор',
          'Появился новый сбор — ' || gimi_meet_private.format_label(new.format) || ', ' || new.city || ': «' || new.title || '». Ты в списке на следующую встречу. Место не занято — открой карточку и прими решение.',
          null, null, sqlerrm, jsonb_build_object('to', 'meet', 'id', s.id));
      end;
$$);
