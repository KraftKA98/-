-- Откат п. 113 (шаг 1): возвращается право вызова.
grant execute on function public.hochu_business_api_v27(text, text, jsonb) to authenticated;
grant execute on function public.hochu_kindness_v28(text, jsonb) to authenticated;
grant execute on function public.hochu_my_pro_v19() to authenticated;
