-- Аудит, п. 142: ревизия прав гостя. Три функции совместных покупок сайт не вызывает (ни гостем, ни после входа) —
-- право вызова отозвано; сами функции остаются. Журнал выгрузок читается только серверной функцией выгрузки.
revoke all on function public.hochu_crowd_price_history_v203(uuid) from public, anon, authenticated;
revoke all on function public.hochu_crowd_list_v200() from public, anon, authenticated;
revoke all on function public.hochu_crowd_price_v202(uuid) from public, anon, authenticated;
revoke select on gimi_v144_private.export_log from authenticated;
