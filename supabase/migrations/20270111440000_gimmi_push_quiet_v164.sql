-- Аудит, п. 265: «тихие часы» и не чаще одного уведомления о подходящих желаниях в час.
-- С 22:00 до 08:00 по времени пользователя уведомления на устройство откладываются до утра
-- (кроме сообщений по активной сделке) и приходят одним сообщением.

create schema if not exists gimmi_push;
revoke all on schema gimmi_push from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_push', 'notify', 'cascade', 'Тихие часы и отложенные уведомления на устройство')
on conflict (schema_name) do nothing;

create table if not exists gimmi_push.prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tz text not null default 'Europe/Moscow',
  quiet boolean not null default true,
  match_sent_at timestamptz,
  updated_at timestamptz not null default now()
);
create table if not exists gimmi_push.held (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  tag text,
  why text not null check (why in ('quiet', 'hour')),
  created_at timestamptz not null default now()
);
create index if not exists held_user on gimmi_push.held (user_id, id);
alter table gimmi_push.prefs enable row level security;
alter table gimmi_push.held enable row level security;
revoke all on gimmi_push.prefs, gimmi_push.held from public, anon, authenticated;

-- Сейчас у пользователя тихие часы? Без своей настройки — по московскому времени.
create or replace function gimmi_push.quiet_now(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select coalesce(
    (select p.quiet and (extract(hour from now() at time zone p.tz) >= 22 or extract(hour from now() at time zone p.tz) < 8)
       from gimmi_push.prefs p where p.user_id = p_user),
    extract(hour from now() at time zone 'Europe/Moscow') >= 22 or extract(hour from now() at time zone 'Europe/Moscow') < 8);
$fn$;

-- Решение по одному уведомлению: отправить сразу или отложить.
create or replace function gimmi_push.route(p_user uuid, p_title text, p_body text, p_tag text, p_urgent boolean, p_match boolean)
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  if not exists (select 1 from gimi_private.push_subscriptions_v67 s where s.user_id = p_user) then return; end if;
  if not coalesce(p_urgent, false) and gimmi_push.quiet_now(p_user) then
    insert into gimmi_push.held (user_id, title, body, tag, why) values (p_user, left(coalesce(p_title, 'ГИММИ'), 120), left(coalesce(p_body, ''), 300), p_tag, 'quiet');
    return;
  end if;
  if coalesce(p_match, false) then
    if exists (select 1 from gimmi_push.prefs p where p.user_id = p_user and p.match_sent_at > now() - interval '1 hour') then
      insert into gimmi_push.held (user_id, title, body, tag, why) values (p_user, left(coalesce(p_title, 'ГИММИ'), 120), left(coalesce(p_body, ''), 300), p_tag, 'hour');
      return;
    end if;
    insert into gimmi_push.prefs (user_id, match_sent_at) values (p_user, now())
    on conflict (user_id) do update set match_sent_at = excluded.match_sent_at;
  end if;
  perform gimi_private.push_dispatch_v67(p_user, p_title, p_body, p_tag);
end $fn$;

-- Отправка отложенного: одно уведомление — как есть, несколько — одним сообщением.
create or replace function gimmi_push.flush()
returns integer language plpgsql security definer set search_path = '' as $fn$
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
        perform gimi_private.push_dispatch_v67(u.user_id, u.title, u.body, coalesce(u.tag, 'held-' || u.first_id));
      else
        perform gimi_private.push_dispatch_v67(u.user_id, 'ГИММИ: новых уведомлений — ' || u.n, left(u.titles, 300), 'digest-' || u.last_id);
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
end $fn$;

revoke all on function gimmi_push.quiet_now(uuid), gimmi_push.route(uuid, text, text, text, boolean, boolean), gimmi_push.flush() from public, anon, authenticated;

-- Настройка пользователя: часовой пояс устройства и переключатель тихих часов.
create or replace function public.gimmi_push_prefs(p_tz text default null, p_quiet boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet) values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet), updated_at = now()
  returning * into r;
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet);
end $fn$;
revoke all on function public.gimmi_push_prefs(text, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean) to authenticated;

-- Уведомление из таблицы идёт через новое правило (в самой функции меняется одна строка).
do $do$
declare def text;
  old_line constant text := $s$perform gimi_private.push_dispatch_v67(new.recipient_id, v_title, v_body, new.id::text);$s$;
  new_line constant text := $s$perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title = 'Подходящая заявка');$s$;
begin
  select pg_get_functiondef('gimi_private.push_on_notification_v67'::regproc) into def;
  if position(old_line in def) = 0 then raise exception 'v164 п. 265: строка отправки не найдена'; end if;
  execute replace(def, old_line, new_line);
end $do$;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, description)
values ('push_flush_v164', 'gimmi_push.flush()', interval '10 minutes', 60, 'Отложенные уведомления на устройство: после тихих часов и не чаще раза в час о подходящих желаниях')
on conflict (name) do nothing;
