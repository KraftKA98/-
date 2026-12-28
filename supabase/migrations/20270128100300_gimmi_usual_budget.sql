-- Аудит 643–741, п. 664: сводка для продавцов — обычный (срединный) бюджет рядом с прежней суммой.
-- Одно желание на 999 999 999 ₽ сумму делает бессмыслицей, а середину почти не двигает. Гостю не открывается ничего нового:
-- бюджеты открытых желаний и так видны в каталоге. Прежнее поле budget остаётся — его читает уже выложенный сайт.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimi_catalog_v138(jsonb,integer)',
  '''budget'',sum(budget)', '''budget'',sum(budget),''usual'',percentile_disc(0.5) within group (order by budget)');
