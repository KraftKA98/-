-- Откат 20270130110200_gimmi_push_fresh.sql: утром снова уходит всё отложенное, настройки «Торги, которые кончаются ночью, — сразу» нет
-- (выбор людей в ней теряется).
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('gimi_private.push_on_notification_v67()',
  'gimmi_push.night_trade(new.recipient_id, new.title, new.offer_id) or ', '');
CREATE OR REPLACE FUNCTION gimmi_push.flush()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u record; sent integer := 0;
begin
  delete from gimmi_push.held where created_at < now() - interval '3 days';
  for u in
    select h.user_id, count(*) as n, max(h.id) as last_id, min(h.id) as first_id,
           (array_agg(h.title order by h.id))[1] as title, (array_agg(h.body order by h.id))[1] as body,
           (array_agg(h.tag order by h.id))[1] as tag,
           bool_or(h.why = 'quiet') as has_quiet, bool_or(h.why = 'hour') as has_hour,
           (select string_agg(t, '; ') from (select distinct x.title as t from gimmi_push.held x where x.user_id = h.user_id limit 3) d) as titles
    from gimmi_push.held h group by h.user_id
  loop
    if gimmi_push.quiet_now(u.user_id) then continue; end if;
    if not u.has_quiet and exists (select 1 from gimmi_push.prefs p where p.user_id = u.user_id and p.match_sent_at > now() - interval '1 hour') then continue; end if;
    begin
      if u.n = 1 then
        perform gimmi_push.deliver(u.user_id, u.title, u.body, coalesce(u.tag, 'held-' || u.first_id));
      else
        perform gimmi_push.deliver(u.user_id, 'ГИММИ: новых уведомлений — ' || u.n, left(u.titles, 300), 'digest-' || u.last_id);
      end if;
    exception when others then
      raise warning 'gimmi_push.flush: %', sqlerrm;
    end;
    if u.has_hour then
      insert into gimmi_push.prefs (user_id, match_sent_at) values (u.user_id, now())
      on conflict (user_id) do update set match_sent_at = excluded.match_sent_at;
    end if;
    delete from gimmi_push.held where user_id = u.user_id and id <= u.last_id;
    sent := sent + 1;
  end loop;
  return sent;
end $function$;
drop function if exists public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean, boolean);
CREATE OR REPLACE FUNCTION public.gimmi_push_prefs(p_tz text DEFAULT NULL::text, p_quiet boolean DEFAULT NULL::boolean, p_weekly boolean DEFAULT NULL::boolean, p_topics jsonb DEFAULT NULL::jsonb, p_names boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs; v_off text[]; v_on text[];
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  if jsonb_typeof(p_topics) = 'object' then
    select coalesce(array_agg(t.key) filter (where t.value = 'false'::jsonb), '{}'), coalesce(array_agg(t.key) filter (where t.value = 'true'::jsonb), '{}')
      into v_off, v_on
      from jsonb_each(p_topics) t where t.key in ('deals', 'chat', 'meet', 'news');
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off, names)
  values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'), coalesce(p_names, true))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    names = coalesce(p_names, gimmi_push.prefs.names),
    updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly, 'names', r.names,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled),
    'topics', jsonb_build_object('deals', 'deals' <> all (r.off), 'chat', 'chat' <> all (r.off), 'meet', 'meet' <> all (r.off), 'news', 'news' <> all (r.off)));
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean) to authenticated;

drop function if exists gimmi_push.night_trade(uuid, text, uuid);
drop function if exists gimmi_push.stale(text);
alter table gimmi_push.prefs drop column if exists night_trades;
notify pgrst, 'reload schema';
