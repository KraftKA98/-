-- Turn off new invitations and counters, while preserving all seller choices and records.
-- Roll back later migrations before this one; use exact reverse edits.
do $$ declare def text:=pg_get_functiondef('gimmi_outbox.request_match(public.requests,jsonb)'::regprocedure);
 old text:=$a$  if v_wave=1 then perform gimmi_reoffer.notify(n); end if;
  -- Следующие волны — только пока на желание никто не ответил.$a$;
 begin
  if strpos(def,old)=0 then raise exception 'Не найден шаг подбора при откате'; end if;
  execute replace(def,old,$b$  -- Следующие волны — только пока на желание никто не ответил.$b$);
 end $$;
do $$ declare def text:=pg_get_functiondef('gimmi_core.gimmi_control_retention()'::regprocedure);
 old text:=$a$select jsonb_build_object('reoffers_7d',(select count(*) from gimmi_reoffer.sent where created_at>now()-interval '7 days'),'cohorts',$a$;
 begin
  if strpos(def,old)=0 then raise exception 'Не найден блок удержания при откате'; end if;
  execute replace(def,old,$b$select jsonb_build_object('cohorts',$b$);
 end $$;
drop function if exists public.gimmi_reoffer(text,uuid,uuid);
drop function if exists public.gimmi_reoffer_ready(uuid[]);
-- Private tables, functions and records deliberately retained, direct access remains forbidden.
