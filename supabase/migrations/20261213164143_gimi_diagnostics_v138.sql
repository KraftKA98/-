-- Keep the v62 RPC protocol and its strict allowlist. The event version is the client build.
do $migration$
declare
  source text := pg_get_functiondef('gimi_launch_private.api(text,jsonb)'::regprocedure);
  old_check text := $$v is distinct from '62.0.0'$$;
  new_check text := $$(v is null or v not in ('62.0.0','138.0.0'))$$;
begin
  if strpos(source,old_check)>0 then
    execute replace(source, old_check, new_check);
  elsif strpos(source,new_check)=0 then
    raise exception 'Unexpected diagnostics protocol';
  end if;
end $migration$;
