-- Аудит 164.3.118, п. 836: точный адрес встречи видят организатор и те, у кого есть место.
-- Раньше адрес, примечание («домофон 5») и имя организатора сервер отдавал любому посетителю — и гостю, и тому, кого
-- организатор внёс в чёрный список, и по ещё не выбранным предложениям. Теперь:
--   • гость и тот, у кого места нет (отметка «интересно», резерв), видят город, «район или площадку» (необязательная строка,
--     её организатор пишет для всех), день, время, цену и «Точный адрес откроется, когда займёшь место»;
--   • из примечания им отдаётся только сумма «Скидываемся по 400 ₽»: на встречу за деньги не записывают молча;
--   • не выбранные предложения с адресами видят автор встречи и тот, кто предложил;
--   • взаимная блокировка с автором или организатором: встречи нет в ленте, по ссылке — «Встреча недоступна». У кого место уже
--     есть, тот открывает встречу и может отказаться, но адреса не видит.
-- Уже выложенный сайт показывает эти же строки вместо адреса и имени: отдельной поддержки на нём не нужно.
set local lock_timeout = '2s';

alter table gimi_meet_private.proposals add column area text not null default '' constraint proposals_area_check check (char_length(area) <= 120);
comment on column gimi_meet_private.proposals.area is 'П. 836: район или площадка — видно всем; точный адрес (address) — только тем, у кого есть место';
drop trigger a0_gimmi_text_v158 on gimi_meet_private.proposals;
create trigger a0_gimmi_text_v158 before insert or update of address, note, area on gimi_meet_private.proposals
  for each row execute function gimmi_v151_safety.text_guard('address', 'note', 'area');

-- Кому открыты точный адрес, примечание и имя организатора.
create function gimi_meet_private.gimmi_place_open(p_meet uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select coalesce((select m.author_id = p_user or p.proposer_id = p_user or (
        (exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.user_id = p_user and c.state = 'confirmed' and c.terms_version = m.terms_version)
          or exists (select 1 from gimi_meet_private.payments y where y.meet_id = m.id and y.user_id = p_user and y.status = 'paid'))
        and not hochu_workspace_private.blocked(p_user, m.author_id)
        and not (p.id is not null and hochu_workspace_private.blocked(p_user, p.proposer_id)))
    from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = p_meet), false)
$function$;
revoke all on function gimi_meet_private.gimmi_place_open(uuid, uuid) from public, anon, authenticated;

-- Можно ли человеку вообще открыть встречу: чёрный список закрывает её всем, кроме автора, организатора и записавшихся.
create function gimi_meet_private.gimmi_meet_open(p_meet uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select case when p_user is null then true else coalesce((select
         p_user in (m.author_id, p.proposer_id)
      or exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.user_id = p_user)
      or exists (select 1 from gimi_meet_private.payments y where y.meet_id = m.id and y.user_id = p_user)
      or not (hochu_workspace_private.blocked(p_user, m.author_id) or (p.id is not null and hochu_workspace_private.blocked(p_user, p.proposer_id)))
    from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = p_meet), false) end
$function$;
revoke all on function gimi_meet_private.gimmi_meet_open(uuid, uuid) from public, anon, authenticated;

-- «Район или площадка — видно всем»: без контактов и примет квартиры (как у общей точки совместной покупки). Ключа нет — прежнее.
create function gimi_meet_private.gimmi_area(p_data jsonb, p_old text)
returns text language plpgsql stable security definer set search_path = '' as $function$
declare v text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_data->>'area', ''), '\s+', ' ', 'g'));
begin
  if not p_data ? 'area' then return coalesce(p_old, ''); end if;
  if pg_catalog.char_length(v) > 120 then raise exception 'Район или площадка — не длиннее 120 символов' using errcode = '22023'; end if;
  if gimi_v117_private.has_contact(v) then raise exception 'В строке «Район или площадка» не нужны телефоны и ссылки: её видят все' using errcode = '22023'; end if;
  if v ~* '(\mкв\.|квартир|подъезд|домофон|этаж)' then
    raise exception 'В строке «Район или площадка» — только район или название места: её видят все' using errcode = '22023';
  end if;
  return v;
end $function$;
revoke all on function gimi_meet_private.gimmi_area(jsonb, text) from public, anon, authenticated;

-- Новый адрес — только тем, кому он открыт: дописываем его в то же, ещё не прочитанное уведомление.
create function gimi_meet_private.gimmi_tell_address(p_meet uuid, p_except uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user uuid;
begin
  for v_user in select c.user_id from gimi_meet_private.confirmations c where c.meet_id = p_meet
                union select m.author_id from gimi_meet_private.meets m where m.id = p_meet loop
    if v_user is distinct from p_except and gimi_meet_private.gimmi_place_open(p_meet, v_user) then
      perform gimi_meet_private.say(v_user, 'Уточнили адрес встречи', p_body, p_meet, 'quiet');
    end if;
  end loop;
end $function$;
revoke all on function gimi_meet_private.gimmi_tell_address(uuid, uuid, text) from public, anon, authenticated;

create or replace function gimi_meet_private.tell_moved(p_meet uuid, p_except uuid, p_words text, p_merge text)
returns void language plpgsql security definer set search_path = '' as $function$
declare r record; v_words text;
begin
  for r in
    select u.user_id, bool_or(u.asked) as asked from (
      select m.author_id as user_id, false as asked from gimi_meet_private.meets m where m.id = p_meet
      union all select i.user_id, false from gimi_meet_private.interests i where i.meet_id = p_meet
      union all select c.user_id, c.asked_from is not null and c.state = 'confirmed' and c.terms_version = m.terms_version
        from gimi_meet_private.confirmations c join gimi_meet_private.meets m on m.id = c.meet_id where c.meet_id = p_meet
    ) u where u.user_id is distinct from p_except group by u.user_id
  loop
    -- п. 836: новый адрес — только тем, у кого есть место
    v_words := case when gimi_meet_private.gimmi_place_open(p_meet, r.user_id) then p_words else regexp_replace(p_words, ' Адрес: .*$', '') end;
    if r.asked then
      perform gimi_meet_private.say(r.user_id, 'Встречу перенесли — ты идёшь?', v_words || ' Место пока за тобой.', p_meet, p_merge, 'moved');
    else
      update public.notifications n set read_at = now() where n.recipient_id = r.user_id and n.read_at is null and n.kind = 'moved' and n.ref = p_meet; -- время вернули прежнее: вопроса больше нет
      perform gimi_meet_private.say(r.user_id, 'Встречу перенесли', v_words, p_meet, p_merge);
    end if;
  end loop;
end $function$;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Карточка встречи.
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  'result jsonb; is_author boolean; is_organizer boolean;', 'result jsonb; is_author boolean; is_organizer boolean; v_open boolean; v_names boolean; v_live boolean;');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  E'  free := greatest(m.needed - gimi_meet_private.taken(m.id, p_viewer), 0);\n',
  E'  free := greatest(m.needed - gimi_meet_private.taken(m.id, p_viewer), 0);\n  -- п. 836: адрес и примечание — у кого есть место; имена — им и тому, кто предложил условия\n  v_live := m.status not in (''done'', ''cancelled'', ''expired'');\n  v_open := gimi_meet_private.gimmi_place_open(m.id, p_viewer);\n  v_names := v_open or (p_viewer is not null and exists (select 1 from gimi_meet_private.proposals p where p.meet_id = m.id and p.proposer_id = p_viewer and p.status in (''offered'', ''accepted'')) and not hochu_workspace_private.blocked(p_viewer, m.author_id));\n');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''author_name'', gimi_meet_private.person(m.author_id),',
  '''author_name'', case when v_names then gimi_meet_private.person(m.author_id) when v_live then ''имя откроется, когда займёшь место'' else ''Участник'' end, ''names_open'', v_names,');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''address'', t.address, ''price'', t.price_per_person,',
  '''address'', case when v_open then t.address else case when t.area <> '''' then t.area || ''. '' else '''' end || case when v_live then ''Точный адрес откроется, когда займёшь место'' else ''Точный адрес видят только участники'' end end, ''area'', t.area, ''place_open'', v_open, ''price'', t.price_per_person,');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''note'', t.note, ''version'', m.terms_version,',
  '''note'', case when v_open then t.note else coalesce(substring(t.note from ''[Сс]кидываемся по [0-9][0-9\s\u00a0\u202f]{0,9}₽''), '''') end, ''version'', m.terms_version,');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''organizer_name'', gimi_meet_private.person(t.proposer_id),',
  '''organizer_name'', case when v_names then gimi_meet_private.person(t.proposer_id) when v_live then ''имя откроется, когда займёшь место'' else ''Участник'' end,');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''confirm_deadline'', p.confirm_deadline, ''note'', p.note, ''status'', p.status,',
  '''confirm_deadline'', p.confirm_deadline, ''note'', p.note, ''area'', nullif(p.area, ''''), ''status'', p.status,');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  'from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in (''offered'', ''accepted'')), ''[]''::jsonb));',
  'from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in (''offered'', ''accepted'') and (is_author or p.proposer_id = p_viewer)), ''[]''::jsonb),
    ''offers'', (select count(*) from gimi_meet_private.proposals p where p.meet_id = m.id and p.status = ''offered''));');

-- Чтение: лента, карточка по ссылке, «Позови на следующую».
select pg_temp.patch('public.gimi_meet_feed_v101(text,text,text,integer)',
  'else m.status in (''gathering'', ''terms_set'', ''group_ready'', ''booked'') end',
  'else m.status in (''gathering'', ''terms_set'', ''group_ready'', ''booked'') end
      and gimi_meet_private.gimmi_meet_open(m.id, v_uid)  -- п. 836');
select pg_temp.patch('public.gimi_meet_get_v101(uuid)',
  E'  return result;\n',
  E'  if not gimi_meet_private.gimmi_meet_open(p_id, auth.uid()) then raise exception ''Встреча недоступна'' using errcode = ''42501''; end if;  -- п. 836\n  return result;\n');
select pg_temp.patch('public.gimi_meet_next_v107(text,uuid)',
  E'  if p_action = ''on'' then\n',
  E'  if p_action = ''on'' then\n    if not gimi_meet_private.gimmi_meet_open(m.id, v_uid) then raise exception ''Встреча недоступна'' using errcode = ''42501''; end if;  -- п. 836\n');
select pg_temp.patch('gimi_meet_private.next_notify()',
  'and format = new.format and user_id <> new.author_id', 'and format = new.format and user_id <> new.author_id and not hochu_workspace_private.blocked(user_id, new.author_id)');

-- Действия: открытая строка сохраняется вместе с условиями; новый адрес не уходит тем, у кого нет места.
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  'insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note) returning * into pr;',
  'insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note, area)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note, gimi_meet_private.gimmi_area(p_data, '''')) returning * into pr;');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  'note = v_note, updated_at = now() where id = pr.id;', 'note = v_note, area = gimi_meet_private.gimmi_area(p_data, pr.area), updated_at = now() where id = pr.id;');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  '''теперь адрес — '' || left(v_address, 200) else ''цена с человека — ''', '''новый адрес — на странице встречи, его видят те, у кого есть место'' else ''цена с человека — ''');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'          || ''. Время прежнее, занятые места сохраняются — отвечать не нужно.'', ''quiet'');\n',
  E'          || ''. Время прежнее, занятые места сохраняются — отвечать не нужно.'', ''quiet'');\n        if v_address <> pr.address then perform gimi_meet_private.gimmi_tell_address(m.id, v_uid, ''«'' || m.title || ''»: теперь адрес — '' || left(v_address, 200) || ''. Время прежнее, занятые места сохраняются — отвечать не нужно.''); end if;\n');
