-- ГИММИ: аудит 116, п. 702 (подписки) — не больше 100 подписок продавца на разделы.
-- Было: подписку пишет сам сайт прямой вставкой в таблицу, предела не было: одним запросом принимались тысячи строк,
-- раздел мог быть любым словом. От числа подписок замедлялись подборка желаний и вход в аккаунт.
-- Стало: до 100 на человека (считаем под замком на человека, поэтому пачка и две вкладки предел не обходят);
-- раздел — только из списка сайта (gimi_v148_private.cats). Город по-прежнему любой: на сайте его вводят свободно.
-- Уже записанная подписка включается, выключается и меняется, даже если их больше предела. Лишние строки не удаляем.

set local lock_timeout = '2s';
create or replace function gimmi_market.subscription_guard()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  -- Предел — на действия самого человека. Чужую строку отклонит политика таблицы: её число подписок здесь не выдаём.
  if auth.uid() is distinct from new.seller_id then return new; end if;
  if tg_op = 'INSERT' then
    -- Повторное включение (upsert): строка уже есть, новой не будет.
    if exists (select 1 from public.seller_subscriptions s
                where s.seller_id = new.seller_id and s.category = new.category and s.city = new.city) then return new; end if;
  elsif new.category is not distinct from old.category then return new;
  end if;
  if not exists (select 1 from gimi_v148_private.cats c where c.name = new.category) then
    raise exception 'Такого раздела на сайте нет. Выбери раздел из списка' using errcode = '22023', hint = 'subscription_category';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.seller_id::text || ':subscriptions', 0));
    if (select count(*) from public.seller_subscriptions s where s.seller_id = new.seller_id) >= 100 then
      raise exception 'До 100 подписок. Удали лишние' using errcode = '54000', hint = 'subscription_limit';
    end if;
  end if;
  return new;
end $function$;
revoke all on function gimmi_market.subscription_guard() from public, anon, authenticated;

drop trigger if exists b_subscription_guard on public.seller_subscriptions;
create trigger b_subscription_guard before insert or update of category on public.seller_subscriptions
  for each row execute function gimmi_market.subscription_guard();
