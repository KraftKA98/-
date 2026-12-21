-- Аудит, п. 078: уведомления написаны от лица получателя, этапы сделки названы конкретно.
-- Меняются только тексты; логика функций не затрагивается.

-- 1. Новое сообщение в чате: кто написал и по какому желанию.
create or replace function public.hochu_notify_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  seller uuid;
  buyer uuid;
  wish text;
begin
  select o.seller_id, r.buyer_id, left(r.title, 60)
  into seller, buyer, wish
  from public.offers o
  join public.requests r on r.id = o.request_id
  where o.id = new.offer_id;

  if new.sender_id = seller and buyer is not null then
    insert into public.notifications
      (recipient_id,offer_id,title,body)
    values (
      buyer,
      new.offer_id,
      'Новое сообщение',
      'Продавец написал тебе по желанию «' || coalesce(wish, '') || '». Ответ ждёт в чате.'
    );
  elsif new.sender_id = buyer and seller is not null then
    insert into public.notifications
      (recipient_id,offer_id,title,body)
    values (
      seller,
      new.offer_id,
      'Новое сообщение',
      'Покупатель написал тебе по желанию «' || coalesce(wish, '') || '». Ответ ждёт в чате.'
    );
  end if;

  return new;
end;
$fn$;
revoke all on function public.hochu_notify_new_message() from public, anon, authenticated;

-- 2. Точечная замена строк в двух больших функциях (остальной текст остаётся как есть).
do $do$
declare
  def text;
  old_stage constant text := $s$'Обновлён этап сделки',case next_stage when 'cancelled' then 'Участник отменил сделку. Причина указана в истории.' when 'agreed' then 'Обе стороны согласовали условия.' when 'received' then 'Покупатель подтвердил получение.' else 'Откройте сделку, чтобы посмотреть новый этап.' end$s$;
  new_stage constant text := $s$case next_stage when 'cancelled' then 'Сделка отменена' when 'selected' then 'Вторая сторона согласилась с условиями' when 'agreed' then 'Условия сделки согласованы' when 'ready' then 'Заказ готов к передаче' when 'shipped' then 'Заказ отправлен' when 'started' then 'Продавец начал работу' when 'work_done' then 'Работа выполнена' when 'received' then 'Покупатель подтвердил получение' else 'Сделка перешла на новый этап' end,case next_stage when 'cancelled' then 'Вторая сторона отменила сделку. Причина — в истории сделки.' when 'selected' then 'Твой шаг: проверь условия и подтверди их в сделке.' when 'agreed' then case when is_buyer then 'Твой шаг: приступай к заказу и отметь это в сделке.' else 'Продавец готовит заказ. Сообщим, когда он будет готов.' end when 'ready' then 'Договорись о получении в чате, а после — подтверди получение в сделке.' when 'shipped' then 'Когда получишь заказ — подтверди получение в сделке.' when 'started' then 'Сообщим, когда работа будет выполнена.' when 'work_done' then 'Твой шаг: проверь результат и подтверди получение в сделке.' when 'received' then 'Осталось дождаться, когда покупатель завершит сделку.' else 'Открой сделку, чтобы посмотреть новый этап.' end$s$;
  old_emp constant text := $s$'Обновлён этап сделки', 'Откройте сделку, чтобы посмотреть новый этап.'$s$;
  new_emp constant text := $s$case when v_need = 'prepare' then 'Магазин подготовил заказ' else 'Магазин отметил передачу заказа' end, case when v_need = 'prepare' then 'Заказ собран. Договорись о получении в чате.' else 'Если заказ у тебя — подтверди получение в сделке.' end$s$;
  old_msg constant text := $s$'Покупатель получил сообщение от продавца'$s$;
  new_msg constant text := $s$'Продавец написал тебе. Ответ ждёт в чате.'$s$;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'hochu_workspace_private' and p.proname = 'api';
  if position(old_stage in def) = 0 then raise exception 'v164 п. 078: строка этапа в hochu_workspace_private.api не найдена'; end if;
  execute replace(def, old_stage, new_stage);

  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'gimi_deal_team_v120';
  if position(old_emp in def) = 0 or position(old_msg in def) = 0 then raise exception 'v164 п. 078: строки в gimi_deal_team_v120 не найдены'; end if;
  execute replace(replace(def, old_emp, new_emp), old_msg, new_msg);
end
$do$;
