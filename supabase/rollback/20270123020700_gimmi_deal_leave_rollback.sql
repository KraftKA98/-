-- Откат 20270123020700_gimmi_deal_leave.sql (новый аудит, п. 458): сделка при удалении аккаунта снова исчезает без следа.
-- Записи о закрытых сделках стираются: читать их после отката нечем. Обращения в поддержку остаются.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'departed',case when off=0 and filter in ('archive','all','cancelled') then coalesce((
    select jsonb_agg(jsonb_build_object('title',_sql_g.title,'price',_sql_g.price,'selected_at',_sql_g.selected_at,'closed_at',_sql_g.closed_at,'ticket',_sql_g.ticket) order by _sql_g.selected_at desc)
      from gimmi_market.departed _sql_g where _sql_g.owner_id=actor and _sql_g.role=p->>'role'
       and (coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_g.title))>0)),'[]'::jsonb) else '[]'::jsonb end) into result;return result;
 elsif p_action='deal_context'$$,
  $$select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='deal_context'$$);
select pg_temp.patch('hochu_deletion_private.purge(uuid)',
  $$ delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
 perform gimmi_market.leave_done();
$$,
  $$ delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
$$);
select pg_temp.patch('hochu_deletion_private.purge(uuid)',
  $$begin
 perform gimmi_market.leave(p_user);
 perform hochu_deletion_private.graph(p_user);$$,
  $$begin
 perform hochu_deletion_private.graph(p_user);$$);

drop function public.gimmi_leaving();
drop function gimmi_market.leave_done();
drop function gimmi_market.leave(uuid);
drop table gimmi_market.departed;
