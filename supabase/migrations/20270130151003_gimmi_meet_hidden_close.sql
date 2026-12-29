-- 879: скрытая встреча закрывается без результата и приглашений.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)', $old$  -- п. 837: в приостановленную встречу$old$, $new$  -- П. 879: запрет управления скрытой встречей; отмена и переименование сохраняются.
  if m.hidden_at is not null and p_action in ('change_terms', 'mark_booked', 'mark_done', 'mark_missed', 'withdraw', 'no_booking', 'accept', 'propose', 'missed') then
    raise exception 'Модератор скрыл встречу. Дождись решения или отмени её' using errcode = '55000';
  end if;
  -- п. 837: в приостановленную встречу$new$);
select pg_temp.patch('gimi_meet_private.close_due()', $old$  -- Истёкшие удержания освобождают место.$old$, $new$  -- П. 879: если встречу до начала не вернули, закрываем её, не начисляя организатору результат.
  for r in
    select m.id, m.title from gimi_meet_private.meets m
    left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
    where m.hidden_at is not null and m.status in ('gathering','terms_set','group_ready','booked')
       and coalesce(p.starts_at, m.expires_at) <= now()
    for update of m skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'Встреча была приостановлена модератором', updated_at = now() where id = r.id;
    perform gimi_meet_private.gimmi_tell_paused(r.id, 'Встреча закрыта', '«' || r.title || '»: встреча была приостановлена модератором и не состоится.' || gimi_meet_private.paid_words(r.id), array[]::uuid[]);
    perform gimi_meet_private.refund_all(r.id, 'Встреча была приостановлена модератором');
  end loop;
  -- Истёкшие удержания освобождают место.$new$);
select pg_temp.patch('gimi_meet_private.close_due()', $old$and p.confirm_deadline < now()
    for update of m skip locked$old$, $new$and p.confirm_deadline < now() and m.hidden_at is null
    for update of m skip locked$new$);
select pg_temp.patch('gimi_meet_private.close_due()', $old$and p.starts_at < now() - interval '6 hours'$old$, $new$and p.starts_at < now() - interval '6 hours' and m.hidden_at is null$new$);
select pg_temp.patch('gimi_meet_private.organizer_stats(uuid)', $old$and m.status = 'done'$old$, $new$and m.status = 'done' and m.hidden_at is null$new$);
select pg_temp.patch('gimi_meet_private.ask_outcome(uuid)', $old$where m.id = p_meet and m.status = 'done'$old$, $new$where m.id = p_meet and m.status = 'done' and m.hidden_at is null$new$);
