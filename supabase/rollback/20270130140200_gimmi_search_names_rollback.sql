-- Откат п. 826: прежний словарь. Слова слежения за группами остаются латиницей: группы с такими названиями находятся и ими.
set local lock_timeout = '2s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) = 0 then return; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.back('hochu_search_private.matches(public.saved_searches,public.requests)',
  ' and strpos(r.search_words,public.gimmi_words_v149(s.query))=0 then', ' then');
select pg_temp.back('public.gimi_catalog_v138(jsonb,integer)',
  'q text[] := string_to_array(public.gimmi_words_v149(left(array_to_string(array(select jsonb_array_elements_text(p_filter->''terms'')),'' ''),20000)),'' '');',
  'q text[] := array(select jsonb_array_elements_text(p_filter->''terms''));');
create or replace function public.gimmi_words_v149(t text) returns text
language plpgsql immutable strict set search_path = '' as $function$
declare s text:=replace(lower(pg_catalog.normalize(t,'NFKC')),'ё','е');
begin
 s:=regexp_replace(regexp_replace(regexp_replace(regexp_replace(s,'айфон(ы|а|ов)?','iphone','g'),'самсун[гк]','samsung','g'),'к?сяоми','xiaomi','g'),'эпп?л','apple','g');
 s:=regexp_replace(regexp_replace(s,'([а-яa-z])([0-9])','\1 \2','g'),'([0-9])([а-яa-z])','\1 \2','g');
 s:=regexp_replace(s,'[^[:alnum:]]+',' ','g');
 s:=regexp_replace(regexp_replace(regexp_replace(s,'\m(промакс|promax)\M','pro max','g'),'\mпро\M','pro','g'),'\mмакс\M','max','g');
 return trim(regexp_replace(regexp_replace(regexp_replace(s,'\mплюс\M','plus','g'),'\mмини\M','mini','g'),'\mультра\M','ultra','g'));
end $function$;
-- Приведённый текст хранится рядом с желанием и сам не пересчитывается, когда меняется правило: пересоздаём столбец.
alter table public.requests drop column search_words;
alter table public.requests add column search_words text
  generated always as (public.gimmi_words_v149(title || ' ' || description || ' ' || category || ' ' || city)) stored;
comment on column public.requests.search_words is 'П. 784: название, описание, категория и город, приведённые к виду для поиска';
grant select (search_words) on public.requests to anon, authenticated;
