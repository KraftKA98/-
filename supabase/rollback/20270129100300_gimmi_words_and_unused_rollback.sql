-- Откат 20270129100300_gimmi_words_and_unused.sql.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.hochu_select_offer_v8(uuid)', 'Ты не автор этого желания', 'Ты не покупатель этой заявки');
select pg_temp.back('public.hochu_select_offer_v8(uuid)', 'Желание уже закрыто', 'Заявка уже закрыта');
select pg_temp.back('public.hochu_select_offer_v8(uuid)', 'Покупатель выбрал твоё предложение по желанию «', 'Покупатель выбрал твоё предложение по заявке «');
grant execute on function public.gimi_select_offer_v58(uuid, numeric, text) to authenticated;
grant execute on function public.gimmi_report_hide_close_v158(uuid, text) to authenticated;
grant execute on function public.hochu_admin_suspensions_v10() to authenticated;
