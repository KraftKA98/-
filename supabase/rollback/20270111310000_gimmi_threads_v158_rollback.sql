-- Откат 20270111310000_gimmi_threads_v158.sql: новая функция списка переписок удаляется, данных она не хранит.
drop function if exists public.gimmi_offer_threads_v158();
