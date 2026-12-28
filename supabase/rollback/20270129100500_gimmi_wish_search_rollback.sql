-- Откат 20270129100500_gimmi_wish_search.sql: поиск снова приводит тексты к одному виду на каждый запрос.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimi_catalog_v138(jsonb,integer)',
  'public.gimmi_match_ready(r.search_words,q)', 'public.gimmi_match_v149(concat_ws('' '',r.title,r.description,r.category,r.city),q)');
drop function public.gimmi_match_ready(text, text[]);
alter table public.requests drop column search_words;
