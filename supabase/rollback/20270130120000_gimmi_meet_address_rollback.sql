-- Откат 20270130120000_gimmi_meet_address.sql. Строки «Район или площадка» пропадают вместе со столбцом; адреса и примечания не тронуты.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) > 0 then execute replace(v_def, p_from, p_to); end if;
end $function$;
select pg_temp.back('public.gimi_meet_v101(text,jsonb)', E'          || ''. Время прежнее, занятые места сохраняются — отвечать не нужно.'', ''quiet'');\n        if v_address <> pr.address then perform gimi_meet_private.gimmi_tell_address(m.id, v_uid, ''«'' || m.title || ''»: теперь адрес — '' || left(v_address, 200) || ''. Время прежнее, занятые места сохраняются — отвечать не нужно.''); end if;\n',
  E'          || ''. Время прежнее, занятые места сохраняются — отвечать не нужно.'', ''quiet'');\n');
select pg_temp.back('public.gimi_meet_v101(text,jsonb)', '''новый адрес — на странице встречи, его видят те, у кого есть место'' else ''цена с человека — ''',
  '''теперь адрес — '' || left(v_address, 200) else ''цена с человека — ''');
select pg_temp.back('public.gimi_meet_v101(text,jsonb)', 'note = v_note, area = gimi_meet_private.gimmi_area(p_data, pr.area), updated_at = now() where id = pr.id;',
  'note = v_note, updated_at = now() where id = pr.id;');
select pg_temp.back('public.gimi_meet_v101(text,jsonb)', 'insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note, area)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note, gimi_meet_private.gimmi_area(p_data, '''')) returning * into pr;',
  'insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note) returning * into pr;');
select pg_temp.back('gimi_meet_private.next_notify()', 'and format = new.format and user_id <> new.author_id and not hochu_workspace_private.blocked(user_id, new.author_id)',
  'and format = new.format and user_id <> new.author_id');
select pg_temp.back('public.gimi_meet_next_v107(text,uuid)', E'  if p_action = ''on'' then\n    if not gimi_meet_private.gimmi_meet_open(m.id, v_uid) then raise exception ''Встреча недоступна'' using errcode = ''42501''; end if;  -- п. 836\n',
  E'  if p_action = ''on'' then\n');
select pg_temp.back('public.gimi_meet_get_v101(uuid)', E'  if not gimi_meet_private.gimmi_meet_open(p_id, auth.uid()) then raise exception ''Встреча недоступна'' using errcode = ''42501''; end if;  -- п. 836\n  return result;\n',
  E'  return result;\n');
select pg_temp.back('public.gimi_meet_feed_v101(text,text,text,integer)', 'else m.status in (''gathering'', ''terms_set'', ''group_ready'', ''booked'') end
      and gimi_meet_private.gimmi_meet_open(m.id, v_uid)  -- п. 836',
  'else m.status in (''gathering'', ''terms_set'', ''group_ready'', ''booked'') end');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', 'from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in (''offered'', ''accepted'') and (is_author or p.proposer_id = p_viewer)), ''[]''::jsonb),
    ''offers'', (select count(*) from gimi_meet_private.proposals p where p.meet_id = m.id and p.status = ''offered''));',
  'from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in (''offered'', ''accepted'')), ''[]''::jsonb));');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', '''confirm_deadline'', p.confirm_deadline, ''note'', p.note, ''area'', nullif(p.area, ''''), ''status'', p.status,',
  '''confirm_deadline'', p.confirm_deadline, ''note'', p.note, ''status'', p.status,');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', '''organizer_name'', case when v_names then gimi_meet_private.person(t.proposer_id) when v_live then ''имя откроется, когда займёшь место'' else ''Участник'' end,',
  '''organizer_name'', gimi_meet_private.person(t.proposer_id),');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', '''note'', case when v_open then t.note else coalesce(substring(t.note from ''[Сс]кидываемся по [0-9][0-9\s\u00a0\u202f]{0,9}₽''), '''') end, ''version'', m.terms_version,',
  '''note'', t.note, ''version'', m.terms_version,');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', '''address'', case when v_open then t.address else case when t.area <> '''' then t.area || ''. '' else '''' end || case when v_live then ''Точный адрес откроется, когда займёшь место'' else ''Точный адрес видят только участники'' end end, ''area'', t.area, ''place_open'', v_open, ''price'', t.price_per_person,',
  '''address'', t.address, ''price'', t.price_per_person,');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', '''author_name'', case when v_names then gimi_meet_private.person(m.author_id) when v_live then ''имя откроется, когда займёшь место'' else ''Участник'' end, ''names_open'', v_names,',
  '''author_name'', gimi_meet_private.person(m.author_id),');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', E'  free := greatest(m.needed - gimi_meet_private.taken(m.id, p_viewer), 0);\n  -- п. 836: адрес и примечание — у кого есть место; имена — им и тому, кто предложил условия\n  v_live := m.status not in (''done'', ''cancelled'', ''expired'');\n  v_open := gimi_meet_private.gimmi_place_open(m.id, p_viewer);\n  v_names := v_open or (p_viewer is not null and exists (select 1 from gimi_meet_private.proposals p where p.meet_id = m.id and p.proposer_id = p_viewer and p.status in (''offered'', ''accepted'')) and not hochu_workspace_private.blocked(p_viewer, m.author_id));\n',
  E'  free := greatest(m.needed - gimi_meet_private.taken(m.id, p_viewer), 0);\n');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', 'result jsonb; is_author boolean; is_organizer boolean; v_open boolean; v_names boolean; v_live boolean;',
  'result jsonb; is_author boolean; is_organizer boolean;');
create or replace function gimi_meet_private.tell_moved(p_meet uuid, p_except uuid, p_words text, p_merge text)
returns void language plpgsql security definer set search_path = '' as $function$
declare r record;
begin
  for r in
    select u.user_id, bool_or(u.asked) as asked from (
      select m.author_id as user_id, false as asked from gimi_meet_private.meets m where m.id = p_meet
      union all select i.user_id, false from gimi_meet_private.interests i where i.meet_id = p_meet
      union all select c.user_id, c.asked_from is not null and c.state = 'confirmed' and c.terms_version = m.terms_version
        from gimi_meet_private.confirmations c join gimi_meet_private.meets m on m.id = c.meet_id where c.meet_id = p_meet
    ) u where u.user_id is distinct from p_except group by u.user_id
  loop
    if r.asked then
      perform gimi_meet_private.say(r.user_id, 'Встречу перенесли — ты идёшь?', p_words || ' Место пока за тобой.', p_meet, p_merge, 'moved');
    else
      update public.notifications n set read_at = now() where n.recipient_id = r.user_id and n.read_at is null and n.kind = 'moved' and n.ref = p_meet; -- время вернули прежнее: вопроса больше нет
      perform gimi_meet_private.say(r.user_id, 'Встречу перенесли', p_words, p_meet, p_merge);
    end if;
  end loop;
end $function$

;
drop function gimi_meet_private.gimmi_tell_address(uuid, uuid, text);
drop function gimi_meet_private.gimmi_area(jsonb, text);
drop function gimi_meet_private.gimmi_meet_open(uuid, uuid);
drop function gimi_meet_private.gimmi_place_open(uuid, uuid);
drop trigger a0_gimmi_text_v158 on gimi_meet_private.proposals;
create trigger a0_gimmi_text_v158 before insert or update of address, note on gimi_meet_private.proposals
  for each row execute function gimmi_v151_safety.text_guard('address', 'note');
alter table gimi_meet_private.proposals drop column area;
