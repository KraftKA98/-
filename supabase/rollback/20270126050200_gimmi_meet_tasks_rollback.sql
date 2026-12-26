-- Откат 20270126050200_gimmi_meet_tasks: в «Нужно сделать» снова нет строк о встречах.
do $do$
declare v_def text := replace(pg_get_functiondef('hochu_guidance_private.outcomes_v33(text,jsonb)'::regprocedure), E'\r', '');
begin
  execute replace(v_def,
    E'\n  -- пп. 479, 480: встреча перенесена — «Ты идёшь?»; место из резерва ждёт до срока.\n  union all select w.id,null::uuid,null::uuid,w.title,null::text,null::text,w.kind,0,w.at,w.info from gimi_meet_private.waiting(a) w)', ')');
end $do$;
drop function if exists gimi_meet_private.waiting(uuid);
