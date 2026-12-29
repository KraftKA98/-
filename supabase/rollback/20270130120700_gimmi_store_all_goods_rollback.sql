-- Откат 20270130120700_gimmi_store_all_goods.sql: витрина снова отдаёт первые сто товаров. Новая страница с этим справится: покажет их без «Показать ещё».
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) > 0 then execute replace(v_def, p_from, p_to); end if;
end $function$;
select pg_temp.back('hochu_social_private.extra(text,jsonb)', '''items'',coalesce((select jsonb_agg(x) from(select p.title,p.price,p.brand,p.category,p.url,(p.stock>0) as in_stock from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval ''24 hours'' and (btrim(coalesce(p_data->>''q'',''''))='''' or strpos(lower(p.title),lower(btrim(left(p_data->>''q'',80))))>0) order by p.title,p.id
    offset case when p_data->>''offset''~''^\d{1,6}$'' then (p_data->>''offset'')::integer else 0 end limit case when p_data ? ''offset'' then 40 else 100 end)x),''[]''::jsonb))
   ||case when p_data ? ''offset'' then (select jsonb_build_object(''total'',count(*),''found'',count(*) filter(where btrim(coalesce(p_data->>''q'',''''))='''' or strpos(lower(p.title),lower(btrim(left(p_data->>''q'',80))))>0)) from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval ''24 hours'') else ''{}''::jsonb end from',
  '''items'',coalesce((select jsonb_agg(x) from(select p.title,p.price,p.brand,p.category,p.url,(p.stock>0) as in_stock from hochu_growth_private.products p where p.shop_id=s.id and p.active and p.stock>0 and p.updated_at>now()-interval ''24 hours'' order by p.title limit 100)x),''[]''::jsonb)) from');

