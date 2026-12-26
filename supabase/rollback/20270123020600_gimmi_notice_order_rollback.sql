-- Откат 20270123020600_gimmi_notice_order.sql (новый аудит, п. 487): прежний порядок проверки ссылок, уведомления без очереди.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('gimi_meet_private.next_notify()',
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
$$,
  $$      insert into public.notifications (recipient_id, title, body)
      values (s.user_id, 'Идём вместе: новый сбор',
              left('Появился новый сбор — ' || gimi_meet_private.format_label(new.format) || ', ' || new.city || ': «' || new.title || '». Ты в списке на следующую встречу. Место не занято — открой карточку и прими решение.', 500))
      returning id into v_notice;
$$);
select pg_temp.patch('public.gimmi_biz_svc_v151(text,jsonb)',
  $$perform gimmi_outbox.notice_later(v.seller_id, 'Обмен с сервисом остановился',
          'Подключение перешло в «Ошибку». Открой «Интеграции» в кабинете продавца, обнови доступ и нажми «Проверить».', null, null, sqlerrm);$$,
  $$raise warning 'gimmi biz: уведомление о сбое обмена не создано: %', sqlerrm;$$);
select pg_temp.patch('public.gimi_deal_team_v120(text,jsonb)',
  $$подтверди получение в сделке.' end);
    exception when others then perform gimmi_outbox.notice_later(d.buyer_id,
      case when v_need = 'prepare' then 'Магазин подготовил заказ' else 'Магазин отметил передачу заказа' end,
      case when v_need = 'prepare' then 'Заказ собран. Договорись о получении в чате.' else 'Если заказ у тебя — подтверди получение в сделке.' end, d.offer_id, d.request_id, sqlerrm);$$,
  $$подтверди получение в сделке.' end);
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;$$);
select pg_temp.patch('public.gimi_deal_team_v120(text,jsonb)',
  $$'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.');
    exception when others then perform gimmi_outbox.notice_later(d.buyer_id, 'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.', d.offer_id, null, sqlerrm);$$,
  $$'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.');
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;$$);
select pg_temp.patch('gimi_v126_private.note(uuid,uuid,text,text)',
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, null, null, sqlerrm, jsonb_build_object('to', 'v126', 'id', p_idea));$$,
  $$raise warning 'gimi v126: уведомление пропущено: %', sqlerrm;$$);
select pg_temp.patch('gimi_v122_private.note(uuid,uuid,text,text)',
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, d.offer_id, d.request_id, sqlerrm);$$,
  $$raise warning 'gimi v122: уведомление пропущено: %', sqlerrm;$$);
select pg_temp.patch('gimi_v120_private.note(uuid,uuid,text,text,boolean)',
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, d.offer_id, d.request_id, sqlerrm);$$,
  $$raise warning 'gimi v120: уведомление пропущено: %', sqlerrm;$$);
select pg_temp.patch('gimi_v119_private.notify_once(uuid,uuid,uuid,uuid,text,integer,text,text,text)',
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, p_offer, p_request, sqlerrm, jsonb_build_object('to', 'v119', 'kind', p_kind, 'term', p_term));$$,
  $$raise warning 'gimi v119: уведомление пропущено: %', sqlerrm;$$);
select pg_temp.patch('gimi_v117_private.notify(uuid,text,text,uuid)',
  $$perform gimmi_outbox.notice_later(p_recipient, p_title, p_body, null, p_request, sqlerrm);$$,
  $$raise warning 'gimi v117: уведомление пропущено: %', sqlerrm;$$);
select pg_temp.patch('gimi_meet_private.say(uuid,text,text)',
  $$perform gimmi_outbox.notice_later(p_user, p_title, p_body, null, null, sqlerrm); -- уведомление не должно срывать основное действие$$,
  $$null; -- уведомление не должно срывать основное действие$$);

delete from gimmi_ops_v151.jobs where kind = 'outbox:notice' and status in ('done', 'dead');
-- Ждущие уведомления записываем сразу: после отката обработать их будет некому.
do $$
declare j record;
begin
  for j in select id, payload from gimmi_ops_v151.jobs where kind = 'outbox:notice' order by id loop
    begin perform gimmi_outbox.notice(j.payload);
    exception when others then raise warning 'уведомление из задания % не записано: %', j.id, sqlerrm; end;
    delete from gimmi_ops_v151.jobs where id = j.id;
  end loop;
end $$;
delete from gimmi_ops_v151.handlers where kind = 'outbox:notice';
drop function gimmi_outbox.notice_later(uuid, text, text, uuid, uuid, text, jsonb);
drop function gimmi_outbox.notice(jsonb);
-- Прежний порядок: ссылка на желание создаётся заново и снова проверяется после предложения.
alter table public.notifications drop constraint notifications_request_id_fkey;
alter table public.notifications add constraint notifications_request_id_fkey
  foreign key (request_id) references public.requests(id) on delete set null not valid;
alter table public.notifications validate constraint notifications_request_id_fkey;
