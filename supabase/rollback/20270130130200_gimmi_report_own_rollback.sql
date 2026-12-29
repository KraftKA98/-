-- Откат 20270130130200_gimmi_report_own.sql: прежние решения без проверки заинтересованности.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('gimmi_moderation.report_open(uuid,boolean)',
  $q$  if v.status = 'new' then
    if gimmi_moderation.report_own(v) is not null then   -- п. 844
      raise exception 'Эту жалобу решает другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
    return v;
  end if;
$q$,
  $q$  if v.status = 'new' then return v; end if;
$q$);
select pg_temp.back('public.hochu_admin_action_v10(text,uuid,text)',
  $q$    if v_rep.status = 'new' then raise exception 'Жалоба уже открыта' using hint = 'report_decided'; end if;
    if gimmi_moderation.report_own(v_rep) is not null then   -- п. 844: решение о себе и по своей жалобе пересматривает другой
      raise exception 'Эту жалобу решает другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
$q$,
  $q$    if v_rep.status = 'new' then raise exception 'Жалоба уже открыта' using hint = 'report_decided'; end if;
$q$);
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  $q$  perform pg_catalog.set_config('gimmi.moderation', '', true);

  -- П. 844: вернуть скрытое — то же, что одобрить: своё возвращает другой.
  if not p_hide and p_kind <> 'user' and gimmi_moderation.own_note('', array[v_user]) is not null then
    raise exception 'Свою публикацию возвращает другой модератор или владелец' using errcode = '42501', hint = 'report_own';
  end if;
$q$,
  $q$  perform pg_catalog.set_config('gimmi.moderation', '', true);

$q$);
select pg_temp.back('public.gimmi_report_review(uuid,uuid[])',
  $q$pg_catalog.jsonb_build_object('id', v_rep.id, 'own', gimmi_moderation.report_own(v_rep), 'status', v_rep.status,$q$,
  $q$pg_catalog.jsonb_build_object('id', v_rep.id, 'status', v_rep.status,$q$);
select pg_temp.back('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$    if v_q.id is null then raise exception 'Запись не найдена' using errcode = 'P0002'; end if;
    if gimmi_moderation.own_note('', array[v_q.user_id]) is not null then   -- п. 844
      raise exception 'Свою публикацию проверяет другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
$q$,
  $q$    if v_q.id is null then raise exception 'Запись не найдена' using errcode = 'P0002'; end if;
$q$);
select pg_temp.back('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$    if v_e.id is null then raise exception 'Событие не найдено' using errcode = 'P0002'; end if;
    if gimmi_moderation.own_note('', array[v_e.sender_id]) is not null then   -- п. 844
      raise exception 'Своё сообщение проверяет другой модератор или владелец' using errcode = '42501', hint = 'report_own';
    end if;
$q$,
  $q$    if v_e.id is null then raise exception 'Событие не найдено' using errcode = 'P0002'; end if;
$q$);
select pg_temp.back('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$'user_id', q.user_id, 'own', gimmi_moderation.own_note(case q.kind when 'sender' then 'Это проверка твоего аккаунта.' else 'Это твоя публикация.' end, array[q.user_id]), 'user_name',$q$,
  $q$'user_id', q.user_id, 'user_name',$q$);
select pg_temp.back('public.gimmi_safety_admin_v151(text,jsonb)',
  $q$'sender_id', e.sender_id, 'own', gimmi_moderation.own_note('Это твоё сообщение.', array[e.sender_id]),
$q$,
  $q$'sender_id', e.sender_id,
$q$);
drop function public.gimmi_report_own(uuid[]);
drop function gimmi_moderation.report_own(public.hochu_reports);
drop function gimmi_moderation.own_note(text, uuid[]);
drop function gimmi_moderation.judges(uuid[]);
