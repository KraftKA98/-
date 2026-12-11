-- Гими 125 — «Ответить на несколько»: один структурированный ответ на несколько входящих сообщений.
-- Человек отмечает до 10 входящих сообщений собеседника (личный чат или переписка по предложению), пишет ответ
-- под каждым и отправляет ОДНО сообщение. Оно создаётся прежним путём отправки (hochu_comfort_v54 → send, для
-- сотрудника магазина — gimi_deal_team_v120 → chat_send), поэтому в лимитах частоты, блокировках, уведомлениях
-- и push считается одним обычным сообщением. Текст сообщения — понятный список ответов («Ответ на 3 сообщения: 1) …»):
-- его показывают списки диалогов, поиск по переписке и прежние версии сайта.
-- Связь «исходное сообщение → ответ» лежит в закрытой схеме. Текст цитаты НЕ хранится: он читается из исходного
-- сообщения при показе (как у одиночного ответа v54). Если исходное сообщение удалено — цитата исчезает,
-- остаётся пометка «исходное сообщение удалено» и сам ответ.
-- Сервер сам проверяет: отправитель — участник этой переписки (или назначенный сотрудник магазина с задачей
-- «переписка»), пара не заблокирована, аккаунт не ограничен; каждое исходное сообщение существует, принадлежит
-- ЭТОЙ переписке и является входящим для отправителя; количество (до 10), длину ответа (до 600) и общий объём (до 1800).
-- Повтор с той же меткой отправки возвращает уже созданное сообщение и второго не создаёт.
-- Существующие таблицы, политики и функции не меняются; добавляются два триггера «после удаления» на таблицы сообщений.
-- Откат: supabase/rollback/20261222120000_gimi_multi_reply_v125_rollback.sql

create schema if not exists gimi_v125_private;
revoke all on schema gimi_v125_private from public, anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

-- Одно структурированное сообщение. token — клиентская метка отправки (повтор не создаёт дубль).
create table if not exists gimi_v125_private.multi (
  message_id uuid primary key,
  kind text not null check (kind in ('direct', 'offer')),
  context_id uuid not null,
  sender_id uuid not null references auth.users(id) on delete cascade,
  token uuid not null,
  fingerprint text not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint multi_token_v125 unique (sender_id, token)
);
create index if not exists multi_context_v125 on gimi_v125_private.multi (kind, context_id);

-- Пары «исходное сообщение → ответ». source_id обнуляется, когда исходное сообщение удалено.
create table if not exists gimi_v125_private.items (
  message_id uuid not null references gimi_v125_private.multi(message_id) on delete cascade,
  pos smallint not null check (pos between 1 and 10),
  source_id uuid,
  answer text not null check (char_length(answer) between 1 and 600),
  primary key (message_id, pos)
);
create index if not exists items_source_v125 on gimi_v125_private.items (source_id) where source_id is not null;

alter table gimi_v125_private.multi enable row level security;
alter table gimi_v125_private.items enable row level security;
revoke all on all tables in schema gimi_v125_private from public, anon, authenticated;

-- ───────────────────────── Вспомогательные функции ─────────────────────────

create or replace function gimi_v125_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

-- Удаление сообщения: структурированное сообщение теряет свои пары; цитаты удалённого сообщения обнуляются.
create or replace function gimi_v125_private.message_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text := case when tg_table_name = 'messages' then 'offer' else 'direct' end;
begin
  delete from gimi_v125_private.multi where message_id = old.id and kind = k;
  update gimi_v125_private.items i set source_id = null
    from gimi_v125_private.multi m
   where i.source_id = old.id and m.message_id = i.message_id and m.kind = k;
  return old;
end $$;

revoke all on function gimi_v125_private.as_uuid(text) from public, anon, authenticated;
revoke all on function gimi_v125_private.message_deleted() from public, anon, authenticated;

drop trigger if exists gimi_multi_v125_deleted on public.messages;
create trigger gimi_multi_v125_deleted after delete on public.messages
  for each row execute function gimi_v125_private.message_deleted();
drop trigger if exists gimi_multi_v125_deleted on public.hochu_direct_messages_v237;
create trigger gimi_multi_v125_deleted after delete on public.hochu_direct_messages_v237
  for each row execute function gimi_v125_private.message_deleted();

-- ───────────────────────── Единственная точка входа ─────────────────────────
-- Действия:
--   limits — действующие ограничения (без переписки);
--   meta   — пары «цитата → ответ» для сообщений переписки (до 200 идентификаторов за запрос);
--   check  — какие из выбранных сообщений можно цитировать (существуют, из этой переписки, входящие);
--   send   — отправить один структурированный ответ.
-- Переписка: kind = 'direct' | 'offer', context_id — id чата или предложения; сотрудник магазина может передать deal_id.
create or replace function public.gimi_multi_reply_v125(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c_items constant integer := 10;
  c_answer constant integer := 600;
  c_total constant integer := 1800;
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_kind text := v_data->>'kind';
  v_ctx uuid := gimi_v125_private.as_uuid(v_data->>'context_id');
  v_deal uuid := gimi_v125_private.as_uuid(v_data->>'deal_id');
  v_limits jsonb := jsonb_build_object('items', c_items, 'answer', c_answer, 'total', c_total);
  v_role text;
  v_seller uuid;
  v_buyer uuid;
  v_token uuid;
  v_n integer;
  v_total integer := 0;
  v_ids uuid[] := '{}'::uuid[];
  v_answers text[] := '{}'::text[];
  v_bad uuid[] := '{}'::uuid[];
  v_ok uuid[] := '{}'::uuid[];
  v_item jsonb;
  v_id uuid;
  v_text text;
  v_src jsonb;
  v_sender uuid;
  v_finger text;
  v_body text;
  v_message uuid;
  v_found gimi_v125_private.multi%rowtype;
  v_result jsonb;
  i integer;
begin
  if v_uid is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('limits', 'meta', 'check', 'send') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  if p_action = 'limits' then return v_limits; end if;

  -- ── Доступ к переписке и роль в ней ──
  if v_kind = 'direct' then
    if v_ctx is null or not hochu_comfort_private.access('direct', v_ctx, v_uid) then
      raise exception 'Переписка недоступна' using errcode = '42501';
    end if;
    v_role := 'direct';
  elsif v_kind = 'offer' then
    if v_ctx is null and v_deal is not null then
      select d.offer_id into v_ctx from public.deals d where d.id = v_deal;
    end if;
    select o.seller_id, r.buyer_id into v_seller, v_buyer
      from public.offers o join public.requests r on r.id = o.request_id where o.id = v_ctx;
    if not found then raise exception 'Переписка недоступна' using errcode = '42501'; end if;
    if v_uid in (v_seller, v_buyer) then
      if not hochu_comfort_private.access('offer', v_ctx, v_uid) then
        raise exception 'Переписка недоступна' using errcode = '42501';
      end if;
      v_role := case when v_uid = v_buyer then 'buyer' else 'seller' end;
    else
      -- Сотрудник магазина: только действующее назначение на сделку этого предложения с задачей «переписка».
      select d.id into v_deal from public.deals d
       where d.offer_id = v_ctx
         and exists (select 1 from gimi_v120_private.assigned(d.id, v_uid) q where q.id is not null and 'chat' = any(q.tasks))
       limit 1;
      if not found then raise exception 'Переписка недоступна' using errcode = '42501'; end if;
      v_role := 'staff';
    end if;
  else
    raise exception 'Переписка недоступна' using errcode = '42501';
  end if;

  -- ── Пары «цитата → ответ» для показа ──
  if p_action = 'meta' then
    if jsonb_typeof(v_data->'ids') is distinct from 'array' or jsonb_array_length(v_data->'ids') > 200 then
      raise exception 'До 200 сообщений за запрос' using errcode = '22023';
    end if;
    return jsonb_build_object('limits', v_limits, 'messages', coalesce((
      select jsonb_agg(jsonb_build_object('message_id', m.message_id, 'items', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'pos', it.pos, 'answer', it.answer,
                        'source', (select jsonb_build_object('id', s.j->>'id', 'sender_id', s.j->>'sender_id',
                                          'body', left(s.j->>'body', 240), 'long', char_length(s.j->>'body') > 240,
                                          'created_at', s.j->>'created_at')
                                     from (select hochu_comfort_private.message(v_kind, v_ctx, it.source_id) as j) s
                                    where it.source_id is not null and s.j is not null)) order by it.pos), '[]'::jsonb)
                 from gimi_v125_private.items it where it.message_id = m.message_id)))
        from gimi_v125_private.multi m
       where m.kind = v_kind and m.context_id = v_ctx
         and m.message_id in (select gimi_v125_private.as_uuid(x.value) from jsonb_array_elements_text(v_data->'ids') x)
         and hochu_comfort_private.message(v_kind, v_ctx, m.message_id) is not null), '[]'::jsonb));
  end if;

  -- ── Разбор выбранных сообщений (check — только идентификаторы, send — с ответами) ──
  if p_action = 'check' then
    if jsonb_typeof(v_data->'ids') is distinct from 'array' or jsonb_array_length(v_data->'ids') > 50 then
      raise exception 'Проверьте выбранные сообщения' using errcode = '22023';
    end if;
    for v_text in select x.value from jsonb_array_elements_text(v_data->'ids') x loop
      v_id := gimi_v125_private.as_uuid(v_text);
      if v_id is null then continue; end if;
      v_src := hochu_comfort_private.message(v_kind, v_ctx, v_id);
      v_sender := gimi_v125_private.as_uuid(v_src->>'sender_id');
      if v_src is not null and v_sender is distinct from v_uid
         and (v_role = 'direct' or (v_role = 'buyer' and v_sender <> v_buyer) or (v_role in ('seller', 'staff') and v_sender = v_buyer)) then
        v_ok := v_ok || v_id;
      else
        v_bad := v_bad || v_id;
      end if;
    end loop;
    return jsonb_build_object('limits', v_limits, 'ok', to_jsonb(v_ok), 'bad', to_jsonb(v_bad));
  end if;

  -- ── Отправка ──
  v_token := gimi_v125_private.as_uuid(v_data->>'token');
  if v_token is null then raise exception 'Не хватает метки отправки. Обновите страницу' using errcode = '22023'; end if;
  if jsonb_typeof(v_data->'items') is distinct from 'array' or jsonb_array_length(v_data->'items') < 1 then
    raise exception 'Выберите сообщения и напишите ответы' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(v_data->'items');
  if v_n > c_items then
    raise exception 'Можно ответить не больше чем на % сообщений за раз', c_items using errcode = '22023';
  end if;
  for v_item in select x.value from jsonb_array_elements(v_data->'items') x loop
    if jsonb_typeof(v_item) is distinct from 'object' then raise exception 'Проверьте выбранные сообщения' using errcode = '22023'; end if;
    v_id := gimi_v125_private.as_uuid(v_item->>'id');
    if v_id is null then raise exception 'Проверьте выбранные сообщения' using errcode = '22023'; end if;
    if v_id = any(v_ids) then raise exception 'Одно сообщение выбрано дважды. Уберите повтор' using errcode = '22023'; end if;
    v_text := btrim(regexp_replace(coalesce(v_item->>'answer', ''), E'\\r\\n?', E'\n', 'g'), E' \t\n');
    if v_text = '' then raise exception 'Напишите ответ на каждое выбранное сообщение или уберите лишнее' using errcode = '22023'; end if;
    if char_length(v_text) > c_answer then raise exception 'Каждый ответ — до % символов', c_answer using errcode = '22023'; end if;
    v_total := v_total + char_length(v_text);
    v_ids := v_ids || v_id; v_answers := v_answers || v_text;
  end loop;
  if v_total > c_total then
    raise exception 'Все ответы вместе — до % символов: они уходят одним сообщением', c_total using errcode = '22023';
  end if;
  v_finger := md5(jsonb_build_array(v_kind, v_ctx, to_jsonb(v_ids), to_jsonb(v_answers))::text);

  -- Повтор и одновременные запросы с одной меткой: второй ждёт первого и получает его сообщение.
  perform pg_advisory_xact_lock(hashtextextended('gimi125:send:' || v_uid::text || v_token::text, 0));
  select * into v_found from gimi_v125_private.multi m where m.sender_id = v_uid and m.token = v_token;
  if found then
    if v_found.fingerprint <> v_finger then
      raise exception 'Этот ответ уже отправлен с другим содержимым. Обновите переписку' using errcode = 'P0001';
    end if;
    return jsonb_build_object('id', v_found.message_id, 'duplicate', true);
  end if;

  -- Каждое исходное сообщение: есть, из этой переписки, входящее. Чужие, удалённые и свои не различаются в ответе.
  for i in 1..v_n loop
    v_src := hochu_comfort_private.message(v_kind, v_ctx, v_ids[i]);
    v_sender := gimi_v125_private.as_uuid(v_src->>'sender_id');
    if v_src is null or v_sender is not distinct from v_uid
       or not (v_role = 'direct' or (v_role = 'buyer' and v_sender <> v_buyer) or (v_role in ('seller', 'staff') and v_sender = v_buyer)) then
      raise exception 'Некоторые выбранные сообщения недоступны: они удалены или не являются входящими в этой переписке. Уберите их и повторите'
        using errcode = '42501';
    end if;
  end loop;

  v_body := 'Ответ на ' || v_n || ' ' || case when v_n = 1 then 'сообщение' when v_n between 2 and 4 then 'сообщения' else 'сообщений' end || ':';
  for i in 1..v_n loop
    v_body := v_body || E'\n' || i || ') ' || v_answers[i];
  end loop;

  -- Одно сообщение прежним путём: те же проверки доступа, блокировок, лимитов частоты, те же уведомления.
  if v_role = 'staff' then
    v_result := public.gimi_deal_team_v120('chat_send', jsonb_build_object('deal_id', v_deal, 'body', v_body, 'client_id', v_token));
    v_message := gimi_v125_private.as_uuid(v_result->>'message_id');
  else
    v_result := public.hochu_comfort_v54('send', jsonb_build_object('kind', v_kind, 'context_id', v_ctx, 'body', v_body, 'token', v_token));
    v_message := gimi_v125_private.as_uuid(v_result->>'id');
  end if;
  if v_message is null then raise exception 'Не удалось отправить сообщение. Повторите попытку' using errcode = 'P0001'; end if;

  insert into gimi_v125_private.multi (message_id, kind, context_id, sender_id, token, fingerprint)
  values (v_message, v_kind, v_ctx, v_uid, v_token, v_finger);
  insert into gimi_v125_private.items (message_id, pos, source_id, answer)
  select v_message, g, v_ids[g], v_answers[g] from generate_series(1, v_n) g;
  return jsonb_build_object('id', v_message, 'duplicate', false);
end $$;

revoke all on function public.gimi_multi_reply_v125(text, jsonb) from public, anon;
grant execute on function public.gimi_multi_reply_v125(text, jsonb) to authenticated;
