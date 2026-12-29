-- Откат 20270130130100_gimmi_corp_blocked.sql: прежний отбор получателей «Корпоративного заказа».
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimi_corp_save_v145(uuid,jsonb)',
  $q$      and not exists (select 1 from hochu_workspace_private.blocks k   -- п. 806: блокировка в любую сторону
                       where (k.owner_id = a and k.other_id = s.seller_id) or (k.owner_id = s.seller_id and k.other_id = a))
$q$, '');
