-- ГИММИ 164.3.75 (аудит, п. 040): ссылка на закрытое или просроченное желание ведёт к похожим открытым.
-- Возвращает состояние желания по ссылке и до четырёх id открытых желаний той же категории (сначала тот же город, потом новые).
-- О самом закрытом желании не сообщается ничего, кроме состояния: ни названия, ни автора. Скрытое модератором, удалённое
-- и несуществующее неразличимы — «gone», без похожих. Сами похожие желания сайт загружает обычным запросом, под RLS.
-- Откат: supabase/rollback/20270111660000_gimmi_similar_wishes_v164_rollback.sql
create or replace function public.gimmi_similar_wishes(p_request uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with src as (
    select r.id, r.category, lower(r.city) as city, r.status
    from public.requests r
    where r.id = p_request and not r.is_hidden
  ), found as (
    select w.id, (lower(w.city) = s.city) as near, w.created_at
    from src s
    join public.requests w on w.category = s.category and w.id <> s.id
    where w.status = 'open' and not w.is_hidden
      and (w.expires_at is null or w.expires_at > statement_timestamp())
      and w.buyer_id is distinct from (select auth.uid())
      and not exists (select 1 from public.hochu_suspensions x where x.user_id = w.buyer_id)
    order by near desc, w.created_at desc
    limit 4
  )
  select jsonb_build_object(
    'state', coalesce((select case when s.status = 'open' then 'expired' else 'closed' end from src s), 'gone'),
    'ids', coalesce((select jsonb_agg(f.id order by f.near desc, f.created_at desc) from found f), '[]'::jsonb));
$function$;

comment on function public.gimmi_similar_wishes(uuid) is 'ГИММИ 164.3.75: состояние желания по старой ссылке и id похожих открытых желаний';
revoke all on function public.gimmi_similar_wishes(uuid) from public;
grant execute on function public.gimmi_similar_wishes(uuid) to anon, authenticated;
