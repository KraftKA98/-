-- Аудит 164.3.118, п. 837: опасная встреча исчезает сразу после решения модератора, участники предупреждены.
-- Раньше модератор мог только ограничить автора, а сама встреча («Переведите 2000 рублей на карту заранее») оставалась в
-- «Актуальных» и принимала новых людей. Теперь:
--   • мера «Скрыть встречу» и «Вернуть» — с пунктом правил и пояснением, как у желаний (gimmi_moderate, вид 'meet');
--   • ограничили автора или организатора — его встречи пропадают из ленты и закрыты для новых участников, сняли — вернулись.
--     Ничего не удаляется и не отменяется: признак вычисляется на ходу (gimmi_paused);
--   • кто уже записан — получает «Встреча приостановлена… Не переводи деньги», автор скрытой встречи — причину и пункт правил.
set local lock_timeout = '2s';

alter table gimi_meet_private.meets
  add column hidden_at timestamptz,
  add column hidden_rule text constraint meets_hidden_rule_check check (char_length(hidden_rule) <= 40),
  add column hidden_reason text constraint meets_hidden_reason_check check (char_length(hidden_reason) <= 500);
comment on column gimi_meet_private.meets.hidden_at is 'П. 837: когда модератор скрыл встречу; пусто — не скрыта';

-- Почему встреча стоит: 'hidden' — скрыл модератор, 'organizer' — автор или организатор ограничен; пусто — всё в порядке.
create function gimi_meet_private.gimmi_paused(p_meet uuid)
returns text language sql stable security definer set search_path = '' as $function$
  select case when m.hidden_at is not null then 'hidden'
              when exists (select 1 from public.hochu_suspensions s where s.user_id = m.author_id or s.user_id = p.proposer_id) then 'organizer' end
    from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = p_meet
$function$;
revoke all on function gimi_meet_private.gimmi_paused(uuid) from public, anon, authenticated;

create or replace function gimi_meet_private.gimmi_meet_open(p_meet uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select coalesce((select
         p_user in (m.author_id, p.proposer_id)
      or exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.user_id = p_user)
      or exists (select 1 from gimi_meet_private.payments y where y.meet_id = m.id and y.user_id = p_user)
      or ((p_user is null or not (hochu_workspace_private.blocked(p_user, m.author_id) or (p.id is not null and hochu_workspace_private.blocked(p_user, p.proposer_id))))
          -- п. 837: скрытую или приостановленную открывают только те, кто с ней уже связан
          and (gimi_meet_private.gimmi_paused(m.id) is null
            or exists (select 1 from gimi_meet_private.interests i where i.meet_id = m.id and i.user_id = p_user)
            or exists (select 1 from gimi_meet_private.proposals o where o.meet_id = m.id and o.proposer_id = p_user and o.status <> 'withdrawn')))
    from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = p_meet), false)
$function$;

-- Кто записан: место или резерв на действующих условиях. Одно сообщение, прежнее непрочитанное о том же заменяется.
create function gimi_meet_private.gimmi_tell_paused(p_meet uuid, p_title text, p_body text, p_except uuid[])
returns void language plpgsql security definer set search_path = '' as $function$
declare v_user uuid;
begin
  for v_user in select c.user_id from gimi_meet_private.confirmations c join gimi_meet_private.meets m on m.id = c.meet_id and m.terms_version = c.terms_version
                 where c.meet_id = p_meet and c.user_id <> all (p_except) order by c.user_id loop
    perform gimi_meet_private.say(v_user, p_title, p_body, p_meet, 'again');
  end loop;
end $function$;
revoke all on function gimi_meet_private.gimmi_tell_paused(uuid, text, text, uuid[]) from public, anon, authenticated;

-- Организатора ограничили (p_out) или вернули. Скрытые модератором встречи остаются скрытыми: о них уже сообщили.
create function gimi_meet_private.gimmi_organizer_out(p_user uuid, p_out boolean)
returns integer language plpgsql security definer set search_path = '' as $function$
declare r record; n integer := 0;
begin
  for r in select m.id, m.title, m.status from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
            where p_user in (m.author_id, p.proposer_id) and m.status in ('gathering', 'terms_set', 'group_ready', 'booked') and m.hidden_at is null
            order by m.id for update of m loop
    if p_out then
      perform gimi_meet_private.gimmi_tell_paused(r.id, 'Встреча приостановлена',
        '«' || r.title || '»: организатор недоступен, встреча приостановлена. Не переводи деньги. Если уже перевёл или договорился — напиши в «Поддержку».', array[p_user]);
    elsif gimi_meet_private.gimmi_paused(r.id) is null then
      -- пока встреча стояла, срок сбора не должен был съесть её целиком
      if r.status = 'gathering' then update gimi_meet_private.meets set expires_at = greatest(expires_at, now() + interval '3 days') where id = r.id; end if;
      perform gimi_meet_private.gimmi_tell_paused(r.id, 'Встреча снова открыта', '«' || r.title || '»: организатор снова на связи. Проверь время и место на странице встречи.', array[p_user]);
    end if;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function gimi_meet_private.gimmi_organizer_out(uuid, boolean) from public, anon, authenticated;

-- Мера модератора к самой встрече; возвращает автора и название — для журнала.
create function gimi_meet_private.gimmi_hide_meet(p_meet uuid, p_hide boolean, p_rule text, p_reason text, out author uuid, out title text)
language plpgsql security definer set search_path = '' as $function$
declare m gimi_meet_private.meets; v_was text; v_rule text; v_live boolean; v_organizer uuid;
begin
  select * into m from gimi_meet_private.meets x where x.id = p_meet for update;
  if m.id is null then raise exception 'Встреча не найдена' using errcode = 'P0002'; end if;
  if (m.hidden_at is not null) = p_hide then raise exception '%', case when p_hide then 'Встреча уже скрыта' else 'Встреча уже видна' end; end if;
  v_was := gimi_meet_private.gimmi_paused(m.id);
  update gimi_meet_private.meets x set hidden_at = case when p_hide then now() end, hidden_rule = case when p_hide then p_rule end,
         hidden_reason = case when p_hide then nullif(p_reason, '') end,
         expires_at = case when not p_hide and x.status = 'gathering' then greatest(x.expires_at, now() + interval '3 days') else x.expires_at end where x.id = m.id;
  author := m.author_id; title := m.title;
  v_live := m.status in ('gathering', 'terms_set', 'group_ready', 'booked');
  select p.proposer_id into v_organizer from gimi_meet_private.proposals p where p.id = m.chosen_proposal_id;
  if p_hide then
    select r.title into v_rule from gimmi_moderation.rules r where r.code = p_rule;
    perform gimi_meet_private.say(m.author_id, 'Встреча скрыта модератором', '«' || left(m.title, 80) || '». ' || coalesce('Нарушен пункт: ' || v_rule || '. ', '')
      || case when coalesce(p_reason, '') = '' then '' else 'Пояснение модератора: ' || p_reason || case when p_reason ~ '[.!?…]$' then ' ' else '. ' end end
      || 'Возразить можно на странице встречи.', m.id, 'again');
    if v_live and v_was is null then
      perform gimi_meet_private.gimmi_tell_paused(m.id, 'Встреча приостановлена', '«' || m.title || '»: модератор скрыл встречу, она приостановлена. Не переводи деньги. Если уже перевёл или договорился — напиши в «Поддержку».',
        array[m.author_id]);
      if v_organizer <> m.author_id and not exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.user_id = v_organizer and c.terms_version = m.terms_version) then
        perform gimi_meet_private.say(v_organizer, 'Встреча приостановлена', '«' || m.title || '»: модератор скрыл встречу. Новые люди записаться не могут.', m.id, 'again');
      end if;
    end if;
  else
    perform gimi_meet_private.say(m.author_id, 'Встреча снова видна', '«' || left(m.title, 80) || '». Модератор отменил прежнее решение.', m.id, 'again');
    if v_live and gimi_meet_private.gimmi_paused(m.id) is null then
      perform gimi_meet_private.gimmi_tell_paused(m.id, 'Встреча снова открыта', '«' || m.title || '»: модератор вернул встречу. Проверь время и место на её странице.', array[m.author_id]);
    end if;
  end if;
end $function$;
revoke all on function gimi_meet_private.gimmi_hide_meet(uuid, boolean, text, text) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
-- Лента, запись, очередь резерва, срок.
select pg_temp.patch('public.gimi_meet_feed_v101(text,text,text,integer)',
  'and gimi_meet_private.gimmi_meet_open(m.id, v_uid)  -- п. 836',
  'and gimi_meet_private.gimmi_meet_open(m.id, v_uid)  -- п. 836
      and (p_scope = ''mine'' or gimi_meet_private.gimmi_paused(m.id) is null)  -- п. 837');
select pg_temp.patch('public.gimi_meet_v101(text,jsonb)',
  E'  -- п. 840: после начала встречу не отменяют',
  E'  -- п. 837: в приостановленную встречу новых людей не берём; скрытую не повторяем\n  if (p_action in (''pay_start'', ''confirm'', ''reserve'', ''reconfirm'') or (p_action = ''propose'' and v_uid <> m.author_id) or (p_action = ''interest'' and coalesce((p_data->>''on'')::boolean, true)))\n     and gimi_meet_private.gimmi_paused(m.id) is not null then\n    raise exception ''Встреча приостановлена — записаться нельзя'' using errcode = ''55000'';\n  end if;\n  if p_action = ''repeat'' and m.hidden_at is not null then raise exception ''Встреча скрыта модератором — собраться по ней снова нельзя'' using errcode = ''55000''; end if;\n  -- п. 840: после начала встречу не отменяют');
select pg_temp.patch('gimi_meet_private.queue(uuid)',
  E'(''terms_set'', ''group_ready'', ''booked'') then return 0; end if;\n',
  E'(''terms_set'', ''group_ready'', ''booked'') then return 0; end if;\n  if gimi_meet_private.gimmi_paused(m.id) is not null then return 0; end if;  -- п. 837\n');
select pg_temp.patch('gimi_meet_private.close_due()',
  'where m.status = ''gathering'' and m.expires_at < now()',
  'where m.status = ''gathering'' and m.expires_at < now() and gimi_meet_private.gimmi_paused(m.id) is distinct from ''organizer''');
-- Карточка: почему стоит; автору — причина и пункт; описание скрытой встречи посторонним глазам не показываем.
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  E'  if not p_full then return result; end if;\n',
  E'  if gimi_meet_private.gimmi_paused(m.id) is not null then  -- п. 837\n    result := result || jsonb_build_object(''paused'', gimi_meet_private.gimmi_paused(m.id));\n    if m.hidden_at is not null and is_author then\n      result := result || jsonb_build_object(''hold'', jsonb_build_object(''at'', m.hidden_at, ''reason'', m.hidden_reason, ''rule'', (select r.title from gimmi_moderation.rules r where r.code = m.hidden_rule)));\n    end if;\n  end if;\n  if not p_full then return result; end if;\n');
select pg_temp.patch('gimi_meet_private.card(uuid,uuid,boolean)',
  '''description'', m.description,',
  '''description'', case when m.hidden_at is null or is_author then m.description else '''' end,');

-- Меры модератора.
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  E'  elsif p_kind = ''user'' then\n',
  E'  elsif p_kind = ''meet'' then  -- п. 837\n    select h.author, h.title into v_user, v_name from gimi_meet_private.gimmi_hide_meet(p_target, p_hide, p_rule, v_reason) h;\n\n  elsif p_kind = ''user'' then\n');
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  E'      if not v_again then perform gimmi_market.pause_author(p_target); end if;\n',
  E'      if not v_again then perform gimmi_market.pause_author(p_target); end if;\n      if not v_again then perform gimi_meet_private.gimmi_organizer_out(p_target, true); end if;  -- п. 837\n');
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  E'      perform gimmi_market.resume_author(p_target);\n',
  E'      perform gimmi_market.resume_author(p_target);\n      perform gimi_meet_private.gimmi_organizer_out(p_target, false);  -- п. 837\n');
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  E'\n  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);\n',
  E'\n  if p_kind not in (''meet'', ''crowd'') then  -- о встрече и группе автору уже сказано\n    perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);\n  end if;\n');
select pg_temp.patch('gimmi_moderation.hidden_by_staff(text,uuid)',
  E'      else false end, false)', E'      when ''meet'' then exists (select 1 from gimi_meet_private.meets m where m.id = p_id and m.hidden_at is not null)\n      else false end, false)');
select pg_temp.patch('public.gimmi_moderation_card(text,uuid)',
  E'  elsif v_kind = ''seller'' then\n',
  E'  elsif v_kind = ''meet'' then  -- п. 837\n    select jsonb_build_object(''author_id'', m.author_id, ''title'', m.title, ''hidden'', m.hidden_at is not null,\n             ''text'', pg_catalog.concat_ws(E''\\n'', nullif(pg_catalog.left(m.description, 1000), ''''), case when p.id is not null then ''Условия: '' || pg_catalog.concat_ws(''. '', nullif(p.area, ''''), p.address, nullif(p.note, '''')) end),\n             ''organizer'', case when p.proposer_id <> m.author_id then jsonb_build_object(''id'', p.proposer_id, ''name'', coalesce((select x.display_name from public.profiles x where x.id = p.proposer_id), ''Пользователь''),\n                ''limited'', exists (select 1 from public.hochu_suspensions s where s.user_id = p.proposer_id)) end) into v\n      from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = v_id;\n  elsif v_kind = ''seller'' then\n');
select pg_temp.patch('public.gimmi_report_review(uuid,uuid[])',
  'if v_rep.target_type in (''request'', ''offer'', ''message'', ''review'', ''seller'') then',
  'if v_rep.target_type in (''request'', ''offer'', ''message'', ''review'', ''seller'', ''meet'') then');
select pg_temp.patch('public.gimmi_report_review(uuid,uuid[])',
  'or x.target_id in (select s.id from public.seller_reviews s where s.buyer_id = v_author)',
  'or x.target_id in (select s.id from public.seller_reviews s where s.buyer_id = v_author)
                     or x.target_id in (select t.id from gimi_meet_private.meets t where t.author_id = v_author)');
