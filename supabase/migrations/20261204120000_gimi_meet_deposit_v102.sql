-- Гими 102 — «Кто со мной?»: участие с авансом 30% от цены за человека.
-- «Мне интересно» остаётся бесплатной отметкой. Место занимает только аванс, подтверждённый провайдером оплаты.
-- Сумму аванса и остаток считает сервер. На время оплаты место удерживается ограниченное время.
-- Возврат запускает сервер; статус «Возвращено» ставится только после подтверждения возврата провайдером.
-- По умолчанию оплата выключена (pay_mode = 'off'). Режим 'test' — имитация без списания денег.
-- Настоящий провайдер этой миграцией НЕ подключается.

create table gimi_meet_private.config (key text primary key, value text not null);
insert into gimi_meet_private.config (key, value) values ('pay_mode', 'off'), ('deposit_percent', '30'), ('hold_minutes', '10');
alter table gimi_meet_private.config enable row level security;

create table gimi_meet_private.payments (
  id uuid primary key default gen_random_uuid(),
  meet_id uuid references gimi_meet_private.meets(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  meet_title text not null default '',
  terms_version integer not null,
  price numeric(12,2) not null,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'expired', 'cancelled', 'refund_pending', 'refunded')),
  provider text not null,
  provider_payment_id text not null unique,
  hold_until timestamptz not null,
  paid_at timestamptz,
  refund_reason text not null default '',
  refund_requested_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Не больше одной действующей оплаты (удержание или оплаченное место) на человека в одном желании: исключает двойную оплату.
create unique index payments_one_live_v102 on gimi_meet_private.payments (meet_id, user_id) where status in ('pending', 'paid');
create index payments_meet_v102 on gimi_meet_private.payments (meet_id, status);
create index payments_user_v102 on gimi_meet_private.payments (user_id);
alter table gimi_meet_private.payments enable row level security;

-- Журнал уведомлений провайдера. Первичный ключ делает обработку идемпотентной: повтор не меняет ничего.
create table gimi_meet_private.provider_events (
  event_id text primary key,
  provider_payment_id text not null,
  kind text not null,
  amount numeric(12,2),
  result text not null default '',
  received_at timestamptz not null default now()
);
alter table gimi_meet_private.provider_events enable row level security;
revoke all on all tables in schema gimi_meet_private from public, anon, authenticated, service_role;

create or replace function gimi_meet_private.setting(p_key text)
returns text language sql security definer set search_path = '' stable as $$
  select c.value from gimi_meet_private.config c where c.key = p_key;
$$;

-- Аванс: процент от цены за человека, округление до рубля.
create or replace function gimi_meet_private.deposit(p_price numeric)
returns numeric language sql security definer set search_path = '' stable as $$
  select round(coalesce(p_price, 0) * coalesce(gimi_meet_private.setting('deposit_percent')::numeric, 30) / 100, 0);
$$;

-- Сколько мест занято: подтверждённые на текущих условиях, оплатившие прежние условия (ждём их решения)
-- и действующие удержания на время оплаты. p_except — чьё удержание не считать (сам плательщик).
create or replace function gimi_meet_private.taken(p_meet uuid, p_except uuid)
returns integer language sql security definer set search_path = '' stable as $$
  select (select count(*) from gimi_meet_private.confirmations c join gimi_meet_private.meets m on m.id = c.meet_id
          where c.meet_id = p_meet and c.state = 'confirmed' and c.terms_version = m.terms_version)::integer
       + (select count(*) from gimi_meet_private.payments p join gimi_meet_private.meets m on m.id = p.meet_id
          where p.meet_id = p_meet and p.status = 'paid' and p.terms_version <> m.terms_version)::integer
       + (select count(*) from gimi_meet_private.payments p
          where p.meet_id = p_meet and p.status = 'pending' and p.hold_until > now() and p.user_id is distinct from p_except)::integer;
$$;

-- Запускает возврат оплаченного аванса: место освобождается сразу, статус «возвращено» поставит только провайдер.
create or replace function gimi_meet_private.refund(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare pay gimi_meet_private.payments;
begin
  select * into pay from gimi_meet_private.payments where id = p_payment for update;
  if not found or pay.status <> 'paid' then return; end if;
  update gimi_meet_private.payments set status = 'refund_pending', refund_reason = left(p_reason, 300), refund_requested_at = now(), updated_at = now() where id = pay.id;
  delete from gimi_meet_private.confirmations where meet_id = pay.meet_id and user_id = pay.user_id;
  perform gimi_meet_private.say(pay.user_id, 'Возврат аванса оформляется', '«' || pay.meet_title || '»: ' || p_reason || ' Аванс ' || pay.amount::bigint || ' ₽ вернётся полностью, мы сообщим, когда возврат подтвердится.');
end $$;

-- Полный возврат всем оплатившим и снятие всех удержаний по желанию.
create or replace function gimi_meet_private.refund_all(p_meet uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = p_meet and status = 'pending';
  for r in select id from gimi_meet_private.payments where meet_id = p_meet and status = 'paid' order by created_at loop
    perform gimi_meet_private.refund(r.id, p_reason);
  end loop;
end $$;

create or replace function gimi_meet_private.close_due()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  -- Истёкшие удержания освобождают место.
  update gimi_meet_private.payments set status = 'expired', updated_at = now() where status = 'pending' and hold_until <= now();
  for r in
    select m.id, m.title from gimi_meet_private.meets m
    where m.status = 'gathering' and m.expires_at < now()
    for update skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'Срок сбора истёк, условия не были выбраны', updated_at = now() where id = r.id;
    perform gimi_meet_private.tell(r.id, null, 'interested', 'Срок сбора истёк', 'Желание «' || r.title || '» закрыто: условия не были выбраны вовремя.');
  end loop;
  for r in
    select m.id, m.title from gimi_meet_private.meets m join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
    where m.status = 'terms_set' and p.confirm_deadline < now()
    for update of m skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'К сроку не набралось нужное число участников', updated_at = now() where id = r.id;
    perform gimi_meet_private.tell(r.id, null, 'interested', 'Группа не собралась', 'По желанию «' || r.title || '» не хватило участников к сроку. Встреча не состоится, авансы возвращаются полностью.');
    perform gimi_meet_private.refund_all(r.id, 'Группа не набралась к сроку.');
  end loop;
  -- Группа собралась, срок прошёл: кто оплатил прежние условия и не принял новые, получает аванс назад.
  for r in
    select pay.id from gimi_meet_private.payments pay
    join gimi_meet_private.meets m on m.id = pay.meet_id join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
    where pay.status = 'paid' and pay.terms_version <> m.terms_version and m.status in ('group_ready', 'booked') and p.confirm_deadline < now()
  loop
    perform gimi_meet_private.refund(r.id, 'Условия встречи изменились, новые условия не были приняты к сроку.');
  end loop;
  update gimi_meet_private.meets m set status = 'done', updated_at = now()
  from gimi_meet_private.proposals p
  where p.id = m.chosen_proposal_id and m.status in ('group_ready', 'booked') and p.starts_at < now() - interval '6 hours';
end $$;

-- Карточка желания глазами зрителя. Контакты и чужие платежи не возвращаются никогда.
create or replace function gimi_meet_private.card(p_meet uuid, p_viewer uuid, p_full boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m gimi_meet_private.meets; t gimi_meet_private.proposals; mine gimi_meet_private.confirmations; pay gimi_meet_private.payments;
  n_interested integer; n_confirmed integer; n_reserve integer; n_holding integer; rank integer; free integer; v_dep numeric; v_state text;
  result jsonb; is_author boolean; is_organizer boolean;
begin
  select * into m from gimi_meet_private.meets where id = p_meet;
  if not found then return null; end if;
  select count(*) into n_interested from gimi_meet_private.interests where meet_id = m.id;
  select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve') into n_confirmed, n_reserve
  from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
  select count(*) into n_holding from gimi_meet_private.payments where meet_id = m.id and status = 'pending' and hold_until > now();
  if m.chosen_proposal_id is not null then select * into t from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;
  is_author := p_viewer is not null and p_viewer = m.author_id;
  is_organizer := p_viewer is not null and t.id is not null and p_viewer = t.proposer_id;
  free := greatest(m.needed - gimi_meet_private.taken(m.id, p_viewer), 0);
  v_dep := case when t.id is null then null else gimi_meet_private.deposit(t.price_per_person) end;
  if p_viewer is not null then
    select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = p_viewer;
    select * into pay from gimi_meet_private.payments where meet_id = m.id and user_id = p_viewer order by created_at desc limit 1;
    if mine.user_id is not null and mine.state = 'reserve' and mine.terms_version = m.terms_version then
      select count(*) + 1 into rank from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and (c.created_at, c.user_id) < (mine.created_at, mine.user_id);
    end if;
    v_state := case
      when pay.id is not null and pay.status = 'pending' and pay.hold_until > now() then 'paying'
      when pay.id is not null and pay.status = 'paid' and pay.terms_version <> m.terms_version then 'stale_paid'
      when mine.user_id is null then null
      when mine.terms_version <> m.terms_version then 'stale'
      else mine.state end;
  end if;
  result := jsonb_build_object(
    'id', m.id, 'title', m.title, 'format', m.format, 'city', m.city, 'time_hint', m.time_hint,
    'budget', m.budget_per_person, 'needed', m.needed, 'status', m.status, 'closed_reason', m.closed_reason,
    'created_at', m.created_at, 'expires_at', m.expires_at, 'repeat_of', m.repeat_of,
    'author_name', gimi_meet_private.person(m.author_id),
    'interested', n_interested, 'confirmed', n_confirmed, 'reserve', n_reserve, 'holding', n_holding, 'free', free,
    'is_author', is_author, 'is_organizer', is_organizer, 'pay_mode', gimi_meet_private.setting('pay_mode'),
    'terms', case when t.id is null then null else jsonb_build_object(
      'proposal_id', t.id, 'starts_at', t.starts_at, 'address', t.address, 'price', t.price_per_person,
      'deposit', v_dep, 'rest', t.price_per_person - v_dep,
      'confirm_deadline', t.confirm_deadline, 'note', t.note, 'version', m.terms_version,
      'organizer_name', gimi_meet_private.person(t.proposer_id), 'by_author', t.proposer_id = m.author_id) end,
    'me', case when p_viewer is null then null else jsonb_build_object(
      'interested', exists (select 1 from gimi_meet_private.interests i where i.meet_id = m.id and i.user_id = p_viewer),
      'state', v_state,
      'reserve_rank', rank,
      'spot_open', coalesce(rank, 0) > 0 and rank <= free,
      -- Свой последний платёж: сумма, статус, срок удержания. Чужие платежи не видны никому.
      'payment', case when pay.id is null then null else jsonb_build_object(
        'id', pay.id, 'status', case when pay.status = 'pending' and pay.hold_until <= now() then 'expired' else pay.status end,
        'amount', pay.amount, 'rest', pay.price - pay.amount, 'price', pay.price, 'hold_until', pay.hold_until,
        'reason', pay.refund_reason, 'test', pay.provider = 'test') end) end);
  if not p_full then return result; end if;
  result := result || jsonb_build_object(
    'description', m.description,
    'proposals', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'starts_at', p.starts_at, 'address', p.address, 'price', p.price_per_person,
        'confirm_deadline', p.confirm_deadline, 'note', p.note, 'status', p.status,
        'by_name', gimi_meet_private.person(p.proposer_id), 'by_author', p.proposer_id = m.author_id,
        'is_mine', p_viewer is not null and p.proposer_id = p_viewer,
        'chat_user', case when is_author and p.proposer_id <> m.author_id then p.proposer_id end)) order by (p.status = 'accepted') desc, p.created_at)
      from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in ('offered', 'accepted')), '[]'::jsonb));
  if p_viewer is not null and not is_author and exists (select 1 from gimi_meet_private.proposals p
      where p.meet_id = m.id and p.proposer_id = p_viewer and p.status in ('offered', 'accepted')) then
    result := result || jsonb_build_object('author_chat_user', m.author_id);
  end if;
  -- Список имён видят только автор и организатор; суммы платежей в него не входят.
  if is_author or is_organizer then
    result := result || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object(
        'name', gimi_meet_private.person(c.user_id), 'state', c.state) order by c.state, c.created_at)
      from gimi_meet_private.confirmations c where c.meet_id = m.id and c.terms_version = m.terms_version), '[]'::jsonb));
  end if;
  return result;
end $$;

-- Обработка уведомления провайдера. Только она делает место оплаченным и возврат — завершённым.
create or replace function gimi_meet_private.provider_event(p_event_id text, p_kind text, p_provider_payment_id text, p_amount numeric)
returns text language plpgsql security definer set search_path = '' as $$
declare
  pay gimi_meet_private.payments; m gimi_meet_private.meets; pr gimi_meet_private.proposals;
  v_meet uuid; v_result text; v_ok boolean; n_confirmed integer; n_reserve integer; v_reason text;
begin
  if coalesce(p_event_id, '') = '' or coalesce(p_provider_payment_id, '') = '' then raise exception 'Некорректное уведомление' using errcode = '22023'; end if;
  insert into gimi_meet_private.provider_events (event_id, provider_payment_id, kind, amount) values (p_event_id, p_provider_payment_id, p_kind, p_amount)
  on conflict (event_id) do nothing;
  if not found then return 'duplicate'; end if;
  select meet_id into v_meet from gimi_meet_private.payments where provider_payment_id = p_provider_payment_id;
  if not found then
    update gimi_meet_private.provider_events set result = 'unknown_payment' where event_id = p_event_id;
    return 'unknown_payment';
  end if;
  -- Сначала строка желания, затем платёж: тот же порядок блокировок, что и в действиях участников.
  if v_meet is not null then select * into m from gimi_meet_private.meets where id = v_meet for update; end if;
  select * into pay from gimi_meet_private.payments where provider_payment_id = p_provider_payment_id for update;
  if m.chosen_proposal_id is not null then select * into pr from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;

  if p_kind = 'payment.succeeded' then
    if pay.status in ('paid', 'refund_pending', 'refunded') then
      v_result := 'already_processed';
    elsif p_amount is distinct from pay.amount then
      update gimi_meet_private.payments set status = 'refund_pending', paid_at = now(), refund_reason = 'Сумма оплаты не совпала с авансом.', refund_requested_at = now(), updated_at = now() where id = pay.id;
      perform gimi_meet_private.say(pay.user_id, 'Возврат аванса оформляется', '«' || pay.meet_title || '»: сумма оплаты не совпала с авансом. Деньги вернутся полностью.');
      v_result := 'refund_started';
    else
      select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve' and user_id <> pay.user_id) into n_confirmed, n_reserve
      from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
      v_reason := case
        when m.id is null or m.status not in ('terms_set', 'group_ready', 'booked') then 'Встреча уже закрыта.'
        when pay.terms_version <> m.terms_version then 'Условия встречи изменились, пока шла оплата.'
        when pay.status in ('cancelled', 'failed') then 'Оплата была отменена до поступления денег.'
        when exists (select 1 from gimi_meet_private.payments o where o.meet_id = pay.meet_id and o.user_id = pay.user_id and o.id <> pay.id and o.status in ('pending', 'paid'))
          then 'Место уже оформлено другим платежом.'
        when pay.status = 'pending' and pay.hold_until > now() then null
        -- Оплата пришла после истечения удержания: место отдаём, только если оно всё ещё свободно и никто не ждёт в резерве.
        when m.needed - gimi_meet_private.taken(m.id, pay.user_id) > n_reserve then null
        else 'Оплата пришла после истечения времени удержания, и место уже занято.' end;
      if v_reason is null then
        update gimi_meet_private.payments set status = 'paid', paid_at = now(), updated_at = now() where id = pay.id;
        insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, pay.user_id, m.terms_version, 'confirmed')
        on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now();
        insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, pay.user_id) on conflict do nothing;
        perform gimi_meet_private.say(pay.user_id, 'Место оплачено', '«' || m.title || '»: аванс ' || pay.amount::bigint || ' ₽ получен, место за вами. Остаток ' || (pay.price - pay.amount)::bigint || ' ₽ — на месте.');
        if n_confirmed + 1 >= m.needed and m.status = 'terms_set' then
          update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
          perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников внесло аванс. Бронь организатор отметит отдельно.');
        end if;
        v_result := 'paid';
      else
        update gimi_meet_private.payments set status = 'refund_pending', paid_at = now(), refund_reason = v_reason, refund_requested_at = now(), updated_at = now() where id = pay.id;
        perform gimi_meet_private.say(pay.user_id, 'Возврат аванса оформляется', '«' || pay.meet_title || '»: ' || v_reason || ' Аванс ' || pay.amount::bigint || ' ₽ вернётся полностью.');
        v_result := 'refund_started';
      end if;
    end if;
  elsif p_kind = 'payment.failed' then
    if pay.status = 'pending' then
      update gimi_meet_private.payments set status = 'failed', updated_at = now() where id = pay.id;
      v_result := 'failed';
    else v_result := 'ignored'; end if;
  elsif p_kind = 'refund.succeeded' then
    if pay.status = 'refund_pending' then
      update gimi_meet_private.payments set status = 'refunded', refunded_at = now(), updated_at = now() where id = pay.id;
      perform gimi_meet_private.say(pay.user_id, 'Аванс возвращён', '«' || pay.meet_title || '»: возврат ' || pay.amount::bigint || ' ₽ подтверждён.');
      v_result := 'refunded';
    else v_result := 'ignored'; end if;
  else
    v_result := 'unknown_kind';
  end if;
  update gimi_meet_private.provider_events set result = v_result where event_id = p_event_id;
  return v_result;
end $$;

-- Вход для серверного обработчика уведомлений провайдера (Edge Function проверяет подпись и вызывает эту функцию).
create or replace function public.gimi_meet_pay_webhook_v102(p_event jsonb)
returns text language sql security definer set search_path = '' as $$
  select gimi_meet_private.provider_event(p_event->>'event_id', p_event->>'kind', p_event->>'payment_id', (p_event->>'amount')::numeric);
$$;

-- ТЕСТОВЫЙ провайдер: имитирует ответ платёжной системы. Работает только при pay_mode = 'test'. Денег не списывает.
create or replace function public.gimi_meet_test_pay_v102(p_action text, p_payment uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare pay gimi_meet_private.payments; v_kind text;
begin
  if auth.uid() is null then raise exception 'Войдите, чтобы продолжить' using errcode = '42501'; end if;
  if gimi_meet_private.setting('pay_mode') is distinct from 'test' then raise exception 'Тестовая оплата выключена' using errcode = '42501'; end if;
  select * into pay from gimi_meet_private.payments where id = p_payment and user_id = auth.uid() and provider = 'test';
  if not found then raise exception 'Платёж не найден' using errcode = 'P0002'; end if;
  v_kind := case p_action when 'succeed' then 'payment.succeeded' when 'fail' then 'payment.failed' when 'refund_done' then 'refund.succeeded' end;
  if v_kind is null then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  return gimi_meet_private.provider_event('test_' || gen_random_uuid()::text, v_kind, pay.provider_payment_id, pay.amount);
end $$;

-- ---------- Действия (замена версии 101: участие теперь через аванс) ----------

create or replace function public.gimi_meet_v101(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid; m gimi_meet_private.meets; pr gimi_meet_private.proposals; mine gimi_meet_private.confirmations; pay gimi_meet_private.payments;
  n_confirmed integer; n_reserve integer; free integer; rank integer; v_first uuid; v_dep numeric; v_mode text;
  v_title text; v_city text; v_format text; v_needed integer; v_budget numeric; v_starts timestamptz; v_deadline timestamptz;
  v_address text; v_price numeric; v_note text; v_changed boolean; v_reason text; v_on boolean; v_was_seated boolean;
begin
  if v_uid is null then raise exception 'Войдите, чтобы продолжить' using errcode = '42501'; end if;
  if not coalesce(public.hochu_account_active_v10(), false) then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  perform gimi_meet_private.close_due();

  if p_action = 'create' then
    v_title := btrim(coalesce(p_data->>'title', '')); v_city := btrim(coalesce(p_data->>'city', '')); v_format := coalesce(nullif(p_data->>'format', ''), 'other');
    v_needed := (p_data->>'needed')::integer; v_budget := nullif(p_data->>'budget', '')::numeric;
    if char_length(v_title) < 4 or char_length(v_title) > 120 then raise exception 'Название: от 4 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_city) < 2 then raise exception 'Укажите город' using errcode = '22023'; end if;
    if v_needed is null or v_needed < 2 or v_needed > 200 then raise exception 'Число участников: от 2 до 200' using errcode = '22023'; end if;
    if v_budget is not null and (v_budget < 0 or v_budget > 1000000) then raise exception 'Проверьте бюджет на человека' using errcode = '22023'; end if;
    if (select count(*) from gimi_meet_private.meets where author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked')) >= 5 then
      raise exception 'Одновременно можно вести до 5 желаний' using errcode = '54000';
    end if;
    insert into gimi_meet_private.meets (author_id, title, format, city, time_hint, budget_per_person, needed, description)
    values (v_uid, v_title, v_format, v_city, left(btrim(coalesce(p_data->>'time_hint', '')), 120), v_budget, v_needed, left(btrim(coalesce(p_data->>'description', '')), 1500))
    returning id into v_id;
    insert into gimi_meet_private.interests (meet_id, user_id) values (v_id, v_uid);
    return gimi_meet_private.card(v_id, v_uid, true);
  end if;

  v_id := (p_data->>'id')::uuid;
  if v_id is null then raise exception 'Не указано желание' using errcode = '22023'; end if;
  -- Блокировка строки желания выстраивает все изменения по нему в очередь: удержания, оплаты и отказы
  -- по одному желанию выполняются строго по одному, поэтому последнее место нельзя занять дважды.
  select * into m from gimi_meet_private.meets where id = v_id for update;
  if not found then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  if m.chosen_proposal_id is not null then select * into pr from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;
  select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
  select * into pay from gimi_meet_private.payments where meet_id = m.id and user_id = v_uid and status in ('pending', 'paid') order by created_at desc limit 1;

  if p_action = 'interest' then
    v_on := coalesce((p_data->>'on')::boolean, true);
    if v_on then
      if m.status not in ('gathering', 'terms_set', 'group_ready') then raise exception 'Сбор участников уже закрыт' using errcode = '55000'; end if;
      insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    else
      if m.author_id = v_uid then raise exception 'Автор не может выйти из своего желания — его можно отменить' using errcode = '55000'; end if;
      if pay.id is not null or (mine.user_id is not null and mine.terms_version = m.terms_version) then
        raise exception 'Сначала откажитесь от участия' using errcode = '55000';
      end if;
      delete from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
      delete from gimi_meet_private.interests where meet_id = m.id and user_id = v_uid;
    end if;

  elsif p_action = 'propose' then
    if m.status not in ('gathering', 'terms_set') then raise exception 'Условия уже выбраны или сбор закрыт' using errcode = '55000'; end if;
    v_starts := (p_data->>'starts_at')::timestamptz; v_deadline := (p_data->>'confirm_deadline')::timestamptz;
    v_address := btrim(coalesce(p_data->>'address', '')); v_price := (p_data->>'price')::numeric; v_note := left(btrim(coalesce(p_data->>'note', '')), 500);
    if v_starts is null or v_starts <= now() then raise exception 'Дата и время встречи должны быть в будущем' using errcode = '22023'; end if;
    if v_deadline is null or v_deadline <= now() or v_deadline > v_starts then raise exception 'Срок сбора — в будущем и не позже начала встречи' using errcode = '22023'; end if;
    if char_length(v_address) < 4 then raise exception 'Укажите адрес' using errcode = '22023'; end if;
    if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'Проверьте цену с человека' using errcode = '22023'; end if;
    if exists (select 1 from gimi_meet_private.proposals where meet_id = m.id and proposer_id = v_uid and status in ('offered', 'accepted')) then
      raise exception 'У вас уже есть предложение по этому желанию — измените его или отзовите' using errcode = '23505';
    end if;
    if (select count(*) from gimi_meet_private.proposals where meet_id = m.id and status in ('offered', 'accepted')) >= 10 then
      raise exception 'По этому желанию уже достаточно предложений' using errcode = '54000';
    end if;
    insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note) returning * into pr;
    if v_uid = m.author_id then
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — можно участвовать', '«' || m.title || '»: автор назначил время, место и цену. Откройте желание, чтобы занять место.');
    else
      perform gimi_meet_private.say(m.author_id, 'Новое предложение условий', 'По желанию «' || m.title || '» предложили время, место и цену. Выберите подходящий вариант.');
    end if;

  elsif p_action = 'accept' then
    if m.author_id <> v_uid then raise exception 'Выбрать условия может только автор' using errcode = '42501'; end if;
    if m.status not in ('gathering', 'terms_set', 'group_ready') then raise exception 'Сейчас условия выбрать нельзя' using errcode = '55000'; end if;
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора в этом предложении уже прошёл' using errcode = '55000'; end if;
    if m.chosen_proposal_id is distinct from pr.id then
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — можно участвовать', '«' || m.title || '»: выбраны время, место и цена. Кто уже внёс аванс — посмотрите новые условия: их можно принять или отказаться с полным возвратом.');
    end if;

  elsif p_action = 'change_terms' then
    if pr.id is null or pr.proposer_id <> v_uid then raise exception 'Изменить условия может только организатор' using errcode = '42501'; end if;
    if m.status not in ('terms_set', 'group_ready', 'booked') then raise exception 'Сейчас условия изменить нельзя' using errcode = '55000'; end if;
    v_starts := coalesce((p_data->>'starts_at')::timestamptz, pr.starts_at); v_deadline := coalesce((p_data->>'confirm_deadline')::timestamptz, pr.confirm_deadline);
    v_address := coalesce(nullif(btrim(p_data->>'address'), ''), pr.address); v_price := coalesce((p_data->>'price')::numeric, pr.price_per_person);
    v_note := case when p_data ? 'note' then left(btrim(coalesce(p_data->>'note', '')), 500) else pr.note end;
    if v_starts <= now() then raise exception 'Дата и время встречи должны быть в будущем' using errcode = '22023'; end if;
    if v_deadline <= now() or v_deadline > v_starts then raise exception 'Срок сбора — в будущем и не позже начала встречи' using errcode = '22023'; end if;
    if char_length(v_address) < 4 or v_price < 0 or v_price > 1000000 then raise exception 'Проверьте адрес и цену' using errcode = '22023'; end if;
    v_changed := v_starts <> pr.starts_at or v_address <> pr.address or v_price <> pr.price_per_person;
    update gimi_meet_private.proposals set starts_at = v_starts, address = v_address, price_per_person = v_price, confirm_deadline = v_deadline, note = v_note, updated_at = now() where id = pr.id;
    if v_changed then
      -- Существенные условия изменились: оплаченные места не переносятся молча. Каждый оплативший сам
      -- принимает новые условия или отказывается с полным возвратом; незавершённые оплаты снимаются.
      update gimi_meet_private.meets set terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and status = 'pending';
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия изменились — нужно ваше решение', '«' || m.title || '»: организатор изменил время, адрес или цену. Если вы внесли аванс, откройте желание: новые условия можно принять или отказаться с полным возвратом.');
    end if;

  elsif p_action = 'withdraw' then
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id and proposer_id = v_uid;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    update gimi_meet_private.proposals set status = 'withdrawn', updated_at = now() where id = pr.id;
    if m.chosen_proposal_id = pr.id then
      update gimi_meet_private.meets set chosen_proposal_id = null, terms_version = terms_version + 1, status = 'gathering', updated_at = now() where id = m.id;
      perform gimi_meet_private.refund_all(m.id, 'Организатор отозвал условия встречи.');
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия отозваны', '«' || m.title || '»: организатор отозвал условия. Авансы возвращаются полностью, автор выберет другой вариант.');
    end if;

  elsif p_action in ('pay_start', 'confirm', 'reserve') then
    if m.status not in ('terms_set', 'group_ready', 'booked') or pr.id is null then raise exception 'Условия ещё не выбраны' using errcode = '55000'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора истёк' using errcode = '55000'; end if;
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'confirmed' then
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');
    end if;
    if pay.id is not null and pay.status = 'paid' then raise exception 'Вы уже внесли аванс: примите новые условия или откажитесь с возвратом' using errcode = '55000'; end if;
    if pay.id is not null and pay.status = 'pending' and p_action = 'pay_start' then
      -- Удержание уже есть: возвращаем его же, второй платёж не создаётся.
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'hold');
    end if;
    v_dep := gimi_meet_private.deposit(pr.price_per_person);
    v_mode := gimi_meet_private.setting('pay_mode');
    select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve') into n_confirmed, n_reserve
    from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
    free := m.needed - gimi_meet_private.taken(m.id, v_uid);
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'reserve' then
      -- Человек из резерва занимает место, только если до него дошла очередь.
      select count(*) + 1 into rank from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and (c.created_at, c.user_id) < (mine.created_at, mine.user_id);
      if free < rank or p_action = 'reserve' then return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve'); end if;
    elsif free <= n_reserve or p_action = 'reserve' then
      if p_action = 'reserve' or coalesce((p_data->>'reserve')::boolean, false) then
        if free > n_reserve then raise exception 'Места ещё есть — резерв не нужен' using errcode = '55000'; end if;
        -- Резерв бесплатный: оплата потребуется, только когда освободится место.
        insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'reserve')
        on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'reserve', created_at = now();
        insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
        return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve');
      end if;
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'full');
    end if;
    if v_dep > 0 then
      if p_action = 'confirm' then raise exception 'Место теперь занимается авансом — обновите страницу' using errcode = '55000'; end if;
      if v_mode is distinct from 'test' then raise exception 'Оплата аванса пока не подключена' using errcode = '55000'; end if;
      -- Удерживаем место на время оплаты. Оплаченным оно станет только после уведомления провайдера.
      insert into gimi_meet_private.payments (meet_id, user_id, meet_title, terms_version, price, amount, provider, provider_payment_id, hold_until)
      values (m.id, v_uid, m.title, m.terms_version, pr.price_per_person, v_dep, 'test', 'test_' || gen_random_uuid()::text,
              least(now() + make_interval(mins => coalesce(gimi_meet_private.setting('hold_minutes')::integer, 10)), pr.confirm_deadline));
      insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'hold');
    end if;
    -- Бесплатная встреча: аванса нет, место занимается сразу.
    insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'confirmed')
    on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now();
    insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    if n_confirmed + 1 >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.');
    end if;
    return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');

  elsif p_action = 'pay_cancel' then
    -- Отказ от оплаты освобождает удержанное место.
    update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where meet_id = m.id and user_id = v_uid and status = 'pending';

  elsif p_action = 'reconfirm' then
    -- Оплативший прежние условия принимает новые: место остаётся за ним, аванс засчитывается.
    if pay.id is null or pay.status <> 'paid' or pay.terms_version = m.terms_version then raise exception 'Нечего подтверждать' using errcode = '55000'; end if;
    if m.status not in ('terms_set', 'group_ready', 'booked') or pr.id is null then raise exception 'Условия ещё не выбраны' using errcode = '55000'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок сбора истёк' using errcode = '55000'; end if;
    update gimi_meet_private.payments set terms_version = m.terms_version, price = pr.price_per_person, updated_at = now() where id = pay.id;
    insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'confirmed')
    on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now();
    select count(*) into n_confirmed from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed';
    if n_confirmed >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.');
    end if;
    return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');

  elsif p_action = 'decline' then
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    if pay.id is null and mine.user_id is null then raise exception 'Вы не занимали место' using errcode = 'P0002'; end if;
    v_was_seated := (mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'confirmed')
                    or (pay.id is not null and pay.status = 'paid');
    if pay.id is not null and pay.status = 'pending' then
      update gimi_meet_private.payments set status = 'cancelled', updated_at = now() where id = pay.id;
    elsif pay.id is not null and pay.status = 'paid' then
      -- Условия изменились после оплаты — возврат полный всегда. Иначе полный возврат до срока сбора.
      if pay.terms_version = m.terms_version and pr.id is not null and pr.confirm_deadline <= now() then
        raise exception 'Срок сбора прошёл: отказ с возвратом аванса уже недоступен. Напишите организатору' using errcode = '55000';
      end if;
      perform gimi_meet_private.refund(pay.id, case when pay.terms_version <> m.terms_version then 'Вы отказались после изменения условий.' else 'Вы отказались от участия до срока сбора.' end);
    end if;
    delete from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
    if v_was_seated then
      if m.status = 'group_ready' and (select count(*) from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version and state = 'confirmed') < m.needed then
        update gimi_meet_private.meets set status = 'terms_set', updated_at = now() where id = m.id;
      end if;
      perform gimi_meet_private.say(m.author_id, 'Участник отказался', '«' || m.title || '»: освободилось одно место.');
      if pr.id is not null and pr.proposer_id <> m.author_id then
        perform gimi_meet_private.say(pr.proposer_id, 'Участник отказался', '«' || m.title || '»: освободилось одно место.');
      end if;
      select c.user_id into v_first from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' order by c.created_at, c.user_id limit 1;
      perform gimi_meet_private.say(v_first, 'Освободилось место', '«' || m.title || '»: вы первый в резерве. Откройте желание и займите место.');
    end if;

  elsif p_action = 'mark_booked' then
    if not (v_uid = m.author_id or (pr.id is not null and v_uid = pr.proposer_id)) then raise exception 'Отметить бронь может автор или организатор' using errcode = '42501'; end if;
    if m.status <> 'group_ready' then raise exception 'Бронь отмечается, когда группа собрана' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'booked', updated_at = now() where id = m.id;
    perform gimi_meet_private.tell(m.id, v_uid, 'confirmed', 'Забронировано', '«' || m.title || '»: организатор подтвердил бронь. До встречи!');

  elsif p_action = 'no_booking' then
    -- Площадка не подтвердила бронь: встреча закрывается, авансы возвращаются полностью.
    if not (v_uid = m.author_id or (pr.id is not null and v_uid = pr.proposer_id)) then raise exception 'Сообщить об этом может автор или организатор' using errcode = '42501'; end if;
    if m.status not in ('terms_set', 'group_ready') then raise exception 'Сейчас это действие недоступно' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'cancelled', closed_reason = 'Площадка не подтвердила бронь', updated_at = now() where id = m.id;
    perform gimi_meet_private.refund_all(m.id, 'Площадка не подтвердила бронь.');
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча не состоится', '«' || m.title || '»: площадка не подтвердила бронь. Авансы возвращаются полностью.');

  elsif p_action = 'mark_done' then
    if m.author_id <> v_uid then raise exception 'Отметить встречу может только автор' using errcode = '42501'; end if;
    if m.status not in ('group_ready', 'booked') or pr.id is null or pr.starts_at > now() then raise exception 'Отметить можно после начала встречи' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'done', updated_at = now() where id = m.id;

  elsif p_action = 'cancel' then
    if m.author_id <> v_uid then raise exception 'Отменить желание может только автор' using errcode = '42501'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    v_reason := left(btrim(coalesce(p_data->>'reason', '')), 300);
    update gimi_meet_private.meets set status = 'cancelled', closed_reason = case when v_reason = '' then 'Автор отменил встречу' else v_reason end, updated_at = now() where id = m.id;
    perform gimi_meet_private.refund_all(m.id, 'Автор отменил встречу.');
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча отменена', '«' || m.title || '»: автор отменил встречу. Авансы возвращаются полностью.' || case when v_reason = '' then '' else ' Причина: ' || v_reason end);

  elsif p_action = 'repeat' then
    if m.author_id <> v_uid then raise exception 'Собраться снова может автор' using errcode = '42501'; end if;
    if m.status <> 'done' then raise exception 'Собраться снова можно после состоявшейся встречи' using errcode = '55000'; end if;
    if (select count(*) from gimi_meet_private.meets where author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked')) >= 5 then
      raise exception 'Одновременно можно вести до 5 желаний' using errcode = '54000';
    end if;
    insert into gimi_meet_private.meets (author_id, title, format, city, time_hint, budget_per_person, needed, description, repeat_of)
    values (v_uid, m.title, m.format, m.city, m.time_hint, m.budget_per_person, m.needed, m.description, m.id) returning id into v_id;
    insert into gimi_meet_private.interests (meet_id, user_id) values (v_id, v_uid);
    perform gimi_meet_private.tell(m.id, v_uid, 'confirmed', 'Собираемся снова', '«' || m.title || '»: автор зовёт собраться ещё раз. Откройте раздел «Кто со мной?» и отметьте интерес.');
    return gimi_meet_private.card(v_id, v_uid, true);

  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;

  return gimi_meet_private.card(m.id, v_uid, true);
end $$;

revoke all on all functions in schema gimi_meet_private from public, anon, authenticated;
revoke all on function public.gimi_meet_v101(text, jsonb) from public, anon;
grant execute on function public.gimi_meet_v101(text, jsonb) to authenticated;
-- Уведомления провайдера принимает только серверная роль; из браузера функция недоступна.
revoke all on function public.gimi_meet_pay_webhook_v102(jsonb) from public, anon, authenticated;
grant execute on function public.gimi_meet_pay_webhook_v102(jsonb) to service_role;
revoke all on function public.gimi_meet_test_pay_v102(text, uuid) from public, anon;
grant execute on function public.gimi_meet_test_pay_v102(text, uuid) to authenticated;
