-- Откат 20270201100400_gimmi_live_topic: сайт возвращается к подпискам на таблицы (публикация не менялась).
set local lock_timeout = '2s';
delete from gimmi_v156_private.flags where key = 'live_topic';
drop policy if exists gimmi_live_own on realtime.messages;
drop trigger if exists zz_live on public.notifications;
drop trigger if exists zz_live on public.messages;
drop trigger if exists zz_live on public.hochu_direct_messages_v237;
drop trigger if exists zz_live on public.hochu_direct_chats_v237;
drop trigger if exists zz_live on public.offers;
drop trigger if exists zz_live on public.deals;
drop trigger if exists zz_live on public.requests;
drop schema if exists gimmi_live cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_live';
