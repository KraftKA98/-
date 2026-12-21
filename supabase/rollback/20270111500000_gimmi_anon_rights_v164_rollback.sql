-- Откат п. 142: возвращаются прежние права.
grant execute on function public.hochu_crowd_price_history_v203(uuid) to anon, authenticated;
grant execute on function public.hochu_crowd_list_v200() to anon, authenticated;
grant execute on function public.hochu_crowd_price_v202(uuid) to anon, authenticated;
grant select on gimi_v144_private.export_log to authenticated;
