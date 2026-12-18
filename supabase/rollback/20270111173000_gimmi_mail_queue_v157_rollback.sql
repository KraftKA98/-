-- Откат 20270111173000_gimmi_mail_queue_v157: убирает очередь писем, её триггеры и задачу очистки.
delete from gimmi_ops_v151.tasks where name = 'gimmi-mail-cleanup-v157';
drop trigger if exists zz_mail_offer_v157 on public.offers;
drop trigger if exists zz_mail_deal_v157 on public.deals;
drop schema if exists gimmi_mail157_private cascade;
