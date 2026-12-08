-- Гими 119 — наличие в предложении: «в наличии», «под заказ», «сейчас нет, ожидается».
-- Продавец указывает предполагаемую дату или период поступления товара к себе и необязательный комментарий,
-- может обновить срок или отметить, что товар поступил. Покупатель отвечает «Готов ждать» или «Нужен раньше»;
-- ответ не выбирает продавца и не создаёт сделку. После изменения срока прежний ответ считается устаревшим,
-- пока покупатель не подтвердит его заново. История значимых изменений сохраняется.
-- Существующие таблицы не меняются: данные лежат в закрытой схеме, доступ — только через функции ниже.
-- Старые предложения без записи показываются как «Наличие уточняется».
-- Откат: supabase/rollback/20261216120000_gimi_availability_v119_rollback.sql

create schema if not exists gimi_v119_private;
revoke all on schema gimi_v119_private from public, anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

create table if not exists gimi_v119_private.availability (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  status text not null check (status in ('in_stock', 'to_order', 'expected')),
  expected_from date,
  expected_to date,
  note text check (note is null or char_length(note) between 1 and 300),
  revision integer not null default 1 check (revision >= 1),
  term_revision integer not null default 1 check (term_revision >= 1),
  arrived_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint availability_dates_v119 check (
    (status = 'expected') = (expected_from is not null)
    and (expected_to is null or (expected_from is not null and expected_to > expected_from)))
);
alter table gimi_v119_private.availability enable row level security;
revoke all on gimi_v119_private.availability from public, anon, authenticated;

create table if not exists gimi_v119_private.availability_history (
  id bigint generated always as identity primary key,
  offer_id uuid not null references public.offers(id) on delete cascade,
  revision integer not null,
  term_revision integer not null,
  kind text not null check (kind in ('created', 'term', 'arrived', 'note')),
  status text not null,
  expected_from date,
  expected_to date,
  note text,
  actor_id uuid,
  created_at timestamptz not null default now(),
  unique (offer_id, revision)
);
alter table gimi_v119_private.availability_history enable row level security;
revoke all on gimi_v119_private.availability_history from public, anon, authenticated;

create table if not exists gimi_v119_private.wait_answers (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  answer text not null check (answer in ('wait', 'sooner')),
  term_revision integer not null,
  answered_at timestamptz not null default now()
);
alter table gimi_v119_private.wait_answers enable row level security;
revoke all on gimi_v119_private.wait_answers from public, anon, authenticated;

-- Учёт отправленных уведомлений: одно изменение — одно уведомление получателю.
create table if not exists gimi_v119_private.notices (
  offer_id uuid not null references public.offers(id) on delete cascade,
  recipient_id uuid not null,
  kind text not null check (kind in ('term', 'answer')),
  term_revision integer not null,
  detail text not null default '',
  notification_id uuid,
  created_at timestamptz not null default now(),
  primary key (offer_id, recipient_id, kind, term_revision)
);
alter table gimi_v119_private.notices enable row level security;
revoke all on gimi_v119_private.notices from public, anon, authenticated;

-- Наличие на момент выбора продавца: дальнейшие правки предложения не меняют то, с чем согласился покупатель.
create table if not exists gimi_v119_private.deal_terms (
  deal_id uuid primary key references public.deals(id) on delete cascade,
  status text not null,
  expected_from date,
  expected_to date,
  note text,
  term_revision integer not null,
  taken_at timestamptz not null default now()
);
alter table gimi_v119_private.deal_terms enable row level security;
revoke all on gimi_v119_private.deal_terms from public, anon, authenticated;

-- ───────────────────────── Помощники ─────────────────────────

-- «Сегодня» площадки: по тому же часовому поясу, что и месячные квоты публикаций.
create or replace function gimi_v119_private.today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Yekaterinburg')::date
$$;

create or replace function gimi_v119_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

-- Дата только в виде ГГГГ-ММ-ДД; несуществующая дата (31 февраля) — ошибка, а не «ближайшая».
create or replace function gimi_v119_private.as_date(p_text text)
returns date language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or btrim(p_text) = '' then return null; end if;
  if p_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Некорректная дата' using errcode = '22023'; end if;
  begin
    return p_text::date;
  exception when others then
    raise exception 'Некорректная дата' using errcode = '22023';
  end;
end $$;

create or replace function gimi_v119_private.period_text(p_from date, p_to date)
returns text language sql immutable set search_path = '' as $$
  with m as (select array['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'] as n)
  select case
    when p_from is null then ''
    when p_to is null or p_to = p_from then extract(day from p_from)::int || ' ' || m.n[extract(month from p_from)::int] || ' ' || extract(year from p_from)::int
    when date_trunc('month', p_from) = date_trunc('month', p_to)
      then extract(day from p_from)::int || '–' || extract(day from p_to)::int || ' ' || m.n[extract(month from p_to)::int] || ' ' || extract(year from p_to)::int
    when extract(year from p_from) = extract(year from p_to)
      then extract(day from p_from)::int || ' ' || m.n[extract(month from p_from)::int] || ' — ' || extract(day from p_to)::int || ' ' || m.n[extract(month from p_to)::int] || ' ' || extract(year from p_to)::int
    else extract(day from p_from)::int || ' ' || m.n[extract(month from p_from)::int] || ' ' || extract(year from p_from)::int || ' — ' || extract(day from p_to)::int || ' ' || m.n[extract(month from p_to)::int] || ' ' || extract(year from p_to)::int
  end from m
$$;

create or replace function gimi_v119_private.status_text(p_status text, p_from date, p_to date)
returns text language sql immutable set search_path = '' as $$
  select case p_status
    when 'in_stock' then 'в наличии'
    when 'to_order' then 'под заказ'
    when 'expected' then 'сейчас нет, ожидается ' || gimi_v119_private.period_text(p_from, p_to)
    else 'наличие уточняется' end
$$;

-- Можно ли ещё менять наличие и отвечать: желание открыто и сделки нет, либо идёт сделка именно по этому предложению.
create or replace function gimi_v119_private.active(p_offer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when d.id is null then r.status = 'open' and not r.is_hidden and (r.expires_at is null or r.expires_at > now())
      else d.offer_id = f.id and d.status = 'selected' end
    from public.offers f
    join public.requests r on r.id = f.request_id
    left join public.deals d on d.request_id = r.id
    where f.id = p_offer
    order by d.selected_at desc nulls last limit 1), false)
$$;
revoke all on function gimi_v119_private.active(uuid) from public, anon, authenticated;

-- Состояние наличия для участника: продавца предложения или автора желания. Посторонним — null.
create or replace function gimi_v119_private.state(p_offer uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o record;
  a gimi_v119_private.availability%rowtype;
  w gimi_v119_private.wait_answers%rowtype;
  v_role text;
  v_today date := gimi_v119_private.today();
  v_answer jsonb;
  v_agreed jsonb;
begin
  select f.id, f.seller_id, f.request_id, r.buyer_id into o
    from public.offers f join public.requests r on r.id = f.request_id where f.id = p_offer;
  if not found or p_uid is null then return null; end if;
  v_role := case when o.seller_id = p_uid then 'seller' when o.buyer_id = p_uid then 'buyer' end;
  if v_role is null then return null; end if;

  select * into a from gimi_v119_private.availability where offer_id = p_offer;
  select * into w from gimi_v119_private.wait_answers where offer_id = p_offer;
  if w.offer_id is not null and a.offer_id is not null then
    v_answer := jsonb_build_object('answer', w.answer, 'term_revision', w.term_revision, 'answered_at', w.answered_at,
      'stale', w.term_revision < a.term_revision,
      'previous', (select jsonb_build_object('status', h.status, 'expected_from', h.expected_from, 'expected_to', h.expected_to)
                     from gimi_v119_private.availability_history h
                    where h.offer_id = p_offer and h.term_revision = w.term_revision
                    order by h.revision desc limit 1));
  end if;
  select jsonb_build_object('status', t.status, 'expected_from', t.expected_from, 'expected_to', t.expected_to, 'note', t.note,
           'term_revision', t.term_revision, 'taken_at', t.taken_at) into v_agreed
    from gimi_v119_private.deal_terms t join public.deals d on d.id = t.deal_id where d.offer_id = p_offer;

  return jsonb_build_object(
    'offer_id', p_offer, 'request_id', o.request_id, 'role', v_role,
    'active', gimi_v119_private.active(p_offer),
    'status', a.status, 'expected_from', a.expected_from, 'expected_to', a.expected_to, 'note', a.note,
    'revision', coalesce(a.revision, 0), 'term_revision', coalesce(a.term_revision, 0),
    'updated_at', a.updated_at, 'arrived_at', a.arrived_at,
    'overdue', coalesce(a.status = 'expected' and coalesce(a.expected_to, a.expected_from) < v_today, false),
    'answer', v_answer, 'agreed', v_agreed,
    'history', coalesce((select jsonb_agg(jsonb_build_object('revision', h.revision, 'kind', h.kind, 'status', h.status,
                  'expected_from', h.expected_from, 'expected_to', h.expected_to, 'note', h.note, 'at', h.created_at) order by h.revision desc)
                from (select * from gimi_v119_private.availability_history x where x.offer_id = p_offer order by x.revision desc limit 12) h), '[]'::jsonb));
end $$;
revoke all on function gimi_v119_private.state(uuid, uuid) from public, anon, authenticated;

-- Уведомление без дублей: повтор того же изменения ничего не создаёт; пока прежнее уведомление об этом
-- предложении не прочитано, оно обновляется, а не множится. Учитываются настройка покупателя «сообщать о предложениях»
-- по этому желанию, блокировки и ограничения аккаунтов.
create or replace function gimi_v119_private.notify_once(
  p_offer uuid, p_request uuid, p_recipient uuid, p_other uuid, p_kind text, p_term integer, p_detail text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_rows integer;
  v_prev uuid;
  v_id uuid;
begin
  if p_recipient is null or p_recipient = p_other then return; end if;
  insert into gimi_v119_private.notices as n (offer_id, recipient_id, kind, term_revision, detail)
  values (p_offer, p_recipient, p_kind, p_term, coalesce(p_detail, ''))
  on conflict (offer_id, recipient_id, kind, term_revision) do update
    set detail = excluded.detail, created_at = now()
    where n.detail is distinct from excluded.detail;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return; end if;
  begin
    if p_kind = 'term' and exists (select 1 from hochu_guidance_private.offer_watches w
                                    where w.request_id = p_request and w.buyer_id = p_recipient and not w.enabled) then return; end if;
    if hochu_workspace_private.blocked(p_recipient, p_other)
       or exists (select 1 from public.hochu_suspensions s where s.user_id in (p_recipient, p_other)) then return; end if;
    select x.id into v_prev
      from gimi_v119_private.notices n join public.notifications x on x.id = n.notification_id
     where n.offer_id = p_offer and n.recipient_id = p_recipient and n.kind = p_kind
       and x.recipient_id = p_recipient and x.read_at is null
     order by x.created_at desc limit 1;
    if v_prev is not null then
      update public.notifications set title = left(p_title, 120), body = left(p_body, 500), created_at = now() where id = v_prev;
      v_id := v_prev;
    else
      insert into public.notifications (recipient_id, title, body, offer_id, request_id)
      values (p_recipient, left(p_title, 120), left(p_body, 500), p_offer, p_request) returning id into v_id;
    end if;
    update gimi_v119_private.notices set notification_id = v_id
     where offer_id = p_offer and recipient_id = p_recipient and kind = p_kind and term_revision = p_term;
  exception when others then
    raise warning 'gimi v119: уведомление пропущено: %', sqlerrm;
  end;
end $$;
revoke all on function gimi_v119_private.notify_once(uuid, uuid, uuid, uuid, text, integer, text, text, text) from public, anon, authenticated;

-- ───────────────────────── Функция для сайта ─────────────────────────

create or replace function public.gimi_offer_availability_v119(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_ids uuid[];
  v_offer uuid;
  o record;
  a gimi_v119_private.availability%rowtype;
  w gimi_v119_private.wait_answers%rowtype;
  v_status text;
  v_from date;
  v_to date;
  v_note text;
  v_min date := (now() at time zone 'Etc/GMT+12')::date;  -- дата, которая ещё не закончилась хотя бы в одном часовом поясе
  v_today date := gimi_v119_private.today();
  v_term boolean;
  v_kind text;
  v_answer text;
  v_revision integer;
  v_title text;
  v_body text;
  v_old text;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;

  if p_action = 'get' then
    if v_data ? 'request_id' then
      select coalesce(array_agg(q.id), '{}'::uuid[]) into v_ids from (
        select f.id from public.offers f join public.requests r on r.id = f.request_id
         where f.request_id = gimi_v119_private.as_uuid(v_data->>'request_id') and (f.seller_id = v_uid or r.buyer_id = v_uid)
         order by f.created_at limit 100) q;
    elsif jsonb_typeof(v_data->'offer_ids') = 'array' then
      select coalesce(array_agg(distinct q.id), '{}'::uuid[]) into v_ids from (
        select gimi_v119_private.as_uuid(t.value) as id from jsonb_array_elements_text(v_data->'offer_ids') t limit 60) q where q.id is not null;
    else
      v_ids := '{}'::uuid[];
    end if;
    return jsonb_build_object('today', v_today, 'items', coalesce((
      select jsonb_agg(s.item) from (select gimi_v119_private.state(i, v_uid) as item from unnest(v_ids) i) s where s.item is not null), '[]'::jsonb));
  end if;

  if p_action not in ('set', 'arrived', 'answer') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;

  v_offer := gimi_v119_private.as_uuid(v_data->>'offer_id');
  select f.id, f.seller_id, f.request_id, f.created_at, r.buyer_id, r.title into o
    from public.offers f join public.requests r on r.id = f.request_id where f.id = v_offer;
  if not found
     or (p_action in ('set', 'arrived') and o.seller_id <> v_uid)
     or (p_action = 'answer' and o.buyer_id <> v_uid) then
    raise exception 'Предложение не найдено' using errcode = 'P0002';
  end if;
  -- Одновременные правки одного предложения выполняются по очереди.
  perform pg_advisory_xact_lock(hashtextextended('gimi_v119_availability:' || v_offer::text, 0));
  if not gimi_v119_private.active(v_offer) then
    raise exception 'Предложение уже неактуально: изменить наличие или ответ нельзя' using errcode = 'P0001';
  end if;
  select * into a from gimi_v119_private.availability where offer_id = v_offer for update;

  -- ── Ответ покупателя ──
  if p_action = 'answer' then
    v_answer := v_data->>'answer';
    if v_answer is null or v_answer not in ('wait', 'sooner') then raise exception 'Выберите ответ: «Готов ждать» или «Нужен раньше»' using errcode = '22023'; end if;
    if a.offer_id is null or a.status <> 'expected' then
      raise exception 'Ответ нужен только для товара, который ожидается' using errcode = '22023';
    end if;
    select * into w from gimi_v119_private.wait_answers where offer_id = v_offer for update;
    if w.offer_id is not null and w.answer = v_answer and w.term_revision = a.term_revision then
      return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', false);
    end if;
    begin
      v_revision := (v_data->>'term_revision')::integer;
    exception when others then v_revision := null; end;
    if v_revision is distinct from a.term_revision then
      raise exception 'Срок изменился. Проверьте новые данные и ответьте ещё раз' using errcode = '40001';
    end if;
    if coalesce(a.expected_to, a.expected_from) < v_today then
      raise exception 'Срок поступления прошёл. Дождитесь, пока продавец уточнит дату, или напишите ему' using errcode = '22023';
    end if;
    perform gimi_launch_private.consume(v_uid, 'avail_answer_v119', 3600, 60);
    insert into gimi_v119_private.wait_answers (offer_id, buyer_id, answer, term_revision)
    values (v_offer, v_uid, v_answer, a.term_revision)
    on conflict (offer_id) do update set buyer_id = excluded.buyer_id, answer = excluded.answer,
      term_revision = excluded.term_revision, answered_at = now();
    perform gimi_v119_private.notify_once(v_offer, o.request_id, o.seller_id, v_uid, 'answer', a.term_revision, v_answer,
      case v_answer when 'wait' then 'Покупатель готов ждать' else 'Покупателю нужно раньше' end,
      case v_answer
        when 'wait' then 'По желанию «' || left(o.title, 80) || '»: покупатель готов ждать поступления (' || gimi_v119_private.period_text(a.expected_from, a.expected_to) || '). Это не выбор продавца.'
        else 'По желанию «' || left(o.title, 80) || '»: покупателю нужно раньше, чем ' || gimi_v119_private.period_text(a.expected_from, a.expected_to) || '. Если можете ускорить — обновите срок или напишите в чат.' end);
    return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', true);
  end if;

  -- ── Продавец: указать наличие, изменить срок, отметить поступление ──
  if p_action = 'arrived' then
    if a.offer_id is null then raise exception 'Сначала укажите наличие' using errcode = '22023'; end if;
    if a.status = 'in_stock' then return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', false); end if;
    if a.status <> 'expected' then raise exception 'Отметить поступление можно только для ожидаемого товара' using errcode = '22023'; end if;
    v_status := 'in_stock'; v_from := null; v_to := null; v_note := a.note;
  else
    v_status := v_data->>'status';
    if v_status is null or v_status not in ('in_stock', 'to_order', 'expected') then raise exception 'Укажите наличие' using errcode = '22023'; end if;
    v_note := nullif(btrim(regexp_replace(coalesce(v_data->>'note', ''), '\s+', ' ', 'g')), '');
    if char_length(v_note) > 300 then raise exception 'Комментарий — не длиннее 300 символов' using errcode = '22023'; end if;
    if v_status = 'expected' then
      v_from := gimi_v119_private.as_date(v_data->>'expected_from');
      v_to := gimi_v119_private.as_date(v_data->>'expected_to');
      if v_from is null then raise exception 'Укажите предполагаемую дату поступления' using errcode = '22023'; end if;
      if v_to is not null and v_to < v_from then raise exception 'Конец периода не может быть раньше начала' using errcode = '22023'; end if;
      if v_to = v_from then v_to := null; end if;
      if coalesce(v_to, v_from) < v_min then raise exception 'Дата поступления уже прошла. Укажите сегодняшнюю или будущую дату' using errcode = '22023'; end if;
      if coalesce(v_to, v_from) > v_today + 365 then raise exception 'Дата поступления — не позже чем через год' using errcode = '22023'; end if;
    end if;
  end if;

  if a.offer_id is not null and a.status = v_status and a.expected_from is not distinct from v_from
     and a.expected_to is not distinct from v_to and a.note is not distinct from v_note then
    -- Повтор уже сохранённого запроса (двойное нажатие, повтор после обрыва связи).
    return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', false);
  end if;
  if v_data ? 'revision' then
    begin
      v_revision := (v_data->>'revision')::integer;
    exception when others then v_revision := null; end;
    if v_revision is distinct from coalesce(a.revision, 0) then
      raise exception 'Наличие уже изменено. Обновите данные и повторите' using errcode = '40001';
    end if;
  end if;
  perform gimi_launch_private.consume(v_uid, 'avail_v119', 3600, 40);

  if a.offer_id is null then
    insert into gimi_v119_private.availability (offer_id, status, expected_from, expected_to, note, updated_by)
    values (v_offer, v_status, v_from, v_to, v_note, v_uid) returning * into a;
    insert into gimi_v119_private.availability_history (offer_id, revision, term_revision, kind, status, expected_from, expected_to, note, actor_id)
    values (v_offer, a.revision, a.term_revision, 'created', a.status, a.expected_from, a.expected_to, a.note, v_uid);
    -- Наличие, указанное вместе с новым предложением, покупатель увидит в самом предложении; отдельное уведомление —
    -- только когда продавец дополнил давно отправленное предложение.
    if o.created_at < now() - interval '10 minutes' then
      perform gimi_v119_private.notify_once(v_offer, o.request_id, o.buyer_id, v_uid, 'term', a.term_revision, '',
        'Продавец указал наличие',
        'По желанию «' || left(o.title, 80) || '»: ' || gimi_v119_private.status_text(a.status, a.expected_from, a.expected_to) || '.');
    end if;
    return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', true);
  end if;

  v_term := a.status <> v_status or a.expected_from is distinct from v_from or a.expected_to is distinct from v_to;
  v_kind := case when not v_term then 'note' when a.status = 'expected' and v_status = 'in_stock' then 'arrived' else 'term' end;
  v_old := gimi_v119_private.status_text(a.status, a.expected_from, a.expected_to);
  update gimi_v119_private.availability
     set status = v_status, expected_from = v_from, expected_to = v_to, note = v_note,
         revision = revision + 1, term_revision = term_revision + (case when v_term then 1 else 0 end),
         arrived_at = case when v_kind = 'arrived' then now() when v_status = 'in_stock' then arrived_at else null end,
         updated_by = v_uid, updated_at = now()
   where offer_id = v_offer returning * into a;
  insert into gimi_v119_private.availability_history (offer_id, revision, term_revision, kind, status, expected_from, expected_to, note, actor_id)
  values (v_offer, a.revision, a.term_revision, v_kind, a.status, a.expected_from, a.expected_to, a.note, v_uid);

  if v_term then
    if v_kind = 'arrived' then
      v_title := 'Товар поступил к продавцу';
      v_body := 'По желанию «' || left(o.title, 80) || '» продавец отметил: товар в наличии. Откройте предложение, чтобы обсудить получение.';
    elsif a.status = 'expected' then
      v_title := 'Продавец изменил срок поступления';
      v_body := 'По желанию «' || left(o.title, 80) || '»: предполагаемое поступление к продавцу — ' || gimi_v119_private.period_text(a.expected_from, a.expected_to)
        || ' (было: ' || v_old || '). Проверьте, подходит ли вам срок.';
    else
      v_title := 'Продавец обновил наличие';
      v_body := 'По желанию «' || left(o.title, 80) || '»: теперь ' || gimi_v119_private.status_text(a.status, a.expected_from, a.expected_to) || ' (было: ' || v_old || ').';
    end if;
    perform gimi_v119_private.notify_once(v_offer, o.request_id, o.buyer_id, v_uid, 'term', a.term_revision, '', v_title, v_body);
  end if;
  return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', true);
end $$;
revoke all on function public.gimi_offer_availability_v119(text, jsonb) from public, anon;
grant execute on function public.gimi_offer_availability_v119(text, jsonb) to authenticated;

-- Отправка предложения вместе с наличием одной операцией: либо сохраняется всё, либо ничего.
-- Функция работает с правами вызывающего: вставка предложения проходит те же правила доступа, ограничения частоты
-- и проверки, что и обычная отправка из формы.
create or replace function public.gimi_offer_send_v119(p_offer jsonb, p_availability jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if p_offer is null or jsonb_typeof(p_offer) <> 'object' then raise exception 'Проверьте предложение' using errcode = '22023'; end if;
  insert into public.offers (request_id, seller_id, price, valid_until, description, is_alternative, alternative_diff)
  values ((p_offer->>'request_id')::uuid, v_uid, (p_offer->>'price')::numeric, (p_offer->>'valid_until')::timestamptz,
          p_offer->>'description', coalesce((p_offer->>'is_alternative')::boolean, false), p_offer->>'alternative_diff')
  returning id into v_id;
  if p_availability is not null and jsonb_typeof(p_availability) = 'object' then
    perform public.gimi_offer_availability_v119('set', p_availability || jsonb_build_object('offer_id', v_id, 'revision', 0));
  end if;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.gimi_offer_send_v119(jsonb, jsonb) from public, anon;
grant execute on function public.gimi_offer_send_v119(jsonb, jsonb) to authenticated;

-- ───────────────────────── Снимок наличия при выборе продавца ─────────────────────────

create or replace function gimi_v119_private.deal_snapshot()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into gimi_v119_private.deal_terms (deal_id, status, expected_from, expected_to, note, term_revision)
    select new.id, a.status, a.expected_from, a.expected_to, a.note, a.term_revision
      from gimi_v119_private.availability a where a.offer_id = new.offer_id
    on conflict (deal_id) do nothing;
  exception when others then
    raise warning 'gimi v119: снимок наличия не сохранён: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function gimi_v119_private.deal_snapshot() from public, anon, authenticated;
drop trigger if exists zz_availability_snapshot_v119 on public.deals;
create trigger zz_availability_snapshot_v119 after insert on public.deals
  for each row execute function gimi_v119_private.deal_snapshot();
