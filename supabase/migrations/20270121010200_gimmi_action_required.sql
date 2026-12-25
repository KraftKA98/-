-- ГИММИ (новый аудит, п. 558): покупатель не меняет наличие и комментарий продавца.
-- В gimi_offer_availability_v119 проверка «это твоё предложение?» молчала, если запрос не назвал действие:
-- «null not in ('set', …)» и «null in (…) and …» дают не «да», а «неизвестно», и функция шла дальше — в ветку продавца.
-- Покупатель (и любой, кто знает номер предложения) вписывал наличие, срок и комментарий от имени продавца,
-- а сделка запоминала это как условия продавца.
--   • пустое и неизвестное действие отклоняется в начале — до поиска предложения и любых записей;
--   • проверка хозяина строгая: нет точного «да» — «Предложение не найдено»;
--   • та же проверка действия поправлена в gimi_deal_terms_v122, gimi_deal_team_v120, gimi_selection_v122, gimmi_nps_v156
--     и в hochu_guidance_private.api (сроки сделки: пустое действие писало пустое событие и слало уведомление второй стороне).
-- Сайт всегда называет действие, поэтому для него ничего не меняется. Права функций прежние (create or replace их сохраняет).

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
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('get', 'set', 'arrived', 'answer') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;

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
  -- Строгая проверка хозяина: наличие и срок меняет только продавец, отвечает только покупатель; нет точного «да» — отказ.
  if not found
     or not coalesce(case when p_action in ('set', 'arrived') then o.seller_id = v_uid
                          when p_action = 'answer' then o.buyer_id = v_uid end, false) then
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
    if v_answer is null or v_answer not in ('wait', 'sooner') then raise exception 'Выбери ответ: «Готов ждать» или «Нужен раньше»' using errcode = '22023'; end if;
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
      raise exception 'Срок изменился. Проверь новые данные и ответь ещё раз' using errcode = '40001';
    end if;
    if coalesce(a.expected_to, a.expected_from) < v_today then
      raise exception 'Срок поступления прошёл. Дождись, пока продавец уточнит дату, или напиши ему' using errcode = '22023';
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
        else 'По желанию «' || left(o.title, 80) || '»: покупателю нужно раньше, чем ' || gimi_v119_private.period_text(a.expected_from, a.expected_to) || '. Если можешь ускорить — обнови срок или напиши в чат.' end);
    return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', true);
  end if;

  -- ── Продавец: указать наличие, изменить срок, отметить поступление ──
  if p_action = 'arrived' then
    if a.offer_id is null then raise exception 'Сначала укажи наличие' using errcode = '22023'; end if;
    if a.status = 'in_stock' then return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', false); end if;
    if a.status <> 'expected' then raise exception 'Отметить поступление можно только для ожидаемого товара' using errcode = '22023'; end if;
    v_status := 'in_stock'; v_from := null; v_to := null; v_note := a.note;
  else
    v_status := v_data->>'status';
    if v_status is null or v_status not in ('in_stock', 'to_order', 'expected') then raise exception 'Укажи наличие' using errcode = '22023'; end if;
    v_note := nullif(btrim(regexp_replace(coalesce(v_data->>'note', ''), '\s+', ' ', 'g')), '');
    if char_length(v_note) > 300 then raise exception 'Комментарий — не длиннее 300 символов' using errcode = '22023'; end if;
    if v_status = 'expected' then
      v_from := gimi_v119_private.as_date(v_data->>'expected_from');
      v_to := gimi_v119_private.as_date(v_data->>'expected_to');
      if v_from is null then raise exception 'Укажи предполагаемую дату поступления' using errcode = '22023'; end if;
      if v_to is not null and v_to < v_from then raise exception 'Конец периода не может быть раньше начала' using errcode = '22023'; end if;
      if v_to = v_from then v_to := null; end if;
      if coalesce(v_to, v_from) < v_min then raise exception 'Дата поступления уже прошла. Укажи сегодняшнюю или будущую дату' using errcode = '22023'; end if;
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
      raise exception 'Наличие уже изменено. Обнови данные и повтори' using errcode = '40001';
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
      v_body := 'По желанию «' || left(o.title, 80) || '» продавец отметил: товар в наличии. Открой предложение, чтобы обсудить получение.';
    elsif a.status = 'expected' then
      v_title := 'Продавец изменил срок поступления';
      v_body := 'По желанию «' || left(o.title, 80) || '»: предполагаемое поступление к продавцу — ' || gimi_v119_private.period_text(a.expected_from, a.expected_to)
        || ' (было: ' || v_old || '). Проверь, подходит ли тебе срок.';
    else
      v_title := 'Продавец обновил наличие';
      v_body := 'По желанию «' || left(o.title, 80) || '»: теперь ' || gimi_v119_private.status_text(a.status, a.expected_from, a.expected_to) || ' (было: ' || v_old || ').';
    end if;
    perform gimi_v119_private.notify_once(v_offer, o.request_id, o.buyer_id, v_uid, 'term', a.term_revision, '', v_title, v_body);
  end if;
  return gimi_v119_private.state(v_offer, v_uid) || jsonb_build_object('changed', true);
end $function$;

CREATE OR REPLACE FUNCTION public.gimi_deal_terms_v122(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_deal uuid := gimi_v122_private.as_uuid(p_data ->> 'deal_id');
  v_change uuid := gimi_v122_private.as_uuid(p_data ->> 'change_id');
  v_key uuid := gimi_v122_private.as_uuid(p_data ->> 'key');
  v_role text;
  d public.deals%rowtype;
  f hochu_workspace_private.flow%rowtype;
  c gimi_v122_private.term_changes%rowtype;
  v_rev integer;
  v_open boolean;
  t jsonb := coalesce(p_data -> 'terms', '{}'::jsonb);
  v_set jsonb := '{}'::jsonb;
  v_old jsonb; v_new jsonb;
  v_price numeric; v_text text; v_new_text text; v_new_price numeric;
  v_unit text; v_label text; k_rate bigint; n_count integer; n_hours numeric; k_total bigint;
  v_comment text := btrim(coalesce(p_data ->> 'comment', ''));
  v_delivery text; v_shipping text;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('get', 'propose', 'accept', 'decline', 'withdraw', 'agree') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if p_action <> 'get' and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  if p_action = 'get' then select * into d from public.deals where id = v_deal;
  else select * into d from public.deals where id = v_deal for update; end if;
  v_role := case when d.id is null then null else gimi_v122_private.deal_role(v_deal, v_uid) end;
  if v_role is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if p_action = 'get' then return gimi_v122_private.deal_state(v_deal, v_uid); end if;
  if v_role = 'staff' then raise exception 'Условия сделки согласуют покупатель и продавец' using errcode = '42501'; end if;

  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
  select revision into v_rev from gimi_v122_private.deal_terms where deal_id = v_deal;
  v_rev := coalesce(v_rev, 1);
  v_open := d.status = 'selected' and coalesce(f.stage, 'selected') in ('selected', 'agreed', 'ready', 'shipped', 'started', 'work_done');
  v_price := coalesce(d.offer_price, (select o.price from public.offers o where o.id = d.offer_id));
  v_text := coalesce(d.offer_description, (select o.description from public.offers o where o.id = d.offer_id), '');

  -- ── Подтверждение согласованных условий (прежний шаг сделки) со сверкой версии условий ──
  if p_action = 'agree' then
    if (v_role = 'buyer' and coalesce(f.buyer_agreed, false)) or (v_role = 'seller' and coalesce(f.seller_agreed, false)) then
      return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true);   -- повтор после потерянного ответа
    end if;
    if exists (select 1 from gimi_v122_private.term_changes where deal_id = v_deal and status = 'pending') then
      raise exception 'Сначала ответь на предложенное изменение условий' using errcode = '40001';
    end if;
    if (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev then
      raise exception 'Условия сделки изменились. Проверь их заново.' using errcode = '40001';
    end if;
    perform public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', v_deal, 'step', 'agree', 'revision', p_data -> 'flow_revision'));
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  -- ── Предложение новых условий ──
  if p_action = 'propose' then
    if v_role <> 'seller' then raise exception 'Изменить условия предлагает продавец' using errcode = '42501'; end if;
    if v_key is null then raise exception 'Нет ключа запроса' using errcode = '22023'; end if;
    select * into c from gimi_v122_private.term_changes where deal_id = v_deal and client_key = v_key;
    if found then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true, 'change_id', c.id); end if;
    if not v_open then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
    if hochu_workspace_private.blocked(d.buyer_id, d.seller_id) then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501'; end if;
    if (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev then
      raise exception 'Условия сделки уже изменились. Открой их заново.' using errcode = '40001';
    end if;
    if exists (select 1 from gimi_v122_private.term_changes where deal_id = v_deal and status = 'pending') then
      raise exception 'Покупатель ещё не ответил на прежнее предложение. Отзови его, чтобы отправить новое.' using errcode = '23505';
    end if;
    if (select count(*) from gimi_v122_private.term_changes where proposed_by = v_uid and created_at > clock_timestamp() - interval '1 hour') >= 20 then
      raise exception 'Слишком много изменений условий за час. Попробуй позже' using errcode = '42501';
    end if;
    if jsonb_typeof(t) <> 'object' then raise exception 'Проверь условия' using errcode = '22023'; end if;
    if char_length(v_comment) > 300 or v_comment ~ E'[\r\n]' then raise exception 'Комментарий — одна строка до 300 символов' using errcode = '22023'; end if;

    v_old := gimi_v122_private.unit(v_price, v_text, null);
    v_new_price := v_price;
    -- Единица и состав цены: сумму считает сервер.
    if t ? 'unit' then
      v_unit := t ->> 'unit';
      v_label := case v_unit when 'piece' then 'за штуку' when 'kit' then 'за комплект' when 'hour' then 'за час' when 'job' then 'за всю работу' end;
      if v_label is null then raise exception 'Единица цены — за штуку, за комплект, за час или за всю работу' using errcode = '22023'; end if;
      v_set := jsonb_build_object('Единица цены', v_label, 'Цена за единицу, ₽', null, 'Количество единиц', null, 'Согласовано часов', null, 'Состав комплекта', null);
      if v_unit = 'job' then
        k_total := gimi_v122_private.kop(t ->> 'total');
        if k_total is null or k_total < 1 or k_total > 100000000000 then raise exception 'Сумма за всю работу — больше нуля и не больше 1 000 000 000 ₽, копейки — не больше двух знаков' using errcode = '22023'; end if;
      else
        k_rate := gimi_v122_private.kop(t ->> 'unit_price');
        if k_rate is null then raise exception 'Цена за единицу — число, копейки — не больше двух знаков' using errcode = '22023'; end if;
        if k_rate < 1 then raise exception 'Цена за единицу должна быть больше нуля' using errcode = '22023'; end if;
        if k_rate > 100000000000 then raise exception 'Цена за единицу — не больше 1 000 000 000 ₽' using errcode = '22023'; end if;
        v_set := v_set || jsonb_build_object('Цена за единицу, ₽', gimi_v122_private.money_text(k_rate));
        if v_unit = 'piece' then
          n_count := d.quantity;                                            -- количество штук берётся из сделки, а не от клиента
          v_set := v_set || jsonb_build_object('Количество единиц', n_count::text);
          k_total := k_rate * n_count;
        elsif v_unit = 'kit' then
          if coalesce(t ->> 'count', '') !~ '^[0-9]{1,5}$' or (t ->> 'count')::integer not between 1 and 10000 then raise exception 'Количество комплектов — целое число от 1 до 10 000' using errcode = '22023'; end if;
          n_count := (t ->> 'count')::integer;
          if char_length(btrim(coalesce(t ->> 'kit', ''))) not between 3 and 300 or (t ->> 'kit') ~ E'[\r\n]' then raise exception 'Опиши состав комплекта — одна строка от 3 до 300 символов' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Количество единиц', n_count::text, 'Состав комплекта', btrim(t ->> 'kit'));
          k_total := k_rate * n_count;
        else
          if t ->> 'hours' is null or t ->> 'hours' = '' then k_total := k_rate;                 -- часы не согласованы: сумма = ставка
          elsif (t ->> 'hours') !~ '^[0-9]{1,5}(\.[05])?$' or (t ->> 'hours')::numeric < 0.5 or (t ->> 'hours')::numeric > 10000 then
            raise exception 'Часы — от 0,5 до 10 000 с шагом 0,5' using errcode = '22023';
          else
            n_hours := (t ->> 'hours')::numeric;
            if (k_rate * (n_hours * 2)::bigint) % 2 <> 0 then raise exception 'Ставка × часы должна давать сумму в целых копейках' using errcode = '22023'; end if;
            k_total := k_rate * (n_hours * 2)::bigint / 2;
            v_set := v_set || jsonb_build_object('Согласовано часов', trim(trailing '.' from trim(trailing '0' from to_char(n_hours, 'FM99990.0'))));
          end if;
        end if;
      end if;
      if k_total > 100000000000 then raise exception 'Итоговая сумма — не больше 1 000 000 000 ₽' using errcode = '22023'; end if;
      v_new_price := k_total / 100.0;
    end if;
    -- Дополнительные услуги.
    if t ? 'extras' then
      if jsonb_typeof(t -> 'extras') = 'null' or btrim(coalesce(t ->> 'extras', '')) = '' then
        v_set := v_set || jsonb_build_object('Дополнительные услуги', null, 'Стоимость дополнительных услуг, ₽', null);
      else
        if char_length(btrim(t ->> 'extras')) not between 3 and 200 or (t ->> 'extras') ~ E'[\r\n]' then raise exception 'Дополнительные услуги — одна строка от 3 до 200 символов' using errcode = '22023'; end if;
        v_set := v_set || jsonb_build_object('Дополнительные услуги', btrim(t ->> 'extras'), 'Стоимость дополнительных услуг, ₽', null);
        if coalesce(t ->> 'extras_cost', '') <> '' then
          if gimi_v122_private.kop(t ->> 'extras_cost') is null or gimi_v122_private.kop(t ->> 'extras_cost') > 100000000000 then raise exception 'Стоимость дополнительных услуг — от 0 до 1 000 000 000 ₽, копейки — не больше двух знаков' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Стоимость дополнительных услуг, ₽', gimi_v122_private.money_text(gimi_v122_private.kop(t ->> 'extras_cost')));
        end if;
      end if;
    end if;
    -- Получение и доставка: те же значения, что в форме предложения.
    if t ? 'delivery' then
      v_delivery := t ->> 'delivery';
      if v_delivery not in ('Самовывоз', 'Доставка', 'Самовывоз и доставка') then raise exception 'Проверь способ получения' using errcode = '22023'; end if;
      v_set := v_set || jsonb_build_object('Получение товара', v_delivery, 'Оплата доставки', null, 'Стоимость доставки, ₽', null);
      if v_delivery <> 'Самовывоз' then
        v_shipping := coalesce(t ->> 'shipping', 'unknown');
        if v_shipping = 'free' then v_set := v_set || jsonb_build_object('Оплата доставки', 'Бесплатно');
        elsif v_shipping = 'fixed' then
          if coalesce(t ->> 'shipping_cost', '') !~ '^[0-9]{1,10}$' or (t ->> 'shipping_cost')::bigint > 1000000000 then raise exception 'Стоимость доставки — целое число рублей от 0 до 1 000 000 000' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Оплата доставки', 'Фиксированная стоимость', 'Стоимость доставки, ₽', ((t ->> 'shipping_cost')::bigint)::text);
        elsif v_shipping = 'unknown' then v_set := v_set || jsonb_build_object('Оплата доставки', 'По договорённости');
        else raise exception 'Проверь оплату доставки' using errcode = '22023';
        end if;
      end if;
    end if;

    v_new_text := gimi_v122_private.set_lines(v_text, v_set);
    if char_length(v_new_text) > 2000 then raise exception 'Условия получились слишком длинными: вместе с описанием допускается 2000 символов' using errcode = '22023'; end if;
    v_new := gimi_v122_private.unit(v_new_price, v_new_text, case when coalesce(v_unit, v_old ->> 'unit') = 'piece' then d.quantity end);
    if (v_new ->> 'error') is not null then raise exception '%', v_new ->> 'error' using errcode = '22023'; end if;
    if v_new_price = v_price and v_new_text = v_text then raise exception 'Новые условия совпадают с действующими' using errcode = '22023'; end if;

    insert into gimi_v122_private.term_changes (deal_id, base_revision, proposed_by, old_price, old_description, new_price, new_description, comment, client_key)
    values (v_deal, v_rev, v_uid, v_price, v_text, v_new_price, v_new_text, v_comment, v_key) returning * into c;
    perform gimi_v122_private.note(d.buyer_id, v_deal, 'Продавец предложил изменить условия сделки', 'Проверь новые условия: они начнут действовать только после твоего согласия.');
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false, 'change_id', c.id);
  end if;

  -- ── Ответ на предложение ──
  select * into c from gimi_v122_private.term_changes where id = v_change and deal_id = v_deal for update;
  if not found then raise exception 'Предложение об изменении условий не найдено' using errcode = '42501'; end if;

  if p_action = 'withdraw' then
    if v_role <> 'seller' then raise exception 'Отозвать предложение может продавец' using errcode = '42501'; end if;
    if c.status = 'withdrawn' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
    update gimi_v122_private.term_changes set status = 'withdrawn', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  if v_role <> 'buyer' then raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
  if p_action = 'decline' then
    if c.status = 'declined' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
    if c.status <> 'pending' then raise exception 'Это предложение уже неактуально. Обнови условия сделки.' using errcode = '40001'; end if;
    update gimi_v122_private.term_changes set status = 'declined', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
    perform gimi_v122_private.note(d.seller_id, v_deal, 'Покупатель отклонил изменение условий', 'Действуют прежние условия сделки.');
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  -- accept
  if c.status = 'accepted' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
  if c.status <> 'pending' then raise exception 'Это предложение уже неактуально. Обнови условия сделки.' using errcode = '40001'; end if;
  if not v_open then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
  if c.base_revision <> v_rev or (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev
     or c.old_price is distinct from v_price or c.old_description is distinct from v_text then
    raise exception 'Условия сделки изменились. Проверь их заново.' using errcode = '40001';
  end if;
  update public.deals set offer_price = c.new_price, offer_description = c.new_description where id = v_deal;
  -- Чек сделки («согласованная сумма») показывает действующие условия.
  if to_regclass('hochu_growth_private.receipts') is not null then
    execute 'update hochu_growth_private.receipts set price = $1, offer_description = $2 where deal_id = $3' using c.new_price, c.new_description, v_deal;
  end if;
  insert into gimi_v122_private.deal_terms (deal_id, revision) values (v_deal, v_rev + 1)
  on conflict (deal_id) do update set revision = excluded.revision, changed_at = clock_timestamp();
  update gimi_v122_private.term_changes set status = 'accepted', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
  perform gimi_v122_private.note(d.seller_id, v_deal, 'Покупатель принял новые условия', 'Условия сделки обновлены.');
  return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
end $function$;

CREATE OR REPLACE FUNCTION public.gimi_deal_team_v120(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_deal uuid;
  v_shop uuid;
  v_user uuid;
  d record;
  a gimi_v120_private.assignments%rowtype;
  f hochu_workspace_private.flow%rowtype;
  v_manage text;
  v_tasks text[];
  v_state jsonb;
  v_shops uuid[];
  v_name text;
  v_old_name text;
  v_actor_name text;
  v_expected bigint;
  v_stale boolean := false;
  v_body text;
  v_client uuid;
  v_message uuid;
  v_at timestamptz;
  v_step text;
  v_need text;
  v_next text;
  v_service boolean;
  v_owner uuid;
  v_work text;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if jsonb_typeof(v_data) <> 'object' then raise exception 'Некорректные параметры' using errcode = '22023'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('get', 'board', 'my', 'view', 'chat_list', 'authors', 'assign', 'unassign', 'member', 'chat_send', 'step') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  if p_action in ('assign', 'unassign', 'member', 'chat_send', 'step') and not public.hochu_account_active_v10() then
    raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501';
  end if;
  v_deal := gimi_v120_private.as_uuid(v_data->>'deal_id');

  -- ── Чтение ──
  if p_action = 'get' then
    v_state := gimi_v120_private.state(v_deal, v_uid);
    if v_state is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
    return v_state;

  elsif p_action = 'my' then
    return jsonb_build_object(
      'items', coalesce((select jsonb_agg(x.item order by x.assigned_at desc) from (
          select q.assigned_at, jsonb_build_object('deal_id', q.deal_id, 'title', r.title, 'stage', fl.stage, 'tasks', to_jsonb(q.tasks),
                   'assigned_at', q.assigned_at, 'quantity', dl.quantity, 'offer_id', dl.offer_id, 'request_id', dl.request_id,
                   'shop_name', s.name, 'prepared_at', q.prepared_at, 'handed_at', q.handed_at) as item
            from gimi_v120_private.assignments q
            join public.deals dl on dl.id = q.deal_id and dl.status = 'selected'
            join public.requests r on r.id = dl.request_id
            join hochu_growth_private.shops s on s.id = q.shop_id and s.owner_id = dl.seller_id
            left join hochu_workspace_private.flow fl on fl.deal_id = q.deal_id
           where q.employee_id = v_uid and q.ended_at is null and v_uid not in (dl.buyer_id, dl.seller_id)
             and gimi_v120_private.member_ok(q.shop_id, v_uid)
           order by q.assigned_at desc limit 100) x), '[]'::jsonb),
      'can_board', exists (select 1 from hochu_growth_private.shops s where s.active and (
          (s.owner_id = v_uid and hochu_social_private.plan(v_uid) >= 2)
          or (gimi_v120_private.member_ok(s.id, v_uid) and exists (select 1 from gimi_v120_private.member_settings m
                where m.shop_id = s.id and m.user_id = v_uid and m.can_assign)))));

  elsif p_action = 'board' then
    select coalesce(array_agg(s.id), '{}'::uuid[]) into v_shops from hochu_growth_private.shops s
     where s.active and (v_data->>'shop_id' is null or s.id = gimi_v120_private.as_uuid(v_data->>'shop_id'))
       and ((s.owner_id = v_uid and hochu_social_private.plan(v_uid) >= 2)
         or (gimi_v120_private.member_ok(s.id, v_uid) and exists (select 1 from gimi_v120_private.member_settings m
               where m.shop_id = s.id and m.user_id = v_uid and m.can_assign)));
    if cardinality(v_shops) = 0 then raise exception 'Нет доступа к назначениям этого магазина' using errcode = '42501'; end if;
    return jsonb_build_object(
      'shops', (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'owner', s.owner_id = v_uid) order by s.name)
                  from hochu_growth_private.shops s where s.id = any(v_shops)),
      'team', coalesce((select jsonb_agg(jsonb_build_object('shop_id', t.shop_id, 'user_id', t.user_id,
                  'name', gimi_v120_private.shown_name(t.shop_id, t.user_id),
                  'profile_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = t.user_id), 'Пользователь'),
                  'work_name', m.work_name, 'role', t.role, 'status', t.status, 'can_assign', coalesce(m.can_assign, false),
                  'assignable', gimi_v120_private.member_ok(t.shop_id, t.user_id)) order by t.created_at)
                from hochu_social_private.team t
                join hochu_growth_private.shops s on s.id = t.shop_id
                left join gimi_v120_private.member_settings m on m.shop_id = t.shop_id and m.user_id = t.user_id
               where t.shop_id = any(v_shops) and (s.owner_id = v_uid or t.status = 'active')), '[]'::jsonb),
      'deals', coalesce((select jsonb_agg(x.item order by x.selected_at desc) from (
          select dl.selected_at, jsonb_build_object('deal_id', dl.id, 'title', r.title, 'stage', fl.stage, 'selected_at', dl.selected_at,
                   'quantity', dl.quantity,
                   'assignment', (select jsonb_build_object('id', q.id, 'employee_id', q.employee_id,
                                    'name', gimi_v120_private.shown_name(q.shop_id, q.employee_id), 'tasks', to_jsonb(q.tasks),
                                    'assigned_at', q.assigned_at, 'active', gimi_v120_private.member_ok(q.shop_id, q.employee_id))
                                    from gimi_v120_private.assignments q where q.deal_id = dl.id and q.ended_at is null)) as item
            from public.deals dl
            join public.requests r on r.id = dl.request_id
            left join hochu_workspace_private.flow fl on fl.deal_id = dl.id
           where dl.status = 'selected'
             and dl.seller_id in (select s.owner_id from hochu_growth_private.shops s where s.id = any(v_shops))
             and exists (select 1 from gimi_v120_private.deal_shops(dl.id) ds(shop_id) where ds.shop_id = any(v_shops))
           order by dl.selected_at desc limit 100) x), '[]'::jsonb));

  elsif p_action = 'view' then
    v_state := gimi_v120_private.employee_view(v_deal, v_uid);
    if v_state is null then raise exception 'Назначение снято или сделка недоступна' using errcode = '42501'; end if;
    return v_state;

  elsif p_action = 'chat_list' then
    a := gimi_v120_private.assigned(v_deal, v_uid);
    if a.id is null then raise exception 'Назначение снято или сделка недоступна' using errcode = '42501'; end if;
    if not ('chat' = any(a.tasks)) then raise exception 'Переписка по этой сделке тебе не назначена' using errcode = '42501'; end if;
    select x.offer_id, x.buyer_id, x.seller_id into d from public.deals x where x.id = v_deal;
    return jsonb_build_object('deal_id', v_deal, 'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'at', m.created_at,
               'side', case when m.sender_id = d.buyer_id then 'buyer' else 'store' end,
               'mine', m.sender_id = v_uid,
               'author', case when m.sender_id = d.buyer_id then null
                              when m.sender_id = d.seller_id then 'Владелец магазина'
                              else gimi_v120_private.shown_name(a.shop_id, m.sender_id) end,
               'voice', exists (select 1 from hochu_trade_private.voices v where v.message_id = m.id)) order by m.created_at, m.id)
        from (select * from public.messages z where z.offer_id = d.offer_id order by z.created_at desc, z.id desc limit 80) m), '[]'::jsonb));

  elsif p_action = 'authors' then
    -- Кто из сотрудников писал в диалоге от имени магазина: для подписи сообщений у покупателя, владельца и самого сотрудника.
    v_user := gimi_v120_private.as_uuid(v_data->>'offer_id');
    select o.id, o.seller_id, r.buyer_id, dl.id as deal_id into d
      from public.offers o join public.requests r on r.id = o.request_id left join public.deals dl on dl.offer_id = o.id
     where o.id = v_user;
    if not found or (v_uid not in (d.seller_id, d.buyer_id)
       and (d.deal_id is null or (gimi_v120_private.assigned(d.deal_id, v_uid)).id is null)) then
      raise exception 'Диалог недоступен' using errcode = '42501';
    end if;
    return jsonb_build_object('offer_id', d.id, 'authors', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.sender_id, 'name', gimi_v120_private.shown_name(
               (select q.shop_id from gimi_v120_private.assignments q where q.deal_id = d.deal_id and q.employee_id = s.sender_id order by q.id desc limit 1),
               s.sender_id)))
        from (select distinct m.sender_id from public.messages m
               where m.offer_id = d.id and m.sender_id not in (d.seller_id, d.buyer_id)) s), '[]'::jsonb));
  end if;

  -- ── Изменения ──
  if p_action = 'member' then
    v_shop := gimi_v120_private.as_uuid(v_data->>'shop_id');
    v_user := coalesce(gimi_v120_private.as_uuid(v_data->>'user_id'), v_uid);
    select s.owner_id into v_owner from hochu_growth_private.shops s where s.id = v_shop and s.active;
    if not found or not exists (select 1 from hochu_social_private.team t
          where t.shop_id = v_shop and t.user_id = v_user and t.status in ('pending', 'active'))
       or (v_owner <> v_uid and v_user <> v_uid)
       or (v_owner <> v_uid and not gimi_v120_private.member_ok(v_shop, v_uid)) then
      raise exception 'Участник команды не найден' using errcode = 'P0002';
    end if;
    if hochu_social_private.plan(v_owner) < 2 then raise exception 'Нужен Business-доступ владельца магазина' using errcode = '42501'; end if;
    if v_data ? 'can_assign' and v_owner <> v_uid then
      raise exception 'Право назначать ответственных выдаёт только владелец магазина' using errcode = '42501';
    end if;
    perform gimi_launch_private.consume(v_uid, 'team_member_v120', 3600, 60);
    if v_data ? 'work_name' then
      v_work := nullif(btrim(regexp_replace(coalesce(v_data->>'work_name', ''), '\s+', ' ', 'g')), '');
      if v_work is not null and (char_length(v_work) < 2 or char_length(v_work) > 40 or v_work ~ '[<>]' or v_work ~* '(https?:|www\.|@|\d{6,})') then
        raise exception 'Рабочее имя — от 2 до 40 символов, без ссылок, почты и телефонов' using errcode = '22023';
      end if;
    end if;
    insert into gimi_v120_private.member_settings as m (shop_id, user_id, work_name, can_assign, updated_by)
    values (v_shop, v_user, v_work, coalesce((v_data->>'can_assign')::boolean, false), v_uid)
    on conflict (shop_id, user_id) do update set
      work_name = case when v_data ? 'work_name' then excluded.work_name else m.work_name end,
      can_assign = case when v_data ? 'can_assign' then excluded.can_assign else m.can_assign end,
      updated_by = v_uid, updated_at = now();
    return (select jsonb_build_object('shop_id', m.shop_id, 'user_id', m.user_id, 'work_name', m.work_name, 'can_assign', m.can_assign,
                     'name', gimi_v120_private.shown_name(m.shop_id, m.user_id))
              from gimi_v120_private.member_settings m where m.shop_id = v_shop and m.user_id = v_user);
  end if;

  -- Дальше — действия по конкретной сделке. Одновременные действия по одной сделке выполняются по очереди.
  if v_deal is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gimi_v120_deal:' || v_deal::text, 0));
  select x.id, x.buyer_id, x.seller_id, x.status, x.offer_id, x.request_id, r.title, r.is_hidden into d
    from public.deals x join public.requests r on r.id = x.request_id where x.id = v_deal;
  if not found then raise exception 'Сделка недоступна' using errcode = '42501'; end if;

  if p_action in ('assign', 'unassign') then
    v_manage := gimi_v120_private.manage_role(v_deal, v_uid);
    if v_manage is null then
      raise exception 'Назначать ответственного может владелец магазина с командой или менеджер с этим правом' using errcode = '42501';
    end if;
    if d.status <> 'selected' then raise exception 'Сделка уже завершена: назначение не меняется' using errcode = 'P0001'; end if;
    perform gimi_launch_private.consume(v_uid, 'team_assign_v120', 3600, 120);
    select * into a from gimi_v120_private.assignments where deal_id = v_deal and ended_at is null for update;
    -- Клиент сообщает, какое назначение он видел. Расхождение проверяется ниже — после проверки на повтор уже
    -- выполненного запроса: повтор после потери ответа не должен выглядеть как чужое изменение.
    if v_data ? 'expected' then
      v_expected := coalesce(nullif(v_data->>'expected', '')::bigint, 0);
      v_stale := v_expected is distinct from coalesce(a.id, 0);
    end if;
    v_actor_name := case when v_manage = 'owner' then 'Владелец магазина'
                         else (select gimi_v120_private.shown_name(m.shop_id, v_uid) from gimi_v120_private.member_settings m
                                where m.user_id = v_uid and m.can_assign and m.shop_id in (select gimi_v120_private.deal_shops(v_deal)) limit 1) end;

    if p_action = 'unassign' then
      if a.id is null then return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', false); end if;
      if v_stale then
        raise exception 'Назначение уже изменено. Обнови сделку и проверь, кто её ведёт' using errcode = '40001';
      end if;
      v_old_name := gimi_v120_private.shown_name(a.shop_id, a.employee_id);
      update gimi_v120_private.assignments set ended_at = clock_timestamp(), ended_by = v_uid, end_reason = 'removed' where id = a.id;
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
      values (v_deal, 'removed', a.employee_id, v_old_name, a.tasks, v_uid, v_manage, coalesce(v_actor_name, ''));
      perform gimi_v120_private.note(a.employee_id, v_deal, 'Назначение по сделке снято',
        'Сделка «' || left(d.title, 80) || '» больше не закреплена за тобой. Доступ к ней закрыт.');
      if v_manage = 'manager' then
        perform gimi_v120_private.note(d.seller_id, v_deal, 'Ответственный по сделке снят',
          coalesce(v_actor_name, 'Менеджер') || ' снял ответственного по сделке «' || left(d.title, 80) || '». Сделку ведёшь ты.');
      end if;
      return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', true);
    end if;

    -- assign
    v_user := gimi_v120_private.as_uuid(v_data->>'employee_id');
    if jsonb_typeof(v_data->'tasks') is distinct from 'array' and v_data ? 'tasks' then
      raise exception 'Проверь задачи' using errcode = '22023';
    end if;
    select coalesce(array_agg(t order by array_position(array['chat', 'prepare', 'handout'], t)), '{}'::text[]) into v_tasks
      from (select distinct value as t from jsonb_array_elements_text(coalesce(v_data->'tasks', '[]'::jsonb))) q;
    if not (v_tasks <@ array['chat', 'prepare', 'handout']::text[]) then raise exception 'Проверь задачи' using errcode = '22023'; end if;
    select ds.shop_id into v_shop from gimi_v120_private.deal_shops(v_deal) ds(shop_id)
     where gimi_v120_private.member_ok(ds.shop_id, v_user)
       and (v_data->>'shop_id' is null or ds.shop_id = gimi_v120_private.as_uuid(v_data->>'shop_id'))
     order by (ds.shop_id = a.shop_id) desc nulls last limit 1;
    if v_user is null or v_shop is null or v_user in (d.buyer_id, d.seller_id) then
      raise exception 'Выбери действующего менеджера этого магазина: приглашение в команду должно быть принято' using errcode = 'P0001';
    end if;
    if hochu_workspace_private.blocked(v_user, d.buyer_id) then
      raise exception 'Назначение невозможно: между этим сотрудником и покупателем действует ограничение общения' using errcode = 'P0001';
    end if;
    v_name := gimi_v120_private.shown_name(v_shop, v_user);

    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop and a.tasks = v_tasks then
      return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', false);
    end if;
    if v_stale then
      raise exception 'Назначение уже изменено. Обнови сделку и проверь, кто её ведёт' using errcode = '40001';
    end if;
    if a.id is not null and a.employee_id = v_user and a.shop_id = v_shop then
      update gimi_v120_private.assignments set tasks = v_tasks where id = a.id;
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
      values (v_deal, 'tasks', v_user, v_name, v_tasks, v_uid, v_manage, coalesce(v_actor_name, ''));
      perform gimi_v120_private.note(v_user, v_deal, 'Назначение по сделке изменено',
        'Сделка «' || left(d.title, 80) || '». Твои задачи: ' || gimi_v120_private.tasks_text(v_tasks) || '.', true);
    else
      if a.id is not null then
        v_old_name := gimi_v120_private.shown_name(a.shop_id, a.employee_id);
        update gimi_v120_private.assignments set ended_at = clock_timestamp(), ended_by = v_uid, end_reason = 'replaced' where id = a.id;
        perform gimi_v120_private.note(a.employee_id, v_deal, 'Назначение по сделке снято',
          'Сделка «' || left(d.title, 80) || '» передана другому сотруднику. Доступ к ней закрыт.');
      end if;
      insert into gimi_v120_private.assignments (deal_id, shop_id, employee_id, tasks, assigned_by)
      values (v_deal, v_shop, v_user, v_tasks, v_uid);
      insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, previous_name, tasks, actor_id, actor_role, actor_name)
      values (v_deal, case when a.id is null then 'assigned' else 'replaced' end, v_user, v_name, v_old_name, v_tasks, v_uid, v_manage, coalesce(v_actor_name, ''));
      perform gimi_v120_private.note(v_user, v_deal, 'Тебе назначена сделка',
        'Сделка «' || left(d.title, 80) || '». Твои задачи: ' || gimi_v120_private.tasks_text(v_tasks) || '.');
    end if;
    if v_manage = 'manager' then
      perform gimi_v120_private.note(d.seller_id, v_deal, 'Назначен ответственный по сделке',
        coalesce(v_actor_name, 'Менеджер') || ' назначил ответственным: ' || v_name || ' (' || gimi_v120_private.tasks_text(v_tasks) || '). Сделка «' || left(d.title, 80) || '».', true);
    end if;
    return gimi_v120_private.state(v_deal, v_uid) || jsonb_build_object('changed', true);
  end if;

  -- ── Действия назначенного сотрудника ──
  a := gimi_v120_private.assigned(v_deal, v_uid);
  if a.id is null then raise exception 'Назначение снято или сделка недоступна' using errcode = '42501'; end if;

  if p_action = 'chat_send' then
    if not ('chat' = any(a.tasks)) then raise exception 'Переписка по этой сделке тебе не назначена' using errcode = '42501'; end if;
    v_client := gimi_v120_private.as_uuid(v_data->>'client_id');
    if v_client is null then raise exception 'Не хватает метки сообщения. Обнови страницу' using errcode = '22023'; end if;
    select s.message_id into v_message from gimi_v120_private.sent s where s.client_id = v_client and s.employee_id = v_uid;
    if v_message is not null then return jsonb_build_object('message_id', v_message, 'duplicate', true); end if;
    v_body := btrim(coalesce(v_data->>'body', ''));
    if char_length(v_body) < 1 or char_length(v_body) > 2000 then
      raise exception 'Сообщение — от 1 до 2000 символов' using errcode = '22023';
    end if;
    if d.is_hidden or not hochu_calls_private.allowed_pair(d.seller_id, d.buyer_id) or hochu_workspace_private.blocked(v_uid, d.buyer_id) then
      raise exception 'Переписка с этим покупателем сейчас ограничена' using errcode = '42501';
    end if;
    if not public.hochu_can_post_v10('message') then
      raise exception 'Слишком много сообщений за час. Продолжи позже' using errcode = 'P0001';
    end if;
    -- Автор сообщения — сам сотрудник; покупатель видит его как сообщение магазина.
    insert into public.messages (offer_id, sender_id, body) values (d.offer_id, v_uid, v_body) returning id, created_at into v_message, v_at;
    insert into gimi_v120_private.sent (client_id, employee_id, message_id) values (v_client, v_uid, v_message);
    begin
      insert into public.notifications (recipient_id, offer_id, title, body)
      values (d.buyer_id, d.offer_id, 'Новое сообщение', 'Продавец написал тебе. Ответ ждёт в чате.');
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;
    end;
    return jsonb_build_object('message_id', v_message, 'at', v_at, 'duplicate', false);

  elsif p_action = 'step' then
    v_step := v_data->>'step';
    v_need := case v_step when 'ready' then 'prepare' when 'started' then 'prepare' when 'shipped' then 'handout' when 'work_done' then 'handout' end;
    if v_need is null then raise exception 'Это действие сотруднику недоступно' using errcode = '42501'; end if;
    if not (v_need = any(a.tasks)) then raise exception 'Эта задача тебе не назначена' using errcode = '42501'; end if;
    perform 1 from public.deals x where x.id = v_deal for update;
    select * into f from hochu_workspace_private.flow where deal_id = v_deal for update;
    if not found then raise exception 'Этапы сделки недоступны' using errcode = 'P0001'; end if;
    if f.revision is distinct from nullif(v_data->>'revision', '')::bigint then
      raise exception 'Этап изменился. Обнови сделку' using errcode = '40001';
    end if;
    select coalesce(m.service, false) into v_service from public.requests r
      left join hochu_workspace_private.category_map m on m.category = r.category where r.id = d.request_id;
    v_service := coalesce(v_service, false);
    -- Те же переходы, что доступны продавцу; согласование условий, отмена и действия покупателя сюда не входят.
    v_next := case
      when v_step = 'ready' and not v_service and f.stage = 'agreed' then 'ready'
      when v_step = 'shipped' and not v_service and f.stage in ('agreed', 'ready') then 'shipped'
      when v_step = 'started' and v_service and f.stage = 'agreed' then 'started'
      when v_step = 'work_done' and v_service and f.stage = 'started' then 'work_done' end;
    if v_next is null then raise exception 'Этот переход недоступен на текущем этапе сделки' using errcode = '42501'; end if;
    perform gimi_launch_private.consume(v_uid, 'team_step_v120', 3600, 60);
    update hochu_workspace_private.flow set stage = v_next, revision = revision + 1, updated_at = clock_timestamp() where deal_id = v_deal;
    insert into hochu_workspace_private.events (deal_id, actor_id, stage, note) values (v_deal, v_uid, v_next, '');
    update gimi_v120_private.assignments
       set prepared_at = case when v_need = 'prepare' then clock_timestamp() else prepared_at end,
           handed_at = case when v_need = 'handout' then clock_timestamp() else handed_at end
     where id = a.id;
    v_name := gimi_v120_private.shown_name(a.shop_id, v_uid);
    insert into gimi_v120_private.history (deal_id, kind, employee_id, employee_name, tasks, actor_id, actor_role, actor_name)
    values (v_deal, case when v_need = 'prepare' then 'prepared' else 'handed' end, v_uid, v_name, a.tasks, v_uid, 'employee', v_name);
    begin
      insert into public.notifications (recipient_id, offer_id, request_id, title, body)
      values (d.buyer_id, d.offer_id, d.request_id, case when v_need = 'prepare' then 'Магазин подготовил заказ' else 'Магазин отметил передачу заказа' end, case when v_need = 'prepare' then 'Заказ собран. Договорись о получении в чате.' else 'Если заказ у тебя — подтверди получение в сделке.' end);
    exception when others then raise warning 'gimi v120: уведомление покупателю пропущено: %', sqlerrm;
    end;
    perform gimi_v120_private.note(d.seller_id, v_deal, 'Сотрудник обновил этап сделки',
      v_name || ': ' || case v_next when 'ready' then 'заказ готов к передаче' when 'shipped' then 'заказ передан или отправлен'
                                    when 'started' then 'работа начата' else 'работа выполнена' end || '. Сделка «' || left(d.title, 80) || '».');
    return gimi_v120_private.employee_view(v_deal, v_uid);
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;

CREATE OR REPLACE FUNCTION public.gimi_selection_v122(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_offer uuid := gimi_v122_private.as_uuid(p_data ->> 'offer_id');
  o public.offers%rowtype;
  r public.requests%rowtype;
  d public.deals%rowtype;
  v_now jsonb;
  v_state jsonb;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode = '42501'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('terms', 'select') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  select * into o from public.offers where id = v_offer;
  if not found then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if p_action = 'select' then
    select * into r from public.requests where id = o.request_id for update;   -- общий замок выбора, ставок и правок желания
  else
    select * into r from public.requests where id = o.request_id;
  end if;
  if not found or v_uid not in (r.buyer_id, o.seller_id) then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if p_action = 'select' and v_uid <> r.buyer_id then raise exception 'Выбрать предложение может только покупатель' using errcode = '42501'; end if;

  select * into d from public.deals where request_id = r.id;
  if p_action = 'select' and d.id is not null then
    if d.offer_id = o.id and d.buyer_id = v_uid then
      return jsonb_build_object('ok', true, 'repeated', true, 'deal_id', d.id);
    end if;
    raise exception 'Продавец уже выбран' using errcode = '23505';
  end if;
  if p_action = 'select' then select * into o from public.offers where id = v_offer for update; end if;

  v_now := gimi_v122_private.offer_version(o.id);
  v_state := jsonb_build_object(
    'offer_id', o.id, 'request_id', r.id, 'version', v_now,
    'unit', gimi_v122_private.unit(o.price, o.description, null),
    'title', r.title, 'category', r.category, 'is_buyer', v_uid = r.buyer_id,
    'seller_name', coalesce((select p.display_name from public.profiles p where p.id = o.seller_id), 'Продавец'),
    'deal_id', d.id,
    'blockers', gimi_v122_private.blockers(o.id));
  if p_action = 'terms' then return v_state; end if;

  if jsonb_typeof(p_data -> 'expected') is distinct from 'object' or (p_data -> 'expected') <> v_now then
    return v_state || jsonb_build_object('ok', false, 'changed', true);
  end if;
  perform gimi_buyer_private.select_offer(o.id, o.price, o.description);
  select * into d from public.deals where request_id = r.id;
  return jsonb_build_object('ok', true, 'repeated', false, 'deal_id', d.id);
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_nps_v156(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_me uuid := auth.uid(); v_deal uuid; v_role text; v_score int; v_comment text; v_last gimmi_v156_private.nps;
begin
  if v_me is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode = '42501'; end if;
  -- Новый аудит, п. 558: пустое действие отклоняется сразу («null not in (…)» не даёт «да», и проверка молчала).
  if p_action is null or p_action not in ('state', 'answer', 'dismiss') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  -- Не чаще раза в 30 дней: любой показ (ответ или «Не сейчас») закрывает вопрос на 30 дней.
  select * into v_last from gimmi_v156_private.nps where user_id = v_me and created_at > now() - interval '30 days' order by created_at desc limit 1;
  if p_action = 'state' then
    if not gimmi_v156_private.flag('nps_after_deal') or v_last.id is not null then return jsonb_build_object('ask', false); end if;
    select x.deal_id, x.role into v_deal, v_role from gimmi_v156_private.nps_deal(v_me) x;
    return jsonb_build_object('ask', v_deal is not null, 'deal_id', v_deal, 'role', v_role);
  end if;
  if p_action not in ('answer', 'dismiss') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  begin v_deal := (p_data ->> 'deal_id')::uuid; exception when others then v_deal := null; end;
  select case when d.buyer_id = v_me then 'buyer' else 'seller' end into v_role
  from public.deals d where d.id = v_deal and (d.buyer_id = v_me or d.seller_id = v_me) and d.status = 'completed';
  if v_role is null then raise exception 'Сделка не найдена или не завершена' using errcode = 'P0002'; end if;
  if p_action = 'dismiss' then
    if v_last.id is null then insert into gimmi_v156_private.nps (user_id, deal_id, role) values (v_me, v_deal, v_role); end if;
    return jsonb_build_object('ok', true);
  end if;
  begin v_score := (p_data ->> 'score')::int; exception when others then v_score := null; end;
  if v_score is null or v_score not between 0 and 10 then raise exception 'Оценка — число от 0 до 10' using errcode = '22023'; end if;
  v_comment := nullif(left(btrim(coalesce(p_data ->> 'comment', '')), 1000), '');
  if v_last.id is not null then raise exception 'Спасибо, твой недавний ответ уже учтён' using errcode = '55000'; end if;
  insert into gimmi_v156_private.nps (user_id, deal_id, role, score, comment, answered_at) values (v_me, v_deal, v_role, v_score, v_comment, now());
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION hochu_guidance_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_deal public.deals%rowtype;v_row hochu_guidance_private.schedule%rowtype;v_id uuid;v_other uuid;v_at timestamptz;v_note text:=btrim(coalesce(p_data->>'note',''));v_revision integer;v_result jsonb;
begin
 -- Новый аудит, п. 558: пустое действие отклоняется сразу.
 if p_action is null then raise exception 'Неизвестное действие' using errcode='22023';end if;
 if v_actor is not null and not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='activity' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then raise exception 'До 100 желаний за запрос';end if;
  return coalesce((select jsonb_agg(x) from(select r.id as request_id,count(o.id)::integer as offer_count,
   greatest(max(o.created_at),case when r.buyer_id=v_actor then (select max(m.created_at) from public.messages m join public.offers mo on mo.id=m.offer_id where mo.request_id=r.id and m.sender_id=mo.seller_id and not exists(select 1 from public.hochu_suspensions where user_id=m.sender_id)) else null end) as last_at,
   r.buyer_id=v_actor as own from public.requests r left join public.offers o on o.request_id=r.id and not exists(select 1 from public.hochu_suspensions where user_id=o.seller_id)
   where r.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and not r.is_hidden and (r.buyer_id=v_actor or (r.status='open' and (r.expires_at is null or r.expires_at>now()))) and not hochu_workspace_private.blocked(v_actor,r.buyer_id) and not exists(select 1 from public.hochu_suspensions where user_id=r.buyer_id) group by r.id,r.buyer_id)x),'[]'::jsonb);
 end if;
 if v_actor is null or not public.hochu_account_active_v10() then raise exception 'Войди в активный аккаунт' using errcode='42501';end if;
 v_id:=(p_data->>'deal_id')::uuid;select * into v_deal from public.deals where id=v_id and v_actor in(buyer_id,seller_id) for update;
 if v_deal.id is null or v_actor not in(v_deal.buyer_id,v_deal.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
 v_other:=case when v_actor=v_deal.buyer_id then v_deal.seller_id else v_deal.buyer_id end;
 if p_action='get' then
  select * into v_row from hochu_guidance_private.schedule where deal_id=v_id;
  return jsonb_build_object('deal_id',v_id,'agreed_at',v_row.agreed_at,'proposal_at',v_row.proposal_at,'proposed_by',v_row.proposed_by,'revision',coalesce(v_row.revision,0),'delay_note',coalesce(v_row.delay_note,''),'own_proposal',v_row.proposed_by=v_actor,'active',v_deal.status not in ('completed','cancelled') and not exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')),'events',coalesce((select jsonb_agg(x) from(select e.kind,e.at,e.note,e.created_at,e.actor_id=v_actor as own from hochu_guidance_private.events e where e.deal_id=v_id order by e.created_at,e.id)x),'[]'::jsonb));
 end if;
 if v_deal.status in ('completed','cancelled') or exists(select 1 from hochu_workspace_private.flow f where f.deal_id=v_id and f.stage in ('received','completed','cancelled')) then raise exception 'Передача завершена или сделка закрыта';end if;
 if hochu_workspace_private.blocked(v_actor,v_other) or exists(select 1 from public.hochu_suspensions where user_id=v_other) then raise exception 'Согласование недоступно' using errcode='42501';end if;
 if p_action is null or p_action not in ('propose','accept','decline','withdraw','delay') then raise exception 'Неизвестное действие';end if;
 insert into hochu_guidance_private.schedule(deal_id) values(v_id) on conflict do nothing;
 select * into v_row from hochu_guidance_private.schedule where deal_id=v_id for update;
 if coalesce((p_data->>'revision')::integer,-1)<>v_row.revision then raise exception 'Условия изменились. Обнови окно и проверь дату.' using errcode='40001';end if;
 if (select count(*) from hochu_guidance_private.events where actor_id=v_actor and created_at>now()-interval '24 hours')>=30 then raise exception 'До 30 изменений сроков за сутки';end if;
 if char_length(v_note)>500 then raise exception 'Комментарий — до 500 символов';end if;
 if p_action='propose' then
  if coalesce(p_data->>'at','')!~'(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Дата должна содержать часовой пояс';end if;
  v_at:=(p_data->>'at')::timestamptz;if v_at<=now()+interval '1 minute' or v_at>now()+interval '365 days' then raise exception 'Выбери будущую дату в пределах года';end if;
  if v_row.agreed_at is not null and char_length(v_note)<4 then raise exception 'Укажи причину переноса — от 4 символов';end if;
  update hochu_guidance_private.schedule set proposal_at=v_at,proposed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='accept' then
  if v_row.proposal_at is null or v_row.proposed_by=v_actor or v_row.proposal_at<=now() then raise exception 'Подтвердить можно актуальную дату второй стороны' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set agreed_at=v_at,agreed_revision=agreed_revision+1,proposal_at=null,proposed_by=null,delay_note='',delayed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action in ('decline','withdraw') then
  if v_row.proposal_at is null or (p_action='withdraw' and v_row.proposed_by<>v_actor) or (p_action='decline' and v_row.proposed_by=v_actor) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  v_at:=v_row.proposal_at;
  update hochu_guidance_private.schedule set proposal_at=null,proposed_by=null,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 elsif p_action='delay' then
  if v_row.agreed_at is null or char_length(v_note)<4 then raise exception 'Сначала согласуй дату и укажи причину задержки';end if;
  v_at:=v_row.agreed_at;
  update hochu_guidance_private.schedule set delay_note=v_note,delayed_by=v_actor,revision=revision+1,updated_at=clock_timestamp() where deal_id=v_id;
 end if;
 insert into hochu_guidance_private.events(deal_id,actor_id,kind,at,note) values(v_id,v_actor,p_action,v_at,v_note);
 insert into public.notifications(recipient_id,title,body,offer_id,request_id) values(v_other,'Срок сделки · '||case p_action when 'propose' then 'предложена дата' when 'accept' then 'дата согласована' when 'delay' then 'сообщение о задержке' else 'предложение даты изменено' end,'Открой сделку и раздел «Дата передачи или выполнения».',v_deal.offer_id,v_deal.request_id);
 return '{}'::jsonb;
end$function$;


-- Разовый просмотр: записи о наличии, которые менял не продавец. Данные не трогаем — владелец получает уведомление со счётом.
do $$
declare v_now integer; v_log integer;
begin
  select count(*) into v_now from gimi_v119_private.availability a join public.offers o on o.id = a.offer_id
   where a.updated_by is not null and a.updated_by <> o.seller_id;
  select count(*) into v_log from gimi_v119_private.availability_history h join public.offers o on o.id = h.offer_id
   where h.actor_id is not null and h.actor_id <> o.seller_id;
  if v_now + v_log > 0 then
    raise warning 'ГИММИ, п. 558: наличие меняли не продавцы — действующих записей %, строк истории %', v_now, v_log;
    perform gimmi_alerts.tell('Наличие в предложениях меняли не продавцы',
      'Действующих записей: ' || v_now || ', строк истории: ' || v_log || '. Ошибка проверки исправлена. '
      || 'Проверь условия в этих предложениях и сделках: gimi_v119_private.availability_history, где actor_id не продавец.');
  end if;
end $$;
