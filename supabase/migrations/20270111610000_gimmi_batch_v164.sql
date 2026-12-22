-- ГИММИ 164.3.66 (аудит, п. 114): несколько мелких чтений одним запросом. Карточка желания у вошедшего делала 25–29 отдельных
-- вызовов, и для каждого нового адреса браузер ещё спрашивает разрешение (CORS preflight). Клиент (data-v151.js) собирает вызовы,
-- ушедшие почти одновременно, и отправляет их сюда списком.
-- Вход:  [{"n": "имя функции", "a": {аргументы}}, …] — от 1 до 12 штук.
-- Выход: [{"d": ответ} | {"e": {"code", "message", "details", "hint"}} | {"skip": true}, …] в том же порядке. Ошибка одного вызова
--        не мешает остальным; skip — функции или действия нет в перечне, сайт вызовет её отдельно.
-- Права: SECURITY INVOKER — намеренно, а не SECURITY DEFINER: каждая функция вызывается от имени самого человека, действуют её
-- собственные права и проверки. Перечень закрытый: только чтения и отметки «просмотрено», которые сайт и так вызывает.
-- Имена и типы подставляются только из перечня ниже (не из запроса), значения — только параметром.
-- Откат: supabase/rollback/20270111610000_gimmi_batch_v164_rollback.sql
create or replace function public.gimmi_batch(p_calls jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $function$
declare
  -- имя → "act": разрешённые действия (функция с p_action, p_data) или "args": имя → тип; "kind": set — таблица, void — без ответа.
  c_spec constant jsonb := $json${
    "hochu_growth_v26": {"act": ["buyer_reputation"]},
    "hochu_trade_v55": {"act": ["meta"]},
    "hochu_comfort_v54": {"act": ["preferred_get"]},
    "hochu_social_v27": {"act": ["seen", "ad_get", "settings", "favorites"]},
    "hochu_outcomes_v33": {"act": ["seen", "watch_get", "prior"]},
    "hochu_guidance_v32": {"act": ["activity"]},
    "hochu_tools_v41": {"act": ["presence", "heartbeat"]},
    "hochu_calls_v38": {"act": ["inbox"]},
    "hochu_workspace_v25": {"act": ["hidden_list", "block_list"]},
    "gimmi_tradein_v157": {"act": ["get"]},
    "gimmi_safety_v151": {"act": ["mine", "chat_rules"]},
    "gimmi_stars_v151": {"act": ["for_requests"]},
    "gimmi_choice_reason_v156": {"act": ["seller"]},
    "gimi_offer_updates_v124": {"act": ["state"]},
    "gimi_offer_availability_v119": {"act": ["get"]},
    "gimi_wish_match_v117": {"act": ["suggest"]},
    "gimi_states_v121": {"args": {}},
    "gimmi_live_scope": {"args": {}},
    "gimmi_flags_v156": {"args": {}},
    "gimi_mfa_status_v144": {"args": {}},
    "gimmi_consent_status_v157": {"args": {}},
    "gimi_corp_settings_v145": {"args": {}},
    "gimmi_publicity_v157": {"args": {}},
    "gimmi_offer_threads_v158": {"args": {}, "kind": "set"},
    "hochu_direct_inbox_v237": {"args": {}, "kind": "set"},
    "gimi_corp_list_v145": {"args": {"p_ids": "uuid[]"}},
    "gimi_same_counts_v108": {"args": {"p_ids": "uuid[]"}},
    "gimi_verified_sellers_v140": {"args": {"p_ids": "uuid[]"}},
    "gimi_wish_views_v143": {"args": {"p_ids": "uuid[]"}},
    "gimmi_trust_many_v151": {"args": {"p_ids": "uuid[]"}},
    "gimmi_response_time_v156": {"args": {"p_sellers": "uuid[]"}},
    "gimmi_public_profile_v157": {"args": {"p_user_id": "uuid"}},
    "hochu_seller_reputation_v18": {"args": {"p_seller_id": "uuid"}},
    "hochu_auction_state_v244": {"args": {"p_request_id": "uuid"}},
    "hochu_questions_v249": {"args": {"p_request_id": "uuid"}},
    "gimi_request_outcomes_v117": {"args": {"p_request_id": "uuid"}},
    "gimmi_wish_insight_v151": {"args": {"p_request": "uuid"}},
    "gimmi_wish_reach": {"args": {"p_request": "uuid"}},
    "gimmi_buyer_badges_v156": {"args": {"p_request": "uuid"}},
    "gimmi_biz_stock_hint_v151": {"args": {"p_request": "uuid"}},
    "gimmi_wish_track_v151": {"args": {"p_request": "uuid", "p_kind": "text"}},
    "gimi_shops_for_v148": {"args": {"p_request": "uuid", "p_view": "boolean"}},
    "gimi_wish_view_v143": {"args": {"p_request_id": "uuid", "p_device": "text"}, "kind": "void"}
  }$json$;
  v_call jsonb; v_spec jsonb; v_args jsonb; v_name text; v_sql text; v_list text; v_kind text;
  v_data jsonb; v_out jsonb := '[]'::jsonb;
  v_code text; v_message text; v_details text; v_hint text;
begin
  if jsonb_typeof(p_calls) is distinct from 'array' then
    raise exception 'Нужен список вызовов' using errcode = '22023';
  end if;
  if jsonb_array_length(p_calls) not between 1 and 12 then
    raise exception 'За один раз — от 1 до 12 вызовов' using errcode = '22023';
  end if;

  for v_call in select e.value from jsonb_array_elements(p_calls) with ordinality as e(value, n) order by e.n loop
    v_name := v_call ->> 'n';
    v_args := case when jsonb_typeof(v_call -> 'a') = 'object' then v_call -> 'a' else '{}'::jsonb end;
    v_spec := case when v_name is null then null else c_spec -> v_name end;
    v_data := null;

    if v_spec is null
       or (v_spec ? 'act' and not coalesce((v_spec -> 'act') ? (v_args ->> 'p_action'), false))
       or exists (select 1 from jsonb_object_keys(v_args) k
                  where not case when v_spec ? 'act' then k in ('p_action', 'p_data') else (v_spec -> 'args') ? k end) then
      v_out := v_out || jsonb_build_array(jsonb_build_object('skip', true));
      continue;
    end if;

    if v_spec ? 'act' then
      v_list := '$1 ->> ''p_action'', coalesce(nullif($1 -> ''p_data'', ''null''::jsonb), ''{}''::jsonb)';
    else
      -- Пропущенный аргумент не передаётся вовсе — действует значение по умолчанию самой функции.
      select string_agg(format(
               case when t.value = 'uuid[]'
                 then '%1$I => case when jsonb_typeof($1 -> %1$L) = ''array'' then array(select jsonb_array_elements_text($1 -> %1$L))::uuid[] end'
                 else '%1$I => ($1 ->> %1$L)::%2$s' end, t.key, t.value), ', ')
        into v_list
      from jsonb_each_text(v_spec -> 'args') t where v_args ? t.key;
    end if;
    v_kind := v_spec ->> 'kind';
    v_sql := format('public.%I(%s)', v_name, coalesce(v_list, ''));
    v_sql := case v_kind
      when 'set' then 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from ' || v_sql || ' t'
      when 'void' then 'select null::jsonb from ' || v_sql
      else 'select to_jsonb(' || v_sql || ')' end;

    begin
      execute v_sql into v_data using v_args;
      v_out := v_out || jsonb_build_array(jsonb_build_object('d', v_data));
    exception when others then
      get stacked diagnostics v_code = returned_sqlstate, v_message = message_text, v_details = pg_exception_detail, v_hint = pg_exception_hint;
      v_out := v_out || jsonb_build_array(jsonb_build_object('e', jsonb_build_object(
        'code', v_code, 'message', v_message, 'details', nullif(v_details, ''), 'hint', nullif(v_hint, ''))));
    end;
  end loop;
  return v_out;
end
$function$;

revoke all on function public.gimmi_batch(jsonb) from public, anon;
grant execute on function public.gimmi_batch(jsonb) to authenticated;
comment on function public.gimmi_batch(jsonb) is
  'ГИММИ 164 (п. 114): до 12 чтений из закрытого перечня одним запросом, от имени вызывающего (SECURITY INVOKER). Ошибка одного вызова не мешает остальным.';
