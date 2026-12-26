-- ГИММИ (новый аудит, п. 509): «Поделиться» желанием — два новых шага в счётчике шагов.
--   share  — человек отправил или скопировал текст желания из окна «Отправить желание»;
--   shared — человек открыл сайт по ссылке из такого сообщения (метка share=1 в адресе, личных данных в ней нет).
-- Как и остальные шаги, это только суммы «день, шаг, устройство, источник — сколько раз»: кто поделился и кто пришёл,
-- в базе не остаётся. Новых отказов нет: незнакомый шаг функция по-прежнему молча пропускает, поэтому уже
-- выложенная страница (она этих шагов не шлёт) работает как раньше.

alter table gimmi_growth.steps drop constraint steps_step_check;
alter table gimmi_growth.steps add constraint steps_step_check
  check (step in ('open', 'look', 'form', 'ask', 'asked', 'publish', 'chat', 'offer', 'choose', 'share', 'shared'));

-- Тело — со стенда на 25.12 (20270111800000_gimmi_points_v164.sql), изменён только список шагов.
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
  where x.step in ('open', 'look', 'form', 'ask', 'asked', 'publish', 'chat', 'offer', 'choose', 'share', 'shared')
  order by x.step
  on conflict (day, step, device, source) do update set n = t.n + 1 where t.n < 2000000000;
end $$;
revoke all on function public.gimmi_step(text[], text, text, text, text, text) from public;
grant execute on function public.gimmi_step(text[], text, text, text, text, text) to anon, authenticated;
