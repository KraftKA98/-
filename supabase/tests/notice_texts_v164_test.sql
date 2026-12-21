-- ГИММИ 164.3.4 (аудит, п. 078): уведомления написаны от лица получателя.
do $$
declare n integer; src text;
begin
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname not in ('pg_catalog', 'information_schema')
     and p.prosrc ~ '(Покупатель получил сообщение|Продавец получил сообщение|Обновлён этап сделки)';
  if n <> 0 then raise exception 'FAIL прежние тексты уведомлений остались в % функциях', n; end if;

  select p.prosrc into src from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'hochu_workspace_private' and p.proname = 'api';
  if src !~ 'Заказ готов к передаче' or src !~ 'Работа выполнена' or src !~ 'Сделка отменена' then raise exception 'FAIL этапы сделки не названы конкретно'; end if;

  select p.prosrc into src from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = 'hochu_notify_new_message';
  if src !~ 'Продавец написал тебе по желанию' or src !~ 'Покупатель написал тебе по желанию' then raise exception 'FAIL текст о новом сообщении'; end if;

  if has_function_privilege('anon', 'public.hochu_notify_new_message()', 'execute') or has_function_privilege('authenticated', 'public.hochu_notify_new_message()', 'execute') then
    raise exception 'FAIL триггерную функцию можно вызвать напрямую'; end if;
  raise notice 'ok notice_texts_v164';
end $$;
