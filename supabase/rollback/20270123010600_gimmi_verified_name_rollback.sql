-- Откат 20270123010600_gimmi_verified_name.sql (новый аудит, п. 573): смена имени на значок не влияет. Столбцы с именами и журнал остаются.
-- Заявки, которые вернулись в очередь из-за имени, остаются на проверке: решает модератор.
drop trigger if exists gimmi_name_verified on public.profiles;
drop function if exists gimmi_moderation.name_verified();
drop function if exists public.hochu_verification_review_v181(uuid,text,text,text,text);
CREATE OR REPLACE FUNCTION public.hochu_verification_review_v181(p_seller_id uuid, p_decision text, p_note text, p_repeat text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin uuid:=auth.uid();v_note text:=pg_catalog.btrim(COALESCE(p_note,''));v_repeat text:=pg_catalog.btrim(COALESCE(p_repeat,''));v_same text;v_row record;
BEGIN
 IF v_admin IS NULL OR NOT COALESCE(public.hochu_is_admin(),false) THEN
  RAISE EXCEPTION 'Admin only' USING ERRCODE='42501'; END IF;
 IF p_seller_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approve','reject','revoke')
 OR pg_catalog.char_length(v_note) NOT BETWEEN 12 AND 500 THEN
  RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 -- Свою заявку проверяет другой человек. Модератор один — его заявку решает владелец; владелец решает свою, только если больше некому.
 IF p_seller_id=v_admin AND (NOT COALESCE(public.hochu_is_owner_v11(),false) OR EXISTS(SELECT 1 FROM gimmi_moderation.staff() s WHERE s<>v_admin)) THEN
  RAISE EXCEPTION 'Свою заявку проверяет другой человек' USING ERRCODE='42501'; END IF;
 SELECT seller_id,status,kind,inn,ogrn,legal_name INTO v_row
 FROM public.hochu_business_verifications_v181 WHERE seller_id=p_seller_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Application not found' USING ERRCODE='P0002'; END IF;
 IF (p_decision IN ('approve','reject') AND v_row.status<>'pending')
 OR (p_decision='revoke' AND v_row.status<>'verified') THEN
  RAISE EXCEPTION 'Invalid status transition' USING ERRCODE='P0001'; END IF;
 IF p_decision='approve' THEN
  IF v_row.kind<>'self' AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_seller_id AND seller_type='business') THEN
   RAISE EXCEPTION 'Seller profile is not business' USING ERRCODE='22023'; END IF;
  IF NOT public.hochu_inn_valid_v182(v_row.inn) OR (v_row.kind<>'self' AND NOT public.hochu_ogrn_valid_v182(v_row.ogrn))
    OR (v_row.kind='self' AND (length(v_row.inn)<>12 OR v_row.ogrn<>''))
    OR (v_row.kind='ip' AND (length(v_row.inn)<>12 OR length(v_row.ogrn)<>15))
    OR (v_row.kind='company' AND (length(v_row.inn)<>10 OR length(v_row.ogrn)<>13)) THEN
   RAISE EXCEPTION 'Cannot approve invalid business identifiers' USING ERRCODE='22023'; END IF;
  -- Те же ИНН или ОГРН уже подтверждены у другого: не запрет (у компании бывает два магазина), но только с пояснением.
  -- Блокировка по ИНН: два одобрения одного ИНН в один миг не пройдут мимо друг друга.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_row.inn||':inn',0));
  SELECT pg_catalog.string_agg('«'||pg_catalog.left(COALESCE(p.display_name,'Продавец'),80)||'»',', ' ORDER BY d.reviewed_at) INTO v_same
  FROM gimmi_moderation.same_papers(p_seller_id,v_row.inn,v_row.ogrn) d LEFT JOIN public.profiles p ON p.id=d.seller_id;
  IF v_same IS NOT NULL AND pg_catalog.char_length(v_repeat) NOT BETWEEN 12 AND 500 THEN
   RAISE EXCEPTION 'Эти реквизиты уже подтверждены у %. Одобрить повтор можно только с пояснением (12–500 символов)',v_same USING ERRCODE='22023',HINT='verify_repeat'; END IF;
 END IF;
 UPDATE public.hochu_business_verifications_v181
 SET status=CASE p_decision WHEN 'approve' THEN 'verified' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,
 reviewer_id=v_admin,review_note=v_note,reviewed_at=now(),updated_at=now() WHERE seller_id=p_seller_id;
 INSERT INTO public.hochu_business_verification_audit_v181(seller_id,reviewer_id,action,note)
 VALUES(p_seller_id,v_admin,p_decision,v_note||CASE WHEN v_same IS NOT NULL THEN ' Повтор реквизитов, подтверждены у '||v_same||': '||v_repeat ELSE '' END);
END;$function$;
revoke all on function public.hochu_verification_review_v181(uuid,text,text,text) from public, anon;
grant execute on function public.hochu_verification_review_v181(uuid,text,text,text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.hochu_verification_admin_list_v183(p_status text DEFAULT 'all'::text, p_search text DEFAULT ''::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_search text := pg_catalog.btrim(COALESCE(p_search, ''));
  -- Новый аудит, п. 569: поиск по ИНН и ОГРН — от пяти цифр подряд, пробелы и дефисы не мешают.
  v_digits text := CASE WHEN v_search ~ '^[0-9 -]+$' THEN pg_catalog.regexp_replace(v_search, '[^0-9]', '', 'g') ELSE '' END;
  v_status text := COALESCE(p_status, 'all');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 50);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total bigint := 0;
  v_pending bigint := 0;
  v_verified bigint := 0;
  v_rejected bigint := 0;
  v_revoked bigint := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  -- Проверка выполняется в БД, а не только в интерфейсе.
  IF auth.uid() IS NULL OR NOT COALESCE(public.hochu_is_admin(), false) THEN
    RAISE EXCEPTION 'Admin only' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('all', 'pending', 'verified', 'rejected', 'revoked') THEN
    RAISE EXCEPTION 'Invalid status filter' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_search) > 120 OR v_offset > 10000 THEN
    RAISE EXCEPTION 'Search or offset limit exceeded' USING ERRCODE = '22023';
  END IF;

  SELECT
    count(*) FILTER (WHERE status = 'pending'),
    count(*) FILTER (WHERE status = 'verified'),
    count(*) FILTER (WHERE status = 'rejected'),
    count(*) FILTER (WHERE status = 'revoked')
  INTO v_pending, v_verified, v_rejected, v_revoked
  FROM public.hochu_business_verifications_v181;

  SELECT count(*) INTO v_total
  FROM public.hochu_business_verifications_v181 v
  WHERE (v_status = 'all' OR v.status = v_status)
    AND (
      v_search = ''
      OR pg_catalog.strpos(
        pg_catalog.lower(v.legal_name),
        pg_catalog.lower(v_search)
      ) > 0
      OR pg_catalog.strpos(
        pg_catalog.lower(v.seller_id::text),
        pg_catalog.lower(v_search)
      ) > 0
      OR (pg_catalog.length(v_digits) >= 5 AND (pg_catalog.strpos(v.inn, v_digits) > 0 OR pg_catalog.strpos(v.ogrn, v_digits) > 0))
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'seller_id', z.seller_id,
        'kind', z.kind,
        'legal_name', z.legal_name,
        'inn', z.inn,
        'ogrn', z.ogrn,
        'status', z.status,
        'created_at', z.created_at,
        'updated_at', z.updated_at,
        'reviewed_at', z.reviewed_at,
        'review_note', z.review_note,
        'reviewer_id', z.reviewer_id,
        'own', z.seller_id = auth.uid(),
        'same', (SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('seller_id', d.seller_id, 'name', COALESCE(p.display_name, 'Продавец'),
            'at', d.reviewed_at, 'inn', d.inn = z.inn) ORDER BY d.reviewed_at), '[]'::jsonb)
          FROM gimmi_moderation.same_papers(z.seller_id, z.inn, z.ogrn) d LEFT JOIN public.profiles p ON p.id = d.seller_id)
      )
      ORDER BY z.updated_at DESC, z.seller_id
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      v.seller_id,
      v.kind,
      v.legal_name,
      v.inn,
      v.ogrn,
      v.status,
      v.created_at,
      v.updated_at,
      v.reviewed_at,
      v.review_note,
      v.reviewer_id
    FROM public.hochu_business_verifications_v181 v
    WHERE (v_status = 'all' OR v.status = v_status)
      AND (
        v_search = ''
        OR pg_catalog.strpos(
          pg_catalog.lower(v.legal_name),
          pg_catalog.lower(v_search)
        ) > 0
        OR pg_catalog.strpos(
          pg_catalog.lower(v.seller_id::text),
          pg_catalog.lower(v_search)
        ) > 0
        OR (pg_catalog.length(v_digits) >= 5 AND (pg_catalog.strpos(v.inn, v_digits) > 0 OR pg_catalog.strpos(v.ogrn, v_digits) > 0))
      )
    ORDER BY v.updated_at DESC, v.seller_id
    LIMIT v_limit OFFSET v_offset
  ) z;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'has_more',
      (v_offset + pg_catalog.jsonb_array_length(v_items) < v_total),
    'stats', pg_catalog.jsonb_build_object(
      'pending', v_pending,
      'verified', v_verified,
      'rejected', v_rejected,
      'revoked', v_revoked,
      'all', v_pending + v_verified + v_rejected + v_revoked
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.hochu_verification_mine_v181()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_id uuid := auth.uid(); v_row jsonb;
BEGIN
 IF v_id IS NULL THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 SELECT pg_catalog.jsonb_build_object('status',v.status,'kind',v.kind,'legal_name',v.legal_name,'review_note',v.review_note,'updated_at',v.updated_at,
  'submitted_at',COALESCE((SELECT max(s.submitted_at) FROM public.hochu_verification_submissions_v182 s WHERE s.seller_id=v_id),v.created_at)) INTO v_row
 FROM public.hochu_business_verifications_v181 v WHERE v.seller_id=v_id;
 RETURN COALESCE(v_row,'{"status":"none"}'::jsonb);
END;$function$;

CREATE OR REPLACE FUNCTION public.hochu_revoke_on_profile_type_v182()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF OLD.seller_type='business' AND NEW.seller_type IS DISTINCT FROM 'business' THEN
  UPDATE public.hochu_business_verifications_v181
  SET status='revoked',updated_at=now(),reviewed_at=now(),review_note='Автоматически отозвано после смены типа профиля',reviewer_id=NULL
  WHERE seller_id=NEW.id AND status='verified' AND kind<>'self';
  -- Условие FOUND относится к UPDATE; не создаём запись, если проверки не было.
  IF FOUND THEN
   INSERT INTO public.hochu_business_verification_audit_v181(seller_id,reviewer_id,action,note)
   VALUES(NEW.id,NEW.id,'auto_revoke_profile_type','Автоматически отозвано после смены типа профиля');
  END IF;
 END IF;
 RETURN NEW;
END;$function$;

CREATE OR REPLACE FUNCTION public.gimmi_seller_status(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('s', x.s, 'at', case when x.s in ('company', 'ip', 'self') then x.at end)), '{}'::jsonb)
    from (select p.id, gimmi_core.seller_status(p.id) as s,
                 (select (v.reviewed_at at time zone 'Europe/Moscow')::date from public.hochu_business_verifications_v181 v where v.seller_id = p.id) as at
            from public.profiles p
           where p.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:200])
             and exists (select 1 from public.offers o where o.seller_id = p.id)) x;
$function$;

CREATE OR REPLACE FUNCTION public.gimmi_names(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v uuid := auth.uid(); v_id uuid; v_name text := pg_catalog.btrim(coalesce(p_data ->> 'name', '')); v_note text := pg_catalog.btrim(coalesce(p_data ->> 'note', '')); v_old text; v_new text;
begin
  if v is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_action = 'check' then
    return pg_catalog.jsonb_build_object('refusal', gimmi_moderation.name_refusal(v, v_name));
  end if;
  if not coalesce(public.hochu_is_admin(), false) then raise exception 'Доступ запрещён' using errcode = '42501'; end if;
  if p_action = 'list' then
    return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('user_id', x.id, 'name', x.display_name, 'created_at', x.created_at) order by x.created_at desc), '[]'::jsonb)
      from (select p.id, p.display_name, p.created_at from public.profiles p
             where gimmi_moderation.name_problem(p.display_name) is not null and gimmi_moderation.name_refusal(p.id, p.display_name) is not null
             order by p.created_at desc limit 200) x);
  end if;
  if p_action is null or p_action not in ('allow', 'reset') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if pg_catalog.char_length(v_note) not between 12 and 500 then raise exception 'Поясни решение: 12–500 символов' using errcode = '22023'; end if;
  begin v_id := (p_data ->> 'user_id')::uuid; exception when invalid_text_representation then raise exception 'Проверь номер профиля (UID)' using errcode = '22023'; end;
  select p.display_name into v_old from public.profiles p where p.id = v_id for update;
  if not found then raise exception 'Профиль не найден' using errcode = 'P0002'; end if;
  if v_id = v then raise exception 'Своё имя проверяет другой человек' using errcode = '42501'; end if;
  if p_action = 'allow' then
    if v_name = '' or pg_catalog.char_length(v_name) > 80 then raise exception 'Укажи имя: 1–80 символов' using errcode = '22023'; end if;
    if gimmi_moderation.name_problem(v_name) in ('hidden', 'tick') then raise exception 'Имя с галочкой или невидимыми знаками разрешить нельзя' using errcode = '22023'; end if;
    insert into gimmi_moderation.names_allowed (user_id, name, note) values (v_id, v_name, v_note) on conflict (user_id, name) do update set note = excluded.note, allowed_at = now();
    insert into public.notifications (recipient_id, title, body) values (v_id, 'Имя «' || v_name || '» разрешено',
      case when pg_catalog.lower(v_old) = pg_catalog.lower(v_name) then 'Мы посмотрели имя — его можно оставить.' else 'Поставь его в «Редактировать профиль» — теперь оно сохранится.' end);
  else
    if gimmi_moderation.name_refusal(v_id, v_old) is null then raise exception 'С этим именем всё в порядке: его уже сменили или разрешили' using errcode = '22023'; end if;
    v_new := gimmi_moderation.neutral_name(v_id);
    update public.profiles set display_name = v_new where id = v_id;
    insert into public.notifications (recipient_id, title, body) values (v_id, 'Имя в профиле изменено',
      'Имя «' || v_old || '» похоже на имя команды ГИММИ, поэтому сейчас ты — «' || v_new || '». Выбери другое имя в «Редактировать профиль». Если это название твоей компании, напиши в поддержку.');
  end if;
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (v, 'name_' || p_action, v_id, pg_catalog.jsonb_build_object('note', v_note));
  return pg_catalog.jsonb_build_object('ok', true, 'name', coalesce(v_new, v_name));
end $function$;

CREATE OR REPLACE FUNCTION gimmi_moderation.verify_notify(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.hochu_business_verifications_v181; v_name text;
begin
  select * into v from public.hochu_business_verifications_v181 b where b.seller_id = (p ->> 'user')::uuid and b.status = 'pending';
  if v.seller_id is null then return 'заявка уже рассмотрена'; end if;
  select pg_catalog.left(coalesce(pr.display_name, 'Продавец'), 80) into v_name from public.profiles pr where pr.id = v.seller_id;
  insert into public.notifications (recipient_id, title, body)
  select s, 'Новая заявка продавца на проверку',
         '«' || v_name || '» · ' || case v.kind when 'ip' then 'ИП' when 'self' then 'самозанятый' else 'юридическое лицо' end || '. Открой «Модерация» → «Верификация».'
    from gimmi_moderation.staff() s where s <> v.seller_id;
  return p ->> 'why';
end $function$;

drop function if exists gimmi_moderation.name_similar(text, text[]);
drop function if exists gimmi_moderation.name_words(text);
