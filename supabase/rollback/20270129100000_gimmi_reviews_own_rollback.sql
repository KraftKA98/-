-- Откат 20270129100000_gimmi_reviews_own.sql: прежнее правило чтения отзывов и прежние 500 последних в сводке.
set lock_timeout = '5s';
drop policy seller_reviews_read_v8 on public.seller_reviews;
create policy seller_reviews_read_v8 on public.seller_reviews for select to authenticated
  using (hidden_at is null or buyer_id = (select auth.uid()) or (select public.hochu_is_admin()));
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_account_snapshot()',
  'from public.seller_reviews s where s.buyer_id = v_uid or (s.seller_id = v_uid and s.hidden_at is null)) x)',
  'from public.seller_reviews s where s.hidden_at is null or s.buyer_id = v_uid order by s.created_at desc limit 500) x)');
