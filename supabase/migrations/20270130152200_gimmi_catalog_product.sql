-- Пустое условие обрабатывается один раз в запросе каталога.
do $migration$
declare v_def text := replace(pg_get_functiondef('public.gimi_catalog_v138(jsonb,integer)'::regprocedure), E'\r', ''); v_n integer; p_from text; p_to text;
begin
  p_from := $old$  result jsonb;$old$; p_to := $new$  product_filter jsonb := p_filter->'product';
  result jsonb;$new$;
  v_n := (length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if v_n <> 1 then raise exception 'Не совпало определение каталога'; end if;
  v_def := replace(v_def,p_from,p_to);
  p_from := $old$  with candidates as materialized ($old$; p_to := $new$  -- Пустой набор характеристик от старой вкладки не требует разбора каждого описания.
  if jsonb_typeof(product_filter) = 'object' and pg_column_size(product_filter) <= 16384
     and coalesce(product_filter->'brands', '[]'::jsonb) = '[]'::jsonb
     and coalesce(product_filter->>'model', '') = ''
     and coalesce(product_filter->'details', '{}'::jsonb) = '{}'::jsonb then
    product_filter := null;
  end if;
  with candidates as materialized ($new$;
  v_n := (length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if v_n <> 1 then raise exception 'Не совпало определение каталога'; end if;
  v_def := replace(v_def,p_from,p_to);
  p_from := $old$(p_filter->'product' is null or public.gimi_product_match_v138(r.title,r.description,p_filter->'product'))$old$; p_to := $new$(product_filter is null or public.gimi_product_match_v138(r.title,r.description,product_filter))$new$;
  v_n := (length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if v_n <> 1 then raise exception 'Не совпало определение каталога'; end if;
  v_def := replace(v_def,p_from,p_to);
  execute v_def;
end $migration$;
