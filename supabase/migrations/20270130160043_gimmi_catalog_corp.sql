-- 976: фильтр компании применён до подсчёта и постраничного отбора; наружу выходит только уже публичная метка.
set local lock_timeout = '2s';
create or replace function public.gimmi_corp_catalog_mark(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists (select 1 from gimi_v145_private.corp_requests c join public.requests r on r.id=c.request_id
 where c.request_id=p_id and r.status='open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at>statement_timestamp()));
$$;
revoke all on function public.gimmi_corp_catalog_mark(uuid) from public,anon,authenticated;
grant execute on function public.gimmi_corp_catalog_mark(uuid) to anon,authenticated;
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('public.gimi_catalog_v138(jsonb,integer)',
  '      and (cardinality(cats)=0 or r.category=any(cats))',
  E'      and (case p_filter->>\'buyer_kind\' when \'corp\' then public.gimmi_corp_catalog_mark(r.id) when \'private\' then not public.gimmi_corp_catalog_mark(r.id) else true end)\n      and (cardinality(cats)=0 or r.category=any(cats))');
