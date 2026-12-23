-- ГИММИ 164.3.80 (аудит, п. 264): раз в неделю — сводка продавцу, который не заходил 7 дней.
-- «Неделя в твоих разделах»: сколько новых желаний и сколько из них ещё без предложений. Нет новых желаний — нет и сводки.
-- Приходит в колокольчик и на устройство (тихие часы соблюдаются), на почту — нет: почтовый сервис не подключён (п. 252, 180).
-- Не чаще раза в неделю; после трёх сводок подряд без захода на сайт — молчим. Отключается одной кнопкой в самом уведомлении.
-- Последний заход берётся из сеансов входа (auth.sessions) — новых сведений о человеке не собираем.
create schema if not exists gimmi_digest;
revoke all on schema gimmi_digest from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_digest', 'notify', 'cascade', 'Недельная сводка продавцу: когда отправлена, сколько желаний, вернулся ли за 48 часов')
on conflict (schema_name) do nothing;

create table if not exists gimmi_digest.sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  wishes integer not null check (wishes > 0),
  unanswered integer not null check (unanswered >= 0),
  notice_id uuid,
  returned_at timestamptz,
  primary key (user_id, sent_at)
);
create index if not exists sent_recent on gimmi_digest.sent (sent_at);
alter table gimmi_digest.sent enable row level security;
revoke all on gimmi_digest.sent from public, anon, authenticated;

alter table gimmi_push.prefs add column if not exists weekly boolean not null default true;

create or replace function gimmi_digest.last_visit(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest(u.created_at, u.last_sign_in_at,
                  (select max(greatest(s.created_at, s.refreshed_at at time zone 'UTC')) from auth.sessions s where s.user_id = u.id))
    from auth.users u where u.id = p_user
$$;
revoke all on function gimmi_digest.last_visit(uuid) from public, anon, authenticated;

-- Новые желания в разделах продавца за неделю — по тем же правилам, что подборка «Подходящие желания».
create or replace function gimmi_digest.week(p_seller uuid, out wishes integer, out unanswered integer)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, (count(*) filter (where not exists (select 1 from public.offers o where o.request_id = r.id)))::int
    from public.requests r
   where r.status = 'open' and not r.is_hidden and r.buyer_id <> p_seller and r.created_at > now() - interval '7 days'
     and exists (select 1 from public.seller_subscriptions s
                  where s.seller_id = p_seller and s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))
                    and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
                    and (s.min_budget is null or r.budget >= s.min_budget) and (s.max_budget is null or r.budget <= s.max_budget))
     and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = p_seller)
     and not hochu_workspace_private.blocked(r.buyer_id, p_seller)
$$;
revoke all on function gimmi_digest.week(uuid) from public, anon, authenticated;

create or replace function gimmi_digest.run()
returns integer language plpgsql security definer set search_path = '' as $$
declare s record; w record; n integer := 0; v_notice uuid;
begin
  -- Кто вернулся за 48 часов после сводки. Задача идёт раз в сутки, поэтому захода между проверками она не пропустит.
  update gimmi_digest.sent d set returned_at = v.at
    from (select x.user_id, x.sent_at, gimmi_digest.last_visit(x.user_id) as at from gimmi_digest.sent x
           where x.returned_at is null and x.sent_at > now() - interval '3 days') v
   where d.user_id = v.user_id and d.sent_at = v.sent_at and v.at > d.sent_at and v.at <= d.sent_at + interval '48 hours';
  delete from gimmi_digest.sent where sent_at < now() - interval '1 year';

  for s in
    select c.seller_id, c.visit from (
      select distinct ss.seller_id, gimmi_digest.last_visit(ss.seller_id) as visit from public.seller_subscriptions ss where ss.enabled) c
     where c.visit < now() - interval '7 days'
       and not exists (select 1 from gimmi_push.prefs p where p.user_id = c.seller_id and not p.weekly)
       and not exists (select 1 from gimmi_digest.sent d where d.user_id = c.seller_id and d.sent_at > now() - interval '7 days' + interval '1 hour')
       and (select count(*) from gimmi_digest.sent d where d.user_id = c.seller_id and d.sent_at > c.visit) < 3
       and not exists (select 1 from public.hochu_suspensions x where x.user_id = c.seller_id)
       and not exists (select 1 from hochu_deletion_private.jobs j where j.user_id = c.seller_id and j.stage <> 'done')
     order by c.visit desc limit 500
  loop
    select * into w from gimmi_digest.week(s.seller_id);
    if coalesce(w.wishes, 0) = 0 then continue; end if;
    -- В колокольчике — только последняя сводка: прошлая, если её не открыли, считается прочитанной.
    update public.notifications t set read_at = now() where t.recipient_id = s.seller_id and t.read_at is null
       and t.id in (select d.notice_id from gimmi_digest.sent d where d.user_id = s.seller_id);
    insert into public.notifications (recipient_id, title, body)
    values (s.seller_id, 'Неделя в твоих разделах',
      w.wishes || case when w.wishes % 10 = 1 and w.wishes % 100 <> 11 then ' новое желание' when w.wishes % 10 between 2 and 4 and w.wishes % 100 not between 12 and 14 then ' новых желания' else ' новых желаний' end
      || ' за неделю' || case when w.unanswered = 0 then '' else ', без предложений — ' || w.unanswered end || '. Открой подборку и ответь первым.')
    returning id into v_notice;
    insert into gimmi_digest.sent (user_id, wishes, unanswered, notice_id) values (s.seller_id, w.wishes, w.unanswered, v_notice);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function gimmi_digest.run() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-digest', 'gimmi_digest.run()', interval '1 day', 85, true, '2026-01-01 09:07:00+00',
        'exists (select 1 from public.seller_subscriptions where enabled)',
        'п. 264: недельная сводка продавцам, которые не заходили 7 дней')
on conflict (name) do nothing;

-- Настройка: третий параметр — сводка раз в неделю. Прежние вызовы с двумя параметрами работают.
drop function if exists public.gimmi_push_prefs(text, boolean);
create or replace function public.gimmi_push_prefs(p_tz text default null, p_quiet boolean default null, p_weekly boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly) values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly), updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled));
end $$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean) to authenticated;

-- CONTROL → «Рост»: сколько сводок ушло и сколько продавцов вернулось за 48 часов.
do $do$
declare def text;
  a constant text := $s$    -- Расходы видит только владелец, как и раздел «Доход и затраты».$s$;
  b constant text := $s$    'digest', (select jsonb_build_object('sent', count(*), 'sellers', count(distinct d.user_id), 'returned', count(d.returned_at))
        from gimmi_digest.sent d where d.sent_at >= v_from),
$s$;
begin
  select pg_get_functiondef('public.gimmi_growth(text,jsonb)'::regprocedure) into def;
  if position('''digest''' in def) > 0 then return; end if;
  if position(a in def) = 0 then raise exception 'gimmi_growth: ожидаемый фрагмент не найден'; end if;
  execute replace(def, a, b || a);
end $do$;
