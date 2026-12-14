-- ГИММИ 152: откат каталога. Удаляет только функцию чтения gimmi_catalog_v152; данных она не хранит и не меняет.
drop function if exists public.gimmi_catalog_v152(text, jsonb);
