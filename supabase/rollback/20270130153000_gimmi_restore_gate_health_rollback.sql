do $patch$
declare v text := pg_get_functiondef('gimmi_v156_private.health()'::regprocedure);
  addition constant text := $s$'auth_gate', (select jsonb_build_object('flag', s->'flag', 'pre_request', s->'pre_request') from (select gimmi_access.selfcheck() s) a),$s$;
begin
  execute replace(v, addition, '');
end $patch$;
