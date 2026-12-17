-- ГИММИ 157 (CL2-FIX-03): когда покупатель выбирает продавца, остальные продавцы по этому желанию получают уведомление
-- «Покупатель выбрал другое предложение». Триггер после создания сделки покрывает все пути выбора (обычный, торги, выбор из
-- сравнения). Сделка по желанию одна (deals_request_id_key), повтор уведомления исключён проверкой.
create schema if not exists gimmi_v157_private;
revoke all on schema gimmi_v157_private from public, anon, authenticated;

create or replace function gimmi_v157_private.notify_lost_offers()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select left(r.title, 80) into v_title from public.requests r where r.id = new.request_id;
  insert into public.notifications (recipient_id, offer_id, request_id, title, body)
  select o.seller_id, o.id, new.request_id, 'Покупатель выбрал другое предложение',
         'По желанию «' || coalesce(v_title, 'без названия') || '» покупатель выбрал другого продавца. Спасибо за предложение — посмотрите похожие открытые желания.'
  from public.offers o
  where o.request_id = new.request_id and o.id <> new.offer_id and o.seller_id <> new.seller_id
    and not exists (select 1 from public.notifications n where n.offer_id = o.id and n.title = 'Покупатель выбрал другое предложение');
  return null;
end $$;
revoke all on function gimmi_v157_private.notify_lost_offers() from public, anon, authenticated;

drop trigger if exists zz_lost_offers_v157 on public.deals;
create trigger zz_lost_offers_v157 after insert on public.deals for each row execute function gimmi_v157_private.notify_lost_offers();
