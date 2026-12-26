-- ГИММИ 164 (новый аудит, пп. 479, 480): встреча ждёт ответа — это дело в «Нужно сделать».
--   • moved — бесплатную встречу перенесли: «Ты идёшь?» (info.from — прежнее время, at — новое);
--   • seat — место из резерва ждёт до info.until.
-- Строки добавляются к делам сделок в hochu_outcomes_v33 (действие actions). Уже выложенный сайт строки незнакомого вида
-- пропускает. Правка — замена одного места в теле с актуального стенда: соседние правки функции не затираются.
create or replace function gimi_meet_private.waiting(p_user uuid)
returns table (id uuid, title text, kind text, at timestamptz, info jsonb)
language sql stable security definer set search_path = '' as $function$
  select m.id, m.title, case when c.state = 'confirmed' then 'moved' else 'seat' end,
         case when c.state = 'confirmed' then p.starts_at else c.offered_until end,
         case when c.state = 'confirmed' then jsonb_build_object('from', c.asked_from) else jsonb_build_object('until', c.offered_until) end
    from gimi_meet_private.confirmations c
    join gimi_meet_private.meets m on m.id = c.meet_id and m.terms_version = c.terms_version and m.status in ('terms_set', 'group_ready', 'booked')
    join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id and p.starts_at > now()
   where c.user_id = p_user
     and ((c.state = 'confirmed' and c.asked_from is not null) or (c.state = 'reserve' and c.offered_until > now() and p.confirm_deadline > now()))
$function$;
revoke all on function gimi_meet_private.waiting(uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_guidance_private.outcomes_v33(text,jsonb)',
  E' and w.step is not null),\n',
  E' and w.step is not null\n  -- пп. 479, 480: встреча перенесена — «Ты идёшь?»; место из резерва ждёт до срока.\n  union all select w.id,null::uuid,null::uuid,w.title,null::text,null::text,w.kind,0,w.at,w.info from gimi_meet_private.waiting(a) w),\n')
where not exists (select 1 from pg_proc where oid = 'hochu_guidance_private.outcomes_v33(text,jsonb)'::regprocedure and prosrc like '%gimi_meet_private.waiting(a)%');
