-- ГИММИ 164.3.13 (аудит, п. 242): сводка для владельца — доход и затраты на одного активного пользователя по месяцам.
-- Выручка — оплаченные заказы тарифов за вычетом возвратов (тестовые оплаты не считаются);
-- затраты на ИИ — число вызовов из журнала × введённая цена вызова; затраты на инфраструктуру вводит владелец.
create schema if not exists gimmi_money;
revoke all on schema gimmi_money from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_money', 'billing', 'none', 'Затраты и сводка на активного пользователя (без данных пользователей)')
on conflict (schema_name) do nothing;

create table if not exists gimmi_money.costs (
  month date primary key check (month = date_trunc('month', month)::date),
  infra_rub numeric(12,2) not null default 0 check (infra_rub >= 0),
  ai_call_rub numeric(10,4) not null default 0 check (ai_call_rub >= 0),
  updated_at timestamptz not null default now()
);
alter table gimmi_money.costs enable row level security;
revoke all on gimmi_money.costs from public, anon, authenticated;

create or replace function public.gimmi_money(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_month date; v_out jsonb;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_owner_v11(), false) then
    raise exception 'Раздел доступен только владельцу' using errcode = '42501';
  end if;
  if p_action = 'set' then
    begin
      v_month := to_date(p_data->>'month', 'YYYY-MM');
    exception when others then
      raise exception 'Месяц — в виде ГГГГ-ММ' using errcode = '22023';
    end;
    if v_month is null or v_month > date_trunc('month', now())::date or v_month < date '2026-01-01' then
      raise exception 'Месяц — не раньше января 2026 и не позже текущего' using errcode = '22023';
    end if;
    insert into gimmi_money.costs (month, infra_rub, ai_call_rub)
    values (v_month, greatest(0, coalesce((p_data->>'infra_rub')::numeric, 0)), greatest(0, coalesce((p_data->>'ai_call_rub')::numeric, 0)))
    on conflict (month) do update set infra_rub = excluded.infra_rub, ai_call_rub = excluded.ai_call_rub, updated_at = now();
  elsif p_action <> 'get' then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;

  select jsonb_agg(row_to_json(x) order by x.month desc) into v_out from (
    select to_char(m.month, 'YYYY-MM') as month, a.active, o.paying, o.revenue_rub, ai.calls as ai_calls,
           coalesce(c.ai_call_rub, 0) as ai_call_rub, round(ai.calls * coalesce(c.ai_call_rub, 0), 2) as ai_rub,
           coalesce(c.infra_rub, 0) as infra_rub,
           round(ai.calls * coalesce(c.ai_call_rub, 0) + coalesce(c.infra_rub, 0), 2) as cost_rub,
           case when a.active > 0 then round(o.revenue_rub / a.active, 2) end as revenue_per_active,
           case when a.active > 0 then round((ai.calls * coalesce(c.ai_call_rub, 0) + coalesce(c.infra_rub, 0)) / a.active, 2) end as cost_per_active
    from (select (date_trunc('month', now()) - make_interval(months => g))::date as month from generate_series(0, 5) g) m
    left join gimmi_money.costs c on c.month = m.month
    cross join lateral (
      select count(*) as active from (
        select r.buyer_id as u from public.requests r where r.created_at >= m.month and r.created_at < m.month + interval '1 month'
        union select f.seller_id from public.offers f where f.created_at >= m.month and f.created_at < m.month + interval '1 month'
        union select s.sender_id from public.messages s where s.created_at >= m.month and s.created_at < m.month + interval '1 month') u) a
    cross join lateral (
      select count(distinct t.user_id) as paying, coalesce(sum(t.amount_minor - t.refunded_minor), 0) / 100.0 as revenue_rub
      from hochu_guidance_private.tariff_orders t
      where t.paid_at >= m.month and t.paid_at < m.month + interval '1 month' and not coalesce(t.provider_test, false)) o
    cross join lateral (
      select count(*) as calls from public.hochu_ai_calls_v171 k where k.created_at >= m.month and k.created_at < m.month + interval '1 month') ai
  ) x;
  return jsonb_build_object('months', coalesce(v_out, '[]'::jsonb));
end $$;
revoke all on function public.gimmi_money(text, jsonb) from public, anon;
grant execute on function public.gimmi_money(text, jsonb) to authenticated;
