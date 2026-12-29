-- Аудит 164.3.118, п. 840: встречу, которая уже началась, нельзя отменить, перенести или отозвать.
-- Раньше «Отменить встречу» работала ещё шесть часов после начала: приехавшие получали «Встреча отменена», вопроса «Как прошла
-- встреча?» не было, и отметку «не пришёл» можно было стереть. Теперь:
--   • после начала отмена, перенос, «площадка не подтвердила», отзыв и смена выбранных условий — отказ
--     «Встреча уже началась. Отметь, как она прошла»;
--   • автор и организатор отмечают «Встреча состоялась» (mark_done) или «Не состоялась» с объяснением (mark_missed);
--     в обоих случаях участники получают обычный вопрос. Объяснение видят только участники;
--   • отмена меньше чем за два часа до начала разрешена, но на странице встречи остаётся «отменена в день встречи».
set local lock_timeout = '2s';

alter table gimi_meet_private.meets add column finish text constraint meets_finish_check check (finish in ('not_held', 'day_cancel'));
comment on column gimi_meet_private.meets.finish is 'П. 840: not_held — организатор отметил «не состоялась»; day_cancel — отменена меньше чем за два часа до начала';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'  -- п. 480: сначала раздаём свободные места резерву',
  E'  -- п. 840: после начала встречу не отменяют и не переносят — отмечают, как она прошла\n  if p_action in (''cancel'', ''change_terms'', ''no_booking'', ''withdraw'', ''accept'') and m.status in (''terms_set'', ''group_ready'', ''booked'')\n     and pr.starts_at <= now() and v_uid in (m.author_id, pr.proposer_id)\n     and (p_action <> ''withdraw'' or (p_data->>''proposal_id'')::uuid = pr.id) then\n    raise exception ''Встреча уже началась. Отметь, как она прошла'' using errcode = ''55000'';\n  end if;\n  -- п. 480: сначала раздаём свободные места резерву');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'    if m.author_id <> v_uid then raise exception ''Отметить встречу может только автор'' using errcode = ''42501''; end if;\n',
  E'    if v_uid <> m.author_id and v_uid is distinct from pr.proposer_id then raise exception ''Отметить встречу может автор или организатор'' using errcode = ''42501''; end if;\n');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'  elsif p_action = ''cancel'' then\n',
  E'  elsif p_action = ''mark_missed'' then\n    if v_uid <> m.author_id and v_uid is distinct from pr.proposer_id then raise exception ''Отметить встречу может автор или организатор'' using errcode = ''42501''; end if;\n    if m.status not in (''group_ready'', ''booked'') or pr.id is null or pr.starts_at > now() then raise exception ''Отметить можно после начала встречи'' using errcode = ''55000''; end if;\n    update gimi_meet_private.meets set status = ''done'', finish = ''not_held'', closed_reason = left(btrim(coalesce(p_data->>''reason'', '''')), 300), updated_at = now() where id = m.id;\n    perform gimi_meet_private.ask_outcome(m.id);\n    perform gimi_meet_private.refund_all(m.id, ''Встреча не состоялась.'');\n\n  elsif p_action = ''cancel'' then\n');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  'closed_reason = case when v_reason = '''' then ''Автор отменил встречу'' else v_reason end, updated_at',
  'closed_reason = case when v_reason = '''' then ''Автор отменил встречу'' else v_reason end, finish = case when pr.starts_at < now() + interval ''2 hours'' then ''day_cancel'' end, updated_at');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  'closed_reason = ''Площадка не подтвердила бронь'', updated_at',
  'closed_reason = ''Площадка не подтвердила бронь'', finish = case when pr.starts_at < now() + interval ''2 hours'' then ''day_cancel'' end, updated_at');

select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''status'', m.status, ''closed_reason'', m.closed_reason,',
  '''status'', m.status, ''closed_reason'', case when m.finish = ''not_held'' and not v_open then '''' else m.closed_reason end, ''finish'', m.finish,
    ''can_finish'', (is_author or is_organizer) and m.status in (''group_ready'', ''booked'') and coalesce(t.starts_at <= now(), false),');
-- «Не состоялась» не считается проведённой; отметка «не пришёл» по-прежнему ставится только ответами участников.
select pg_temp.patch('gimi_meet_private.organizer_stats(uuid)',
  'coalesce(gimi_meet_private.missed(m.id), false) as missed', 'coalesce(gimi_meet_private.missed(m.id), false) as missed, m.finish');
select pg_temp.patch('gimi_meet_private.organizer_stats(uuid)',
  'count(*) filter (where not x.missed)', 'count(*) filter (where not x.missed and x.finish is null)');
