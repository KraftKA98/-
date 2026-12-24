-- Аудит, п. 113 (шаг 1): три функции старых поколений сайт не вызывает — ни из браузера, ни из других функций,
-- политик, представлений и скриптов. Право вызова отозвано; сами функции остаются (удаление — отдельным шагом
-- после двух недель без ошибок 42501 в журнале).
revoke all on function public.hochu_business_api_v27(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.hochu_kindness_v28(text, jsonb) from public, anon, authenticated;
revoke all on function public.hochu_my_pro_v19() from public, anon, authenticated;
