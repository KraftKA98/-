-- Аудит 164.3.118, п. 844: модератор не решает жалобу на самого себя и свою собственную.
-- Было: модератор, который сам покупает или продаёт на сайте, мог закрыть чужую жалобу на себя словами «не подтвердилось»,
-- пожаловаться и сам же скрыть чужое желание, одобрить своё задержанное желание. Сервер этого не запрещал.
-- Стало: решение по жалобе, пересмотр решения, проверка публикации и сообщения, возврат скрытого — только у незаинтересованного.
-- Заинтересован тот, на кого жалуются, и тот, у кого есть открытая жалоба на это же. Исключение — как у реквизитов: владелец
-- решает сам, если больше некому (считаются модераторы с действующими правами, не причастные к этому делу).
-- CONTROL показывает причину словами: функции разбора и очереди отдают готовую фразу own, списку жалоб — gimmi_report_own.
-- Меры «скрыть» и «ограничить» без жалобы не меняются. Откат: supabase/rollback/20270130130200_gimmi_report_own_rollback.sql

-- Сколько модераторов могут решить это дело: права действуют, к делу не причастны.
create function gimmi_moderation.judges(p_sides uuid[])
returns integer language sql stable security definer set search_path = '' as $function$
  select count(*)::integer from public.hochu_admins a
   where a.user_id <> all (pg_catalog.array_remove(p_sides, null))
     and (not exists (select 1 from public.hochu_suspensions s where s.user_id = a.user_id) or exists (select 1 from public.hochu_owners o where o.user_id = a.user_id));
$function$;

-- Почему вошедший не может решить это дело: готовая фраза для CONTROL; null — может. p_sides — кто в деле заинтересован.
create function gimmi_moderation.own_note(p_what text, p_sides uuid[])
returns text language plpgsql stable security definer set search_path = '' as $function$
declare v_me uuid := auth.uid(); v_n integer;
begin
  if v_me is null or not (v_me = any (pg_catalog.array_remove(p_sides, null))) then return null; end if;
  v_n := gimmi_moderation.judges(p_sides);
  if v_n = 0 and coalesce(public.hochu_is_owner_v11(), false) then return null; end if;
  return p_what || case when v_n > 0 then ' Решит другой модератор или владелец. Кроме тебя могут решить: ' || v_n || '.'
    else ' Сейчас решить некому: других модераторов нет. Попроси владельца назначить второго — «Панель владельца», «Управление пользователями».' end;
end $function$;

create function gimmi_moderation.report_own(p_rep public.hochu_reports)
returns text language plpgsql stable security definer set search_path = '' as $function$
declare v_target uuid := coalesce(p_rep.reported_user_id, case p_rep.target_type when 'seller' then p_rep.target_id
    when 'request' then (select r.buyer_id from public.requests r where r.id = p_rep.target_id) end);
begin
  return gimmi_moderation.own_note(
    case auth.uid() when v_target then 'Это жалоба на тебя.' when p_rep.reporter_id then 'Это твоя жалоба.' else 'На это есть и твоя жалоба.' end,
    array[v_target, p_rep.reporter_id] || array(select h.reporter_id from public.hochu_reports h
      where h.target_type = p_rep.target_type and h.target_id = p_rep.target_id and h.status = 'new'));
end $function$;
revoke all on function gimmi_moderation.judges(uuid[]), gimmi_moderation.own_note(text, uuid[]), gimmi_moderation.report_own(public.hochu_reports) from public, anon, authenticated;

-- Списку жалоб: какие из них решит другой и почему. {номер жалобы: фраза}
create function public.gimmi_report_own(p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  return coalesce((select pg_catalog.jsonb_object_agg(x.id, x.note) from (
    select h.id, gimmi_moderation.report_own(h) as note from public.hochu_reports h where h.id = any (p_ids[1:1000])) x where x.note is not null), '{}'::jsonb);
end $function$;
comment on function public.gimmi_report_own(uuid[]) is 'Аудит 118, п. 844: жалобы, которые вошедший модератор решить не может, и причина словами.';
revoke all on function public.gimmi_report_own(uuid[]) from public, anon;
grant execute on function public.gimmi_report_own(uuid[]) to authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('gimmi_moderation.report_open(uuid,boolean)',
  $q$  if v.status = 'new' then return v; end if;
$q$,
  $q$  if v.status = 'new' then
    if gimmi_moderation.report_own(v) is not null then   -- п. 844
      raise exception 'Эту жалобу решает другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
    return v;
  end if;
$q$);
select pg_temp.patch('public.hochu_admin_action_v10(text,uuid,text)',
  $q$    if v_rep.status = 'new' then raise exception 'Жалоба уже открыта' using hint = 'report_decided'; end if;
$q$,
  $q$    if v_rep.status = 'new' then raise exception 'Жалоба уже открыта' using hint = 'report_decided'; end if;
    if gimmi_moderation.report_own(v_rep) is not null then   -- п. 844: решение о себе и по своей жалобе пересматривает другой
      raise exception 'Эту жалобу решает другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
$q$);
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  $q$  perform pg_catalog.set_config('gimmi.moderation', '', true);

$q$,
  $q$  perform pg_catalog.set_config('gimmi.moderation', '', true);

  -- П. 844: вернуть скрытое — то же, что одобрить: своё возвращает другой.
  if not p_hide and p_kind <> 'user' and gimmi_moderation.own_note('', array[v_user]) is not null then
    raise exception 'Свою публикацию возвращает другой модератор или владелец' using errcode = '42501', hint = 'report_own';
  end if;
$q$);
select pg_temp.patch('public.gimmi_report_review(uuid,uuid[])',
  $q$pg_catalog.jsonb_build_object('id', v_rep.id, 'status', v_rep.status,$q$,
  $q$pg_catalog.jsonb_build_object('id', v_rep.id, 'own', gimmi_moderation.report_own(v_rep), 'status', v_rep.status,$q$);
select pg_temp.patch('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$    if v_q.id is null then raise exception 'Запись не найдена' using errcode = 'P0002'; end if;
$q$,
  $q$    if v_q.id is null then raise exception 'Запись не найдена' using errcode = 'P0002'; end if;
    if gimmi_moderation.own_note('', array[v_q.user_id]) is not null then   -- п. 844
      raise exception 'Свою публикацию проверяет другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
$q$);
select pg_temp.patch('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$    if v_e.id is null then raise exception 'Событие не найдено' using errcode = 'P0002'; end if;
$q$,
  $q$    if v_e.id is null then raise exception 'Событие не найдено' using errcode = 'P0002'; end if;
    if gimmi_moderation.own_note('', array[v_e.sender_id]) is not null then   -- п. 844
      raise exception 'Своё сообщение проверяет другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
$q$);
select pg_temp.patch('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$'user_id', q.user_id, 'user_name',$q$,
  $q$'user_id', q.user_id, 'own', gimmi_moderation.own_note(case q.kind when 'sender' then 'Это проверка твоего аккаунта.' else 'Это твоя публикация.' end, array[q.user_id]), 'user_name',$q$);
select pg_temp.patch('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$'sender_id', e.sender_id,
$q$,
  $q$'sender_id', e.sender_id, 'own', gimmi_moderation.own_note('Это твоё сообщение.', array[e.sender_id]),
$q$);
