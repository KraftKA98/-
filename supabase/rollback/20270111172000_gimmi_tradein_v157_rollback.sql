-- Откат 20270111172000_gimmi_tradein_v157: убирает «Сдам старый в зачёт». Описания и оценки удаляются вместе со схемой.
drop function if exists public.gimmi_tradein_v157(text, jsonb);
drop schema if exists gimmi_trade157_private cascade;
