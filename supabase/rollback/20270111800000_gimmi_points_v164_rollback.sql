-- Откат 20270111800000_gimmi_points_v164.sql: пропадут коды табличек и отметки желаний; сами желания остаются.
do $do$
declare def text; i integer; j integer;
begin
  select pg_get_functiondef('public.gimmi_growth(text,jsonb)'::regprocedure) into def;
  i := position('    ''points'', (select' in def); j := position('    -- Расходы видит только владелец' in def);
  if i > 0 and j > i then execute left(def, i - 1) || substr(def, j); end if;
  select pg_get_functiondef('public.gimmi_step(text[],text,text,text,text,text)'::regprocedure) into def;
  execute replace(def, $s$'form', 'ask', 'asked', 'publish'$s$, $s$'form', 'publish'$s$);
end $do$;
delete from gimmi_growth.steps where step in ('ask', 'asked');
alter table gimmi_growth.steps drop constraint if exists steps_step_check;
alter table gimmi_growth.steps add constraint steps_step_check check (step in ('open', 'look', 'form', 'publish', 'chat', 'offer', 'choose'));
drop function if exists public.gimmi_point(text, jsonb);
drop function if exists public.gimmi_point_name(text);
drop schema if exists gimmi_points cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_points';
