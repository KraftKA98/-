-- Откат 20270130110300_gimmi_wish_hidden_seller.sql: продавцу о скрытом желании не сообщают, поля hidden в состояниях нет. Отправленные уведомления остаются.
-- Ждущие задания SEEN безвредны: прежняя очередь выполняет для них пустой список шагов.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;

select pg_temp.back('public.gimi_states_v121()',
  '    -- Аудит 119, п. 832: желания, скрытые модератором, — продавцу, который уже ответил: только название и раздел.
    -- check = true — желание на проверке, решения ещё нет. Причину и модератора не передаём.
    ''hidden'', coalesce((select jsonb_agg(jsonb_build_object(''request_id'', h.id, ''title'', h.title, ''category'', h.category, ''check'', not gimmi_outbox.wish_banned(h.id)))
                          from public.requests h
                         where h.is_hidden and h.buyer_id <> a and h.id in (select o.request_id from public.offers o where o.seller_id = a)), ''[]''::jsonb),
', '');

select pg_temp.back('hochu_social_private.social(text, jsonb)',
  'perform gimmi_ops_v151.enqueue(''outbox:requests'', jsonb_build_object(''t'', ''requests'', ''op'', ''SEEN'', ''id'', v_row.target_id));', '');

select pg_temp.back('public.gimmi_safety_admin_v151(text, jsonb)',
  '    if v_q.kind = ''request'' then perform gimmi_ops_v151.enqueue(''outbox:requests'', jsonb_build_object(''t'', ''requests'', ''op'', ''SEEN'', ''id'', v_q.request_id)); end if; -- п. 832
', '');

select pg_temp.back('gimmi_moderation.apply(text, uuid, boolean, text, text, text)',
  '  if p_kind = ''request'' then perform gimmi_ops_v151.enqueue(''outbox:requests'', jsonb_build_object(''t'', ''requests'', ''op'', ''SEEN'', ''id'', p_target)); end if; -- п. 832
', '');

select pg_temp.back('gimmi_outbox.run(jsonb)',
  '        when ''requests.seen'' then perform gimmi_outbox.request_seen(r);
', '');

select pg_temp.back('gimmi_outbox.steps(text, text)',
  '    when ''requests:SEEN'' then array[''requests.seen'']
', '');

drop function if exists gimmi_outbox.request_seen(public.requests);
drop function if exists gimmi_outbox.wish_banned(uuid);
