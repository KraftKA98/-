-- Откат 20270111660000_gimmi_similar_wishes_v164.sql: окно «Желание недоступно» останется без похожих желаний.
drop function if exists public.gimmi_similar_wishes(uuid);
