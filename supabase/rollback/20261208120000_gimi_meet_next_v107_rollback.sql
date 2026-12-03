-- Откат миграции 107 («Позовите на следующую»). Удаляет только то, что добавила 107: подписки на уведомления.
-- Встречи, участники, платежи, согласия и уже отправленные уведомления не затрагиваются.
do $$
declare v_def text;
begin
  select pg_get_functiondef('gimi_meet_private.card(uuid, uuid, boolean)'::regprocedure) into v_def;
  execute replace(v_def, ' ''next'', exists (select 1 from gimi_meet_private.next_subs ns where ns.user_id = p_viewer and ns.status = ''active'' and ns.city_key = lower(btrim(m.city)) and ns.format = m.format),', '');
end $$;
drop trigger if exists meets_next_notify_v107 on gimi_meet_private.meets;
drop function if exists public.gimi_meet_next_v107(text, uuid);
drop function if exists gimi_meet_private.next_notify();
drop function if exists gimi_meet_private.format_label(text);
drop table if exists gimi_meet_private.next_subs;
