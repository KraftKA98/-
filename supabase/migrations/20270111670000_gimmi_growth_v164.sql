-- ГИММИ 164.3.76 (аудит, п. 272, вариант Б): своя продуктовая статистика без cookie, номеров и личных данных.
-- 1) шаги на сайте — только суммы «день × шаг × устройство × источник» (по образцу gimmi_v156_private.visits);
-- 2) воронка продавца — из уже имеющихся записей: регистрация → первое предложение → выбран → сделка;
-- 3) расходы на рекламу вводит владелец; стоимость привлечения = расходы / регистрации с этой меткой.
-- Удержание по неделям регистрации уже есть: gimmi_control_v157, действие retention.
-- Выключается тем же переключателем, что и учёт источников: utm_sources.
-- Откат: supabase/rollback/20270111670000_gimmi_growth_v164_rollback.sql
create schema if not exists gimmi_growth;
revoke all on schema gimmi_growth from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_growth', 'analytics', 'none', 'Шаги на сайте и расходы на рекламу (только суммы, без данных пользователей)')
on conflict (schema_name) do nothing;

create table if not exists gimmi_growth.steps (
  day date not null,
  step text not null check (step in ('open', 'look', 'form', 'publish', 'chat', 'offer', 'choose')),
  device text not null check (device in ('phone', 'desktop', 'app')),
  source text not null check (char_length(source) <= 120),
  n integer not null default 0 check (n >= 0),
  primary key (day, step, device, source)
);
create table if not exists gimmi_growth.ad_costs (
  month date not null check (month = date_trunc('month', month)::date),
  source text not null check (char_length(source) between 1 and 120),
  campaign text not null default '' check (char_length(campaign) <= 120),
  rub numeric(12,2) not null check (rub > 0),
  updated_at timestamptz not null default now(),
  primary key (month, source, campaign)
);
alter table gimmi_growth.steps enable row level security;
alter table gimmi_growth.ad_costs enable row level security;
revoke all on gimmi_growth.steps, gimmi_growth.ad_costs from public, anon, authenticated;
comment on table gimmi_growth.steps is 'ГИММИ 164.3.76: сколько раз за день сделан шаг; без пользователей, адресов и номеров браузера';

create or replace function public.gimmi_step(p_steps text[], p_device text, p_source text default null, p_medium text default null, p_campaign text default null, p_ref text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Yekaterinburg')::date;
  v_source text;
  v_device text := case when p_device in ('phone', 'desktop', 'app') then p_device else 'desktop' end;
begin
  if not gimmi_v156_private.flag('utm_sources') or coalesce(cardinality(p_steps), 0) not between 1 and 20 then return; end if;
  select s.source into v_source from gimmi_v156_private.source_of(p_source, p_medium, p_campaign, p_ref) s;
  -- Защита от засорения: не больше 100 разных источников в день, остальные — в «other».
  if not exists (select 1 from gimmi_growth.steps t where t.day = v_day and t.source = v_source)
     and (select count(distinct t.source) from gimmi_growth.steps t where t.day = v_day) >= 100 then
    v_source := 'other';
  end if;
  insert into gimmi_growth.steps as t (day, step, device, source, n)
  select v_day, x.step, v_device, v_source, 1
  from (select distinct unnest(p_steps) as step) x
  where x.step in ('open', 'look', 'form', 'publish', 'chat', 'offer', 'choose')
  order by x.step
  on conflict (day, step, device, source) do update set n = t.n + 1 where t.n < 2000000000;
end $$;
comment on function public.gimmi_step(text[], text, text, text, text, text) is 'ГИММИ 164.3.76: плюс один к суммам шагов за день; пользователь не записывается';
revoke all on function public.gimmi_step(text[], text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.gimmi_step(text[], text, text, text, text, text) to anon, authenticated;

create or replace function public.gimmi_growth(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_weeks int := least(greatest(coalesce((p_data ->> 'weeks')::int, 4), 1), 26);
  v_day date;
  v_from timestamptz;
begin
  if p_action <> 'get' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  v_day := (date_trunc('week', now() at time zone v_tz) - (v_weeks - 1) * interval '1 week')::date;
  v_from := v_day::timestamp at time zone v_tz;
  return jsonb_build_object(
    'weeks', v_weeks, 'from', v_day, 'can_manage', v_level = 'owner',
    'since', (select min(t.day) from gimmi_growth.steps t),
    'steps', (select coalesce(jsonb_object_agg(x.step, jsonb_build_object('n', x.n, 'phone', x.phone, 'desktop', x.desktop, 'app', x.app)), '{}'::jsonb) from (
        select t.step, sum(t.n) as n, coalesce(sum(t.n) filter (where t.device = 'phone'), 0) as phone,
               coalesce(sum(t.n) filter (where t.device = 'desktop'), 0) as desktop, coalesce(sum(t.n) filter (where t.device = 'app'), 0) as app
        from gimmi_growth.steps t where t.day >= v_day group by t.step) x),
    'by_week', (select coalesce(jsonb_agg(jsonb_build_object('week', x.wk, 'steps', x.s) order by x.wk desc), '[]'::jsonb) from (
        select y.wk, jsonb_object_agg(y.step, y.n) as s from (
          select date_trunc('week', t.day)::date as wk, t.step, sum(t.n) as n from gimmi_growth.steps t where t.day >= v_day group by 1, 2) y
        group by y.wk) x),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('source', x.source, 'steps', x.s) order by x.top desc, x.source), '[]'::jsonb) from (
        select y.source, jsonb_object_agg(y.step, y.n) as s, coalesce(max(y.n) filter (where y.step = 'open'), 0) as top from (
          select t.source, t.step, sum(t.n) as n from gimmi_growth.steps t where t.day >= v_day group by 1, 2) y
        group by y.source order by 3 desc, 1 limit 12) x),
    -- Продавцом считается тот, кто подписался на категорию, указал в профиле компанию или отправил предложение.
    'sellers', (select jsonb_build_object('registered', count(*), 'sellers', count(*) filter (where s.seller), 'offered', count(*) filter (where s.first_offer is not null),
          'chosen', count(*) filter (where s.chosen), 'completed', count(*) filter (where s.completed),
          'median_hours', round((percentile_cont(0.5) within group (order by extract(epoch from s.first_offer - s.created_at) / 3600) filter (where s.first_offer is not null))::numeric, 1))
        from (
          select u.created_at, f.first_offer,
            f.first_offer is not null or exists (select 1 from public.seller_subscriptions c where c.seller_id = u.id)
              or exists (select 1 from public.profiles p where p.id = u.id and p.seller_type = 'business') as seller,
            exists (select 1 from public.deals d where d.seller_id = u.id) as chosen,
            exists (select 1 from public.deals d where d.seller_id = u.id and d.status = 'completed') as completed
          from auth.users u
          cross join lateral (select min(o.created_at) as first_offer from public.offers o where o.seller_id = u.id) f
          where u.created_at >= v_from) s),
    -- Расходы видит только владелец, как и раздел «Доход и затраты».
    'channels', case when v_level = 'owner' then (
        with people as (
          select date_trunc('month', u.created_at at time zone v_tz)::date as month, us.source, us.campaign, us.user_id,
                 exists (select 1 from public.requests r where r.buyer_id = us.user_id) as wished
          from gimmi_v156_private.user_sources us join auth.users u on u.id = us.user_id
          where u.created_at >= (date_trunc('month', now() at time zone v_tz) - interval '5 months') at time zone v_tz
        ), keys as (
          select a.month, a.source, a.campaign from gimmi_growth.ad_costs a where a.month >= (date_trunc('month', now() at time zone v_tz) - interval '5 months')::date
          union select p.month, p.source, p.campaign from people p
        ), counted as (
          select k.month, k.source, k.campaign, a.rub, g.signups, g.wishers
          from keys k
          left join gimmi_growth.ad_costs a using (month, source, campaign)
          -- Расход без кампании — на весь источник: в знаменателе все регистрации источника за месяц.
          cross join lateral (select count(*) as signups, count(*) filter (where p.wished) as wishers from people p
            where p.month = k.month and p.source = k.source and (p.campaign = k.campaign or (k.campaign = '' and a.rub is not null))) g
        )
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(c.month, 'YYYY-MM'), 'source', c.source, 'campaign', c.campaign, 'rub', c.rub,
            'signups', c.signups, 'wishers', c.wishers, 'cac', case when c.rub is not null and c.signups > 0 then round(c.rub / c.signups, 2) end)
          order by c.month desc, c.rub desc nulls last, c.signups desc, c.source, c.campaign), '[]'::jsonb)
        from (select * from counted order by month desc, rub desc nulls last, signups desc limit 60) c) end);
end $$;
comment on function public.gimmi_growth(text, jsonb) is 'ГИММИ 164.3.76: сводка «Рост» для CONTROL — шаги, воронка продавца, стоимость привлечения';
revoke all on function public.gimmi_growth(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_growth(text, jsonb) to authenticated;

create or replace function public.gimmi_growth_cost(p_month text, p_source text, p_campaign text, p_rub numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_month date;
  v_source text := gimmi_v156_private.tag(p_source);
  v_campaign text := coalesce(gimmi_v156_private.tag(p_campaign), '');
begin
  if gimmi_v156_private.admin_level() <> 'owner' then raise exception 'Раздел доступен только владельцу' using errcode = '42501'; end if;
  if coalesce(p_month, '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Месяц — в виде ГГГГ-ММ' using errcode = '22023'; end if;
  v_month := to_date(p_month, 'YYYY-MM');
  if v_month > (now() at time zone 'Asia/Yekaterinburg')::date or v_month < date '2026-01-01' then
    raise exception 'Месяц — не раньше января 2026 и не позже текущего' using errcode = '22023';
  end if;
  if v_source is null then raise exception 'Укажи источник — то же слово, что в метке utm_source' using errcode = '22023'; end if;
  if p_rub is null or p_rub < 0 or p_rub > 100000000 then raise exception 'Сумма — от 0 до 100 000 000 ₽' using errcode = '22023'; end if;
  if p_rub = 0 then
    delete from gimmi_growth.ad_costs where month = v_month and source = v_source and campaign = v_campaign;
  else
    insert into gimmi_growth.ad_costs (month, source, campaign, rub) values (v_month, v_source, v_campaign, p_rub)
    on conflict (month, source, campaign) do update set rub = excluded.rub, updated_at = now();
  end if;
end $$;
comment on function public.gimmi_growth_cost(text, text, text, numeric) is 'ГИММИ 164.3.76: расход на рекламу за месяц по источнику и кампании; 0 — удалить';
revoke all on function public.gimmi_growth_cost(text, text, text, numeric) from public, anon, authenticated;
grant execute on function public.gimmi_growth_cost(text, text, text, numeric) to authenticated;
