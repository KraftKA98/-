-- Откат 20270201100700_gimmi_batch_windows: прежний перечень gimmi_batch.
set local lock_timeout = '2s';
do $patch$
declare v text := pg_get_functiondef('public.gimmi_batch(jsonb)'::regprocedure);
begin
  v := replace(v, '"hochu_trade_v55": {"act": ["meta", "voice_meta"]}', '"hochu_trade_v55": {"act": ["meta"]}');
  v := replace(v, '"hochu_comfort_v54": {"act": ["preferred_get", "chat_meta"]}', '"hochu_comfort_v54": {"act": ["preferred_get"]}');
  v := replace(v, '"hochu_calls_v38": {"act": ["inbox", "history"]}', '"hochu_calls_v38": {"act": ["inbox"]}');
  v := replace(v, '"gimmi_safety_v151": {"act": ["mine", "chat_rules", "chat_flags"]}', '"gimmi_safety_v151": {"act": ["mine", "chat_rules"]}');
  v := replace(v, '"gimmi_seller_absence": {"act": ["offers"]},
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
    "gimi_states_v121": {"args": {}},', '"gimi_states_v121": {"args": {}},');
  if position('"gimmi_chat_closed"' in v) > 0 then raise exception 'Перечень не вернулся: public.gimmi_batch(jsonb)'; end if;
  execute v;
end $patch$;
