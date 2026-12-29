-- Откат п. 863: channels снова без registered и known.
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) = 0 then return; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_growth(text, jsonb)',
$a$        ), months as (
          -- П. 863: источник есть только у тех, кто разрешил аналитику; всех регистраций месяца база знает и без неё.
          select date_trunc('month', u.created_at at time zone v_tz)::date as month, count(*) as registered, count(us.user_id) as known
          from auth.users u left join gimmi_v156_private.user_sources us on us.user_id = u.id
          where u.created_at >= (date_trunc('month', now() at time zone v_tz) - interval '5 months') at time zone v_tz group by 1
        ), counted as ($a$,
$b$        ), counted as ($b$);
select pg_temp.back('public.gimmi_growth(text, jsonb)',
$a$then round(c.rub / c.signups, 2) end,
            'registered', coalesce(m.registered, 0), 'known', coalesce(m.known, 0))
$a$,
$b$then round(c.rub / c.signups, 2) end)
$b$);
select pg_temp.back('public.gimmi_growth(text, jsonb)',
$a$signups desc limit 60) c left join months m using (month)) end);$a$,
$b$signups desc limit 60) c) end);$b$);
