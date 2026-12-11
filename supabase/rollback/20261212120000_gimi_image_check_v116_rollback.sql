-- Откат Гими 116 (серверная проверка фотографий). Сами фотографии и желания не затрагиваются.
drop trigger if exists zz_image_check_v116 on public.offer_images;
drop trigger if exists zz_image_check_v116 on public.requests;
drop function if exists gimi_private.require_offer_image_v116();
drop function if exists gimi_private.require_request_images_v116();
drop function if exists gimi_private.image_is_checked_v116(text, text);
drop function if exists public.gimi_image_checked_v116(text, text, integer, integer, integer);
drop table if exists gimi_private.image_check_config_v116;
drop table if exists gimi_private.image_checks_v116;
