-- Add an owner-only diagnostic to the existing CONTROL health response.
do $patch$
declare v text := pg_get_functiondef('gimmi_v156_private.health()'::regprocedure);
  anchor constant text := $s$'push', v_push,$s$;
  addition constant text := $s$'auth_gate', (select jsonb_build_object('flag', s->'flag', 'pre_request', s->'pre_request') from (select gimmi_access.selfcheck() s) a),$s$;
begin
  if position(addition in v) > 0 then return; end if;
  if position(anchor in v) = 0 then raise exception 'Missing health diagnostic anchor'; end if;
  execute replace(v, anchor, anchor || E'\n    ' || addition);
end $patch$;
