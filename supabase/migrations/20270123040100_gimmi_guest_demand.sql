-- Новый аудит, п. 496 (и зависимость № 507): гость видит число желаний на «Продавцам» и в выборе разделов.
-- Было: запрос каталога «для продавца» убирает свои желания сравнением «автор не я». Гостю автор не выдаётся (null),
-- «я» у гостя тоже null — «null отличается от null» ложно, и гостю приходило «0 желаний», хотя каталог их показывает.
-- Стало: у гостя своих желаний нет, условие для него не действует. Новых полей гость не получает: автор по-прежнему пустой.
-- Откат: supabase/rollback/20270123040100_gimmi_guest_demand_rollback.sql
do $migration$
declare
  v_def text := pg_get_functiondef('public.gimi_catalog_v138(jsonb,integer)'::regprocedure);
  v_from constant text := '(not for_seller or public.gimmi_request_owner(r.id) is distinct from auth.uid())';
  v_to constant text := '(not for_seller or (select auth.uid()) is null or public.gimmi_request_owner(r.id) is distinct from auth.uid())';
begin
  if position(v_to in v_def) > 0 then return; end if;
  if position(v_from in v_def) = 0 then raise exception 'gimi_catalog_v138: условие «свои желания» не найдено'; end if;
  execute replace(v_def, v_from, v_to);
end $migration$;
