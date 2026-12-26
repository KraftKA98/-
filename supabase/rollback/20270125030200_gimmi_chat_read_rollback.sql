-- Откат 20270125030200_gimmi_chat_read.sql (новый аудит, п. 454): отметок прочтения переписки по предложению больше нет.
-- Уведомления, уже погашенные открытием переписки, остаются прочитанными. Откатывать после 20270125030400 (список дел читает отметки).
drop function if exists public.gimmi_chat_read(uuid);
drop function if exists gimmi_market.chat_unread(uuid);
drop table if exists gimmi_market.chat_reads;
