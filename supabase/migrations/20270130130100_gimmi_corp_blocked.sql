-- Аудит 164.3.118, п. 806: «Корпоративный заказ» не приходит тому, с кем у покупателя блокировка.
-- Обычное уведомление о новом желании это правило уже знает (новый аудит, п. 591); у заказа для компании было своё, без него:
-- заблокированный продавец получал название, город и срок, а на ответ — отказ. Условие — то же, в любую сторону.
-- Откат: supabase/rollback/20270130130100_gimmi_corp_blocked_rollback.sql
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_corp_save_v145(uuid,jsonb)',
  $q$      and (v_vat = 'any' or b.vat = 'both' or b.vat = v_vat)
$q$,
  $q$      and (v_vat = 'any' or b.vat = 'both' or b.vat = v_vat)
      and not exists (select 1 from hochu_workspace_private.blocks k   -- п. 806: блокировка в любую сторону
                       where (k.owner_id = a and k.other_id = s.seller_id) or (k.owner_id = s.seller_id and k.other_id = a))
$q$);
