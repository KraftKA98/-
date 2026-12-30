set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('public.gimi_catalog_v138(jsonb,integer)',
  E'      and (case p_filter->>\'buyer_kind\' when \'corp\' then public.gimmi_corp_catalog_mark(r.id) when \'private\' then not public.gimmi_corp_catalog_mark(r.id) else true end)\n','');
drop function public.gimmi_corp_catalog_mark(uuid);
