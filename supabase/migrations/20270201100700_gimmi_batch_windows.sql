-- Аудит 164.3.136, PERF-007: одна пачка на открытие чата и своего желания — в перечень gimmi_batch добавлены чтения, которые
-- эти экраны уже делают отдельными запросами. Права не меняются: каждую функцию пачка вызывает от имени самого человека.
set local lock_timeout = '2s';
do $patch$
declare v text := pg_get_functiondef('public.gimmi_batch(jsonb)'::regprocedure);
begin
  if position('"gimmi_chat_closed"' in v) > 0 then return; end if;
  v := replace(v, '"hochu_trade_v55": {"act": ["meta"]}', '"hochu_trade_v55": {"act": ["meta", "voice_meta"]}');
  v := replace(v, '"hochu_comfort_v54": {"act": ["preferred_get"]}', '"hochu_comfort_v54": {"act": ["preferred_get", "chat_meta"]}');
  v := replace(v, '"hochu_calls_v38": {"act": ["inbox"]}', '"hochu_calls_v38": {"act": ["inbox", "history"]}');
  v := replace(v, '"gimmi_safety_v151": {"act": ["mine", "chat_rules"]}', '"gimmi_safety_v151": {"act": ["mine", "chat_rules", "chat_flags"]}');
  v := replace(v, '"gimi_states_v121": {"args": {}},', '"gimmi_seller_absence": {"act": ["offers"]},
    "gimi_multi_reply_v125": {"act": ["limits"]},
    "hochu_chat_tools_v37": {"act": ["older"]},
    "gimmi_tips": {"act": ["list"]},
    "gimmi_decision": {"act": ["state"]},
    "hochu_crowd_favorites_v45": {"act": ["ids"]},
    "gimmi_hidden": {"args": {}},
    "gimmi_account_state": {"args": {}},
    "gimmi_buyer_card": {"args": {"p_request": "uuid"}},
    "gimmi_chat_closed": {"args": {"p_offer_id": "uuid"}},
    "gimmi_person_v157": {"args": {"p_user_id": "uuid"}},
    "gimi_states_v121": {"args": {}},');
  if (select count(*) from regexp_matches(v, '"(voice_meta|chat_meta|history|chat_flags|gimmi_chat_closed)"', 'g')) <> 5 then
    raise exception 'Не найдено место правки: public.gimmi_batch(jsonb)';
  end if;
  execute v;
end $patch$;
