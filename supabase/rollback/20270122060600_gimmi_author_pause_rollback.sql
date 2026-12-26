-- Откат 20270122060600_gimmi_author_pause.sql (новый аудит, п. 588). Желания, стоявшие на паузе, возвращаются
-- в каталог (как было до миграции), отметки паузы удаляются вместе с таблицей. Других данных откат не трогает.
select gimmi_market.resume_author(u.buyer_id, false)
  from (select distinct r.buyer_id from gimmi_market.paused_wishes p join public.requests r on r.id = p.request_id) u;

drop trigger if exists a00_author_pause on public.offers;

CREATE OR REPLACE FUNCTION gimmi_moderation.apply(p_kind text, p_target uuid, p_hide boolean, p_rule text, p_reason text, p_path text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := auth.uid(); v_reason text := pg_catalog.btrim(coalesce(p_reason, '')); v_again boolean := false; v_n integer;
  v_req public.requests%rowtype; v_off public.offers%rowtype; v_rev public.seller_reviews%rowtype; v_ph gimmi_moderation.hidden_photos%rowtype;
  v_user uuid; v_name text; v_request uuid; v_offer uuid; v_bucket text; v_paths text[]; v_details jsonb;
begin
  if p_target is null or p_hide is null then raise exception 'Не указана цель действия' using errcode = '22023'; end if;
  if char_length(v_reason) > 500 then raise exception 'Пояснение — не длиннее 500 символов' using errcode = '22023'; end if;
  if p_hide and p_kind in ('offer', 'review', 'photo') and not gimmi_v156_private.flag('moderate_items') then
    raise exception 'Скрывать отдельное предложение, отзыв или фото можно после новой редакции соглашения: включи переключатель «moderate_items»' using errcode = '55000';
  end if;
  -- Изменение фото модератором не считается правкой условий (торги) и не требует повторной проверки файла.
  perform pg_catalog.set_config('gimmi.moderation', 'on', true);

  if p_kind = 'request' then
    select * into v_req from public.requests where id = p_target for update;
    if v_req.id is null then raise exception 'Заявка не найдена'; end if;
    if v_req.is_hidden is not distinct from p_hide then raise exception '%', case when p_hide then 'Заявка уже скрыта' else 'Заявка уже видима' end; end if;
    update public.requests set is_hidden = p_hide where id = p_target;
    -- Решение видно автору в карточке, оттуда же его можно обжаловать.
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now() where request_id = p_target;
    if not found and p_hide then
      insert into gimmi_v151_safety.queue (kind, request_id, user_id, status, reason, decided_by, decided_at)
      values ('request', p_target, v_req.buyer_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;

  elsif p_kind = 'offer' then
    select * into v_off from public.offers where id = p_target for update;
    if v_off.id is null then raise exception 'Предложение не найдено'; end if;
    -- Новый аудит, п. 564: скрыть можно и при начатой сделке. Сделку это не отменяет: её стороны по-прежнему видят предложение
    -- и переписку и получают предупреждение (ниже). Отменят сделку — предложение пропадёт у покупателя и выбрать его снова нельзя.
    if p_hide = not public.gimmi_offer_visible_v151(p_target) then raise exception '%', case when p_hide then 'Предложение уже скрыто' else 'Предложение уже видно' end; end if;
    update gimmi_v151_safety.queue set status = case when p_hide then 'rejected' else 'approved' end, reason = case when p_hide then nullif(v_reason, '') end,
           decided_by = v_me, decided_at = now(), updated_at = now() where offer_id = p_target;
    if not found then
      insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status, reason, decided_by, decided_at)
      values ('offer', p_target, v_off.seller_id, 'rejected', nullif(v_reason, ''), v_me, now());
    end if;
    v_user := v_off.seller_id; v_offer := p_target; v_request := v_off.request_id;
    select r.title into v_name from public.requests r where r.id = v_off.request_id;

  elsif p_kind = 'review' then
    select * into v_rev from public.seller_reviews where id = p_target for update;
    if v_rev.id is null then raise exception 'Отзыв не найден'; end if;
    if (v_rev.hidden_at is not null) = p_hide then raise exception '%', case when p_hide then 'Отзыв уже скрыт' else 'Отзыв уже виден' end; end if;
    update public.seller_reviews set hidden_at = case when p_hide then now() end where id = p_target;
    v_user := v_rev.buyer_id;
    select r.title into v_name from public.deals d join public.requests r on r.id = d.request_id where d.id = v_rev.deal_id;

  elsif p_kind = 'photo' then
    if coalesce(p_path, '') = '' then raise exception 'Не указано фото' using errcode = '22023'; end if;
    if p_hide then
      if exists (select 1 from gimmi_moderation.hidden_photos h where h.path = p_path and h.target_id = p_target) then raise exception 'Фото уже скрыто'; end if;
      select * into v_req from public.requests where id = p_target and p_path = any (image_paths) for update;
      if v_req.id is not null then
        v_bucket := 'hochu-request-images'; v_user := v_req.buyer_id; v_name := v_req.title; v_request := p_target;
        v_n := array_position(v_req.image_paths, p_path);
        update public.requests set image_paths = array_remove(image_paths, p_path) where id = p_target;
      elsif exists (select 1 from public.offer_images i where i.offer_id = p_target and i.path = p_path) then
        select o.seller_id, r.title, r.id into v_user, v_name, v_request from public.offers o join public.requests r on r.id = o.request_id where o.id = p_target;
        v_bucket := 'hochu-offer-images'; v_offer := p_target; v_n := 1;
        delete from public.offer_images where offer_id = p_target and path = p_path;
      elsif exists (select 1 from public.profiles p where p.id = p_target and p.avatar_path = p_path) then
        v_bucket := 'hochu-avatars'; v_user := p_target; v_name := 'Фото профиля'; v_n := 1;
        update public.profiles set avatar_path = null where id = p_target;
      else
        raise exception 'Фото не найдено' using errcode = 'P0002';
      end if;
      insert into gimmi_moderation.hidden_photos (bucket, path, author_id, target_id, place, rule, reason, hidden_by)
      values (v_bucket, p_path, v_user, p_target, v_n, p_rule, v_reason, v_me);
    else
      delete from gimmi_moderation.hidden_photos where path = p_path and target_id = p_target returning * into v_ph;
      if v_ph.path is null then raise exception 'Фото не скрыто'; end if;
      v_user := v_ph.author_id; v_bucket := v_ph.bucket;
      if v_bucket = 'hochu-request-images' then
        select * into v_req from public.requests where id = p_target for update;
        if v_req.id is null then raise exception 'Желание не найдено'; end if;
        if cardinality(v_req.image_paths) >= 5 then raise exception 'У желания уже пять фото — вернуть это некуда'; end if;
        v_paths := v_req.image_paths[1 : v_ph.place - 1] || p_path || v_req.image_paths[v_ph.place :];
        update public.requests set image_paths = v_paths where id = p_target;
        v_name := v_req.title; v_request := p_target;
      elsif v_bucket = 'hochu-offer-images' then
        select r.title, r.id into v_name, v_request from public.offers o join public.requests r on r.id = o.request_id where o.id = p_target;
        if v_request is null then raise exception 'Предложение не найдено'; end if;
        insert into public.offer_images (offer_id, path) values (p_target, p_path);
        v_offer := p_target;
      else
        update public.profiles set avatar_path = p_path where id = p_target and avatar_path is null;
        v_name := 'Фото профиля';
      end if;
    end if;

  elsif p_kind = 'user' then
    if p_target = v_me then raise exception 'Нельзя заблокировать себя'; end if;
    if exists (select 1 from public.hochu_owners where user_id = p_target) then raise exception 'Нельзя заблокировать владельца'; end if;
    if exists (select 1 from public.hochu_admins where user_id = p_target) and not coalesce(public.hochu_is_owner_v11(), false) then
      raise exception 'Нельзя заблокировать администратора';
    end if;
    if not exists (select 1 from auth.users where id = p_target) then raise exception 'Пользователь не найден'; end if;
    if p_hide then
      v_again := exists (select 1 from public.hochu_suspensions where user_id = p_target);
      insert into public.hochu_suspensions (user_id, reason, rule) values (p_target, v_reason, p_rule)
      on conflict (user_id) do update set reason = excluded.reason, rule = excluded.rule, reviewed_at = now();
    else
      delete from public.hochu_suspensions where user_id = p_target;
      if not found then raise exception 'Аккаунт уже не ограничен'; end if;
    end if;
    v_user := p_target;
  else
    raise exception 'Неизвестный вид материала' using errcode = '22023';
  end if;
  perform pg_catalog.set_config('gimmi.moderation', '', true);

  v_details := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('reason', nullif(v_reason, ''), 'rule', p_rule, 'path', p_path, 'again', case when v_again then true end));
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
  values (v_me, case when p_kind = 'user' then case when p_hide then 'suspend_user' else 'unsuspend_user' end
                     else case when p_hide then 'hide_' else 'show_' end || p_kind end, p_target, v_details);
  perform gimmi_moderation.tell(v_user, p_kind, p_hide, v_name, p_rule, v_reason, v_request, v_offer, v_again);
  -- Новый аудит, п. 564: по предложению есть сделка — предупреждаем обе стороны, что она не отменена.
  if p_kind = 'offer' then
    insert into public.notifications (recipient_id, request_id, offer_id, title, body)
    select d.buyer_id, d.request_id, d.offer_id,
           case when p_hide then 'Модератор скрыл предложение по твоей сделке' else 'Предложение по твоей сделке снова видно' end,
           '«' || pg_catalog.left(coalesce(v_name, ''), 80) || '». ' || case when p_hide
             then 'Предложение нарушает правила ГИММИ. Сделка не отменена: если уже заплатил или что-то идёт не так — открой спор в сделке или напиши в «Поддержку».'
             else 'Модератор отменил прежнее решение.' end
      from public.deals d where d.offer_id = p_target and d.status <> 'cancelled';
    if p_hide then
      insert into public.notifications (recipient_id, request_id, offer_id, title, body)
      select d.seller_id, d.request_id, d.offer_id, 'Сделка по скрытому предложению не отменена',
             '«' || pg_catalog.left(coalesce(v_name, ''), 80) || '». Доведи сделку до конца или отмени её сам. Покупатель предупреждён.'
        from public.deals d where d.offer_id = p_target and d.status = 'selected';
    end if;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_select_offer_v8(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_offer public.offers%rowtype;
  v_req public.requests%rowtype;
  v_deal uuid;
BEGIN

  IF v_user IS NULL THEN
    RAISE EXCEPTION
      'Требуется авторизация';
  END IF;

  IF NOT public.hochu_account_active_v10()
  THEN
    RAISE EXCEPTION
      'Аккаунт заблокирован';
  END IF;

  SELECT *
  INTO v_offer
  FROM public.offers
  WHERE id = p_offer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Предложение не найдено';
  END IF;

  SELECT *
  INTO v_req
  FROM public.requests
  WHERE id = v_offer.request_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_req.buyer_id <> v_user
  THEN
    RAISE EXCEPTION
      'Ты не покупатель этой заявки';
  END IF;

  IF v_req.status <> 'open' THEN
    RAISE EXCEPTION
      'Заявка уже закрыта';
  END IF;

  -- Проверяем блокировку продавца
  IF EXISTS (
    SELECT 1
    FROM public.hochu_suspensions s
    WHERE s.user_id = v_offer.seller_id
  ) THEN
    RAISE EXCEPTION
      'Продавец заблокирован';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.deals
    WHERE request_id = v_req.id
  ) THEN
    RAISE EXCEPTION
      'Продавец уже выбран';
  END IF;

  INSERT INTO public.deals (
    request_id,
    offer_id,
    buyer_id,
    seller_id
  )
  VALUES (
    v_req.id,
    v_offer.id,
    v_req.buyer_id,
    v_offer.seller_id
  )
  RETURNING id INTO v_deal;

  UPDATE public.requests
  SET status = 'closed'
  WHERE id = v_req.id;

  INSERT INTO public.notifications (
    recipient_id,
    offer_id,
    title,
    body
  )
  VALUES (
    v_offer.seller_id,
    v_offer.id,
    'Твоё предложение выбрано',
    'Покупатель выбрал твоё предложение по заявке «'
      || left(v_req.title, 80) || '»'
  );

  RETURN v_deal;

END;
$function$
;

CREATE OR REPLACE FUNCTION public.gimi_states_v121()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := (select auth.uid());
  v_today date := gimi_v119_private.today();
begin
  if a is null or not public.hochu_account_active_v10() then
    raise exception 'Нужен вход в аккаунт' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', v_today,
    'deals', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select d.id as deal_id, d.request_id, d.offer_id,
             case when d.buyer_id = a then 'buyer' else 'seller' end as role,
             d.status,
             coalesce(f.stage, case when d.status in ('completed', 'cancelled') then d.status else 'selected' end) as stage,
             coalesce(f.buyer_agreed, false) as buyer_agreed,
             coalesce(f.seller_agreed, false) as seller_agreed,
             t.status as availability, t.expected_from, t.expected_to,
             coalesce(t.status = 'expected' and coalesce(t.expected_to, t.expected_from) < v_today, false) as overdue,
             s.agreed_at,
             coalesce(s.proposal_at > now() and s.proposed_by <> a, false) as date_proposed
      from public.deals d
      join public.requests q on q.id = d.request_id
      left join hochu_workspace_private.flow f on f.deal_id = d.id
      left join gimi_v119_private.deal_terms t on t.deal_id = d.id
      left join hochu_guidance_private.schedule s on s.deal_id = d.id
      where (d.buyer_id = a or d.seller_id = a)
        and not q.is_hidden
        and not hochu_workspace_private.blocked(d.buyer_id, d.seller_id)
      order by d.selected_at desc, d.id
      limit 300) x), '[]'::jsonb),
    'offers', coalesce((select jsonb_agg(to_jsonb(y)) from (
      select o.id as offer_id, o.request_id,
             case when q.buyer_id = a then 'buyer' else 'seller' end as role,
             case when m.sender_id is null then null when m.sender_id = q.buyer_id then 'buyer' else 'seller' end as last_from,
             m.created_at as last_at,
             v.status as availability, v.expected_from, v.expected_to,
             coalesce(v.status = 'expected' and coalesce(v.expected_to, v.expected_from) < v_today, false) as overdue,
             case when v.status = 'expected' then (select w.answer from gimi_v119_private.wait_answers w where w.offer_id = o.id and w.buyer_id = q.buyer_id and w.term_revision = v.term_revision) end as wait_answer
      from (
        -- Новый аудит, п. 550: сначала свои предложения — по указателям («я продавец» и «желание моё»),
        -- а не соединение всех предложений со всеми желаниями.
        select o1.id, o1.request_id, o1.seller_id, o1.created_at from public.offers o1 where o1.seller_id = a
        union all
        select o2.id, o2.request_id, o2.seller_id, o2.created_at
          from public.requests q2 join public.offers o2 on o2.request_id = q2.id
         where q2.buyer_id = a and o2.seller_id is distinct from a
      ) o
      join public.requests q on q.id = o.request_id
      left join lateral (select m.sender_id, m.created_at from public.messages m where m.offer_id = o.id order by m.created_at desc, m.id desc limit 1) m on true
      left join gimi_v119_private.availability v on v.offer_id = o.id
      where a in (o.seller_id, q.buyer_id)
        and q.status = 'open' and not q.is_hidden
        and not exists (select 1 from public.deals d where d.request_id = q.id)
        and not hochu_workspace_private.blocked(o.seller_id, q.buyer_id)
      order by o.created_at desc, o.id
      limit 500) y), '[]'::jsonb));
end;
$function$
;


drop function if exists gimmi_market.offer_pause_guard();
drop function if exists gimmi_market.resume_author(uuid, boolean);
drop function if exists gimmi_market.pause_author(uuid, boolean);
drop table if exists gimmi_market.paused_wishes;
