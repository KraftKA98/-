-- Откат ГИММИ 151 (CL-024, аналитика желания и причины отказа). Удаляются события и причины этой версии;
-- прежние счётчики (seller_views, wish_views v143, избранное, вопросы) не затрагиваются.
drop function if exists public.gimmi_wish_track_v151(uuid, text);
drop function if exists public.gimmi_wish_track_many_v151(uuid[], text);
drop function if exists public.gimmi_wish_decline_v151(uuid, text);
drop function if exists public.gimmi_wish_insight_v151(uuid);
drop schema if exists gimmi_v151_insight cascade;
