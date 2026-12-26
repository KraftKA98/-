-- Откат 20270124010300_gimmi_step_share.sql (новый аудит, п. 509): шаги share и shared снова не считаются.
-- Накопленные суммы этих двух шагов стираются: прежняя проверка таблицы их не допускает. Других данных откат не трогает.
delete from gimmi_growth.steps where step in ('share', 'shared');
alter table gimmi_growth.steps drop constraint steps_step_check;
alter table gimmi_growth.steps add constraint steps_step_check
  check (step = any (array['open'::text, 'look'::text, 'form'::text, 'ask'::text, 'asked'::text, 'publish'::text, 'chat'::text, 'offer'::text, 'choose'::text]));

create or replace function public.gimmi_step(p_steps text[], p_device text, p_source text default null, p_medium text default null, p_campaign text default null, p_ref text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  where x.step in ('open', 'look', 'form', 'ask', 'asked', 'publish', 'chat', 'offer', 'choose')
  order by x.step
  on conflict (day, step, device, source) do update set n = t.n + 1 where t.n < 2000000000;
end $$;
revoke all on function public.gimmi_step(text[], text, text, text, text, text) from public;
grant execute on function public.gimmi_step(text[], text, text, text, text, text) to anon, authenticated;
