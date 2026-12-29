-- Аудит 164.3.117, п. 791: отзыв согласия прячет желания сразу, а не «когда владелец заметит уведомление».
--   • «Отозвать согласие» ставит открытые желания на паузу тем же способом, что ограничение аккаунта (gimmi_market.pause_author):
--     ничего не удаляется, срок желания не идёт. Человек снова принял согласие — желания вернулись;
--   • у владельца — список «отозвали согласие» с днём, до которого нужно решить (30 дней), и напоминания: за 7 дней, за 1 день
--     и каждый день после срока, пока не отмечено «решено». Само по истечении срока ничего не удаляется.
set local lock_timeout = '2s';

create table gimmi_v157_private.revoke_cases (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revoked_at timestamptz not null default now(),
  decide_by timestamptz not null default now() + interval '30 days',
  closed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  note text check (char_length(note) <= 500),
  reminded_at timestamptz
);
alter table gimmi_v157_private.revoke_cases enable row level security;
revoke all on gimmi_v157_private.revoke_cases from public, anon, authenticated;
comment on table gimmi_v157_private.revoke_cases is 'П. 791: кто отозвал согласие и до какого дня владелец решает, что делать с данными';

-- Согласие отозвано и снова не принято. Старые аккаунты без записи согласия сюда не попадают.
create function gimmi_v157_private.gimmi_consent_off(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select exists (select 1 from gimmi_v157_private.consents c where c.user_id = p_user and c.doc = 'consent' and c.kind = 'accepted' and c.revoked_at is not null)
     and not exists (select 1 from gimmi_v157_private.consents c where c.user_id = p_user and c.doc = 'consent' and c.kind = 'accepted' and c.revoked_at is null)
$function$;
revoke all on function gimmi_v157_private.gimmi_consent_off(uuid) from public, anon, authenticated;

create function gimmi_v157_private.gimmi_consent_stop(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  if not gimmi_v157_private.gimmi_consent_off(p_user) then return; end if;
  insert into gimmi_v157_private.revoke_cases as c (user_id) values (p_user)
  on conflict (user_id) do update set revoked_at = now(), decide_by = now() + interval '30 days', closed_at = null, reviewed_by = null, note = null, reminded_at = null
    where c.closed_at is not null;
  perform gimmi_market.pause_author(p_user, false);
end $function$;
revoke all on function gimmi_v157_private.gimmi_consent_stop(uuid) from public, anon, authenticated;

create function gimmi_v157_private.gimmi_consent_back(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  if gimmi_v157_private.gimmi_consent_off(p_user) then return; end if;
  update gimmi_v157_private.revoke_cases set closed_at = now(), note = 'Согласие принято снова' where user_id = p_user and closed_at is null;
  -- Владелец мог уже отметить «решено» — желания всё равно возвращаются: на паузе они только из-за отзыва или ограничения.
  if exists (select 1 from gimmi_v157_private.revoke_cases where user_id = p_user)
     and not exists (select 1 from public.hochu_suspensions s where s.user_id = p_user) then
    perform gimmi_market.resume_author(p_user, false);
  end if;
end $function$;
revoke all on function gimmi_v157_private.gimmi_consent_back(uuid) from public, anon, authenticated;

-- Список владельца: кто, когда, до какого дня, сколько желаний на паузе. Решено — отметка с пояснением.
create function public.gimmi_consent_cases(p_done uuid default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.hochu_owners o where o.user_id = v_uid) then
    raise exception 'Список видит только владелец' using errcode = '42501';
  end if;
  if p_done is not null then
    if char_length(btrim(coalesce(p_note, ''))) < 4 then raise exception 'Напиши, что решено' using errcode = '22023'; end if;
    update gimmi_v157_private.revoke_cases set closed_at = now(), reviewed_by = v_uid, note = left(btrim(p_note), 500) where user_id = p_done and closed_at is null;
    if not found then raise exception 'Эта запись уже закрыта' using errcode = '55000'; end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'name', p.display_name, 'revoked_at', c.revoked_at, 'decide_by', c.decide_by,
             'days', ceil(extract(epoch from c.decide_by - now()) / 86400)::integer, 'closed_at', c.closed_at, 'note', c.note,
             'paused', (select count(*) from gimmi_market.paused_wishes w join public.requests r on r.id = w.request_id where r.buyer_id = c.user_id))
             order by c.closed_at is not null, c.decide_by)
    from (select * from gimmi_v157_private.revoke_cases order by closed_at is not null, decide_by limit 200) c
    left join public.profiles p on p.id = c.user_id), '[]'::jsonb);
end $function$;
revoke all on function public.gimmi_consent_cases(uuid, text) from public, anon;
grant execute on function public.gimmi_consent_cases(uuid, text) to authenticated;

create function gimmi_v157_private.gimmi_consent_remind()
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_n integer; v_soon integer; v_late integer; v_day timestamptz;
begin
  with due as (
    update gimmi_v157_private.revoke_cases set reminded_at = now()
     where closed_at is null
       and ((decide_by <= now() + interval '7 days' and reminded_at is null)
         or (decide_by <= now() + interval '1 day' and reminded_at < now() - interval '20 hours'))
    returning decide_by)
  select count(*), count(*) filter (where decide_by > now()), count(*) filter (where decide_by <= now()), min(decide_by) into v_n, v_soon, v_late, v_day from due;
  if v_n > 0 then
    insert into public.notifications (recipient_id, kind, title, body)
    select o.user_id, 'consent', 'Отзыв согласия: нужно решение',
           case when v_late > 0 then 'Срок вышел по записям: ' || v_late || '. ' else '' end
           || case when v_soon > 0 then 'Скоро срок по записям: ' || v_soon || ', ближайший — ' || to_char(v_day at time zone 'Europe/Moscow', 'DD.MM.YYYY') || '. ' else '' end
           || 'Открой CONTROL → «Пользователи» → «Отозвали согласие».'
      from public.hochu_owners o;
  end if;
  return v_n;
end $function$;
revoke all on function gimmi_v157_private.gimmi_consent_remind() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, description)
values ('gimmi-consent-remind', 'gimmi_v157_private.gimmi_consent_remind()', interval '1 day', 60, true, date_trunc('day', now()) + interval '6 hours 20 minutes',
        'П. 791: напомнить владельцу о дне, до которого нужно решить по отозванным согласиям')
on conflict (name) do nothing;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_consent_revoke()',
  E'  if v_n > 0 then\n    begin perform gimi_launch_private.consume(',
  E'  if v_n > 0 then\n    perform gimmi_v157_private.gimmi_consent_stop(v);  -- п. 791: открытые желания — на паузу, владельцу — срок\n    begin perform gimi_launch_private.consume(');
select pg_temp.patch('public.gimmi_consent_revoke()',
  'Проверь основания обработки в течение 30 дней.',
  'Его желания на паузе. Реши, что делать с данными, до '' || to_char((now() + interval ''30 days'') at time zone ''Europe/Moscow'', ''DD.MM.YYYY'') || ''.');
select pg_temp.patch('gimmi_v157_private.record_consents(uuid,text[],text,jsonb,text)',
  E'  get diagnostics v_n = row_count;\n  return v_n;',
  E'  get diagnostics v_n = row_count;\n  if v_n > 0 and p_kind = ''accepted'' and ''consent'' = any (coalesce(p_docs, ''{}''::text[])) then\n    perform gimmi_v157_private.gimmi_consent_back(p_user);  -- п. 791: согласие принято снова — желания возвращаются\n  end if;\n  return v_n;');
-- Модератор снял ограничение, а согласие отозвано — желания остаются на паузе.
select pg_temp.patch('gimmi_market.resume_author(uuid,boolean)',
  'declare w record; v_n integer := 0; v_wave integer;', 'declare w record; v_n integer := 0; v_wave integer; v_off boolean := gimmi_v157_private.gimmi_consent_off(p_user);');
select pg_temp.patch('gimmi_market.resume_author(uuid,boolean)',
  '            where r.buyer_id = p_user
            order by p.request_id', '            where r.buyer_id = p_user and not v_off
            order by p.request_id');
