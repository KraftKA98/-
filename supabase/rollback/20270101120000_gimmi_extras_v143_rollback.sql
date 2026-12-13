-- Откат Гимми 143: убрать задачу напоминания, функции и таблицу просмотров; вернуть прежний список событий уведомлений.
-- Уже отправленные напоминания «Желание скоро закроется» теряют признак события (остаются обычными уведомлениями).
select cron.unschedule(jobid) from cron.job where jobname = 'gimi-request-expiring-v143';
drop function if exists gimi_v143_private.remind_expiring();
drop function if exists public.gimi_budget_hint_v143(text);
drop function if exists public.gimi_wish_views_v143(uuid[]);
drop function if exists public.gimi_wish_view_v143(uuid, text);
drop table if exists gimi_v143_private.wish_views;
drop schema if exists gimi_v143_private;
alter table public.notifications drop constraint if exists notifications_request_event_check;
update public.notifications set request_event = null where request_event = 'request_expiring';
alter table public.notifications add constraint notifications_request_event_check
  check (request_event is null or request_event = 'request_expired'::text);
