-- Откат 20270130120200_gimmi_meet_hide.sql. Скрытые модератором встречи снова станут видны всем: перед откатом проверь их список
-- (select id, title from gimi_meet_private.meets where hidden_at is not null).
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) > 0 then execute replace(v_def, p_from, p_to); end if;
end $function$;
select pg_temp.back('public.gimmi_report_review(uuid,uuid[])', 'or x.target_id in (select s.id from public.seller_reviews s where s.buyer_id = v_author)
                     or x.target_id in (select t.id from gimi_meet_private.meets t where t.author_id = v_author)',
  'or x.target_id in (select s.id from public.seller_reviews s where s.buyer_id = v_author)');
select pg_temp.back('public.gimmi_report_review(uuid,uuid[])', 'if v_rep.target_type in (''request'', ''offer'', ''message'', ''review'', ''seller'', ''meet'') then',
  'if v_rep.target_type in (''request'', ''offer'', ''message'', ''review'', ''seller'') then');
select pg_temp.back('public.gimmi_moderation_card(text,uuid)', E'  elsif v_kind = ''meet'' then  -- п. 837\n    select jsonb_build_object(''author_id'', m.author_id, ''title'', m.title, ''hidden'', m.hidden_at is not null,\n             ''text'', pg_catalog.concat_ws(E''\\n'', nullif(pg_catalog.left(m.description, 1000), ''''), case when p.id is not null then ''Условия: '' || pg_catalog.concat_ws(''. '', nullif(p.area, ''''), p.address, nullif(p.note, '''')) end),\n             ''organizer'', case when p.proposer_id <> m.author_id then jsonb_build_object(''id'', p.proposer_id, ''name'', coalesce((select x.display_name from public.profiles x where x.id = p.proposer_id), ''Пользователь''),\n                ''limited'', exists (select 1 from public.hochu_suspensions s where s.user_id = p.proposer_id)) end) into v\n      from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = v_id;\n  elsif v_kind = ''seller'' then\n',
  E'  elsif v_kind = ''seller'' then\n');
select pg_temp.back('gimmi_moderation.hidden_by_staff(text,uuid)', E'      when ''meet'' then exists (select 1 from gimi_meet_private.meets m where m.id = p_id and m.hidden_at is not null)\n      else false end, false)',
  E'      else false end, false)');
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)', E'\n  if p_kind not in (''meet'', ''crowd'') then  -- о встрече и группе автору уже сказано\n    perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);\n  end if;\n',
  E'\n  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);\n');
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)', E'      perform gimmi_market.resume_author(p_target);\n      perform gimi_meet_private.gimmi_organizer_out(p_target, false);  -- п. 837\n',
  E'      perform gimmi_market.resume_author(p_target);\n');
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)', E'      if not v_again then perform gimmi_market.pause_author(p_target); end if;\n      if not v_again then perform gimi_meet_private.gimmi_organizer_out(p_target, true); end if;  -- п. 837\n',
  E'      if not v_again then perform gimmi_market.pause_author(p_target); end if;\n');
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)', E'  elsif p_kind = ''meet'' then  -- п. 837\n    select h.author, h.title into v_user, v_name from gimi_meet_private.gimmi_hide_meet(p_target, p_hide, p_rule, v_reason) h;\n\n  elsif p_kind = ''user'' then\n',
  E'  elsif p_kind = ''user'' then\n');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', '''description'', case when m.hidden_at is null or is_author then m.description else '''' end,',
  '''description'', m.description,');
select pg_temp.back('gimi_meet_private.card(uuid,uuid,boolean)', E'  if gimi_meet_private.gimmi_paused(m.id) is not null then  -- п. 837\n    result := result || jsonb_build_object(''paused'', gimi_meet_private.gimmi_paused(m.id));\n    if m.hidden_at is not null and is_author then\n      result := result || jsonb_build_object(''hold'', jsonb_build_object(''at'', m.hidden_at, ''reason'', m.hidden_reason, ''rule'', (select r.title from gimmi_moderation.rules r where r.code = m.hidden_rule)));\n    end if;\n  end if;\n  if not p_full then return result; end if;\n',
  E'  if not p_full then return result; end if;\n');
select pg_temp.back('gimi_meet_private.close_due()', 'where m.status = ''gathering'' and m.expires_at < now() and gimi_meet_private.gimmi_paused(m.id) is distinct from ''organizer''',
  'where m.status = ''gathering'' and m.expires_at < now()');
select pg_temp.back('gimi_meet_private.queue(uuid)', E'(''terms_set'', ''group_ready'', ''booked'') then return 0; end if;\n  if gimi_meet_private.gimmi_paused(m.id) is not null then return 0; end if;  -- п. 837\n',
  E'(''terms_set'', ''group_ready'', ''booked'') then return 0; end if;\n');
select pg_temp.back('public.gimi_meet_v101(text,jsonb)', E'  -- п. 837: в приостановленную встречу новых людей не берём; скрытую не повторяем\n  if (p_action in (''pay_start'', ''confirm'', ''reserve'', ''reconfirm'') or (p_action = ''propose'' and v_uid <> m.author_id) or (p_action = ''interest'' and coalesce((p_data->>''on'')::boolean, true)))\n     and gimi_meet_private.gimmi_paused(m.id) is not null then\n    raise exception ''Встреча приостановлена — записаться нельзя'' using errcode = ''55000'';\n  end if;\n  if p_action = ''repeat'' and m.hidden_at is not null then raise exception ''Встреча скрыта модератором — собраться по ней снова нельзя'' using errcode = ''55000''; end if;\n  -- п. 840: после начала встречу не отменяют',
  E'  -- п. 840: после начала встречу не отменяют');
select pg_temp.back('public.gimi_meet_feed_v101(text,text,text,integer)', 'and gimi_meet_private.gimmi_meet_open(m.id, v_uid)  -- п. 836
      and (p_scope = ''mine'' or gimi_meet_private.gimmi_paused(m.id) is null)  -- п. 837',
  'and gimi_meet_private.gimmi_meet_open(m.id, v_uid)  -- п. 836');
drop function gimi_meet_private.gimmi_hide_meet(uuid, boolean, text, text);
drop function gimi_meet_private.gimmi_organizer_out(uuid, boolean);
drop function gimi_meet_private.gimmi_tell_paused(uuid, text, text, uuid[]);
create or replace function gimi_meet_private.gimmi_meet_open(p_meet uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select case when p_user is null then true else coalesce((select
         p_user in (m.author_id, p.proposer_id)
      or exists (select 1 from gimi_meet_private.confirmations c where c.meet_id = m.id and c.user_id = p_user)
      or exists (select 1 from gimi_meet_private.payments y where y.meet_id = m.id and y.user_id = p_user)
      or not (hochu_workspace_private.blocked(p_user, m.author_id) or (p.id is not null and hochu_workspace_private.blocked(p_user, p.proposer_id)))
    from gimi_meet_private.meets m left join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id where m.id = p_meet), false) end
$function$;
drop function gimi_meet_private.gimmi_paused(uuid);
alter table gimi_meet_private.meets drop column hidden_at, drop column hidden_rule, drop column hidden_reason;
