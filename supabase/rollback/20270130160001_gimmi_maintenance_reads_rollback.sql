create or replace function pg_temp.maint_patch(f text,a text,b text) returns void language plpgsql as $$
declare d text:=pg_get_functiondef(f::regprocedure);
begin
 if position(a in d)=0 then raise exception 'Missing maintenance patch: %',f; end if;
 execute replace(d,a,b);
end $$;
select pg_temp.maint_patch('public.gimmi_promise(uuid,text,timestamptz,text)',$old$      if not gimmi_maintenance.read_only() then
      update gimmi_market.promises x set seen_at = clock_timestamp()
       where x.request_id = r.id and x.seen_at is null and gimmi_market.promise_live(x) and hochu_calls_private.allowed_pair(a, x.seller_id);
      end if;$old$,$new$      update gimmi_market.promises x set seen_at = clock_timestamp()
       where x.request_id = r.id and x.seen_at is null and gimmi_market.promise_live(x) and hochu_calls_private.allowed_pair(a, x.seller_id);$new$);
select pg_temp.maint_patch('public.gimmi_session(boolean)',$old$  if gimmi_maintenance.read_only() then return; end if;
  insert into gimmi_v156_private.sessions$old$,$new$  insert into gimmi_v156_private.sessions$new$);
select pg_temp.maint_patch('public.gimmi_visit_v156(text,text,text,text)',$old$  if gimmi_maintenance.read_only() then return; end if;
  insert into gimmi_v156_private.visits$old$,$new$  insert into gimmi_v156_private.visits$new$);
select pg_temp.maint_patch('gimi_launch_private.api(text,jsonb)',$old$  if gimmi_maintenance.read_only() then return jsonb_build_object('accepted',false); end if;
  insert into gimi_launch_private.diagnostic_budget values(date_trunc('day',w)$old$,$new$  insert into gimi_launch_private.diagnostic_budget values(date_trunc('day',w)$new$);
select pg_temp.maint_patch('public.gimmi_trust_many_v151(uuid[])',$old$if gimmi_maintenance.read_only() then
          out := out || jsonb_build_object(v::text,gimmi_v151_trust.light(gimmi_v151_trust.compute(v))); n:=n+1; continue;
        end if;
        perform gimmi_v151_trust.get(v, true); n := n + 1;$old$,$new$perform gimmi_v151_trust.get(v, true); n := n + 1;$new$);
select pg_temp.maint_patch('gimmi_v151_trust.get(uuid,boolean)',$old$if v is null then return null; end if;
  if gimmi_maintenance.read_only() then return v; end if;
  insert into$old$,$new$if v is null then return null; end if;
  insert into$new$);
select pg_temp.maint_patch('gimi_meet_private.card(uuid,uuid,boolean)',$old$'status', gimmi_maintenance.meet_state(m.id,m.status,m.expires_at,m.chosen_proposal_id), 'closed_reason'$old$,$new$'status', m.status, 'closed_reason'$new$);
select pg_temp.maint_patch('public.gimi_meet_feed_v101(text,text,text,integer)',$old$gimmi_maintenance.meet_state(m.id,m.status,m.expires_at,m.chosen_proposal_id) in ('done', 'cancelled', 'expired')$old$,$new$m.status in ('done', 'cancelled', 'expired')$new$);
select pg_temp.maint_patch('public.gimi_meet_feed_v101(text,text,text,integer)',$old$gimmi_maintenance.meet_state(m.id,m.status,m.expires_at,m.chosen_proposal_id) in ('gathering', 'terms_set', 'group_ready', 'booked')$old$,$new$m.status in ('gathering', 'terms_set', 'group_ready', 'booked')$new$);
select pg_temp.maint_patch('public.gimi_meet_get_v101(uuid)',$old$if not gimmi_maintenance.read_only() then
    perform gimi_meet_private.close_due();
    perform gimi_meet_private.queue_due(p_id);
  end if;$old$,$new$perform gimi_meet_private.close_due();
  perform gimi_meet_private.queue_due(p_id);$new$);
select pg_temp.maint_patch('public.gimi_meet_feed_v101(text,text,text,integer)',$old$if not gimmi_maintenance.read_only() then perform gimi_meet_private.close_due(); end if;$old$,$new$perform gimi_meet_private.close_due();$new$);
select pg_temp.maint_patch('public.gimmi_push_prefs(text,boolean,boolean,jsonb,boolean,boolean)',$old$  if p_quiet is null and p_weekly is null and p_topics is null and p_names is null and p_night_trades is null and gimmi_maintenance.read_only() then
    select * into r from gimmi_push.prefs where user_id=v_uid;
    if not found then r.tz:=coalesce(v_tz,'Europe/Moscow'); r.quiet:=true; r.weekly:=true; r.off:='{}'; r.names:=true; r.night_trades:=false; end if;
  else
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off, names, night_trades)
  values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'), coalesce(p_names, true), coalesce(p_night_trades, false))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    names = coalesce(p_names, gimmi_push.prefs.names),
    night_trades = coalesce(p_night_trades, gimmi_push.prefs.night_trades),
    updated_at = now()
  returning * into r;
  end if;
$old$,$new$  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off, names, night_trades)
  values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'), coalesce(p_names, true), coalesce(p_night_trades, false))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    names = coalesce(p_names, gimmi_push.prefs.names),
    night_trades = coalesce(p_night_trades, gimmi_push.prefs.night_trades),
    updated_at = now()
  returning * into r;
$new$);
select pg_temp.maint_patch('public.gimmi_reoffer(text,uuid,uuid)',$old$if st is null and not gimmi_maintenance.read_only() then insert into gimmi_reoffer.stock(source,state) values(p_offer,'available') on conflict do nothing; end if;$old$,$new$if st is null then insert into gimmi_reoffer.stock(source,state) values(p_offer,'available') on conflict do nothing; end if;$new$);
drop function gimmi_maintenance.meet_state(uuid,text,timestamptz,uuid);
drop function gimmi_maintenance.read_only();
