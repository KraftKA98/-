-- ГИММИ (новый аудит, п. 556): желание, по которому есть сделка или идут торги, автор удалить не может — только закрыть.
-- Раньше прямой запрос DELETE к public.requests вместе с желанием каскадом стирал сделку, переписку, спор с доказательствами
-- и оба отзыва. Кнопки удаления на сайте нет, но политика requests_delete_self пускала любого автора.
--
-- Проверка стоит в триггере, а не в политике: политика молча вернула бы «0 строк», а здесь человек получает понятный текст.
-- Служебные удаления идут без пользователя и не задеты:
--   • удаление аккаунта (hochu_deletion_private.purge) и каскад от auth.users;
--   • очистка по срокам (gimmi_ops_v151.retention_purge) — она и так берёт только желания без сделки.
create or replace function gimmi_market.wish_delete_guard()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if auth.uid() is null or hochu_deletion_private.in_purge() then return old; end if;
  if exists (select 1 from public.deals d where d.request_id = old.id) then
    raise exception 'Желание со сделкой удалить нельзя — его можно закрыть' using errcode = '55000', hint = 'wish_has_deal';
  end if;
  if exists (select 1 from hochu_auction_private.auctions a where a.request_id = old.id and a.ends_at > clock_timestamp()) then
    raise exception 'Пока идут торги, желание удалить нельзя — его можно закрыть' using errcode = '55000', hint = 'wish_has_auction';
  end if;
  return old;
end $function$;
revoke all on function gimmi_market.wish_delete_guard() from public, anon, authenticated;

drop trigger if exists a_wish_delete_guard on public.requests;
create trigger a_wish_delete_guard before delete on public.requests
  for each row execute function gimmi_market.wish_delete_guard();
