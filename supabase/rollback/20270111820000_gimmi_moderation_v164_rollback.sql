-- Откат 20270111820000_gimmi_moderation_v164.sql (ГИММИ 164.3.88).
-- Возвращает прежние функции и правила доступа. Скрытые отзывы снова видны, скрытые фото возвращаются на место (кроме желаний, где уже пять фото).
select set_config('gimmi.moderation', 'on', false);
insert into public.offer_images (offer_id, path) select h.target_id, h.path from gimmi_moderation.hidden_photos h join public.offers o on o.id = h.target_id where h.bucket = 'hochu-offer-images' on conflict do nothing;
update public.requests r set image_paths = r.image_paths || h.paths from (select target_id, array_agg(path order by place) paths from gimmi_moderation.hidden_photos where bucket = 'hochu-request-images' group by 1) h
 where r.id = h.target_id and cardinality(r.image_paths) + cardinality(h.paths) <= 5;
update public.profiles p set avatar_path = h.path from gimmi_moderation.hidden_photos h where h.bucket = 'hochu-avatars' and h.target_id = p.id and p.avatar_path is null;
select set_config('gimmi.moderation', '', false);
drop policy if exists gimmi_moderation_photo_read on storage.objects;
alter policy hochu_offer_files_read on storage.objects using (
  bucket_id = 'hochu-offer-images' and exists (
    select 1 from public.offers o join public.requests r on r.id = o.request_id
     where o.id = case when split_part(objects.name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then split_part(objects.name, '/', 2)::uuid end
       and o.seller_id = case when split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                              then split_part(objects.name, '/', 1)::uuid end
       and (o.seller_id = (select auth.uid()) or r.buyer_id = (select auth.uid()))));
drop policy if exists seller_reviews_read_v8 on public.seller_reviews;
create policy seller_reviews_read_v8 on public.seller_reviews for select to authenticated using (true);
CREATE OR REPLACE FUNCTION public.hochu_admin_action_v10(p_action text, p_target uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_reason text;
  v_details jsonb := '{}'::jsonb;
BEGIN
  IF v_admin IS NULL
     OR NOT COALESCE(public.hochu_is_admin(), false)
  THEN
    RAISE EXCEPTION 'Доступ запрещён'
      USING ERRCODE = '42501';
  END IF;

  IF p_target IS NULL THEN
    RAISE EXCEPTION 'Не указана цель действия'
      USING ERRCODE = '22023';
  END IF;

  IF p_action = 'hide_request' THEN

    v_reason := pg_catalog.btrim(
      COALESCE(p_reason, '')
    );

    IF pg_catalog.char_length(v_reason) < 8
       OR pg_catalog.char_length(v_reason) > 500
    THEN
      RAISE EXCEPTION
        'Укажи причину скрытия (8–500 символов)'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.requests
    SET is_hidden = true
    WHERE id = p_target
      AND is_hidden IS DISTINCT FROM true;

    IF NOT FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.requests
        WHERE id = p_target
      ) THEN
        RAISE EXCEPTION 'Заявка уже скрыта';
      END IF;

      RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    v_details := pg_catalog.jsonb_build_object(
      'reason', v_reason
    );

  ELSIF p_action = 'show_request' THEN

    UPDATE public.requests
    SET is_hidden = false
    WHERE id = p_target
      AND is_hidden IS DISTINCT FROM false;

    IF NOT FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.requests
        WHERE id = p_target
      ) THEN
        RAISE EXCEPTION 'Заявка уже видима';
      END IF;

      RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    v_reason := pg_catalog.left(
      pg_catalog.btrim(COALESCE(p_reason, '')),
      500
    );

    IF v_reason <> '' THEN
      v_details := pg_catalog.jsonb_build_object(
        'reason', v_reason
      );
    END IF;

  ELSIF p_action = 'suspend_user' THEN

    IF p_target = v_admin THEN
      RAISE EXCEPTION 'Нельзя заблокировать себя';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.hochu_owners
      WHERE user_id = p_target
    ) THEN
      RAISE EXCEPTION
        'Нельзя заблокировать владельца';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.hochu_admins
      WHERE user_id = p_target
    ) THEN
      RAISE EXCEPTION
        'Нельзя заблокировать администратора';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = p_target
    ) THEN
      RAISE EXCEPTION 'Пользователь не найден';
    END IF;

    v_reason := pg_catalog.left(
      COALESCE(
        NULLIF(pg_catalog.btrim(p_reason), ''),
        'Нарушение правил платформы'
      ),
      500
    );

    INSERT INTO public.hochu_suspensions (
      user_id, reason
    )
    VALUES (p_target, v_reason)
    ON CONFLICT (user_id)
    DO UPDATE SET
      reason = EXCLUDED.reason,
      created_at = now();

    v_details := pg_catalog.jsonb_build_object(
      'reason', v_reason
    );

  ELSIF p_action = 'unsuspend_user' THEN

    DELETE FROM public.hochu_suspensions
    WHERE user_id = p_target;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Аккаунт уже не ограничен';
    END IF;

  ELSIF p_action = 'resolve_report' THEN

    UPDATE public.hochu_reports
    SET status = 'resolved',
        reviewed_at = now()
    WHERE id = p_target
      AND status IS DISTINCT FROM 'resolved';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Жалоба не найдена или уже рассмотрена';
    END IF;

  ELSIF p_action = 'dismiss_report' THEN

    UPDATE public.hochu_reports
    SET status = 'dismissed',
        reviewed_at = now()
    WHERE id = p_target
      AND status IS DISTINCT FROM 'dismissed';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Жалоба не найдена или уже отклонена';
    END IF;

  ELSE
    RAISE EXCEPTION 'Неизвестное действие'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.hochu_admin_audit_v16 (
    admin_id,
    action,
    target_id,
    details
  )
  VALUES (
    v_admin,
    p_action,
    p_target,
    v_details
  );

END;
$function$;
CREATE OR REPLACE FUNCTION public.hochu_owner_user_action_v12(p_action text, p_user_id uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not public.hochu_is_owner_v11() then
  raise exception 'Owner access required';
 end if;
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then
  raise exception 'User not found';
 end if;
 if exists(select 1 from public.hochu_owners where user_id=p_user_id) then
  raise exception 'Cannot modify an owner';
 end if;
 case p_action
 when 'add_admin' then
  insert into public.hochu_admins(user_id) values(p_user_id) on conflict(user_id) do nothing;
 when 'remove_admin' then
  delete from public.hochu_admins where user_id=p_user_id;
 when 'suspend' then
  if length(trim(coalesce(p_reason,'')))<4 then raise exception 'Reason is too short'; end if;
  insert into public.hochu_suspensions(user_id,reason) values(p_user_id,trim(p_reason))
  on conflict(user_id) do update set reason=excluded.reason;
 when 'unsuspend' then
  delete from public.hochu_suspensions where user_id=p_user_id;
 else raise exception 'Unsupported action';
 end case;
end $function$;
CREATE OR REPLACE FUNCTION hochu_auction_private.guard_request_terms()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if row(new.title,new.description,new.category,new.city,new.budget,new.image_paths)
 is distinct from row(old.title,old.description,old.category,old.city,old.budget,old.image_paths)
 and exists(select 1 from hochu_auction_private.auctions where request_id=old.id) then
  if auth.uid() is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
  raise exception 'После начала торгов условия желания зафиксированы. Можно закрыть желание';
 end if;
 return new;
end;$function$;
CREATE OR REPLACE FUNCTION gimi_private.require_request_images_v116()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_path text;
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if new.image_paths is null then return new; end if;
  foreach v_path in array new.image_paths loop
    if (tg_op = 'INSERT' or not (v_path = any (coalesce(old.image_paths, '{}'::text[]))))
       and not gimi_private.image_is_checked_v116('hochu-request-images', v_path) then
      raise exception 'Фотография не прошла проверку. Загрузи её ещё раз' using errcode = '22023';
    end if;
  end loop;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION gimi_private.require_offer_image_v116()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if not gimi_private.image_is_checked_v116('hochu-offer-images', new.path) then
    raise exception 'Фотография не прошла проверку. Загрузи её ещё раз' using errcode = '22023';
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION gimi_private.require_profile_image_v133()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if new.avatar_path is not null and (tg_op = 'INSERT' or new.avatar_path is distinct from old.avatar_path)
     and not gimi_private.image_is_checked_v116('hochu-avatars', new.avatar_path) then
    raise exception 'Фотография не прошла проверку. Загрузи её ещё раз' using errcode = '22023';
  end if;
  return new;
end $function$;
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
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status in ('completed', 'cancelled') and sr.rating between 1 and 5)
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
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and v_profile.seller_type = 'business'),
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
CREATE OR REPLACE FUNCTION gimmi_v157_private.review_counted(p_review_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select d.status = 'completed' and d.completed_at is not null
       and d.completed_at - coalesce(d.selected_at, d.completed_at) >= interval '1 hour'
       and coalesce((select u.created_at from auth.users u where u.id = d.buyer_id), '-infinity'::timestamptz) <= coalesce(d.selected_at, d.completed_at) - interval '24 hours'
       and not exists (select 1 from public.seller_reviews s2 where s2.seller_id = sr.seller_id and s2.buyer_id = sr.buyer_id
                         and s2.id <> sr.id and s2.created_at < sr.created_at and s2.created_at > sr.created_at - interval '30 days')
       -- 164.3.79 (п. 289): встречные сделки — признак связанных аккаунтов, такой отзыв ждёт проверки и среднюю не меняет
       and not exists (select 1 from public.deals m where m.buyer_id = d.seller_id and m.seller_id = d.buyer_id and m.status = 'completed')
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.id = p_review_id), false)
$function$;
CREATE OR REPLACE FUNCTION gimmi_v151_trust.compute(p_seller uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_fast constant interval := interval '30 minutes';   -- сделка закрыта быстрее — вес снижен
  c_fresh constant interval := interval '24 hours';    -- аккаунт покупателя создан незадолго до сделки — вес снижен
  c_buyer_cap constant numeric := 1.5;                 -- предельный вклад одного покупателя в «сделки»
  c_min_signals constant integer := 3;                 -- меньше — «Недостаточно данных»
  v_user record; v_type text; v_phone boolean; v_email boolean; v_inn boolean; v_business boolean;
  v_age_days integer; v_age_pts numeric;
  v_deals_raw integer := 0; v_buyers integer := 0; v_buyers_sig integer := 0; v_rev_weight numeric := 0; v_eff numeric := 0; v_reduced integer := 0;
  v_rev_buyers integer := 0; v_rev_avg numeric; v_rev_bayes numeric; v_rev_raw integer := 0;
  v_turns integer := 0; v_turn_buyers integer := 0; v_median numeric; v_resp_pts numeric;
  v_photo_checked integer := 0; v_photo_foreign integer := 0; v_share numeric;
  v_reports integer := 0; v_suspended boolean; v_broken integer := 0; v_broken_pts integer := 0;
  v_factors jsonb := '[]'::jsonb; v_warnings jsonb := '[]'::jsonb;
  v_earned numeric := 0; v_possible numeric := 0; v_signals integer := 0; v_penalty numeric := 0;
  v_score integer; v_level text; v_label text; v_explain text;
  f_pts numeric;
begin
  select u.created_at, u.phone, u.phone_confirmed_at, u.email, u.email_confirmed_at into v_user from auth.users u where u.id = p_seller;
  if not found then return null; end if;
  select p.seller_type into v_type from public.profiles p where p.id = p_seller;
  v_business := coalesce(v_type, '') = 'business';
  v_phone := v_user.phone_confirmed_at is not null and coalesce(v_user.phone, '') <> '';
  v_email := v_user.email_confirmed_at is not null and coalesce(v_user.email, '') <> '';
  v_inn := exists (select 1 from public.hochu_business_verifications_v181 bv
                   where bv.seller_id = p_seller and bv.status = 'verified' and public.hochu_inn_valid_v182(bv.inn));
  v_suspended := exists (select 1 from public.hochu_suspensions s where s.user_id = p_seller);

  /* Сделки: только завершённые, по уникальным покупателям. Повторные сделки одной пары затухают (1, ½, ¼ …),
     вклад одного покупателя ограничен; быстрые, «свежие» и взаимные сделки учитываются с пониженным весом.
     Покупатели с приостановленным аккаунтом не учитываются. */
  with d as (
    select dl.id, dl.buyer_id,
           row_number() over (partition by dl.buyer_id order by dl.completed_at nulls last, dl.id) rn,
           (case when dl.selected_at is not null and dl.completed_at is not null and dl.completed_at - dl.selected_at < c_fast then 0.3 else 1 end)
           * (case when bu.created_at > coalesce(dl.selected_at, dl.completed_at, now()) - c_fresh then 0.5 else 1 end)
           * (case when exists (select 1 from public.deals x where x.seller_id = dl.buyer_id and x.buyer_id = p_seller and x.status = 'completed') then 0.5 else 1 end) w
    from public.deals dl
    join auth.users bu on bu.id = dl.buyer_id
    where dl.seller_id = p_seller and dl.status = 'completed' and dl.buyer_id <> p_seller
      and not exists (select 1 from public.hochu_suspensions s where s.user_id = dl.buyer_id)
  ), b as (
    select buyer_id, least(c_buyer_cap, sum(power(0.5, rn - 1) * w)) bw, count(*) n, count(*) filter (where w < 1) red
    from d group by buyer_id
  )
  select coalesce((select count(*) from d), 0), count(*), count(*) filter (where bw >= 0.5), coalesce(sum(bw), 0), coalesce(sum(red), 0)
    into v_deals_raw, v_buyers, v_buyers_sig, v_eff, v_reduced
  from b;

  /* Отзывы: только по завершённым сделкам этого продавца, автор отзыва — покупатель этой сделки.
     Один покупатель — один голос (среднее его оценок), вес голоса = вес его сделок (не больше 1).
     Итог сглажен к 4,0 (как будто есть 2 средних отзыва), чтобы 1–2 оценки не решали всё. */
  with r as (
    select sr.buyer_id, avg(sr.rating)::numeric rating, count(*) n
    from public.seller_reviews sr
    join public.deals dl on dl.id = sr.deal_id
    where sr.seller_id = p_seller and dl.seller_id = p_seller and dl.status = 'completed'
      and sr.buyer_id = dl.buyer_id and sr.rating between 1 and 5
      and not exists (select 1 from public.hochu_suspensions s where s.user_id = sr.buyer_id)
    group by sr.buyer_id
  ), w as (
    select r.buyer_id, r.rating, r.n,
      least(1, coalesce((
        select sum(power(0.5, x.rn - 1) * x.w) from (
          select row_number() over (order by dl.completed_at nulls last, dl.id) rn,
                 (case when dl.selected_at is not null and dl.completed_at is not null and dl.completed_at - dl.selected_at < c_fast then 0.3 else 1 end)
                 * (case when bu.created_at > coalesce(dl.selected_at, dl.completed_at, now()) - c_fresh then 0.5 else 1 end) w
          from public.deals dl join auth.users bu on bu.id = dl.buyer_id
          where dl.seller_id = p_seller and dl.buyer_id = r.buyer_id and dl.status = 'completed') x), 0)) bw
    from r
  )
  select count(*), round(avg(rating), 1), sum(n), coalesce(sum(bw), 0),
         case when count(*) > 0 then (sum(bw * rating) + 2 * 4.0) / (sum(bw) + 2) end
    into v_rev_buyers, v_rev_avg, v_rev_raw, v_rev_weight, v_rev_bayes
  from w;

  /* Скорость ответа: медиана времени от сообщения покупателя (начала его «хода» в переписке по предложению)
     до следующего сообщения продавца, за 180 дней. Не больше 5 последних ходов на покупателя.
     Ход без ответа старше 48 часов считается очень долгим; моложе — ещё не учитывается. */
  with t as (
    select m.offer_id, m.sender_id, m.created_at, r.buyer_id,
           lag(m.sender_id) over (partition by m.offer_id order by m.created_at, m.id) prev
    from public.offers o
    join public.requests r on r.id = o.request_id
    join public.messages m on m.offer_id = o.id
    where o.seller_id = p_seller and m.created_at > now() - interval '180 days'
  ), turns as (
    select t.buyer_id, t.created_at asked,
           (select min(m2.created_at) from public.messages m2 where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at) answered
    from t where t.sender_id = t.buyer_id and t.prev is distinct from t.buyer_id and t.buyer_id <> p_seller
  ), ranked as (
    select buyer_id, coalesce(extract(epoch from answered - asked), 1e9) secs,
           row_number() over (partition by buyer_id order by asked desc) rn
    from turns where answered is not null or asked < now() - interval '48 hours'
  )
  select count(*), count(distinct buyer_id), percentile_disc(0.5) within group (order by secs)
    into v_turns, v_turn_buyers, v_median
  from ranked where rn <= 5;

  /* Подлинность фото: доля проверенных фото предложений без отметок «копия чужого фото» / «из объявлений». */
  select count(*),
         count(*) filter (where exists (select 1 from gimi_v147_private.marks m
            where m.bucket = 'hochu-offer-images' and m.path = i.path and m.status in ('new', 'confirmed') and not m.silent
              and (m.level in ('dup', 'ads') or (m.level = 'web' and m.kind = 'ad'))))
    into v_photo_checked, v_photo_foreign
  from public.offer_images i
  join public.offers o on o.id = i.offer_id
  where o.seller_id = p_seller
    and exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path);

  /* Нарушения: только подтверждённые модератором жалобы на мошенничество/запрещённое за год, по разным заявителям. */
  select count(distinct hr.reporter_id) into v_reports
  from public.hochu_reports hr
  where hr.target_type = 'seller' and hr.target_id = p_seller and hr.status = 'resolved'
    and hr.reason in ('fraud', 'prohibited') and coalesce(hr.reviewed_at, hr.created_at) > now() - interval '365 days';

  /* ---------- Факторы ---------- */
  -- Проверки (показываются всегда, к сигналам истории не относятся)
  v_possible := v_possible + 10; v_earned := v_earned + case when v_phone then 10 else 0 end;
  v_factors := v_factors || jsonb_build_object('key', 'phone', 'group', 'verify', 'label', 'Телефон', 'ok', v_phone, 'weight', 10,
    'points', case when v_phone then 10 else 0 end, 'counted', true,
    'value', case when v_phone then 'Подтверждён по SMS' else 'Не подтверждён' end,
    'hint', case when v_phone then 'Номер не публикуется — виден только факт проверки.' else 'Подтверди телефон в профиле: это +10 к оценке.' end);
  v_possible := v_possible + 5; v_earned := v_earned + case when v_email then 5 else 0 end;
  v_factors := v_factors || jsonb_build_object('key', 'email', 'group', 'verify', 'label', 'Почта', 'ok', v_email, 'weight', 5,
    'points', case when v_email then 5 else 0 end, 'counted', true,
    'value', case when v_email then 'Подтверждена' else 'Не подтверждена' end,
    'hint', case when v_email then 'Адрес не публикуется.' else 'Подтверди почту по ссылке из письма: это +5 к оценке.' end);
  if v_business or v_inn then
    v_possible := v_possible + 15; v_earned := v_earned + case when v_inn then 15 else 0 end;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'inn', 'group', 'verify', 'label', 'ИНН и реквизиты', 'ok', case when v_inn then true when v_business then false else null end,
    'weight', 15, 'points', case when v_inn then 15 else 0 end, 'counted', v_business or v_inn,
    'value', case when v_inn then 'Проверены модератором' when v_business then 'Не проверены' else 'Не требуется частному продавцу' end,
    'hint', case when v_inn then 'ИНН сверен с реестром; номер не показывается.' when v_business then 'Отправь ИНН и ОГРН на проверку в кабинете продавца: +15 к оценке.' else 'Частные продавцы ничего не теряют без этой проверки.' end);

  -- Возраст аккаунта
  v_age_days := greatest(0, extract(day from now() - v_user.created_at)::integer);
  v_age_pts := case when v_age_days >= 365 then 10 when v_age_days >= 180 then 7 when v_age_days >= 90 then 5 when v_age_days >= 30 then 2.5 else 0 end;
  v_possible := v_possible + 10; v_earned := v_earned + v_age_pts;
  if v_age_days >= 90 then v_signals := v_signals + 1; end if;
  v_factors := v_factors || jsonb_build_object('key', 'age', 'group', 'history', 'label', 'Возраст аккаунта', 'ok', v_age_days >= 90, 'weight', 10, 'points', v_age_pts, 'counted', true,
    'value', case when v_age_days < 1 then 'Меньше суток' when v_age_days < 30 then v_age_days || ' дн.' when v_age_days < 365 then (v_age_days / 30) || ' мес.' else (v_age_days / 365) || ' г.' end,
    'hint', case when v_age_days >= 365 then 'Аккаунт давно на ГИММИ.' else 'Растёт само со временем: полный вклад — через год.' end);

  -- Завершённые сделки
  f_pts := round(25 * least(1, v_eff / 8), 1);
  v_possible := v_possible + 25; v_earned := v_earned + f_pts;
  -- Сигнал истории — покупатель с весом сделок не меньше 0,5 (накрученные сделки сигналом не считаются).
  v_signals := v_signals + least(2, v_buyers_sig);
  v_factors := v_factors || jsonb_build_object('key', 'deals', 'group', 'history', 'label', 'Завершённые сделки', 'ok', case when v_buyers > 0 then true else null end,
    'weight', 25, 'points', f_pts, 'counted', true,
    'value', case when v_deals_raw = 0 then 'Пока нет' else 'Сделок: ' || v_deals_raw || ' · покупателей: ' || v_buyers end,
    'effective', round(v_eff, 1), 'reduced', v_reduced,
    'hint', case when v_deals_raw = 0 then 'Сделки появятся после первых продаж. Новичков это не наказывает: до 3 сигналов истории оценка не ставится.'
                 else 'Считаются разные покупатели: повторные сделки одной пары затухают, быстрые (меньше 30 мин после выбора) и сделки с только что созданными аккаунтами весят меньше.'
                   || case when v_reduced > 0 then ' Со сниженным весом: ' || v_reduced || '.' else '' end end);

  -- Отзывы
  if v_rev_buyers > 0 then
    f_pts := round(20 * (v_rev_bayes - 1) / 4, 1);
    v_possible := v_possible + 20; v_earned := v_earned + f_pts;
    if v_rev_weight >= 0.5 then v_signals := v_signals + 1; end if;
  else f_pts := 0; end if;
  v_factors := v_factors || jsonb_build_object('key', 'reviews', 'group', 'history', 'label', 'Отзывы покупателей',
    'ok', case when v_rev_buyers = 0 then null else v_rev_bayes >= 4 end, 'weight', 20, 'points', f_pts, 'counted', v_rev_buyers > 0,
    'value', case when v_rev_buyers = 0 then 'Нет данных' else replace(v_rev_avg::text, '.', ',') || ' из 5 · ' || v_rev_buyers || ' покуп.' end,
    'hint', case when v_rev_buyers = 0 then 'Отзыв можно оставить только после завершённой сделки — без сделки он не учитывается.'
                 else 'Один покупатель — один голос; итог сглажен, чтобы одна оценка не решала всё.' end);

  -- Скорость ответа
  if v_turns >= 5 and v_turn_buyers >= 2 then
    v_resp_pts := case when v_median <= 3600 then 10 when v_median <= 3 * 3600 then 8 when v_median <= 12 * 3600 then 6 when v_median <= 24 * 3600 then 4 when v_median <= 72 * 3600 then 2 else 0 end;
    v_possible := v_possible + 10; v_earned := v_earned + v_resp_pts; v_signals := v_signals + 1;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'response', 'group', 'history', 'label', 'Скорость ответа',
    'ok', case when v_resp_pts is null then null else v_resp_pts >= 6 end, 'weight', 10, 'points', coalesce(v_resp_pts, 0), 'counted', v_resp_pts is not null,
    'value', case when v_resp_pts is null then 'Нет данных'
                  when v_median < 3600 then 'Обычно в течение часа'
                  when v_median < 86400 then 'Обычно за ' || ceil(v_median / 3600)::integer || ' ч'
                  when v_median < 1e9 then 'Обычно за ' || ceil(v_median / 86400)::integer || ' дн.'
                  else 'Часто без ответа' end,
    'hint', case when v_resp_pts is null then 'Нужно хотя бы 5 сообщений покупателей от двух разных людей за полгода.'
                 else 'Медиана времени от сообщения покупателя до ответа продавца в переписке за 180 дней.' end);

  -- Подлинность фото
  if v_photo_checked >= 3 then
    v_share := (v_photo_checked - v_photo_foreign)::numeric / v_photo_checked;
    f_pts := round(10 * v_share, 1);
    v_possible := v_possible + 10; v_earned := v_earned + f_pts; v_signals := v_signals + 1;
    if v_share < 0.5 then
      v_warnings := v_warnings || jsonb_build_object('key', 'photos', 'text', 'Больше половины проверенных фото найдены у других продавцов или в объявлениях.');
    end if;
  else f_pts := 0; end if;
  v_factors := v_factors || jsonb_build_object('key', 'photos', 'group', 'history', 'label', 'Свои фото',
    'ok', case when v_share is null then null else v_share >= 0.8 end, 'weight', 10, 'points', f_pts, 'counted', v_share is not null,
    'value', case when v_share is null then 'Нет данных' else round(v_share * 100) || '% из ' || v_photo_checked end,
    'hint', case when v_share is null then 'Проверяется автоматически, когда в предложениях наберётся 3 фото.'
                 when v_share >= 0.8 then 'Фото не найдены у других продавцов и в объявлениях.'
                 else 'Снимай товар сам: копии чужих фото снижают оценку.' end);

  -- Нарушения
  if v_reports > 0 then
    v_penalty := least(45, 15 * v_reports);
    v_warnings := v_warnings || jsonb_build_object('key', 'reports', 'text', 'Подтверждённые модератором жалобы за год: ' || v_reports || '.');
  end if;
  if v_suspended then
    v_warnings := v_warnings || jsonb_build_object('key', 'suspended', 'text', 'Аккаунт приостановлен модератором.');
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'violations', 'group', 'risk', 'label', 'Нарушения',
    'ok', not v_suspended and v_reports = 0, 'weight', 0, 'points', -v_penalty, 'counted', true,
    'value', case when v_suspended then 'Аккаунт приостановлен' when v_reports > 0 then 'Подтверждено: ' || v_reports else 'Не подтверждались' end,
    'hint', 'Учитываются только жалобы на мошенничество и запрещённые товары, которые подтвердил модератор. Неподтверждённые жалобы не влияют.');

  -- Срывы сделок по вине продавца (164.3.79, п. 289): за год, по разным покупателям; один срыв оценку не меняет.
  select count(distinct dl.buyer_id) into v_broken from public.deals dl
   where dl.seller_id = p_seller and dl.buyer_id <> p_seller and gimmi_reviews.broken_by_seller(dl.id, interval '365 days');
  if v_broken >= 2 and v_broken::numeric / (v_broken + v_buyers) >= 0.2 then
    v_broken_pts := least(20, round(40 * v_broken::numeric / (v_broken + v_buyers)));
    v_penalty := v_penalty + v_broken_pts;
  end if;
  v_factors := v_factors || jsonb_build_object('key', 'broken', 'group', 'risk', 'label', 'Срывы сделок',
    'ok', case when v_broken_pts > 0 then false when v_broken > 0 or v_buyers = 0 then null else true end, 'weight', 0, 'points', -v_broken_pts, 'counted', true,
    'value', case when v_broken = 0 then 'Не было' else 'Отменено продавцом: ' || v_broken || ' из ' || (v_broken + v_buyers) end,
    'hint', 'Сделки, которые за год отменил сам продавец или спор по которым решён в пользу покупателя. Считаются разные покупатели; один срыв оценку не меняет.');

  /* ---------- Уровень ---------- */
  if v_signals >= c_min_signals and v_possible > 0 then
    v_score := greatest(0, least(100, round(100 * v_earned / v_possible - v_penalty)))::integer;
  end if;
  if jsonb_array_length(v_warnings) > 0 then
    v_level := 'warning'; v_label := 'Есть предупреждения';
    v_explain := 'Есть подтверждённые сигналы риска — прочитай пояснения ниже перед сделкой.';
  elsif v_score is null then
    v_level := 'insufficient'; v_label := 'Недостаточно данных';
    v_explain := 'История пока короткая (' || v_signals || ' из ' || c_min_signals || ' сигналов), поэтому оценка не ставится. Это не плохой знак — проверки ниже уже видны.';
  elsif v_score >= 80 then
    v_level := 'high'; v_label := 'Высокое доверие'; v_explain := 'Подтверждённые данные и устойчивая история сделок.';
  elsif v_score >= 60 then
    v_level := 'good'; v_label := 'Хорошее доверие'; v_explain := 'Основные проверки пройдены, история сделок положительная.';
  else
    v_level := 'basic'; v_label := 'Базовое доверие'; v_explain := 'История есть, но сигналов пока немного — смотри факторы ниже.';
  end if;

  return jsonb_build_object('seller_id', p_seller, 'level', v_level, 'label', v_label, 'score', v_score, 'explain', v_explain,
    'signals', v_signals, 'signals_needed', c_min_signals, 'factors', v_factors, 'warnings', v_warnings, 'computed_at', now());
end $function$;
CREATE OR REPLACE FUNCTION hochu_saved_seller_private.mine()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'Требуется авторизация' using errcode='42501';end if;
 with mine as materialized (
  select s.seller_id,s.created_at,p.display_name,p.city,p.avatar_path,p.seller_type,
   exists(select 1 from public.offers o where o.seller_id=s.seller_id)
    and not exists(select 1 from public.hochu_suspensions b where b.user_id=s.seller_id) available
  from public.saved_sellers s join public.profiles p on p.id=s.seller_id where s.user_id=actor
 ), completed as (
  select d.seller_id,count(*) amount from public.deals d join mine m on m.seller_id=d.seller_id where d.status='completed' group by d.seller_id
 ), ratings as (
  select sr.seller_id,count(*) amount,round(avg(sr.rating)::numeric,1) average
  from public.seller_reviews sr join public.deals d on d.id=sr.deal_id and d.seller_id=sr.seller_id and d.status='completed'
   join mine m on m.seller_id=sr.seller_id where sr.rating between 1 and 5 group by sr.seller_id
 )
 select jsonb_build_object('total',count(*),'server_now',statement_timestamp(),'items',coalesce(jsonb_agg(jsonb_build_object(
  'seller_id',m.seller_id,'saved_at',m.created_at,'available',m.available,
  'display_name',case when m.available then m.display_name end,'city',case when m.available then m.city end,
  'avatar_path',case when m.available then m.avatar_path end,'seller_type',case when m.available then m.seller_type end,
  'review_count',case when m.available then coalesce(r.amount,0) end,'average_rating',case when m.available then r.average end,
  'completed_deals',case when m.available then coalesce(c.amount,0) end,
  'business_verified',m.available and m.seller_type='business' and exists(select 1 from public.hochu_business_verifications_v181 v where v.seller_id=m.seller_id and v.status='verified')
 ) order by m.created_at desc,m.seller_id),'[]'::jsonb)) into result
 from mine m left join completed c on c.seller_id=m.seller_id left join ratings r on r.seller_id=m.seller_id;
 return result;
end;$function$;
CREATE OR REPLACE FUNCTION hochu_workspace_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;other uuid;d public.deals%rowtype;f hochu_workspace_private.flow%rowtype;is_buyer boolean;service boolean;next_stage text;step text;reason text;result jsonb;pref hochu_workspace_private.preferences%rowtype;values_text text[];item text;amount numeric;o public.offers%rowtype;
begin
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Некорректные параметры';end if;
 if p_action='trust' then
  id:=(p_data->>'seller_id')::uuid;
  if not exists(select 1 from public.profiles where profiles.id=id) or exists(select 1 from public.hochu_suspensions where user_id=id) then raise exception 'Профиль недоступен' using errcode='42501';end if;
  return jsonb_build_object('seller_id',id,'registered_at',(select date_trunc('month',created_at) from auth.users where users.id=id),'phone_verified',(select auth.uid()) is not null and exists(select 1 from auth.users where users.id=id and phone_confirmed_at is not null and coalesce(phone,'')<>''),'completed_deals',(select count(*) from public.deals where seller_id=id and status='completed'),'reviews',coalesce((select jsonb_agg(x) from (select sr.id,sr.rating,sr.comment,sr.created_at,'Подтверждённая завершённая сделка'::text as deal_label from public.seller_reviews sr join public.deals dd on dd.id=sr.deal_id where dd.status='completed' and sr.seller_id=id and dd.seller_id=id order by sr.created_at desc limit 10)x),'[]'::jsonb));
 end if;
 if actor is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
 if p_action not in ('deal_get','block_list','preferences_get','hidden_list','templates_get','floor_get','stats','discover') and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
 if p_action in ('deal_get','deal_step') then
  id:=(p_data->>'deal_id')::uuid;
  if p_action='deal_step' then select * into d from public.deals where deals.id=id for update;else select * into d from public.deals where deals.id=id;end if;
  if not found or actor not in (d.buyer_id,d.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into f from hochu_workspace_private.flow where deal_id=id;
  is_buyer:=actor=d.buyer_id;
  select coalesce(m.service,false) into service from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category where r.id=d.request_id;
  if p_action='deal_step' then
   if f.revision is distinct from (p_data->>'revision')::bigint then raise exception 'Этап изменился. Обнови сделку' using errcode='40001';end if;
   if f.stage in ('completed','cancelled') then raise exception 'Сделка уже завершена';end if;
   step:=p_data->>'step';next_stage:=null;reason:=btrim(coalesce(p_data->>'reason',''));
   if step='agree' and f.stage='selected' then
    if (is_buyer and f.buyer_agreed) or (not is_buyer and f.seller_agreed) then raise exception 'Согласие уже сохранено';end if;
    if is_buyer then f.buyer_agreed:=true;else f.seller_agreed:=true;end if;
    next_stage:=case when f.buyer_agreed and f.seller_agreed then 'agreed' else 'selected' end;
   elsif step in ('ready','shipped') and not service and not is_buyer and f.stage='agreed' then next_stage:=step;
   elsif step='shipped' and not service and not is_buyer and f.stage='ready' then next_stage:='shipped';
   elsif step='started' and service and not is_buyer and f.stage='agreed' then next_stage:='started';
   elsif step='work_done' and service and not is_buyer and f.stage='started' then next_stage:='work_done';
   elsif step='received' and is_buyer and ((not service and f.stage in ('ready','shipped')) or (service and f.stage='work_done')) then next_stage:='received';
   elsif step='complete' and is_buyer and f.stage='received' then
    perform public.hochu_complete_deal_v8(id);return hochu_workspace_private.api('deal_get',jsonb_build_object('deal_id',id));
   elsif step='cancel' then
    if char_length(reason)<5 or char_length(reason)>500 then raise exception 'Причина отмены — от 5 до 500 символов';end if;
    next_stage:='cancelled';
   end if;
   if next_stage is null then raise exception 'Этот переход недоступен твоей роли на текущем этапе' using errcode='42501';end if;
   update hochu_workspace_private.flow set stage=next_stage,buyer_agreed=f.buyer_agreed,seller_agreed=f.seller_agreed,revision=revision+1,cancel_reason=case when step='cancel' then reason else null end,updated_at=clock_timestamp() where deal_id=id;
   if step='cancel' then update public.deals set status='cancelled' where deals.id=id;end if;
   insert into hochu_workspace_private.events(deal_id,actor_id,stage,note) values(id,actor,case when step='agree' and next_stage='selected' then 'agreement' else next_stage end,case when step='cancel' then reason else '' end);
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when is_buyer then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,case next_stage when 'cancelled' then 'Сделка отменена' when 'selected' then 'Вторая сторона согласилась с условиями' when 'agreed' then 'Условия сделки согласованы' when 'ready' then 'Заказ готов к передаче' when 'shipped' then 'Заказ отправлен' when 'started' then 'Продавец начал работу' when 'work_done' then 'Работа выполнена' when 'received' then 'Покупатель подтвердил получение' else 'Сделка перешла на новый этап' end,case next_stage when 'cancelled' then 'Вторая сторона отменила сделку. Причина — в истории сделки.' when 'selected' then 'Твой шаг: проверь условия и подтверди их в сделке.' when 'agreed' then case when is_buyer then 'Твой шаг: приступай к заказу и отметь это в сделке.' else 'Продавец готовит заказ. Сообщим, когда он будет готов.' end when 'ready' then 'Договорись о получении в чате, а после — подтверди получение в сделке.' when 'shipped' then 'Когда получишь заказ — подтверди получение в сделке.' when 'started' then 'Сообщим, когда работа будет выполнена.' when 'work_done' then 'Твой шаг: проверь результат и подтверди получение в сделке.' when 'received' then 'Осталось дождаться, когда покупатель завершит сделку.' else 'Открой сделку, чтобы посмотреть новый этап.' end);
   select * into f from hochu_workspace_private.flow where deal_id=id;
  end if;
  return jsonb_build_object('deal_id',d.id,'offer_id',d.offer_id,'request_id',d.request_id,'title',(select title from public.requests where requests.id=d.request_id),'stage',f.stage,'revision',f.revision,'buyer_agreed',f.buyer_agreed,'seller_agreed',f.seller_agreed,'is_buyer',is_buyer,'service',service,'cancel_reason',f.cancel_reason,'can_review',gimmi_reviews.can_review(d.id,actor),'events',coalesce((select jsonb_agg(jsonb_build_object('stage',e.stage,'note',e.note,'actor',case when e.actor_id=d.buyer_id then 'buyer' else 'seller' end,'created_at',e.created_at) order by e.id) from hochu_workspace_private.events e where e.deal_id=id),'[]'::jsonb));
 elsif p_action='block_set' then
  other:=(p_data->>'user_id')::uuid;if other is null or other=actor then raise exception 'Выбери другого пользователя';end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':blocks',0));
  if coalesce((p_data->>'blocked')::boolean,true) then
   if not exists(select 1 from auth.users where users.id=other) then raise exception 'Пользователь недоступен';end if;
   if (select count(*) from hochu_workspace_private.blocks where owner_id=actor)>=200 and not exists(select 1 from hochu_workspace_private.blocks where owner_id=actor and other_id=other) then raise exception 'Не более 200 пользователей';end if;
   insert into hochu_workspace_private.blocks(owner_id,other_id) values(actor,other) on conflict do nothing;
  else delete from hochu_workspace_private.blocks where owner_id=actor and other_id=other;end if;return '{}'::jsonb;
 elsif p_action='block_list' then
  return coalesce((select jsonb_agg(jsonb_build_object('user_id',b.other_id,'name',coalesce(p.display_name,'Пользователь'),'created_at',b.created_at) order by b.created_at desc) from hochu_workspace_private.blocks b left join public.profiles p on p.id=b.other_id where b.owner_id=actor),'[]'::jsonb);
 elsif p_action in ('preferences_get','preferences_set') then
  if p_action='preferences_set' then
   foreach item in array array['categories','cities','brands'] loop
    if jsonb_typeof(p_data->item) is distinct from 'array' or jsonb_array_length(p_data->item)>30 then raise exception 'До 30 значений в каждом списке';end if;
    if exists(select 1 from jsonb_array_elements(p_data->item) x where jsonb_typeof(x)<>'string' or char_length(btrim(x#>>'{}')) not between 1 and 100) then raise exception 'Проверь значения подбора';end if;
   end loop;
   insert into hochu_workspace_private.preferences(user_id,categories,cities,brands) values(actor,array(select distinct btrim(x) from jsonb_array_elements_text(p_data->'categories') x),array(select distinct btrim(x) from jsonb_array_elements_text(p_data->'cities') x),array(select distinct btrim(x) from jsonb_array_elements_text(p_data->'brands') x)) on conflict(user_id) do update set categories=excluded.categories,cities=excluded.cities,brands=excluded.brands;
  end if;
  return coalesce((select to_jsonb(p)-'user_id' from hochu_workspace_private.preferences p where user_id=actor),'{"categories":[],"cities":[],"brands":[]}'::jsonb);
 elsif p_action='hide_set' then
  id:=(p_data->>'request_id')::uuid;
  if coalesce((p_data->>'hidden')::boolean,true) then
   if not exists(select 1 from public.requests where requests.id=id and buyer_id<>actor and not is_hidden and status='open' and (expires_at is null or expires_at>clock_timestamp())) then raise exception 'Желание недоступно';end if;
   perform pg_advisory_xact_lock(hashtextextended(actor::text||':hidden',0));
   if (select count(*) from hochu_workspace_private.hidden where user_id=actor)>=500 then raise exception 'До 500 скрытых желаний';end if;
   insert into hochu_workspace_private.hidden(user_id,request_id) values(actor,id) on conflict do nothing;
  else delete from hochu_workspace_private.hidden where user_id=actor and request_id=id;end if;return '{}'::jsonb;
 elsif p_action='hidden_list' then
  return coalesce((select jsonb_agg(jsonb_build_object('request_id',h.request_id,'title',case when r.is_hidden then 'Недоступное желание' else r.title end)) from hochu_workspace_private.hidden h join public.requests r on r.id=h.request_id where h.user_id=actor),'[]'::jsonb);
 elsif p_action='discover' then
  select * into pref from hochu_workspace_private.preferences where user_id=actor;
  id:=nullif(p_data->>'similar_to','')::uuid;
  if id is not null and not exists(select 1 from public.requests r where r.id=id and not r.is_hidden and r.status='open' and (r.expires_at is null or r.expires_at>clock_timestamp())) then raise exception 'Исходное желание недоступно';end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (select r.* from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category
   where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>clock_timestamp()) and r.buyer_id<>actor and not hochu_workspace_private.blocked(actor,r.buyer_id)
   and not exists(select 1 from public.deals where request_id=r.id) and not exists(select 1 from hochu_workspace_private.hidden where user_id=actor and request_id=r.id)
   and (id is null or (r.id<>id and coalesce(m.parent,r.category)=(select coalesce(mm.parent,rr.category) from public.requests rr left join hochu_workspace_private.category_map mm on mm.category=rr.category where rr.id=id)))
   and (id is not null or cardinality(pref.categories) is null or cardinality(pref.categories)=0 or r.category=any(pref.categories) or m.parent=any(pref.categories))
   and (id is not null or cardinality(pref.cities) is null or cardinality(pref.cities)=0 or lower(r.city)=any(array(select lower(c) from unnest(pref.cities)c)))
   and (id is not null or cardinality(pref.brands) is null or cardinality(pref.brands)=0 or exists(select 1 from unnest(pref.brands)b where lower(split_part(split_part(r.description,'Бренд / марка: ',2),E'\n',1))=lower(b)))
   order by case when id is not null and r.city=(select city from public.requests where requests.id=id) then 0 else 1 end,r.created_at desc,r.id limit 100)x),'[]'::jsonb);
 elsif p_action='templates_get' then
  return coalesce((select jsonb_agg(to_jsonb(t)-'user_id' order by t.created_at desc) from hochu_workspace_private.templates t where user_id=actor),'[]'::jsonb);
 elsif p_action='templates_save' then
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':templates',0));
  if (select count(*) from hochu_workspace_private.templates where user_id=actor)>=20 then raise exception 'До 20 шаблонов';end if;
  insert into hochu_workspace_private.templates(user_id,title,body) values(actor,btrim(p_data->>'title'),btrim(p_data->>'body')) returning templates.id into id;return to_jsonb(id);
 elsif p_action='templates_delete' then
  delete from hochu_workspace_private.templates where templates.id=(p_data->>'id')::uuid and user_id=actor;return '{}'::jsonb;
 elsif p_action in ('floor_get','floor_set') then
  id:=(p_data->>'offer_id')::uuid;select * into o from public.offers where offers.id=id for update;
  if not found or o.seller_id<>actor then raise exception 'Предложение недоступно' using errcode='42501';end if;
  if p_action='floor_set' then
   amount:=nullif(p_data->>'amount','')::numeric;
   if amount is null then delete from hochu_workspace_private.floors where offer_id=id;
   else if amount<1 or amount>o.price or amount<>round(amount,2) then raise exception 'Предел — от 1 ₽ до текущей цены, не больше двух знаков после запятой';end if;
    insert into hochu_workspace_private.floors(offer_id,amount) values(id,amount) on conflict(offer_id) do update set amount=excluded.amount;
   end if;
  end if;
  return jsonb_build_object('offer_id',id,'amount',(select ff.amount from hochu_workspace_private.floors ff where offer_id=id));
 elsif p_action='stats' then
  return jsonb_build_object('offers',(select count(*) from public.offers where seller_id=actor),'selected',(select count(*) from public.deals where seller_id=actor),'completed',(select count(*) from public.deals where seller_id=actor and status='completed'),'cancelled',(select count(*) from public.deals where seller_id=actor and status='cancelled'),'active',(select count(*) from public.deals where seller_id=actor and status='selected'),'average_rating',(select round(avg(sr.rating),2) from public.seller_reviews sr join public.deals dr on dr.id=sr.deal_id and dr.status='completed' where sr.seller_id=actor),'reviews',(select count(*) from public.seller_reviews sr join public.deals dr on dr.id=sr.deal_id and dr.status='completed' where sr.seller_id=actor));
 end if;
 raise exception 'Неизвестное действие';
end$function$;
CREATE OR REPLACE FUNCTION public.gimmi_account_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  c_limit constant integer := 1000;
  v_uid uuid := (select auth.uid());
  v_offers jsonb; v_images jsonb; v_deals jsonb; v_matching jsonb; v_linked jsonb; v_states jsonb; v_own jsonb;
begin
  if v_uid is null then return null; end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]'::jsonb) into v_offers
  from (select o.id, o.request_id, o.seller_id, o.price, o.description, o.created_at, o.valid_until
        from public.offers o order by o.created_at desc, o.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at, x.id), '[]'::jsonb) into v_images
  from (select i.id, i.offer_id, i.path, i.created_at
        from public.offer_images i order by i.created_at, i.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.selected_at desc, x.id), '[]'::jsonb) into v_deals
  from (select d.id, d.request_id, d.offer_id, d.buyer_id, d.seller_id, d.status, d.selected_at, d.completed_at, d.quantity, d.offer_price, d.offer_description
        from public.deals d order by d.selected_at desc, d.id limit c_limit) x;
  if greatest(jsonb_array_length(v_offers), jsonb_array_length(v_images), jsonb_array_length(v_deals)) >= c_limit then
    return jsonb_build_object('v', 1, 'uid', v_uid, 'big', true);
  end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]'::jsonb) into v_matching
  from public.hochu_matching_requests_v9() m;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) into v_own
  from (select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
               r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
        from public.requests r where r.buyer_id = v_uid
        order by r.created_at desc, r.id desc limit 40) x;

  -- Желания, на которые ссылаются предложения, сделки и подборка: своих нет в первой странице ленты. Не больше 400 строк —
  -- недостающие сайт дочитает прежним запросом.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_linked
  from (
    select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
           r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
    from public.requests r
    where r.id in (
      select (e.value ->> 'request_id')::uuid from jsonb_array_elements(v_offers) e
      union select (e.value ->> 'request_id')::uuid from jsonb_array_elements(v_deals) e
      union select (e.value ->> 'id')::uuid from jsonb_array_elements(v_matching) e
      except select (e.value ->> 'id')::uuid from jsonb_array_elements(v_own) e)
    order by r.created_at desc, r.id desc limit 400
  ) x;

  -- Статусы сделок — отдельная часть экрана: их сбой не должен мешать остальному (клиент запросит их прежним вызовом).
  begin
    v_states := public.gimi_states_v121();
  exception when others then v_states := null;
  end;

  return jsonb_build_object(
    'v', 1,
    'uid', v_uid,
    'now', clock_timestamp(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'admin', public.hochu_is_admin(),
    'owner', public.hochu_is_owner_v11(),
    'offers', v_offers,
    'images', v_images,
    'deals', v_deals,
    'reviews', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
                from (select s.id, s.deal_id, s.buyer_id, s.seller_id, s.rating, s.comment, s.created_at
                      from public.seller_reviews s order by s.created_at desc limit 500) x),
    'notices', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb)
                from (select n.id, n.title, n.body, n.offer_id, n.request_id, n.read_at, n.created_at, n.auction_event, n.request_event, n.question_id, n.qa_event
                      from public.notifications n where n.recipient_id = v_uid
                      order by n.created_at desc, n.id desc limit 51) x),
    'unread', (select count(*) from public.notifications n where n.recipient_id = v_uid and n.read_at is null),
    'own', v_own,
    'ownTotal', (select count(*) from public.requests r where r.buyer_id = v_uid),
    'subs', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
             from (select s.id, s.seller_id, s.category, s.city, s.min_budget, s.max_budget, s.enabled, s.created_at
                   from public.seller_subscriptions s) x),
    'matching', v_matching,
    'linked', v_linked,
    'states', v_states);
end
$function$;
CREATE OR REPLACE FUNCTION public.gimmi_review_extras(p_seller uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when auth.uid() is null then null else jsonb_build_object(
    'replies', coalesce((select jsonb_agg(jsonb_build_object('review_id', a.review_id, 'body', a.body, 'created_at', a.created_at) order by a.created_at desc)
                           from gimmi_reviews.replies a where a.seller_id = p_seller), '[]'::jsonb),
    'completed', (select count(*) from public.deals d where d.seller_id = p_seller and d.status = 'completed'),
    'cancelled', (select count(*) from public.deals d where d.seller_id = p_seller and d.status = 'cancelled'),
    'broken', (select count(*) from public.deals d where d.seller_id = p_seller and gimmi_reviews.broken_by_seller(d.id))) end
$function$;
CREATE OR REPLACE FUNCTION public.gimmi_moderation_inbox_v158()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Доступ запрещён' using errcode = '42501';
  end if;
  return (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('queue', q.queue, 'open', q.n, 'oldest', q.oldest) order by q.ord)
    from (
      select 1 ord, 'reports' queue, count(*) n, min(created_at) oldest from public.hochu_reports where status = 'new'
      union all select 2, 'safety', count(*), min(created_at) from gimmi_v151_safety.queue where status in ('pending', 'appealed')
      union all select 3, 'chat_safety', count(*), min(created_at) from gimmi_v151_safety.chat_events where status in ('new', 'review')
      union all select 4, 'support', count(*), min(created_at) from hochu_service_private.tickets where status in ('new', 'in_progress')
      union all select 5, 'cases', count(*), min(created_at) from hochu_growth_private.cases where status = 'open'
      union all select 6, 'social', count(*), min(created_at) from hochu_social_private.reports where status = 'new'
      union all select 7, 'questions', count(*), min(created_at) from hochu_questions_private.reports where status = 'new'
      union all select 8, 'ads', count(*), min(created_at) from hochu_social_private.campaigns where status = 'pending'
    ) q);
end $function$;
drop function public.gimmi_moderate(text, uuid, boolean, text, text, text, uuid);
drop function public.gimmi_moderation_card(text, uuid);
drop function public.gimmi_suspensions();
drop function public.gimmi_moderation_photo(text, text);
drop function public.gimmi_photo_hidden(text, text);
alter table public.seller_reviews drop column hidden_at;
alter table public.hochu_suspensions drop column rule, drop column reviewed_at;
drop schema gimmi_moderation cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_moderation';
delete from gimmi_v156_private.flag_log where key = 'moderate_items';
delete from gimmi_v156_private.flags where key = 'moderate_items';
