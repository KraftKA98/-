-- Откат 20270128100300_gimmi_usual_budget: сводка без срединного бюджета; сайт просто не показывает его.
do $do$
declare v_def text := replace(pg_get_functiondef('public.gimi_catalog_v138(jsonb,integer)'::regprocedure), E'\r', '');
begin
  execute replace(v_def, ',''usual'',percentile_disc(0.5) within group (order by budget)', '');
end $do$;
