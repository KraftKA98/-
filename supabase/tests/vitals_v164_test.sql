-- ГИММИ 164.3.6 (аудит, п. 145): обезличенные показатели скорости у гостей.
do $$
declare n0 bigint; n1 bigint;
begin
  select coalesce(sum(n), 0) into n0 from gimmi_pure.metrics where metric = 'LCP' and device = 'mobile' and value = 2300;
  if public.gimmi_vitals('LCP', 2345, 'mobile') is not true then raise exception 'FAIL замер не принят'; end if;
  select coalesce(sum(n), 0) into n1 from gimmi_pure.metrics where metric = 'LCP' and device = 'mobile' and value = 2300;
  if n1 <> n0 + 1 then raise exception 'FAIL значение не округлено до 2300 или не записано'; end if;
  if public.gimmi_vitals('JSError', 1, 'mobile') or public.gimmi_vitals('LCP', -5, 'mobile') or public.gimmi_vitals('LCP', 10, 'tv') or public.gimmi_vitals(null, 1, 'mobile') then
    raise exception 'FAIL принят недопустимый замер'; end if;
  if not has_function_privilege('anon', 'public.gimmi_vitals(text, integer, text)', 'execute') then raise exception 'FAIL гость не может отправить замер'; end if;
  if has_table_privilege('anon', 'gimmi_pure.metrics', 'select') or has_table_privilege('anon', 'gimmi_pure.metrics', 'insert') then raise exception 'FAIL таблица доступна гостю напрямую'; end if;
  update gimmi_pure.metrics set n = n - 1 where metric = 'LCP' and device = 'mobile' and value = 2300 and day = current_date and n > 1;
  delete from gimmi_pure.metrics where metric = 'LCP' and device = 'mobile' and value = 2300 and day = current_date and n = 1 and n0 = 0;
  raise notice 'ok vitals_v164';
end $$;
