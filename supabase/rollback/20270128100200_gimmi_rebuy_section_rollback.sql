-- Откат 20270128100200_gimmi_rebuy_section: продавца зовут к любому открытому желанию, как раньше.
do $do$
declare v_def text := replace(pg_get_functiondef('public.gimmi_rebuy_v157(uuid,uuid)'::regprocedure), E'\r', '');
        v_from int := strpos(v_def, '  -- Раздел — из справочника категорий'); v_to int := strpos(v_def, '  if exists (select 1 from hochu_workspace_private.blocks b');
begin
  if v_from = 0 or v_to < v_from then raise exception 'правка раздела не найдена'; end if;
  execute substr(v_def, 1, v_from - 1) || substr(v_def, v_to);
end $do$;
