-- Откат 20270129100200_gimmi_meet_author_place.sql. Уже занятые организаторами места остаются за ними.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimi_meet_v101(text,jsonb)', E'      perform gimi_meet_private.gimmi_author_place(m.id, v_uid, p_action, p_data);  -- п. 765\n', '');
drop function gimi_meet_private.gimmi_author_place(uuid, uuid, text, jsonb);
