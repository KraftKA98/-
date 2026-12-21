-- ГИММИ 164.3.6 (аудит, п. 276): обезличенный счёт новых и повторных посещений.
do $$
declare j jsonb; f0 integer; b0 integer; on_before boolean;
begin
  select coalesce(sum(fresh), 0), coalesce(sum(back), 0) into f0, b0 from gimmi_v156_private.sessions;
  perform public.gimmi_session(false); perform public.gimmi_session(true); perform public.gimmi_session(true); perform public.gimmi_session(null);
  if gimmi_v156_private.flag('utm_sources') then
    if (select sum(fresh) from gimmi_v156_private.sessions) <> f0 + 2 or (select sum(back) from gimmi_v156_private.sessions) <> b0 + 2 then raise exception 'FAIL счётчики посещений'; end if;
    j := gimmi_v156_private.funnel(4);
    if (j->'sessions'->>'fresh')::int < 2 or (j->'sessions'->>'back')::int < 2 then raise exception 'FAIL отчёт не показывает посещения: %', j->'sessions'; end if;
  else
    if (select coalesce(sum(fresh), 0) from gimmi_v156_private.sessions) <> f0 then raise exception 'FAIL при выключенном переключателе счётчик растёт'; end if;
    if gimmi_v156_private.funnel(4)->'sessions' is null then raise exception 'FAIL в отчёте нет блока посещений'; end if;
  end if;
  if not has_function_privilege('anon', 'public.gimmi_session(boolean)', 'execute') then raise exception 'FAIL гость не может сообщить о посещении'; end if;
  if has_table_privilege('anon', 'gimmi_v156_private.sessions', 'select') or has_table_privilege('authenticated', 'gimmi_v156_private.sessions', 'select') then raise exception 'FAIL таблица читается напрямую'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps не пуст'; end if;
  raise notice 'ok sessions_v164';
end $$;
