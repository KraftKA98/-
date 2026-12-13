-- Гимми 143 — три небольшие возможности.
-- 1) Просмотры желания. Автор видит, сколько разных людей открыли его желание. Кто именно смотрел — не хранится:
--    в таблице лежит только отпечаток md5(желание + зритель), по которому нельзя узнать ни человека, ни устройство.
--    Свои просмотры автора и просмотры закрытых/скрытых желаний не считаются.
-- 2) Подсказка бюджета. Для подкатегории возвращается обычный разброс бюджетов (от первой до третьей четверти),
--    только если в ней набралось не меньше пяти желаний — по одному-двум чужим желаниям подсказка не строится.
-- 3) Напоминание за сутки до окончания срока желания: новое событие уведомления request_expiring и задача раз в 15 минут.
--    Продление — существующей функцией hochu_request_renew_v248.
-- Откат: supabase/rollback/20270101120000_gimmi_extras_v143_rollback.sql
create schema if not exists gimi_v143_private;
revoke all on schema gimi_v143_private from public, anon, authenticated;

create table if not exists gimi_v143_private.wish_views (
  request_id uuid not null references public.requests(id) on delete cascade,
  viewer text not null,
  seen_at timestamptz not null default now(),
  primary key (request_id, viewer)
);
alter table gimi_v143_private.wish_views enable row level security;
revoke all on table gimi_v143_private.wish_views from public, anon, authenticated;

create or replace function public.gimi_wish_view_v143(p_request_id uuid, p_device text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
begin
  v_key := case
    when v_uid is not null then 'u:' || v_uid::text
    when p_device ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then 'd:' || p_device
    else null end;
  if p_request_id is null or v_key is null then return; end if;
  if not exists (
    select 1 from public.requests q
    where q.id = p_request_id and q.status = 'open' and not q.is_hidden and q.buyer_id is distinct from v_uid
  ) then return; end if;
  /* Гостевые отметки нельзя проверить, поэтому у одного желания их число ограничено. */
  if v_uid is null and (select count(*) from gimi_v143_private.wish_views w where w.request_id = p_request_id) >= 20000 then return; end if;
  insert into gimi_v143_private.wish_views (request_id, viewer)
  values (p_request_id, pg_catalog.md5(p_request_id::text || ':' || v_key))
  on conflict do nothing;
end
$$;
revoke all on function public.gimi_wish_view_v143(uuid, text) from public;
grant execute on function public.gimi_wish_view_v143(uuid, text) to anon, authenticated;

create or replace function public.gimi_wish_views_v143(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_object_agg(q.id::text, (select count(*) from gimi_v143_private.wish_views w where w.request_id = q.id)), '{}'::jsonb)
  from public.requests q
  where q.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:100]) and q.buyer_id = auth.uid()
$$;
revoke all on function public.gimi_wish_views_v143(uuid[]) from public, anon;
grant execute on function public.gimi_wish_views_v143(uuid[]) to authenticated;

create or replace function public.gimi_budget_hint_v143(p_category text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select q.budget::numeric as budget
    from public.requests q
    where q.category = p_category and not q.is_hidden and q.budget > 0
      and q.created_at > now() - interval '365 days'
  ), s as (
    select count(*) as n,
           percentile_cont(0.25) within group (order by budget) as low,
           percentile_cont(0.75) within group (order by budget) as high
    from b
  )
  select case when s.n >= 5 and s.low > 0 then pg_catalog.jsonb_build_object(
    'n', s.n,
    'low', round(s.low::numeric, 1 - floor(log(s.low::numeric))::int),
    'high', round(s.high::numeric, 1 - floor(log(s.high::numeric))::int)
  ) else null end
  from s
$$;
revoke all on function public.gimi_budget_hint_v143(text) from public;
grant execute on function public.gimi_budget_hint_v143(text) to anon, authenticated;

alter table public.notifications drop constraint if exists notifications_request_event_check;
alter table public.notifications add constraint notifications_request_event_check
  check (request_event is null or request_event = any (array['request_expired'::text, 'request_expiring'::text]));

create or replace function gimi_v143_private.remind_expiring()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
  insert into public.notifications (recipient_id, request_id, title, body, request_event)
  select q.buyer_id, q.id, 'Желание скоро закроется',
         'Срок желания «' || left(q.title, 80) || '» истекает меньше чем через сутки. Продлите его в одно нажатие, чтобы продавцы продолжали его видеть.',
         'request_expiring'
  from public.requests q
  where q.status = 'open' and not q.is_hidden
    and q.expires_at > now() and q.expires_at <= now() + interval '24 hours'
    and not exists (select 1 from public.deals d where d.request_id = q.id)
    and not exists (select 1 from public.hochu_suspensions s where s.user_id = q.buyer_id)
    and not exists (
      select 1 from public.notifications n
      where n.request_id = q.id and n.request_event = 'request_expiring'
        and n.created_at > coalesce(q.last_confirmed_at, q.created_at)
    )
  order by q.expires_at
  limit 200;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;
revoke all on function gimi_v143_private.remind_expiring() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'gimi-request-expiring-v143';
select cron.schedule('gimi-request-expiring-v143', '*/15 * * * *', 'select gimi_v143_private.remind_expiring();');
