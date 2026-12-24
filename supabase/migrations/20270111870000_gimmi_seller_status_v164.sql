-- ГИММИ 164.3.89 (аудит, п. 159): статус продавца в предложении — компания, ИП, самозанятый, непроверенный магазин или частное лицо.
-- Статусы «компания», «ИП» и «самозанятый» — только после сверки реквизитов модератором; остальное — как указал сам продавец.
-- Заявку на проверку может подать и самозанятый: ИНН из 12 цифр, без ОГРН, тип профиля любой.
-- Наружу уходят статус и дата сверки; ИНН, ОГРН и имя функция не отдаёт.
-- Откат: supabase/rollback/20270111870000_gimmi_seller_status_v164_rollback.sql
alter table public.hochu_business_verifications_v181 drop constraint hochu_business_verifications_v181_kind_check;
alter table public.hochu_business_verifications_v181 add constraint hochu_business_verifications_v181_kind_check
  check (kind in ('ip', 'company', 'self') and (kind = 'self') = (ogrn = ''));

create or replace function gimmi_core.seller_status(p_seller uuid)
returns text language sql stable security definer set search_path = '' as $function$
  select case when v.status = 'verified' and (v.kind = 'self' or p.seller_type = 'business') then v.kind
              when p.seller_type = 'business' then 'business' else 'individual' end
    from public.profiles p left join public.hochu_business_verifications_v181 v on v.seller_id = p.id
   where p.id = p_seller;
$function$;
revoke all on function gimmi_core.seller_status(uuid) from public, anon, authenticated;
comment on function gimmi_core.seller_status(uuid) is
  'Статус продавца: company, ip, self — сверены модератором; business, individual — со слов продавца';

-- Только для тех, кто отправил хотя бы одно предложение: перечнем всех аккаунтов функция служить не может.
create or replace function public.gimmi_seller_status(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $function$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('s', x.s, 'at', case when x.s in ('company', 'ip', 'self') then x.at end)), '{}'::jsonb)
    from (select p.id, gimmi_core.seller_status(p.id) as s,
                 (select (v.reviewed_at at time zone 'Europe/Moscow')::date from public.hochu_business_verifications_v181 v where v.seller_id = p.id) as at
            from public.profiles p
           where p.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:200])
             and exists (select 1 from public.offers o where o.seller_id = p.id)) x;
$function$;
revoke all on function public.gimmi_seller_status(uuid[]) from public;
grant execute on function public.gimmi_seller_status(uuid[]) to anon, authenticated;
comment on function public.gimmi_seller_status(uuid[]) is
  'Статус продавцов для карточки предложения: {id: {s: статус, at: дата сверки}}; без реквизитов';

CREATE OR REPLACE FUNCTION public.hochu_verification_submit_v181(p_kind text, p_legal_name text, p_inn text, p_ogrn text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_id uuid:=auth.uid();
 v_name text:=pg_catalog.btrim(COALESCE(p_legal_name,''));
 v_inn text:=pg_catalog.btrim(COALESCE(p_inn,''));
 v_ogrn text:=pg_catalog.btrim(COALESCE(p_ogrn,''));
 v_last timestamptz; v_month_count bigint;
BEGIN
 IF v_id IS NULL THEN RAISE EXCEPTION 'Войди в аккаунт' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.hochu_suspensions s WHERE s.user_id=v_id) THEN
  RAISE EXCEPTION 'Аккаунт ограничен' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('ip','company','self') OR pg_catalog.char_length(v_name) NOT BETWEEN 3 AND 200 THEN
  RAISE EXCEPTION 'Выбери статус и впиши имя или наименование — от 3 до 200 знаков' USING ERRCODE='22023'; END IF;
 -- Самозанятый — физическое лицо: тип профиля «Магазин» ему не нужен, ОГРН у него нет.
 IF p_kind<>'self' AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_id AND p.seller_type='business') THEN
  RAISE EXCEPTION 'Сначала выбери в профиле «Магазин / компания» — для ИП и юридического лица' USING ERRCODE='22023'; END IF;
 IF p_kind='self' THEN v_ogrn:=''; END IF;
 IF (p_kind='ip' AND (v_inn !~ '^[0-9]{12}$' OR v_ogrn !~ '^[0-9]{15}$'))
 OR (p_kind='company' AND (v_inn !~ '^[0-9]{10}$' OR v_ogrn !~ '^[0-9]{13}$'))
 OR (p_kind='self' AND v_inn !~ '^[0-9]{12}$') THEN
  RAISE EXCEPTION 'Проверь длину ИНН и ОГРН' USING ERRCODE='22023'; END IF;
 IF NOT public.hochu_inn_valid_v182(v_inn) OR (p_kind<>'self' AND NOT public.hochu_ogrn_valid_v182(v_ogrn)) THEN
  RAISE EXCEPTION 'Проверь ИНН и ОГРН: контрольная цифра неверна' USING ERRCODE='22023'; END IF;

 -- Не допускаем одновременную отправку в параллельных транзакциях.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_id::text||':verification',0));
 IF EXISTS(SELECT 1 FROM public.hochu_business_verifications_v181 WHERE seller_id=v_id AND status IN ('pending','verified')) THEN
  RAISE EXCEPTION 'Заявка уже на проверке или одобрена' USING ERRCODE='P0001'; END IF;
 SELECT max(submitted_at),count(*) FILTER (WHERE submitted_at>now()-interval '30 days')
 INTO v_last,v_month_count FROM public.hochu_verification_submissions_v182 WHERE seller_id=v_id;
 IF v_last>now()-interval '24 hours' THEN
  RAISE EXCEPTION 'Повторно подать заявку можно через 24 часа после прошлой' USING ERRCODE='P0001'; END IF;
 IF v_month_count>=3 THEN
  RAISE EXCEPTION 'За 30 дней можно подать не больше трёх заявок' USING ERRCODE='P0001'; END IF;

 INSERT INTO public.hochu_business_verifications_v181(seller_id,kind,legal_name,inn,ogrn,status)
 VALUES(v_id,p_kind,v_name,v_inn,v_ogrn,'pending')
 ON CONFLICT(seller_id) DO UPDATE SET kind=EXCLUDED.kind, legal_name=EXCLUDED.legal_name,
 inn=EXCLUDED.inn,ogrn=EXCLUDED.ogrn,status='pending',review_note=NULL,reviewer_id=NULL,
 reviewed_at=NULL,updated_at=now()
 WHERE public.hochu_business_verifications_v181.status IN ('rejected','revoked');
 IF NOT FOUND THEN RAISE EXCEPTION 'Заявка уже на проверке или одобрена' USING ERRCODE='P0001'; END IF;
 INSERT INTO public.hochu_verification_submissions_v182(seller_id) VALUES(v_id);
 RETURN pg_catalog.jsonb_build_object('status','pending');
END;$function$;

CREATE OR REPLACE FUNCTION public.hochu_verification_review_v181(p_seller_id uuid, p_decision text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin uuid:=auth.uid();v_note text:=pg_catalog.btrim(COALESCE(p_note,''));v_row record;
BEGIN
 IF v_admin IS NULL OR NOT COALESCE(public.hochu_is_admin(),false) THEN
  RAISE EXCEPTION 'Admin only' USING ERRCODE='42501'; END IF;
 IF p_seller_id IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approve','reject','revoke')
 OR pg_catalog.char_length(v_note) NOT BETWEEN 12 AND 500 THEN
  RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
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
 END IF;
 UPDATE public.hochu_business_verifications_v181
 SET status=CASE p_decision WHEN 'approve' THEN 'verified' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,
 reviewer_id=v_admin,review_note=v_note,reviewed_at=now(),updated_at=now() WHERE seller_id=p_seller_id;
 INSERT INTO public.hochu_business_verification_audit_v181(seller_id,reviewer_id,action,note)
 VALUES(p_seller_id,v_admin,p_decision,v_note);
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

CREATE OR REPLACE FUNCTION public.hochu_seller_reputation_v18(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile record;
  v_completed bigint := 0;
  v_review_count bigint := 0;
  v_unchecked bigint := 0;
  v_average numeric;
  v_reviews jsonb := '[]'::jsonb;
  v_distribution jsonb;
begin
  if p_seller_id is null then
    raise exception 'Seller id is required' using errcode = '22023';
  end if;
  -- Не даём использовать RPC как каталог всех учётных записей.
  if not exists (select 1 from public.offers o where o.seller_id = p_seller_id) then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select p.display_name, p.city, p.about, p.seller_type, p.avatar_path into v_profile from public.profiles p where p.id = p_seller_id;
  if not found then
    raise exception 'Public seller profile not found' using errcode = 'P0002';
  end if;
  select count(*) into v_completed from public.deals d where d.seller_id = p_seller_id and d.status = 'completed';

  -- 164.3.79 (п. 289): отзывы о несостоявшихся сделках видны с пометкой, в среднюю и в число оценок не входят.
  -- CL2-SEC-04: в числе отзывов, средней и распределении — только учтённые отзывы.
  with r as (
    select sr.id, sr.rating, sr.comment, sr.created_at, d.status = 'cancelled' as failed,
           d.status = 'completed' and gimmi_v157_private.review_counted(sr.id) as counted
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status in ('completed', 'cancelled') and sr.rating between 1 and 5 and sr.hidden_at is null)
  select count(*) filter (where counted), round(avg(rating) filter (where counted)::numeric, 1), count(*) filter (where not counted and not failed),
         jsonb_build_object('5', count(*) filter (where counted and rating = 5), '4', count(*) filter (where counted and rating = 4),
           '3', count(*) filter (where counted and rating = 3), '2', count(*) filter (where counted and rating = 2), '1', count(*) filter (where counted and rating = 1)),
         coalesce((select jsonb_agg(jsonb_build_object('id', case when auth.uid() is not null then q.id end, 'rating', q.rating, 'comment', q.comment, 'created_at', q.created_at, 'counted', q.counted, 'failed', q.failed) order by q.created_at desc)
                   from (select x.id, x.rating, left(coalesce(x.comment, ''), 1000) as comment, x.created_at, x.counted, x.failed from r x order by x.created_at desc limit 10) q), '[]'::jsonb)
    into v_review_count, v_average, v_unchecked, v_distribution, v_reviews
  from r;

  return pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    -- CL2-LAW-10: гостю фото профиля показывается, только если человек это разрешил.
    'avatar_path', case when auth.uid() is not null
        or exists (select 1 from gimmi_v157_private.publicity pb where pb.user_id = p_seller_id and pb.photo_guests)
      then v_profile.avatar_path end,
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and bv.kind <> 'self' and v_profile.seller_type = 'business'),
    'seller_status', gimmi_core.seller_status(p_seller_id),
    -- ГИММИ 158 (AUDIT-113, ст. 9 ЗоЗПП): у проверенной компании — наименование, ИНН и ОГРН (открытые сведения ЕГРЮЛ).
    -- У ИП реквизиты содержат персональные данные и без отдельного согласия на распространение не показываются.
    'business', (select pg_catalog.jsonb_build_object('kind', bv.kind, 'legal_name', bv.legal_name, 'inn', bv.inn, 'ogrn', bv.ogrn)
                 from public.hochu_business_verifications_v181 bv
                 where bv.seller_id = p_seller_id and bv.status = 'verified' and bv.kind = 'company' and v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'unchecked_review_count', v_unchecked,
    'average_rating', v_average,
    'rating_distribution', coalesce(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
end;
$function$;

-- Значок «Проверенная компания» и отметка в сохранённых — по-прежнему только у ИП и компаний; перечень общего запроса дополнен.
do $patch$
declare v text := pg_get_functiondef('hochu_saved_seller_private.mine()'::regprocedure);
begin
  if position($a$where v.seller_id=m.seller_id and v.status='verified')$a$ in v) = 0 then raise exception 'Не найдено место правки: hochu_saved_seller_private.mine()'; end if;
  execute replace(v, $a$where v.seller_id=m.seller_id and v.status='verified')$a$, $b$where v.seller_id=m.seller_id and v.status='verified' and v.kind<>'self')$b$);
end $patch$;
do $patch$
declare v text := pg_get_functiondef('public.gimi_verified_sellers_v140(uuid[])'::regprocedure);
begin
  if position($a$and bv.status = 'verified'
$a$ in v) = 0 then raise exception 'Не найдено место правки: public.gimi_verified_sellers_v140(uuid[])'; end if;
  execute replace(v, $a$and bv.status = 'verified'
$a$, $b$and bv.status = 'verified' and bv.kind <> 'self'
$b$);
end $patch$;
do $patch$
declare v text := pg_get_functiondef('public.gimmi_batch(jsonb)'::regprocedure);
begin
  if position($a$"gimi_verified_sellers_v140": {"args": {"p_ids": "uuid[]"}},$a$ in v) = 0 then raise exception 'Не найдено место правки: public.gimmi_batch(jsonb)'; end if;
  execute replace(v, $a$"gimi_verified_sellers_v140": {"args": {"p_ids": "uuid[]"}},$a$, $b$"gimi_verified_sellers_v140": {"args": {"p_ids": "uuid[]"}},
    "gimmi_seller_status": {"args": {"p_ids": "uuid[]"}},$b$);
end $patch$;
