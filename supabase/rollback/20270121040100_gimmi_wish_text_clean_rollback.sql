-- Откат миграции 20270121040100_gimmi_wish_text_clean (новый аудит, п. 565).
-- Данные не меняются: уже вычищенные названия и города остаются как есть.
drop trigger if exists a00_gimmi_wish_text_clean on public.requests;
drop function if exists gimmi_market.wish_text_clean();
drop function if exists gimmi_pure.clean_line(text);
