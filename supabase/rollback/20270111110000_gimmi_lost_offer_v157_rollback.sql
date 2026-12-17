-- Откат CL2-FIX-03: убрать триггер и функцию (уже отправленные уведомления остаются).
drop trigger if exists zz_lost_offers_v157 on public.deals;
drop function if exists gimmi_v157_private.notify_lost_offers();
