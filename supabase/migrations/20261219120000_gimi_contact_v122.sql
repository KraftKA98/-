-- Гими 122 — одна кнопка «Связаться»: какие способы связи доступны текущему пользователю и почему нет.
-- Одна функция только для чтения (STABLE: движок сам запрещает ей любые записи). Она ничего не создаёт и не меняет
-- и НИКОГДА не возвращает номер телефона — только признак «номер можно запросить».
-- Сами действия остаются прежними и проверяются прежними функциями:
--   переписка по предложению — public.messages (политики участников, hochu_workspace_private.guard_contact);
--   личный чат               — public.hochu_direct_chat_open_v237 (существующий чат пары или новый, лимит 10 за 24 часа);
--   звонок через сайт        — public.hochu_calls_v38('start', …);
--   номер телефона           — public.hochu_phone_v39('contact', …) — только участнику переписки и только по явному запросу;
--   переписка сотрудника     — public.gimi_deal_team_v120('chat_send' / 'chat_list', …).
-- Причины недоступности здесь повторяют проверки этих функций (в том же порядке), чтобы подсказка в меню
-- совпадала с тем, что сервер ответит на само действие.
-- Существующие таблицы, политики и функции не меняются. Откат: supabase/rollback/20261219120000_gimi_contact_v122_rollback.sql

create or replace function public.gimi_contact_v122(p_kind text, p_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  v_id uuid;
  v_peer uuid;
  v_role text;                 -- buyer | seller | staff | user
  v_thread_kind text;          -- offer | direct | team
  v_thread_id uuid;            -- предложение | личный чат | сделка (для сотрудника)
  v_offer uuid; v_buyer uuid; v_seller uuid; v_deal uuid; v_request uuid;
  v_hidden boolean := false;
  v_note text;
  v_tasks text[];
  v_blocked boolean; v_peer_restricted boolean; v_pair_ok boolean;
  v_message jsonb; v_call jsonb; v_phone jsonb;
  v_count integer; v_at timestamptz; v_now timestamptz := clock_timestamp();
  v_args text[]; v_cap integer; v_window timestamptz;
  v_contact record;
begin
  if a is null or not public.hochu_account_active_v10() then
    raise exception 'Аккаунт недоступен или ограничен: связь с другими пользователями закрыта' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('user', 'chat', 'request', 'offer', 'deal')
     or p_id is null or p_id !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'Некорректный запрос способа связи' using errcode = '22023';
  end if;
  v_id := p_id::uuid;

  -- ── С кем и в какой переписке: всё берётся из базы, клиент передаёт только идентификатор карточки ──
  if p_kind = 'user' then
    if v_id = a then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
    if not exists (select 1 from public.profiles p where p.id = v_id) then
      return jsonb_build_object('ok', false, 'reason', 'user_unavailable');
    end if;
    v_peer := v_id; v_role := 'user'; v_thread_kind := 'direct';

  elsif p_kind = 'chat' then
    -- Открытый личный чат: собеседник определяется по самому чату, чужой чат отвечает как несуществующий.
    select case when c.user_low = a then c.user_high else c.user_low end into v_peer
      from public.hochu_direct_chats_v237 c where c.id = v_id and a in (c.user_low, c.user_high);
    if v_peer is null then
      raise exception 'Переписка недоступна: вы не участник этого диалога' using errcode = '42501';
    end if;
    v_role := 'user'; v_thread_kind := 'direct';

  elsif p_kind = 'request' then
    select r.id, r.buyer_id, r.is_hidden,
           case when r.status <> 'open' or (r.expires_at is not null and r.expires_at <= v_now) then 'wish_closed' end
      into v_request, v_buyer, v_hidden, v_note
      from public.requests r where r.id = v_id;
    if v_request is not null and v_buyer = a then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
    select o.id into v_offer from public.offers o where o.request_id = v_id and o.seller_id = a;
    if v_offer is not null then
      -- У продавца уже есть предложение по этому желанию: продолжаем ту же переписку.
      v_peer := v_buyer; v_role := 'seller'; v_thread_kind := 'offer'; v_thread_id := v_offer; v_note := null;
    else
      -- Скрытое, удалённое и несуществующее желание отвечают одинаково: покупателя по нему не узнать.
      if v_request is null or (v_hidden and not public.hochu_is_admin()) then
        return jsonb_build_object('ok', false, 'reason', 'wish_unavailable');
      end if;
      v_peer := v_buyer; v_role := 'user'; v_thread_kind := 'direct';
    end if;

  else
    if p_kind = 'offer' then
      select o.id, o.seller_id, r.buyer_id, r.is_hidden into v_offer, v_seller, v_buyer, v_hidden
        from public.offers o join public.requests r on r.id = o.request_id where o.id = v_id;
      select d.id into v_deal from public.deals d where d.offer_id = v_offer limit 1;
    else
      select d.id, d.offer_id, d.seller_id, d.buyer_id, coalesce(r.is_hidden, false) into v_deal, v_offer, v_seller, v_buyer, v_hidden
        from public.deals d left join public.requests r on r.id = d.request_id where d.id = v_id;
    end if;
    if v_offer is not null and a = v_buyer then
      v_peer := v_seller; v_role := 'buyer'; v_thread_kind := 'offer'; v_thread_id := v_offer;
    elsif v_offer is not null and a = v_seller then
      v_peer := v_buyer; v_role := 'seller'; v_thread_kind := 'offer'; v_thread_id := v_offer;
    else
      -- Сотрудник магазина, назначенный на сделку (v120): действует только пока назначение действительно.
      if v_deal is not null then
        select t.tasks into v_tasks from gimi_v120_private.assigned(v_deal, a) t where t.id is not null;
      end if;
      if v_tasks is null then
        -- Чужая или несуществующая переписка: одинаковый отказ, без подробностей.
        raise exception 'Переписка недоступна: вы не участник этого диалога' using errcode = '42501';
      end if;
      v_peer := v_buyer; v_role := 'staff'; v_thread_kind := 'team'; v_thread_id := v_deal;
    end if;
  end if;

  if v_thread_kind = 'direct' then
    select c.id into v_thread_id from public.hochu_direct_chats_v237 c
     where c.user_low = least(a, v_peer) and c.user_high = greatest(a, v_peer);
  end if;

  -- ── Общие ограничения пары: те же, что в hochu_calls_private.allowed_pair и guard_contact ──
  v_blocked := hochu_workspace_private.blocked(a, v_peer) or not exists (select 1 from auth.users u where u.id = v_peer);
  v_peer_restricted := exists (select 1 from public.hochu_suspensions s where s.user_id = v_peer);
  v_pair_ok := not v_blocked and not v_peer_restricted;

  -- ── Сотрудник магазина: только переписка сделки в пределах назначенных задач ──
  if v_role = 'staff' then
    v_message := case
      when not ('chat' = any(v_tasks)) then jsonb_build_object('available', false, 'reason', 'staff_no_chat')
      when v_hidden or not hochu_calls_private.allowed_pair(v_seller, v_buyer) or hochu_workspace_private.blocked(a, v_buyer)
        then jsonb_build_object('available', false, 'reason', 'blocked')
      else jsonb_build_object('available', true) end;
    return jsonb_build_object('ok', true, 'kind', p_kind, 'role', v_role,
      'peer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_peer), 'Покупатель'),
      'thread', jsonb_build_object('kind', 'team', 'id', v_thread_id),
      'message', v_message,
      'call', jsonb_build_object('available', false, 'reason', 'staff_only_chat'),
      'phone', jsonb_build_object('available', false, 'reason', 'staff_only_chat'));
  end if;

  -- ── Написать сообщение ──
  if v_thread_kind = 'offer' then
    -- Читать переписку участник может всегда; отправку при блокировке отклоняет guard_contact.
    v_message := case when v_blocked then jsonb_build_object('available', false, 'reason', 'blocked', 'can_read', true)
                      else jsonb_build_object('available', true) end;
  elsif v_peer_restricted then
    v_message := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif v_blocked then
    v_message := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_thread_id is not null then
    v_message := jsonb_build_object('available', true);
  else
    -- Нового диалога ещё нет: действует лимит hochu_direct_chat_open_v237 — 10 новых диалогов за 24 часа.
    select count(*), min(c.created_at) into v_count, v_at from public.hochu_direct_chats_v237 c
     where c.created_at > now() - interval '24 hours' and (c.user_low = a or c.user_high = a);
    v_message := case when v_count >= 10
      then jsonb_build_object('available', false, 'reason', 'dialog_limit', 'retry_at', v_at + interval '24 hours')
      else jsonb_build_object('available', true, 'new_dialog', true) end;
  end if;

  -- ── Позвонить через сайт: порядок проверок как в hochu_calls_private.api('start') ──
  if v_thread_id is null then
    v_call := jsonb_build_object('available', false, 'reason', 'need_dialog');
  elsif v_blocked then
    v_call := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_peer_restricted then
    v_call := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif not coalesce((select f.incoming from hochu_calls_private.preferences f where f.user_id = v_peer), true) then
    v_call := jsonb_build_object('available', false, 'reason', 'incoming_off');
  elsif exists (
      -- Занятость считается только по действующим вызовам: устаревшие сервер снимает сам при следующем обращении.
      select 1 from hochu_calls_private.slots s join hochu_calls_private.calls c on c.id = s.call_id
       where s.user_id in (a, v_peer) and c.state in ('ringing', 'accepted')
         and c.created_at >= v_now - interval '2 hours'
         and not (c.state = 'ringing' and c.created_at < v_now - interval '45 seconds')
         and not (c.state = 'accepted' and (c.caller_seen < v_now - interval '60 seconds' or c.callee_seen < v_now - interval '60 seconds'))
         and hochu_calls_private.allowed_pair(c.caller_id, c.callee_id)) then
    v_call := jsonb_build_object('available', false, 'reason', 'busy');
  else
    -- Лимит вызовов: 5 за 10 минут (hochu_calls_private.api) …
    select count(*), min(x.created_at) into v_count, v_at from (
      select c.created_at from hochu_calls_private.calls c
       where c.caller_id = a and c.created_at > v_now - interval '10 minutes' order by c.created_at desc limit 5) x;
    if v_count >= 5 then
      v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_at + interval '10 minutes');
    else
      -- … и общий ограничитель частоты на таблице вызовов (триггер launch_call_v62: в минуту и в час).
      select string_to_array(encode(t.tgargs, 'escape'), '\000') into v_args from pg_catalog.pg_trigger t
       where t.tgrelid = 'hochu_calls_private.calls'::regclass and t.tgname = 'launch_call_v62' and not t.tgisinternal;
      if v_args is not null and v_args[1] is not null and v_args[2] ~ '^[0-9]+$' and v_args[3] ~ '^[0-9]+$' then
        v_cap := v_args[2]::integer; v_window := to_timestamp(floor(extract(epoch from v_now) / 60) * 60);
        if exists (select 1 from gimi_launch_private.rate_windows w where w.actor = a and w.kind = v_args[1] and w.seconds = 60 and w.window_at = v_window and w.used >= v_cap) then
          v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_window + interval '60 seconds');
        else
          v_cap := v_args[3]::integer; v_window := to_timestamp(floor(extract(epoch from v_now) / 3600) * 3600);
          if exists (select 1 from gimi_launch_private.rate_windows w where w.actor = a and w.kind = v_args[1] and w.seconds = 3600 and w.window_at = v_window and w.used >= v_cap) then
            v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_window + interval '3600 seconds');
          end if;
        end if;
      end if;
      v_call := coalesce(v_call, jsonb_build_object('available', true));
    end if;
  end if;

  -- ── Позвонить по телефону: те же условия, что в hochu_calls_private.phone_api_v39('contact'); номер не читается ──
  if v_thread_id is null then
    v_phone := jsonb_build_object('available', false, 'reason', 'need_dialog');
  elsif v_blocked then
    v_phone := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_peer_restricted then
    v_phone := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  else
    select (f.phone <> '') as filled, f.hidden into v_contact from hochu_calls_private.phone_contacts f where f.user_id = v_peer;
    v_phone := case
      when not found or not v_contact.filled then jsonb_build_object('available', false, 'reason', 'phone_missing')
      when v_contact.hidden then jsonb_build_object('available', false, 'reason', 'phone_hidden')
      else jsonb_build_object('available', true) end;
  end if;

  return jsonb_build_object('ok', true, 'kind', p_kind, 'role', v_role,
    'peer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_peer), 'Пользователь'),
    'thread', jsonb_build_object('kind', v_thread_kind, 'id', v_thread_id),
    'message', v_message, 'call', v_call, 'phone', v_phone)
    -- Собеседник личного чата нужен клиенту, чтобы открыть диалог прежней функцией; он и так известен по карточке.
    || case when v_thread_kind = 'direct' then jsonb_build_object('peer_id', v_peer) else '{}'::jsonb end
    || case when v_note is not null then jsonb_build_object('note', v_note) else '{}'::jsonb end;
end $$;

comment on function public.gimi_contact_v122(text, text) is
  'Гими 122: доступные текущему пользователю способы связи по карточке (user/chat/request/offer/deal) и причины недоступности. Только чтение, номер телефона не возвращается.';

revoke all on function public.gimi_contact_v122(text, text) from public, anon;
grant execute on function public.gimi_contact_v122(text, text) to authenticated;
