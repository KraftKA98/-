-- Откат 20270130110000_gimmi_notice_gone.sql: удаление желания снова не трогает уведомления. Отметки «прочитано», уже
-- поставленные строкам без предмета, остаются: открыть по ним по-прежнему нечего.
set lock_timeout = '5s';
drop trigger if exists b_notice_gone on public.requests;
drop trigger if exists b_notice_gone on public.offers;
drop function if exists gimmi_outbox.notice_gone();
drop function if exists gimmi_outbox.notice_waits(public.notifications);
