-- ГИММИ 158 (AUDIT-070): общий порядок блокировок «желание → предложение» в gimi_offer_availability_v119.
-- Одновременные ставка в торгах (lower_bid: requests → offers) и смена наличия (offers → requests через триггеры)
-- взаимно блокировались (deadlock в CI, тест offer_updated_v124). Теперь наличие сначала берёт те же строки в том же порядке.
-- Откат: supabase/rollback/20270111200000_gimmi_lockorder_v158_rollback.sql (прежнее тело функции).

CREATE OR REPLACE FUNCTION public.gimi_offer_availability_v119(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- ГИММИ 158 (AUDIT-070): общий порядок блокировок «желание → предложение», как в торгах (hochu_auction_private.lower_bid).
  -- Без него одновременные ставка и смена наличия одного предложения могли взаимно заблокироваться (deadlock).
  perform 1 from public.requests where id = o.request_id for update;
  perform 1 from public.offers where id = v_offer for update;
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
end $function$

;
