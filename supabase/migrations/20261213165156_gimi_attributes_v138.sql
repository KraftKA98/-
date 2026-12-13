-- Match the structured fields written by the request editor before pagination.
-- The filter values are literals. No expressions from a browser are executed.
create or replace function public.gimi_product_match_v138(p_title text, p_description text, p_product jsonb)
returns boolean language plpgsql immutable security invoker set search_path=''
as $product$
declare
  brands text[] := array(select jsonb_array_elements_text(p_product->'brands'));
  d jsonb := p_product->'details';
  model text := p_product->>'model';
  description text := lower(pg_catalog.normalize(coalesce(p_description,''),'NFKC'));
  full_text text;
  actual text;
  label text;
  field text;
  prefix text;
  literal text;
  expected text;
begin
  if p_product is null then return true; end if;
  if cardinality(brands)>100 or pg_column_size(p_product)>16384 then return false; end if;
  description := translate(description,'ё’‘`‐‑–—','е''''''----');
  full_text := regexp_replace(translate(lower(pg_catalog.normalize(coalesce(p_title,''),'NFKC')),'ё’‘`‐‑–—','е''''''----')||' '||description,'[[:space:]]+',' ','g');
  foreach field in array array['brand','model','condition','gearbox','storage','size','year','mileage'] loop
    if field='brand' and cardinality(brands)=0 then continue; end if;
    if field='model' and coalesce(model,'')='' then continue; end if;
    if field='year' and nullif(d->>'yearMin','') is null and nullif(d->>'yearMax','') is null then continue; end if;
    if field='mileage' and nullif(d->>'mileageMax','') is null then continue; end if;
    if field not in ('brand','model','year','mileage') and nullif(d->>field,'') is null then continue; end if;
    label:=case field when 'brand' then 'бренд / марка' when 'model' then 'модель'
      when 'condition' then 'состояние' when 'gearbox' then 'коробка передач'
      when 'storage' then 'встроенная память' when 'size' then 'размер'
      when 'year' then 'год выпуска(?: от)?' when 'mileage' then 'пробег(?: до)?, км' end;
    actual:=trim(regexp_replace(substring(description from ('(?:^|\n)'||label||': *([^\n\r]+)')),'[[:space:]]+',' ','g'));
    if actual is null then
      if field not in ('brand','model') then return false; end if;
      -- Match complete words, escaping every non-alphanumeric in the literal.
      if not exists(select 1 from unnest(case when field='brand' then brands else array[model] end) t
          where length(t) between 1 and 150 and full_text ~ ('(^|[^[:alnum:]])'||regexp_replace(t,'([^[:alnum:] ])',chr(92)||chr(92)||chr(92)||'1','g')||'($|[^[:alnum:]])')) then
        return false;
      end if;
    elsif field='brand' then
      if actual<>all(brands) then return false; end if;
    elsif field='model' then
      if (p_product->>'exact')::boolean then
        foreach prefix in array brands loop
          if starts_with(actual,prefix||' ') then actual:=substr(actual,length(prefix)+2);exit;end if;
        end loop;
      end if;
      foreach literal in array array['галакси','айфон','редми','поко','камри','королла','гранта','солярис','лансер','цивик','+'] loop
        actual:=replace(actual,literal,case literal when 'галакси' then 'galaxy' when 'айфон' then 'iphone'
          when 'редми' then 'redmi' when 'поко' then 'poco' when 'камри' then 'camry' when 'королла' then 'corolla'
          when 'гранта' then 'granta' when 'солярис' then 'solaris' when 'лансер' then 'lancer' when 'цивик' then 'civic' else 'plus' end);
      end loop;
      actual:=regexp_replace(actual,'[^[:alnum:]]','','g');
      if (p_product->>'exact')::boolean then
        if actual is distinct from (p_product->>'modelKey') then return false; end if;
      elsif strpos(actual,p_product->>'modelKey')=0 then return false; end if;
    elsif field='year' then
      if actual !~ '^[0-9]{1,6}$' then return false; end if;
      if actual::int<nullif(d->>'yearMin','')::int or actual::int>nullif(d->>'yearMax','')::int then return false; end if;
    elsif field='mileage' then
      if actual !~ '^[0-9]{1,16}$' then return false; end if;
      if actual::numeric>(d->>'mileageMax')::numeric then return false; end if;
    else
      expected:=lower(d->>field);
      if field='storage' then
        actual:=regexp_replace(replace(actual,'gb','гб'),'[[:space:]]','','g');
        expected:=regexp_replace(replace(expected,'gb','гб'),'[[:space:]]','','g');
      end if;
      if actual is distinct from expected then return false; end if;
    end if;
  end loop;
  return true;
end
$product$;
revoke all on function public.gimi_product_match_v138(text,text,jsonb) from public;
grant execute on function public.gimi_product_match_v138(text,text,jsonb) to anon,authenticated;

do $upgrade$
declare
  source text := pg_get_functiondef('public.gimi_catalog_v138(jsonb,integer)'::regprocedure);
  anchor text := $$and (floor_price is null or r.budget>=floor_price)$$;
  condition text := $$
      and (p_filter->>'since' is null or r.created_at>=(p_filter->>'since')::timestamptz)
      and (p_filter->'product' is null or public.gimi_product_match_v138(r.title,r.description,p_filter->'product'))$$;
begin
  if strpos(source,anchor)=0 then raise exception 'Unexpected catalog protocol'; end if;
  if strpos(source,condition)=0 then execute replace(source,anchor,anchor||condition); end if;
end $upgrade$;
