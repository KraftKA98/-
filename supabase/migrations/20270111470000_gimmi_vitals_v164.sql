-- Аудит, п. 145: обезличенные показатели скорости и у гостей (выборочно).
-- Принимаются только четыре показателя, значения округляются; адрес страницы, идентификаторы и cookie не передаются.
create or replace function public.gimmi_vitals(p_metric text, p_value integer, p_device text)
returns boolean language plpgsql security definer set search_path = '' as $fn$
declare amount integer;
begin
  if p_metric is null or p_metric not in ('LCP', 'INP', 'CLS', 'Load') or p_device is null or p_device not in ('mobile', 'desktop')
     or p_value is null or p_value < 0 then
    return false;
  end if;
  amount := least(60000, p_value);
  amount := case when amount < 100 then amount when amount < 1000 then amount / 10 * 10 else amount / 100 * 100 end;
  insert into gimmi_pure.metrics as m (device, metric, value) values (p_device, p_metric, amount)
  on conflict (day, device, metric, value) do update set n = m.n + 1 where m.n < 100000;
  return true;
end $fn$;
revoke all on function public.gimmi_vitals(text, integer, text) from public;
grant execute on function public.gimmi_vitals(text, integer, text) to anon, authenticated;
