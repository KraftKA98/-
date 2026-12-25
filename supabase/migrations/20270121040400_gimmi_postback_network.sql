-- ГИММИ, новый аудит, п. 594: партнёрская сеть — сообщения о покупках без подписи не принимаются, если секрет сети задан.
-- Партнёрские программы выключены; правка готовит базу к включению.
-- Раньше функция gimmi-partners-v151 брала название сети из самого запроса, а подпись проверяла, только если её прислали.
-- Теперь функция сначала спрашивает у базы сеть программы (p_data = {"probe": true}): база сверяет ключ программы и
-- отвечает {"ok": true, "network": "<сеть программы>"}, ничего не записывая. Подпись проверяется секретом этой сети.
-- Обычный приём сообщений не менялся; прежняя версия функции probe не передаёт и работает как раньше.
-- Порядок выкладки: сначала эта миграция, потом функция gimmi-partners-v151 (без миграции новая функция отвечает сети
-- «повторите позже» и ничего не принимает).
-- Откат: supabase/rollback/20270121040400_gimmi_postback_network_rollback.sql (прежнее тело функции).

CREATE OR REPLACE FUNCTION public.gimmi_partners_postback_v151(p_program uuid, p_key text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_prog gimmi_v151_biz.programs; v_conv gimmi_v151_biz.conversions; v_status text := p_data->>'status'; v_click gimi_v148_private.clicks; v_digest text; v_new text;
begin
  perform gimmi_v151_biz.service_only();
  select * into v_prog from gimmi_v151_biz.programs where id = p_program;
  if v_prog.id is null or v_prog.postback_hash = '' or coalesce(p_key, '') = ''
     or encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_prog.postback_hash then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  -- Новый аудит, п. 594: перед записью функция спрашивает сеть программы (probe) и проверяет подпись секретом именно
  -- этой сети. Ключ программы уже сверен выше; сообщение при этом не записывается.
  if p_data->'probe' = 'true'::jsonb then
    return jsonb_build_object('ok', true, 'network', v_prog.network);
  end if;
  if v_status not in ('pending', 'approved', 'declined', 'returned') or coalesce(p_data->>'external_id', '') !~ '^[A-Za-z0-9_.:-]{1,120}$' then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;
  if coalesce(p_data->>'subid', '') ~ '^[0-9a-f-]{36}$' then
    select * into v_click from gimi_v148_private.clicks where token = (p_data->>'subid')::uuid;
  end if;
  v_digest := encode(extensions.digest(p_data::text, 'sha256'), 'hex');
  select * into v_conv from gimmi_v151_biz.conversions where program_id = p_program and external_id = p_data->>'external_id' for update;
  if v_conv.id is null then
    insert into gimmi_v151_biz.conversions(program_id, external_id, click_id, feed_id, status, order_sum, commission, currency)
    values (p_program, p_data->>'external_id', v_click.id, v_click.feed_id, v_status,
      nullif(p_data->>'order_sum', '')::numeric, nullif(p_data->>'commission', '')::numeric, left(coalesce(nullif(p_data->>'currency', ''), 'RUB'), 3))
    on conflict (program_id, external_id) do nothing returning * into v_conv;
    if v_conv.id is null then select * into v_conv from gimmi_v151_biz.conversions where program_id = p_program and external_id = p_data->>'external_id'; end if;
    insert into gimmi_v151_biz.conversion_events(conversion_id, digest, status) values (v_conv.id, v_digest, v_conv.status) on conflict do nothing;
    return jsonb_build_object('ok', true, 'id', v_conv.id, 'status', v_conv.status, 'created', true, 'click', v_click.id is not null);
  end if;
  insert into gimmi_v151_biz.conversion_events(conversion_id, digest, status) values (v_conv.id, v_digest, v_status) on conflict do nothing;
  if not found then return jsonb_build_object('ok', true, 'id', v_conv.id, 'status', v_conv.status, 'duplicate', true); end if;
  v_new := case
    when v_conv.status = v_status then v_conv.status
    when v_conv.status = 'pending' then v_status
    when v_conv.status = 'approved' and v_status in ('declined', 'returned') then 'returned'
    else v_conv.status end;  -- из «отклонено»/«возврат» обратно не возвращаемся
  update gimmi_v151_biz.conversions set status = v_new,
    order_sum = coalesce(nullif(p_data->>'order_sum', '')::numeric, order_sum), commission = coalesce(nullif(p_data->>'commission', '')::numeric, commission), updated_at = now()
  where id = v_conv.id;
  return jsonb_build_object('ok', true, 'id', v_conv.id, 'status', v_new, 'changed', v_new <> v_conv.status);
end $function$;

revoke all on function public.gimmi_partners_postback_v151(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_partners_postback_v151(uuid, text, jsonb) to service_role;
