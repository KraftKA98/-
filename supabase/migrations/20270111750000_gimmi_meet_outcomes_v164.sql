-- ГИММИ 164.3.81 (аудит, п. 286): «Как прошла встреча?», счётчик у организатора и право создавать встречи.
-- После встречи каждый, кто занял место, один раз получает вопрос и отвечает: состоялась или организатор не пришёл (14 дней).
-- «Не пришёл» считается, только если так ответили не меньше двух человек и их больше, чем тех, у кого встреча состоялась:
-- один ответ — это спор двух людей, для него есть «Пожаловаться». Кто как ответил, организатор не видит.
create table if not exists gimi_meet_private.outcomes (
  meet_id uuid not null references gimi_meet_private.meets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  notice_id uuid,
  asked_at timestamptz not null default now(),
  happened boolean,
  answered_at timestamptz,
  primary key (meet_id, user_id)
);
create index if not exists outcomes_user on gimi_meet_private.outcomes (user_id);
create index if not exists proposals_proposer_accepted on gimi_meet_private.proposals (proposer_id) where status = 'accepted';
alter table gimi_meet_private.outcomes enable row level security;
revoke all on gimi_meet_private.outcomes from public, anon, authenticated;

create or replace function gimi_meet_private.missed(p_meet uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) filter (where not o.happened) >= 2 and count(*) filter (where not o.happened) > count(*) filter (where o.happened)
    from gimi_meet_private.outcomes o where o.meet_id = p_meet
$$;
revoke all on function gimi_meet_private.missed(uuid) from public, anon, authenticated;

-- Сколько встреч человек провёл как организатор и на сколько не пришёл. Встреча без участников не считается.
create or replace function gimi_meet_private.organizer_stats(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('held', count(*) filter (where not x.missed), 'missed', count(*) filter (where x.missed))
    from (select coalesce(gimi_meet_private.missed(m.id), false) as missed
            from gimi_meet_private.proposals p join gimi_meet_private.meets m on m.chosen_proposal_id = p.id
           where p.proposer_id = p_user and p.status = 'accepted' and m.status = 'done'
             and exists (select 1 from gimi_meet_private.confirmations c
                          where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'confirmed' and c.user_id <> p_user)) x
$$;
revoke all on function gimi_meet_private.organizer_stats(uuid) from public, anon, authenticated;

-- Вопрос участникам: одно уведомление каждому, кроме организатора.
create or replace function gimi_meet_private.ask_outcome(p_meet uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_notice uuid;
begin
  for r in
    select c.user_id, m.title from gimi_meet_private.meets m
      join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
      join gimi_meet_private.confirmations c on c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'confirmed' and c.user_id <> p.proposer_id
     where m.id = p_meet and m.status = 'done' and p.starts_at > now() - interval '14 days'
       and not exists (select 1 from gimi_meet_private.outcomes o where o.meet_id = m.id and o.user_id = c.user_id)
  loop
    insert into public.notifications (recipient_id, title, body)
    values (r.user_id, 'Как прошла встреча?', left('«' || r.title || '»: ответь одним нажатием — встреча состоялась или организатор не пришёл. Это поможет другим участникам.', 500))
    returning id into v_notice;
    insert into gimi_meet_private.outcomes (meet_id, user_id, notice_id) values (p_meet, r.user_id, v_notice);
  end loop;
end $$;
revoke all on function gimi_meet_private.ask_outcome(uuid) from public, anon, authenticated;

create or replace function public.gimmi_meet_outcome(p_id uuid, p_happened boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); m gimi_meet_private.meets; v_organizer uuid; v_before boolean;
begin
  if v_uid is null then raise exception 'Войди, чтобы продолжить' using errcode = '42501'; end if;
  if not coalesce(public.hochu_account_active_v10(), false) then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  if p_id is null or p_happened is null then raise exception 'Выбери ответ' using errcode = '22023'; end if;
  select * into m from gimi_meet_private.meets where id = p_id for update;
  if not found then raise exception 'Встреча не найдена' using errcode = 'P0002'; end if;
  if not exists (select 1 from gimi_meet_private.outcomes o where o.meet_id = m.id and o.user_id = v_uid) then
    raise exception 'Ответить может только участник встречи' using errcode = '42501';
  end if;
  v_before := coalesce(gimi_meet_private.missed(m.id), false);
  update gimi_meet_private.outcomes set happened = p_happened, answered_at = now()
   where meet_id = m.id and user_id = v_uid and asked_at > now() - interval '14 days';
  if not found then raise exception 'Ответить можно в течение 14 дней после встречи' using errcode = '55000'; end if;
  update public.notifications n set read_at = now() from gimi_meet_private.outcomes o
   where o.meet_id = m.id and o.user_id = v_uid and n.id = o.notice_id and n.read_at is null;
  if gimi_meet_private.missed(m.id) and not v_before then
    select proposer_id into v_organizer from gimi_meet_private.proposals where id = m.chosen_proposal_id;
    perform gimi_meet_private.say(v_organizer, 'Участники отметили, что встреча не состоялась',
      '«' || m.title || '»: несколько человек ответили, что организатор не пришёл. Это видно в твоих встречах. Если это ошибка — напиши в поддержку.');
  end if;
  return gimi_meet_private.card(m.id, v_uid, true);
end $$;
revoke all on function public.gimmi_meet_outcome(uuid, boolean) from public, anon;
grant execute on function public.gimmi_meet_outcome(uuid, boolean) to authenticated;

-- Подтверждённая жалоба на встречу: полгода нельзя создавать встречи и предлагать условия. Участвовать можно.
create or replace function gimi_meet_private.organizer_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (to_jsonb(new)->>tg_argv[0])::uuid; v_until timestamptz;
begin
  if auth.uid() is null then return new; end if;
  select max(coalesce(h.reviewed_at, h.created_at)) + interval '180 days' into v_until from public.hochu_reports h
   where h.target_type = 'meet' and h.status = 'resolved' and h.reported_user_id = v_user;
  if v_until > now() then
    raise exception 'Организовывать встречи можно будет после %: по твоей встрече подтверждена жалоба. Если это ошибка — напиши в поддержку',
      to_char(v_until at time zone 'Europe/Moscow', 'DD.MM.YYYY') using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function gimi_meet_private.organizer_guard() from public, anon, authenticated;
drop trigger if exists ab_organizer_guard_v164 on gimi_meet_private.meets;
create trigger ab_organizer_guard_v164 before insert on gimi_meet_private.meets for each row execute function gimi_meet_private.organizer_guard('author_id');
drop trigger if exists ab_organizer_guard_v164 on gimi_meet_private.proposals;
create trigger ab_organizer_guard_v164 before insert on gimi_meet_private.proposals for each row execute function gimi_meet_private.organizer_guard('proposer_id');

-- Раньше встречи закрывались, только когда кто-то открывал раздел. Теперь — раз в час, иначе вопрос пришёл бы слишком поздно.
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-meet-close', 'gimi_meet_private.close_due()', interval '1 hour', 80, true, '2026-01-01 00:23:00+00',
        'exists (select 1 from gimi_meet_private.meets where status in (''gathering'', ''terms_set'', ''group_ready'', ''booked''))',
        'п. 286: закрыть прошедшие встречи и спросить участников, как прошло')
on conflict (name) do nothing;

-- Точечные правки действующих функций: ожидаемый фрагмент должен найтись ровно один раз.
do $do$
declare def text;
  procedure_ text;
  edits text[][] := array[
    array['gimi_meet_private.card(uuid,uuid,boolean)',
      $s$  if not p_full then return result; end if;
  result := result || jsonb_build_object($s$,
      $s$  if not p_full then return result; end if;
  -- 164.3.81: сколько встреч провёл организатор, ответы участников и мой ответ
  if t.id is not null then result := jsonb_set(result, '{terms,organizer}', gimi_meet_private.organizer_stats(t.proposer_id)); end if;
  if m.status = 'done' then
    result := result || jsonb_build_object('missed', coalesce(gimi_meet_private.missed(m.id), false), 'outcome',
      (select jsonb_build_object('answer', o.happened, 'open', o.asked_at > now() - interval '14 days')
         from gimi_meet_private.outcomes o where o.meet_id = m.id and o.user_id = p_viewer));
  end if;
  result := result || jsonb_build_object($s$],
    array['gimi_meet_private.close_due()',
      $s$  update gimi_meet_private.meets m set status = 'done', updated_at = now()
  from gimi_meet_private.proposals p
  where p.id = m.chosen_proposal_id and m.status in ('group_ready', 'booked') and p.starts_at < now() - interval '6 hours';$s$,
      $s$  for r in
    update gimi_meet_private.meets m set status = 'done', updated_at = now()
    from gimi_meet_private.proposals p
    where p.id = m.chosen_proposal_id and m.status in ('group_ready', 'booked') and p.starts_at < now() - interval '6 hours'
    returning m.id
  loop
    perform gimi_meet_private.ask_outcome(r.id);
  end loop;$s$],
    array['public.gimi_meet_v101(text,jsonb)',
      $s$    update gimi_meet_private.meets set status = 'done', updated_at = now() where id = m.id;$s$,
      $s$    update gimi_meet_private.meets set status = 'done', updated_at = now() where id = m.id;
    perform gimi_meet_private.ask_outcome(m.id);$s$],
    array['public.gimi_meet_next_v107(text,uuid)',
      $s$    return jsonb_build_object('meet_id', v_meet);$s$,
      $s$    if v_meet is null then select o.meet_id into v_meet from gimi_meet_private.outcomes o where o.notice_id = p_id and o.user_id = v_uid; end if;
    return jsonb_build_object('meet_id', v_meet);$s$]];
  i integer;
begin
  for i in 1 .. array_length(edits, 1) loop
    procedure_ := edits[i][1];
    select pg_get_functiondef(procedure_::regprocedure) into def;
    if position(edits[i][3] in def) > 0 then continue; end if;
    if (length(def) - length(replace(def, edits[i][2], ''))) <> length(edits[i][2]) then raise exception '%: ожидаемый фрагмент не найден', procedure_; end if;
    execute replace(def, edits[i][2], edits[i][3]);
  end loop;
end $do$;
