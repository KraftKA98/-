-- Откат 20270111320000_gimmi_outbox_v159.sql: побочные действия снова выполняются триггерами в транзакции записи.
-- Сначала дорабатываем то, что уже стоит в очереди, чтобы не потерять уведомления и письма.
select gimmi_outbox.drain(100000);

drop trigger if exists zz_outbox_v159 on public.requests;
drop trigger if exists zz_outbox_v159 on public.offers;
drop trigger if exists zz_outbox_v159 on public.deals;

create trigger hochu_notify_matching_sellers_v9 after insert on public.requests for each row execute function public.hochu_notify_matching_sellers_v9();
create trigger social_instant_monitor after insert on public.requests for each row execute function hochu_social_private.immediate_monitor();
create trigger zzz_stars_wish_v151 after insert on public.requests for each row execute function gimmi_v151_stars.on_wish();

create trigger gimmi_biz_offer_v151 after insert on public.offers for each row execute function gimmi_v151_biz.enqueue_offer();
create trigger hochu_offer_notify after insert on public.offers for each row execute function hochu_guidance_private.offer_notice_v33();
create trigger zz_mail_offer_v157 after insert on public.offers for each row execute function gimmi_mail157_private.on_offer();
create trigger zz_trade_price_v55 after insert or update of price on public.offers for each row execute function hochu_trade_private.price_trigger();

create trigger gimmi_biz_deal_v151 after insert on public.deals for each row execute function gimmi_v151_biz.enqueue_deal();
create trigger zz_lost_offers_v157 after insert on public.deals for each row execute function gimmi_v157_private.notify_lost_offers();
create trigger zz_mail_deal_v157 after insert on public.deals for each row execute function gimmi_mail157_private.on_deal();

-- Невыполненные задания (например, с задержкой повтора) снимаем: их обработчик удаляется.
update gimmi_ops_v151.jobs set status = 'dead', finished_at = now(), last_error = 'откат outbox v159'
 where kind like 'outbox:%' and status in ('pending', 'failed', 'running');
delete from gimmi_ops_v151.handlers where kind like 'outbox:%';
drop schema if exists gimmi_outbox cascade;
