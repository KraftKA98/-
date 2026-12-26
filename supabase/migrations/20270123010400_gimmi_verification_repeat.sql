-- Новый аудит, п. 569: модератор видит, что эти ИНН или ОГРН уже подтверждены у другого продавца.
-- 1. В списке заявок: same — кто уже подтверждён с теми же реквизитами и когда; own — собственная заявка модератора.
-- 2. Поиск заявок по ИНН и ОГРН.
-- 3. hochu_verification_review_v181: одобрить повтор — только с пояснением (новый параметр p_repeat, остаётся в журнале проверок);
--    свою заявку модератор не решает. Прежняя страница вызывает функцию без p_repeat: повтор она одобрить не сможет и покажет отказ.
-- Откат: supabase/rollback/20270123010400_gimmi_verification_repeat_rollback.sql
create or replace function gimmi_moderation.same_papers(p_seller uuid, p_inn text, p_ogrn text)
returns setof public.hochu_business_verifications_v181 language sql stable security definer set search_path = '' as $function$
  select v.* from public.hochu_business_verifications_v181 v
   where v.seller_id <> p_seller and v.status = 'verified' and (v.inn = p_inn or (p_ogrn <> '' and v.ogrn = p_ogrn))
$function$;
revoke all on function gimmi_moderation.same_papers(uuid, text, text) from public, anon, authenticated;
create index if not exists gimmi_verified_inn on public.hochu_business_verifications_v181 (inn) where status = 'verified';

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

drop function public.hochu_verification_review_v181(uuid, text, text);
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
