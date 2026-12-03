-- Гими 104 — раздел переименован в «Идём вместе»: правим название в тексте уведомления «Собираемся снова».
-- Логика функции не меняется: заменяется только строка с названием раздела.
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.gimi_meet_v101(text, jsonb)'::regprocedure) into v_def;
  if position('«Кто со мной?»' in v_def) > 0 then
    execute replace(v_def, '«Кто со мной?»', '«Идём вместе»');
  end if;
end $$;
