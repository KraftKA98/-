-- ГИММИ, новый аудит, п. 540: обмен с CRM (МойСклад, amoCRM, Битрикс24) — без двойных записей и потерянных сделок.
-- Обмен выключен на площадке (gimmi_v151_biz.providers.enabled = false); правка готовит базу к включению.
--   1) Отклики и сделки ставятся в очередь и тогда, когда подключение в «Ошибке» (раньше — только при «Подключено»):
--      gimmi_outbox.offer_biz, gimmi_outbox.deal_biz и прежние gimmi_v151_biz.enqueue_offer / enqueue_deal.
--      Очередь подключения в «Ошибке» не отправляется и ждёт починки (условие в due не менялось).
--   2) gimmi_biz_svc_v151:
--      state       — при переходе в «Ошибку» продавцу один раз приходит уведомление; при возврате в работу — строка в журнале;
--      outbox_fail — признак hold: запись, на которой сервис не принял токен, остаётся в очереди и попытку не тратит;
--      due         — порция набирается по кругу между подключениями, чтобы накопленное у одного не задерживало остальных.
--   3) gimmi_v151_biz.kick — предел возраста: запись, ждавшая больше 14 дней, снимается с очереди («не ушло»), в журнале —
--      сколько таких; продавец может отправить их заново.
--   4) gimmi_biz_integration_v151, действие retry («Отправить заново») — попытки не обнуляются до нуля: перед новой отправкой
--      запись ищется в CRM (иначе после потерянного ответа получилась бы вторая запись); срок ожидания отсчитывается заново.
-- Данные и столбцы не меняются, блокировок таблиц нет. Совместимо с уже развёрнутой функцией gimmi-integrations-v151
-- (новый признак hold она не передаёт — поведение для неё прежнее).
-- Откат: supabase/rollback/20270121040300_gimmi_crm_queue_rollback.sql (прежние тела семи функций).

CREATE OR REPLACE FUNCTION gimmi_outbox.offer_biz(n offers)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
  select i.id, 'offer', n.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
  where i.seller_id = n.seller_id and p.enabled and i.active and i.status in ('ok', 'error') and i.provider in ('amocrm', 'bitrix24')
    and coalesce((i.config->>'export')::boolean, false)
  on conflict (integration_id, kind, ref_id) do nothing;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_outbox.deal_biz(n deals)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
  select i.id, 'deal', n.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
  where i.seller_id = n.seller_id and p.enabled and i.active and i.status in ('ok', 'error')
    and ((i.provider in ('amocrm', 'bitrix24') and coalesce((i.config->>'export')::boolean, false))
      or (i.provider in ('moysklad', 'onec') and coalesce((i.config->>'orders')::boolean, false)))
  on conflict (integration_id, kind, ref_id) do nothing;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_biz.enqueue_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  begin
    insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
    select i.id, 'offer', new.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
    where i.seller_id = new.seller_id and p.enabled and i.active and i.status in ('ok', 'error') and i.provider in ('amocrm', 'bitrix24')
      and coalesce((i.config->>'export')::boolean, false)
    on conflict (integration_id, kind, ref_id) do nothing;
  exception when others then raise warning 'gimmi biz v151 enqueue_offer: %', sqlerrm;
  end;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_biz.enqueue_deal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  begin
    insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id)
    select i.id, 'deal', new.id from gimmi_v151_biz.integrations i join gimmi_v151_biz.providers p on p.provider = i.provider
    where i.seller_id = new.seller_id and p.enabled and i.active and i.status in ('ok', 'error')
      and ((i.provider in ('amocrm', 'bitrix24') and coalesce((i.config->>'export')::boolean, false))
        or (i.provider in ('moysklad', 'onec') and coalesce((i.config->>'orders')::boolean, false)))
    on conflict (integration_id, kind, ref_id) do nothing;
  exception when others then raise warning 'gimmi biz v151 enqueue_deal: %', sqlerrm;
  end;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_biz_svc_v151(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v gimmi_v151_biz.integrations; v_id uuid := nullif(p_data->>'id', '')::uuid; v_user uuid := nullif(p_data->>'user', '')::uuid;
  v_prov text := p_data->>'provider'; v_run bigint; v_n integer; v_res jsonb; v_cap integer := 50000; v_have integer; v_token text; r gimmi_v151_biz.outbox; v_was text; v_hold boolean;
begin
  perform gimmi_v151_biz.service_only();
  if p_action = 'tick_auth' then
    return jsonb_build_object('ok', exists (select 1 from gimmi_v151_biz.settings where tick_token = coalesce(p_data->>'token', '') and char_length(tick_token) >= 32));
  elsif p_action = 'prepare' then
    -- Первое сохранение подключения. Сервис должен быть включён на площадке; аккаунт — активен.
    if v_user is null or not exists (select 1 from auth.users where id = v_user) or exists (select 1 from public.hochu_suspensions where user_id = v_user)
       or exists (select 1 from hochu_deletion_private.markers where user_id = v_user) then
      raise exception 'Аккаунт недоступен' using errcode = '42501';
    end if;
    if not coalesce((select enabled from gimmi_v151_biz.providers where provider = v_prov), false) then raise exception 'Подключение этого сервиса пока недоступно' using errcode = '55000'; end if;
    insert into gimmi_v151_biz.integrations(seller_id, provider, config) values (v_user, v_prov, gimmi_v151_biz.clean_config(v_prov, p_data->'config'))
    on conflict (seller_id, provider) do update set config = gimmi_v151_biz.integrations.config || excluded.config, updated_at = now()
    returning * into v;
    return jsonb_build_object('id', v.id, 'config', v.config);
  elsif p_action = 'get' then
    -- Подключение продавца: для действий из кабинета (проверка, синхронизация).
    select * into v from gimmi_v151_biz.integrations where seller_id = v_user and provider = v_prov;
    if v.id is null then return jsonb_build_object('ok', false); end if;
    return jsonb_build_object('ok', true, 'id', v.id, 'provider', v.provider, 'config', v.config, 'active', v.active, 'status', v.status,
      'enabled', (select enabled from gimmi_v151_biz.providers where provider = v.provider), 'token_expires_at', v.token_expires_at, 'has_secret', v.secret_ref is not null or v.secret_enc is not null);
  elsif p_action = 'sync_claim' then
    -- «Синхронизировать сейчас» не чаще раза в 10 минут на подключение.
    update gimmi_v151_biz.integrations set sync_requested_at = now()
    where seller_id = v_user and provider = v_prov and (sync_requested_at is null or sync_requested_at < now() - interval '10 minutes') returning * into v;
    return jsonb_build_object('ok', v.id is not null);
  elsif p_action = 'secret_put' then
    return jsonb_build_object('mode', gimmi_v151_biz.secret_put(v_id, p_data->>'secret', p_data->>'key', p_data->>'mask'));
  elsif p_action = 'secret_get' then
    return jsonb_build_object('secret', gimmi_v151_biz.secret_get(v_id, p_data->>'key'));
  elsif p_action = 'state' then
    select status into v_was from gimmi_v151_biz.integrations where id = v_id for update;
    update gimmi_v151_biz.integrations set
      status = coalesce(p_data->>'status', status),
      last_check_at = case when p_data ? 'checked' then now() else last_check_at end,
      last_error = case when p_data ? 'error' then left(coalesce(p_data->>'error', ''), 300) else last_error end,
      config = config || gimmi_v151_biz.clean_config(provider, p_data->'config'),
      token_expires_at = case when p_data ? 'token_expires_at' then nullif(p_data->>'token_expires_at', '')::timestamptz else token_expires_at end,
      updated_at = now()
    where id = v_id returning * into v;
    if p_data ? 'log' then perform gimmi_v151_biz.log(v_id, coalesce(p_data->>'level', 'info'), p_data->>'log'); end if;
    -- Новый аудит, п. 540: подключение перешло в «Ошибку» — продавец узнаёт об этом один раз (на каждый такой переход).
    -- Пока оно в «Ошибке», повторные проверки новых уведомлений не создают.
    if v.id is not null and v.status = 'error' and v_was is distinct from 'error' then
      begin
        insert into public.notifications (recipient_id, title, body)
        select v.seller_id, 'Обмен с ' || p.title || ' остановился',
          'Подключение перешло в «Ошибку»' || case when v.last_error <> '' then ': ' || rtrim(left(v.last_error, 200), '. ') else '' end
          || '. Открой «Интеграции» в кабинете продавца, обнови доступ и нажми «Проверить». Новые отклики и сделки ждут в очереди до 14 дней и уйдут сами, когда подключение заработает.'
        from gimmi_v151_biz.providers p where p.provider = v.provider;
      exception when others then raise warning 'gimmi biz: уведомление о сбое обмена не создано: %', sqlerrm;
      end;
    elsif v.id is not null and v.status = 'ok' and v_was = 'error' then
      select count(*) into v_n from gimmi_v151_biz.outbox where integration_id = v.id and state = 'pending';
      if v_n > 0 then perform gimmi_v151_biz.log(v.id, 'info', 'Подключение снова работает. В очереди записей: ' || v_n || ' — отправим по порядку'); end if;
    end if;
    return jsonb_build_object('ok', v.id is not null, 'item', gimmi_v151_biz.view(v));
  elsif p_action = 'log' then
    perform gimmi_v151_biz.log(v_id, coalesce(p_data->>'level', 'info'), p_data->>'message');
    return jsonb_build_object('ok', true);
  elsif p_action = 'stock_begin' then
    select coalesce(max(run_id), 0) + 1 into v_run from gimmi_v151_biz.stock where integration_id = v_id;
    return jsonb_build_object('run', v_run);
  elsif p_action = 'stock_upsert' then
    select * into v from gimmi_v151_biz.integrations where id = v_id;
    select count(*) into v_have from gimmi_v151_biz.stock where integration_id = v_id;
    with src as (
      select distinct on (left(x->>'ext_id', 120)) left(x->>'ext_id', 120) ext_id, left(btrim(x->>'name'), 300) name, left(coalesce(x->>'article', ''), 120) article,
        case when (x->>'price') ~ '^[0-9]+(\.[0-9]+)?$' then round((x->>'price')::numeric, 2) end price,
        case when (x->>'quantity') ~ '^-?[0-9]+(\.[0-9]+)?$' then round((x->>'quantity')::numeric, 3) end quantity
      from jsonb_array_elements(coalesce(p_data->'items', '[]'::jsonb)) x
      where coalesce(x->>'ext_id', '') <> '' and char_length(btrim(coalesce(x->>'name', ''))) between 1 and 300)
    insert into gimmi_v151_biz.stock(integration_id, seller_id, ext_id, name, article, price, quantity, run_id)
    select v_id, v.seller_id, s.ext_id, s.name, s.article, s.price, s.quantity, coalesce((p_data->>'run')::bigint, 0) from src s
    where exists (select 1 from gimmi_v151_biz.stock t where t.integration_id = v_id and t.ext_id = s.ext_id) or v_have < v_cap
    on conflict (integration_id, ext_id) do update set name = excluded.name, article = case when excluded.article <> '' then excluded.article else gimmi_v151_biz.stock.article end,
      price = coalesce(excluded.price, gimmi_v151_biz.stock.price), quantity = coalesce(excluded.quantity, gimmi_v151_biz.stock.quantity),
      run_id = excluded.run_id, updated_at = now();
    get diagnostics v_n = row_count;
    return jsonb_build_object('stored', v_n);
  elsif p_action = 'stock_finish' then
    v_n := 0;
    if coalesce((p_data->>'ok')::boolean, false) and coalesce((p_data->>'full')::boolean, true) then
      delete from gimmi_v151_biz.stock where integration_id = v_id and run_id <> (p_data->>'run')::bigint;
      get diagnostics v_n = row_count;
    end if;
    update gimmi_v151_biz.integrations set last_sync_at = case when (p_data->>'ok')::boolean then now() else last_sync_at end,
      sync_stats = coalesce(p_data->'stats', '{}'::jsonb) || jsonb_build_object('removed', v_n), updated_at = now() where id = v_id;
    perform gimmi_v151_biz.log(v_id, case when (p_data->>'ok')::boolean then 'info' else 'error' end, p_data->>'message');
    return jsonb_build_object('ok', true, 'removed', v_n);
  elsif p_action = 'due' then
    -- Что сделать в фоне: выгрузка из очереди (порция) и плановый импорт остатков.
    return jsonb_build_object(
      -- Новый аудит, п. 540: после долгого сбоя очередь одного продавца не занимает всю порцию — записи берутся по кругу,
      -- по одной с каждого подключения (внутри подключения — старые раньше). Подключение в «Ошибке» в порцию не попадает.
      'outbox', coalesce((select jsonb_agg(o.id order by o.turn, o.next_at, o.id) from (select o.id, o.next_at,
            row_number() over (partition by o.integration_id order by o.next_at, o.id) as turn
          from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id
          join gimmi_v151_biz.providers p on p.provider = i.provider
          where o.state = 'pending' and o.next_at <= now() and i.active and i.status = 'ok' and p.enabled and i.provider in ('amocrm', 'bitrix24', 'moysklad')
          order by turn, o.next_at, o.id limit least(coalesce((p_data->>'limit')::integer, 20), 50)) o), '[]'::jsonb),
      'imports', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'user', i.seller_id, 'provider', i.provider)) from (select i.* from gimmi_v151_biz.integrations i
          join gimmi_v151_biz.providers p on p.provider = i.provider join gimmi_v151_biz.settings s on true
          where p.enabled and i.active and i.status = 'ok' and i.provider = 'moysklad' and coalesce((i.config->>'import')::boolean, false)
            and (i.last_sync_at is null or i.last_sync_at < now() - s.import_every or i.sync_requested_at > coalesce(i.last_sync_at, '-infinity'))
          order by i.last_sync_at nulls first limit 3) i), '[]'::jsonb));
  elsif p_action = 'outbox_take' then
    -- Берём запись «в работу» на 10 минут (повторный параллельный вызов её не возьмёт).
    update gimmi_v151_biz.outbox o set attempts = o.attempts + 1, next_at = now() + interval '10 minutes'
    where o.id = (p_data->>'outbox')::bigint and o.state = 'pending' and o.next_at <= now() returning * into r;
    if r.id is null then return jsonb_build_object('ok', false); end if;
    select * into v from gimmi_v151_biz.integrations where id = r.integration_id;
    v_res := gimmi_v151_biz.payload(r);
    if v_res is null then
      update gimmi_v151_biz.outbox set state = 'done', done_at = now(), last_error = 'объект удалён' where id = r.id;
      return jsonb_build_object('ok', false, 'skipped', true);
    end if;
    return jsonb_build_object('ok', true, 'id', v.id, 'user', v.seller_id, 'provider', v.provider, 'config', v.config, 'attempt', r.attempts, 'payload', v_res);
  elsif p_action = 'outbox_done' then
    update gimmi_v151_biz.outbox set state = 'done', done_at = now(), ext_id = left(coalesce(p_data->>'ext_id', ''), 100), last_error = ''
    where id = (p_data->>'outbox')::bigint returning integration_id into v_id;
    if v_id is not null then perform gimmi_v151_biz.log(v_id, 'info', p_data->>'message'); end if;
    return jsonb_build_object('ok', v_id is not null);
  elsif p_action = 'outbox_fail' then
    -- Новый аудит, п. 540: hold — запись не виновата (сервис не принял токен): попытка не тратится, запись остаётся в очереди
    -- и уйдёт, когда подключение снова заработает.
    v_hold := coalesce((p_data->>'hold')::boolean, false);
    update gimmi_v151_biz.outbox set last_error = left(coalesce(p_data->>'error', ''), 300),
      attempts = case when v_hold then greatest(attempts - 1, 0) else attempts end,
      state = case when v_hold or (coalesce((p_data->>'retry')::boolean, true) and attempts < 6) then 'pending' else 'failed' end,
      next_at = case when v_hold then now() else now() + case when (p_data->>'retry_after_ms') ~ '^[0-9]{1,9}$' then greatest(make_interval(secs => (p_data->>'retry_after_ms')::numeric / 1000), gimmi_v151_biz.backoff(attempts)) else gimmi_v151_biz.backoff(attempts) end end
    where id = (p_data->>'outbox')::bigint returning * into r;
    if r.id is not null then perform gimmi_v151_biz.log(r.integration_id, case when r.state = 'failed' then 'error' else 'warn' end,
      coalesce(p_data->>'message', 'Не отправлено') || case when r.state = 'failed' then ' — попытки исчерпаны' when v_hold then ' — отправим, когда подключение заработает' else ' — повторим позже' end); end if;
    return jsonb_build_object('ok', r.id is not null, 'state', r.state);
  elsif p_action = 'onec_auth' then
    -- Вход 1С: логин/пароль из кабинета (Basic) или кука сессии обмена.
    if coalesce(p_data->>'session', '') <> '' then
      select i.* into v from gimmi_v151_biz.onec_sessions s join gimmi_v151_biz.integrations i on i.id = s.integration_id
      where s.token = p_data->>'session' and s.expires_at > now();
    else
      select * into v from gimmi_v151_biz.integrations where onec_login = p_data->>'login' and onec_hash is not null and onec_hash = extensions.crypt(coalesce(p_data->>'password', ''), onec_hash);
    end if;
    if v.id is null or not v.active or not (select enabled from gimmi_v151_biz.providers where provider = 'onec') then return jsonb_build_object('ok', false); end if;
    v_token := null;
    if coalesce(p_data->>'session', '') = '' then
      delete from gimmi_v151_biz.onec_sessions where expires_at < now();
      v_token := encode(extensions.gen_random_bytes(24), 'hex');
      insert into gimmi_v151_biz.onec_sessions(token, integration_id) values (v_token, v.id);
      update gimmi_v151_biz.integrations set status = 'ok', last_check_at = now(), last_error = '' where id = v.id;
    end if;
    return jsonb_build_object('ok', true, 'id', v.id, 'config', v.config, 'session', v_token);
  elsif p_action = 'onec_file' then
    if (select coalesce(sum(octet_length(data)), 0) from gimmi_v151_biz.onec_files where integration_id = v_id) > 16 * 1024 * 1024 then
      raise exception 'Файл обмена больше 16 МБ' using errcode = '54000';
    end if;
    insert into gimmi_v151_biz.onec_files(integration_id, filename, part, data)
    values (v_id, p_data->>'filename', coalesce((select max(part) + 1 from gimmi_v151_biz.onec_files where integration_id = v_id and filename = p_data->>'filename'), 0), decode(p_data->>'b64', 'base64'));
    return jsonb_build_object('ok', true);
  elsif p_action = 'onec_take' then
    -- Склеенный файл для разбора; после чтения куски удаляются.
    select encode(string_agg(data, ''::bytea order by part), 'base64') into v_token from gimmi_v151_biz.onec_files where integration_id = v_id and filename = p_data->>'filename';
    delete from gimmi_v151_biz.onec_files where integration_id = v_id and filename = p_data->>'filename';
    return jsonb_build_object('b64', coalesce(v_token, ''));
  elsif p_action = 'onec_orders' then
    -- Заказы для 1С (mode=query). Отданные помечаются на час; после mode=success — «выгружено», без подтверждения — отдадим снова.
    v_res := coalesce((select jsonb_agg(gimmi_v151_biz.payload(o) order by o.id) from gimmi_v151_biz.outbox o
      where o.id in (select x.id from gimmi_v151_biz.outbox x where x.integration_id = v_id and x.kind = 'deal' and x.state = 'pending' and x.next_at <= now() order by x.id limit 100)), '[]'::jsonb);
    update gimmi_v151_biz.outbox set next_at = now() + interval '1 hour', attempts = attempts + 1
    where id in (select x.id from gimmi_v151_biz.outbox x where x.integration_id = v_id and x.kind = 'deal' and x.state = 'pending' and x.next_at <= now() order by x.id limit 100);
    return jsonb_build_object('orders', v_res);
  elsif p_action = 'onec_orders_done' then
    update gimmi_v151_biz.outbox set state = 'done', done_at = now() where integration_id = v_id and kind = 'deal' and state = 'pending' and next_at > now();
    get diagnostics v_n = row_count;
    if v_n > 0 then perform gimmi_v151_biz.log(v_id, 'info', '1С забрала заказов: ' || v_n); end if;
    return jsonb_build_object('ok', true, 'n', v_n);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_biz.kick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gimmi_v151_biz.settings;
begin
  delete from gimmi_v151_biz.events where at < now() - interval '90 days';
  delete from gimmi_v151_biz.onec_sessions where expires_at < now();
  delete from gimmi_v151_biz.onec_files where at < now() - interval '1 day';
  -- Новый аудит, п. 540: предел возраста очереди. Запись, которая ждала отправки в CRM больше 14 дней (подключение всё это
  -- время не работало), снимается с очереди и остаётся в счётчике «не ушло» — продавец может отправить её кнопкой
  -- «Отправить заново». Заказы для 1С не трогаем: 1С забирает их сама. Запись «в работе» (next_at впереди) не трогаем.
  with old as (
    update gimmi_v151_biz.outbox o set state = 'failed', last_error = 'ждала отправки больше 14 дней'
    from gimmi_v151_biz.integrations i
    where i.id = o.integration_id and i.provider <> 'onec' and o.state = 'pending' and o.created_at < now() - interval '14 days' and o.next_at <= now()
    returning o.integration_id)
  insert into gimmi_v151_biz.events(integration_id, level, message)
  select integration_id, 'error', 'Не отправлено записей: ' || count(*) || ' — ждали в очереди больше 14 дней. Отправить их можно кнопкой «Отправить заново»' from old group by 1;
  if not exists (select 1 from gimmi_v151_biz.providers where enabled) then return; end if;
  if not exists (select 1 from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where o.state = 'pending' and o.next_at <= now() and i.active and i.status = 'ok' and i.provider <> 'onec')
     and not exists (select 1 from gimmi_v151_biz.integrations i, gimmi_v151_biz.settings st where i.provider = 'moysklad' and i.active and i.status = 'ok'
                     and coalesce((i.config->>'import')::boolean, false) and (i.last_sync_at is null or i.last_sync_at < now() - st.import_every or i.sync_requested_at > coalesce(i.last_sync_at, '-infinity'))) then
    return;
  end if;
  select * into s from gimmi_v151_biz.settings;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
      using s.function_url, jsonb_build_object('Content-Type', 'application/json', 'x-gimmi-tick', s.tick_token), '{"action":"tick"}'::jsonb;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_biz_integration_v151(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); v gimmi_v151_biz.integrations; v_prov text := p_data->>'provider'; v_pass text; v_before bigint;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  select * into v from gimmi_v151_biz.integrations where seller_id = v_uid and provider = v_prov;
  if p_action = 'events' then
    if v.id is null then return jsonb_build_object('events', '[]'::jsonb); end if;
    v_before := nullif(p_data->>'before', '')::bigint;
    return jsonb_build_object('events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'level', e.level, 'message', e.message) order by e.id desc)
      from (select * from gimmi_v151_biz.events e where e.integration_id = v.id and (v_before is null or e.id < v_before) order by e.id desc limit 30) e), '[]'::jsonb));
  end if;
  if v.id is null then raise exception 'Подключение не найдено' using errcode = 'P0002'; end if;
  if p_action = 'config' then
    update gimmi_v151_biz.integrations set config = config || gimmi_v151_biz.clean_config(v.provider, p_data->'config'), updated_at = now() where id = v.id returning * into v;
    perform gimmi_v151_biz.log(v.id, 'info', 'Настройки сохранены');
  elsif p_action in ('pause', 'resume') then
    update gimmi_v151_biz.integrations set active = (p_action = 'resume'), updated_at = now() where id = v.id returning * into v;
    perform gimmi_v151_biz.log(v.id, 'info', case when p_action = 'pause' then 'Синхронизация на паузе' else 'Синхронизация возобновлена' end);
  elsif p_action = 'forget' then
    perform gimmi_v151_biz.secret_drop(v.id);
    update gimmi_v151_biz.integrations set status = 'off', onec_login = null, onec_hash = null, updated_at = now() where id = v.id returning * into v;
    delete from gimmi_v151_biz.onec_sessions where integration_id = v.id;
    perform gimmi_v151_biz.log(v.id, 'warn', 'Токен удалён. Обмен остановлен');
  elsif p_action = 'delete' then
    perform gimmi_v151_biz.secret_drop(v.id);
    delete from gimmi_v151_biz.integrations where id = v.id;
    return jsonb_build_object('ok', true, 'deleted', true);
  elsif p_action = 'retry' then
    -- Новый аудит, п. 540: запись, которую уже пробовали отправить, перед новой попыткой ищется в CRM (attempts остаётся 1,
    -- следующая попытка — вторая); срок ожидания в очереди отсчитывается заново.
    update gimmi_v151_biz.outbox set state = 'pending', attempts = least(attempts, 1), next_at = now(), created_at = now(), last_error = '' where integration_id = v.id and state = 'failed';
    perform gimmi_v151_biz.log(v.id, 'info', 'Неотправленные записи поставлены в очередь заново');
  elsif p_action = 'sync' then
    if v.sync_requested_at > now() - interval '10 minutes' then raise exception 'Синхронизация уже запрошена — подожди 10 минут' using errcode = '55000'; end if;
    update gimmi_v151_biz.integrations set sync_requested_at = now() where id = v.id returning * into v;
  elsif p_action = 'onec_credentials' then
    if v.provider <> 'onec' then raise exception 'Только для 1С' using errcode = '22023'; end if;
    if not (select enabled from gimmi_v151_biz.providers where provider = 'onec') then raise exception 'Подключение 1С пока недоступно' using errcode = '55000'; end if;
    v_pass := encode(extensions.gen_random_bytes(12), 'base64');
    v_pass := translate(v_pass, '+/=', 'xyz');
    update gimmi_v151_biz.integrations set onec_login = coalesce(onec_login, 'g' || encode(extensions.gen_random_bytes(5), 'hex')),
      onec_hash = extensions.crypt(v_pass, extensions.gen_salt('bf', 8)), secret_mask = '••••' || right(v_pass, 3), secret_set_at = now(), updated_at = now()
      where id = v.id returning * into v;
    perform gimmi_v151_biz.log(v.id, 'info', 'Выданы новые логин и пароль для обмена с 1С');
    -- Пароль показывается один раз; в базе — только его хеш.
    return jsonb_build_object('ok', true, 'item', gimmi_v151_biz.view(v), 'login', v.onec_login, 'password', v_pass);
  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true, 'item', gimmi_v151_biz.view(v));
end $function$;

revoke all on function gimmi_outbox.offer_biz(public.offers) from public, anon, authenticated;
revoke all on function gimmi_outbox.deal_biz(public.deals) from public, anon, authenticated;
revoke all on function gimmi_v151_biz.enqueue_offer() from public, anon, authenticated;
revoke all on function gimmi_v151_biz.enqueue_deal() from public, anon, authenticated;
revoke all on function gimmi_v151_biz.kick() from public, anon, authenticated;
revoke all on function public.gimmi_biz_svc_v151(text, jsonb) from public, anon, authenticated;
grant execute on function public.gimmi_biz_svc_v151(text, jsonb) to service_role;
revoke all on function public.gimmi_biz_integration_v151(text, jsonb) from public, anon;
grant execute on function public.gimmi_biz_integration_v151(text, jsonb) to authenticated;
