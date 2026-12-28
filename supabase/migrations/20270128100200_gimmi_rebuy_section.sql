-- Аудит 643–741, п. 652: продавца прошлой сделки зовём только к желанию из того же раздела.
-- Раньше приглашение могло уйти к любому следующему желанию покупателя: продавцу велосипедов — просьба о подсвечниках.
-- Правка — одно место в теле с актуального стенда. Уже выложенный сайт ответ {ok:false} понимает: тост просто не показывает.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_rebuy_v157(uuid,uuid)',
  E'  if exists (select 1 from hochu_workspace_private.blocks b\n',
  E'  -- Раздел — из справочника категорий; незнакомая категория сама себе раздел.\n'
  || E'  if (select coalesce((select m.parent from hochu_workspace_private.category_map m where m.category = r.category), r.category)\n'
  || E'             is distinct from coalesce((select m.parent from hochu_workspace_private.category_map m where m.category = q.category), q.category)\n'
  || E'        from public.requests q where q.id = d.request_id) then\n'
  || E'    return jsonb_build_object(\'ok\', false, \'reason\', \'other\');\n'
  || E'  end if;\n'
  || E'  if exists (select 1 from hochu_workspace_private.blocks b\n');
