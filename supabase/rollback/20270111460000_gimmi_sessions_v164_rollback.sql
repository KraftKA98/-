-- Откат п. 276: счётчик повторных посещений.
do $do$
declare def text;
  new_line constant text := $s$'visits_since', (select min(day) from gimmi_v156_private.visits),$s$;
  old_line constant text := $s$'visits_since', (select min(day) from gimmi_v156_private.visits),
    'sessions', (select jsonb_build_object('fresh', coalesce(sum(x.fresh), 0), 'back', coalesce(sum(x.back), 0), 'since', (select min(day) from gimmi_v156_private.sessions))
                 from gimmi_v156_private.sessions x where x.day >= (v_from at time zone v_tz)::date),$s$;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'gimmi_v156_private' and p.proname = 'funnel';
  if position(old_line in def) > 0 then execute replace(def, old_line, new_line); end if;
end $do$;
drop function if exists public.gimmi_session(boolean);
drop table if exists gimmi_v156_private.sessions;
