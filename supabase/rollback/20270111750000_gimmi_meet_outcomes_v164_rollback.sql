-- Откат 164.3.81 (п. 286): вопрос после встречи, счётчик организатора и запрет после подтверждённой жалобы. Ответы участников удаляются.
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
    if position(edits[i][3] in def) = 0 then continue; end if;
    execute replace(def, edits[i][3], edits[i][2]);
  end loop;
end $do$;

delete from gimmi_ops_v151.tasks where name = 'gimmi-meet-close';
drop trigger if exists ab_organizer_guard_v164 on gimi_meet_private.meets;
drop trigger if exists ab_organizer_guard_v164 on gimi_meet_private.proposals;
drop function if exists gimi_meet_private.organizer_guard();
drop function if exists public.gimmi_meet_outcome(uuid, boolean);
drop function if exists gimi_meet_private.ask_outcome(uuid);
drop function if exists gimi_meet_private.organizer_stats(uuid);
drop function if exists gimi_meet_private.missed(uuid);
drop table if exists gimi_meet_private.outcomes;
drop index if exists gimi_meet_private.proposals_proposer_accepted;
