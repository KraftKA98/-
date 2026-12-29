-- Аудит 164.3.118, п. 835: витрина показывает все товары, а не первые сто.
-- С номером порции (offset) — 40 товаров, настоящее число (total), сколько нашлось по названию (found). Без него — как раньше: до 100
-- товаров и прежние поля: так спрашивают открытые страницы прошлой версии.
set local lock_timeout = '2s';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_social_private.extra(text,jsonb)',
  '''items'',coalesce((select jsonb_agg(x) from(select p.title,p.price,p.brand,p.category,p.url,(p.stock>0) as in_stock from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval ''24 hours'' order by p.title limit 100)x),''[]''::jsonb)) from',
  '''items'',coalesce((select jsonb_agg(x) from(select p.title,p.price,p.brand,p.category,p.url,(p.stock>0) as in_stock from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval ''24 hours'' and (btrim(coalesce(p_data->>''q'',''''))='''' or strpos(lower(p.title),lower(btrim(left(p_data->>''q'',80))))>0) order by p.title,p.id
    offset case when p_data->>''offset''~''^\d{1,6}$'' then (p_data->>''offset'')::integer else 0 end limit case when p_data ? ''offset'' then 40 else 100 end)x),''[]''::jsonb))
   ||case when p_data ? ''offset'' then (select jsonb_build_object(''total'',count(*),''found'',count(*) filter(where btrim(coalesce(p_data->>''q'',''''))='''' or strpos(lower(p.title),lower(btrim(left(p_data->>''q'',80))))>0)) from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval ''24 hours'') else ''{}''::jsonb end from');
