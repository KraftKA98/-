-- Аудит 164.3.117, пп. 770 (3) и 781.
-- 770: в выборе продавца оставалось слово «заявка» — на сайте всюду «желание».
-- 781: три функции базы сайт не вызывает (выбор без проверки условий, старое скрытие жалобы, старый список ограничений) —
-- вошедшим они больше не доступны. Сами функции остаются: откат — одна строка на функцию.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.hochu_select_offer_v8(uuid)', 'Ты не покупатель этой заявки', 'Ты не автор этого желания');
select pg_temp.patch('public.hochu_select_offer_v8(uuid)', 'Заявка уже закрыта', 'Желание уже закрыто');
select pg_temp.patch('public.hochu_select_offer_v8(uuid)', 'Покупатель выбрал твоё предложение по заявке «', 'Покупатель выбрал твоё предложение по желанию «');

revoke execute on function public.gimi_select_offer_v58(uuid, numeric, text) from public, anon, authenticated;
revoke execute on function public.gimmi_report_hide_close_v158(uuid, text) from public, anon, authenticated;
revoke execute on function public.hochu_admin_suspensions_v10() from public, anon, authenticated;
