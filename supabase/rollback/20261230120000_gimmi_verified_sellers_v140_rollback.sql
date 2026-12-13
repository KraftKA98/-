-- Откат Гимми 140: убрать функцию значка проверенного продавца (сайт без неё просто не показывает значок).
drop function if exists public.gimi_verified_sellers_v140(uuid[]);
