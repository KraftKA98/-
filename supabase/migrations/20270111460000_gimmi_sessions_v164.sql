-- Аудит, п. 276: кроме первых открытий сайта считаем и повторные посещения — обезличенно, одним числом в день.

create table if not exists gimmi_v156_private.sessions (
  day date primary key,
  fresh integer not null default 0,
  back integer not null default 0
);
alter table gimmi_v156_private.sessions enable row level security;
revoke all on gimmi_v156_private.sessions from public, anon, authenticated;

-- Браузер сообщает раз в день: «новый» или «повторный». Никаких идентификаторов не передаётся.
create or replace function public.gimmi_session(p_returning boolean)
returns void language plpgsql security definer set search_path = '' as $fn$
declare v_day date := (now() at time zone 'Asia/Yekaterinburg')::date;
begin
  if not gimmi_v156_private.flag('utm_sources') then return; end if;
  insert into gimmi_v156_private.sessions as s (day, fresh, back)
  values (v_day, case when coalesce(p_returning, false) then 0 else 1 end, case when coalesce(p_returning, false) then 1 else 0 end)
  on conflict (day) do update
    set fresh = s.fresh + excluded.fresh, back = s.back + excluded.back
    where s.fresh < 2000000000 and s.back < 2000000000;
end $fn$;
revoke all on function public.gimmi_session(boolean) from public;
grant execute on function public.gimmi_session(boolean) to anon, authenticated;

-- В отчёт «Воронка» добавляется блок посещений за период.
do $do$
declare def text;
  old_line constant text := $s$'visits_since', (select min(day) from gimmi_v156_private.visits),$s$;
  new_line constant text := $s$'visits_since', (select min(day) from gimmi_v156_private.visits),
    'sessions', (select jsonb_build_object('fresh', coalesce(sum(x.fresh), 0), 'back', coalesce(sum(x.back), 0), 'since', (select min(day) from gimmi_v156_private.sessions))
                 from gimmi_v156_private.sessions x where x.day >= (v_from at time zone v_tz)::date),$s$;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'gimmi_v156_private' and p.proname = 'funnel';
  if position(old_line in def) = 0 then raise exception 'v164 п. 276: строка в funnel не найдена'; end if;
  execute replace(def, old_line, new_line);
end $do$;
