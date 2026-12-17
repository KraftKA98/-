-- Откат ГИММИ 157.2.0 (пакет 3, безопасность). Выполнять одной транзакцией: psql -1 -f.
-- 1) Ключи push возвращаются из Vault в gimi_private.push_config_v67 (прежние функции читают их оттуда).
-- 2) Прежние определения функций — сняты с рабочей базы перед применением (pg_get_functiondef).
-- 3) Убираются новые триггеры, политика аватаров и флаг; колонка opened_by и таблица guest_view_rate остаются (данные не удаляются).
do $$
declare k text; v text;
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'supabase_vault') then
    foreach k in array array['hook_secret', 'vapid_private', 'vapid_public'] loop
      execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using 'gimmi_push_' || k;
      if v is not null and not exists (select 1 from gimi_private.push_config_v67 where key = k) then
        insert into gimi_private.push_config_v67 (key, value) values (k, v);
      end if;
    end loop;
  end if;
end $$;

drop trigger if exists aa_request_created_at_v157 on public.requests;
drop trigger if exists gimmi_storage_quota_v157 on storage.objects;
drop policy if exists hochu_avatars_read_own_v157 on storage.objects;
drop policy if exists hochu_avatars_read on storage.objects;
create policy hochu_avatars_read on storage.objects as permissive for select to public using (bucket_id = 'hochu-avatars');
update gimmi_v156_private.flags set enabled = false where key = 'admin_mfa_required';
do $$ begin if exists (select 1 from pg_catalog.pg_namespace where nspname = 'net') then
  execute 'grant usage on schema net to anon, authenticated';
end if; end $$;

CREATE OR REPLACE FUNCTION gimi_private.push_dispatch_v67(p_user uuid, p_title text, p_body text, p_tag text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_subs jsonb; v_secret text; v_priv text; v_pub text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
  from (select endpoint, p256dh, auth from gimi_private.push_subscriptions_v67 where user_id = p_user order by created_at desc limit 10) s;
  if v_subs is null then return; end if;
  select value into v_secret from gimi_private.push_config_v67 where key = 'hook_secret';
  select value into v_priv from gimi_private.push_config_v67 where key = 'vapid_private';
  select value into v_pub from gimi_private.push_config_v67 where key = 'vapid_public';
  if v_secret is null or v_priv is null or v_pub is null then return; end if;
  perform net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', left(coalesce(p_title, 'ГИММИ'), 120), 'body', left(coalesce(p_body, ''), 300), 'tag', p_tag),
    timeout_milliseconds := 8000);
end $function$
;

CREATE OR REPLACE FUNCTION gimmi_v156_private.admin_level()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  if public.hochu_is_owner_v11() then return 'owner'; end if;
  if public.hochu_is_admin() then return 'admin'; end if;
  raise exception 'Раздел доступен только администраторам' using errcode = '42501';
end $function$
;

CREATE OR REPLACE FUNCTION public.gimi_push_hook_v67(p_secret text, p_gone text[] DEFAULT '{}'::text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  select value into v from gimi_private.push_config_v67 where key = 'hook_secret';
  if v is null or p_secret is null or length(p_secret) > 512
     or pg_catalog.sha256(convert_to(p_secret, 'UTF8')) <> pg_catalog.sha256(convert_to(v, 'UTF8')) then
    return false;
  end if;
  if coalesce(array_length(p_gone, 1), 0) > 0 then
    delete from gimi_private.push_subscriptions_v67 where endpoint = any(p_gone[1:50]);
  end if;
  return true;
end $function$
;

CREATE OR REPLACE FUNCTION public.gimi_wish_view_v143(p_request_id uuid, p_device text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_key text;
begin
  v_key := case
    when v_uid is not null then 'u:' || v_uid::text
    when p_device ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then 'd:' || p_device
    else null end;
  if p_request_id is null or v_key is null then return; end if;
  if not exists (
    select 1 from public.requests q
    where q.id = p_request_id and q.status = 'open' and not q.is_hidden and q.buyer_id is distinct from v_uid
  ) then return; end if;
  /* Гостевые отметки нельзя проверить, поэтому у одного желания их число ограничено. */
  if v_uid is null and (select count(*) from gimi_v143_private.wish_views w where w.request_id = p_request_id) >= 20000 then return; end if;
  insert into gimi_v143_private.wish_views (request_id, viewer)
  values (p_request_id, pg_catalog.md5(p_request_id::text || ':' || v_key))
  on conflict do nothing;
end
$function$
;

CREATE OR REPLACE FUNCTION public.gimmi_flags_admin_v156(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level(); v_uid uuid := auth.uid();
  v_key text := p_data ->> 'key'; v_on boolean; v_note text; f gimmi_v156_private.flags;
begin
  if p_action = 'list' then
    return jsonb_build_object(
      'can_manage', v_level = 'owner',
      'flags', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'enabled', x.enabled, 'description', x.description,
          'updated_at', x.updated_at, 'updated_by', x.updated_by, 'updated_by_name', p.display_name,
          -- CL2-FIX-13: связанные фоновые задачи (имя задачи содержит ключ флага через дефисы).
          'tasks', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'enabled', t.enabled, 'runs', t.runs,
              'last_status', t.last_status, 'last_finished_at', t.last_finished_at) order by t.name)
            from gimmi_ops_v151.tasks t where t.name like '%' || replace(x.key, '_', '-') || '%'), '[]'::jsonb)) order by x.key)
        from gimmi_v156_private.flags x left join public.profiles p on p.id = x.updated_by), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object('key', l.key, 'enabled', l.enabled, 'at', l.at, 'note', l.note,
          'actor', l.actor, 'actor_name', p.display_name) order by l.at desc)
        from (select * from gimmi_v156_private.flag_log order by at desc limit 50) l left join public.profiles p on p.id = l.actor), '[]'::jsonb),
      'legacy', gimmi_v156_private.legacy_switches());
  end if;
  if p_action <> 'set' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if v_level <> 'owner' then raise exception 'Менять переключатели может только владелец площадки' using errcode = '42501'; end if;
  v_on := (p_data ->> 'enabled')::boolean;
  if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
  v_note := nullif(left(btrim(coalesce(p_data ->> 'note', '')), 200), '');
  select * into f from gimmi_v156_private.flags where key = v_key for update;
  if not found then raise exception 'Переключатель не найден' using errcode = 'P0002'; end if;
  if f.enabled = v_on then return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', false); end if;
  update gimmi_v156_private.flags set enabled = v_on, updated_by = v_uid, updated_at = now() where key = v_key;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values (v_key, v_on, v_uid, v_note);
  return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', true);
end $function$
;

CREATE OR REPLACE FUNCTION public.hochu_direct_chat_open_v237(p_other uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_me uuid := auth.uid();
 v_chat uuid;
 v_low uuid;
 v_high uuid;
BEGIN
 IF v_me IS NULL OR NOT public.hochu_account_active_v10() THEN
  RAISE EXCEPTION 'Требуется активный аккаунт';
 END IF;

 IF p_other IS NULL OR p_other = v_me THEN
  RAISE EXCEPTION 'Неверный собеседник';
 END IF;

 IF NOT EXISTS (
  SELECT 1 FROM public.profiles WHERE id = p_other
 ) THEN
  RAISE EXCEPTION 'Профиль не найден';
 END IF;

 IF EXISTS (
  SELECT 1 FROM public.hochu_suspensions WHERE user_id = p_other
 ) THEN
  RAISE EXCEPTION 'Собеседник заблокирован';
 END IF;

 v_low := least(v_me,p_other);
 v_high := greatest(v_me,p_other);

 PERFORM pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended(v_me::text,237)
 );

 SELECT id INTO v_chat
 FROM public.hochu_direct_chats_v237
 WHERE user_low = v_low AND user_high = v_high;

 IF v_chat IS NOT NULL THEN
  RETURN v_chat;
 END IF;

 IF (
  SELECT count(*)
  FROM public.hochu_direct_chats_v237
  WHERE created_at > now() - interval '24 hours'
   AND (user_low = v_me OR user_high = v_me)
 ) >= 10 THEN
  RAISE EXCEPTION 'Лимит новых диалогов: 10 за 24 часа';
 END IF;

 INSERT INTO public.hochu_direct_chats_v237(user_low,user_high)
 VALUES(v_low,v_high)
 ON CONFLICT (user_low,user_high)
 DO UPDATE SET user_low = excluded.user_low
 RETURNING id INTO v_chat;

 RETURN v_chat;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.hochu_seller_reputation_v18(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_profile record;
  v_completed bigint := 0;
  v_review_count bigint := 0;
  v_average numeric;
  v_reviews jsonb := '[]'::jsonb;
  v_distribution jsonb;
BEGIN
  IF p_seller_id IS NULL THEN
    RAISE EXCEPTION 'Seller id is required' USING ERRCODE = '22023';
  END IF;

  -- Не даём использовать RPC как каталог всех учётных записей.
  IF NOT EXISTS (SELECT 1 FROM public.offers o WHERE o.seller_id = p_seller_id) THEN
    RAISE EXCEPTION 'Public seller profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.display_name, p.city, p.about, p.seller_type, p.avatar_path
    INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_seller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Public seller profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*) INTO v_completed
  FROM public.deals d
  WHERE d.seller_id = p_seller_id AND d.status = 'completed';

  SELECT count(*), round(avg(sr.rating)::numeric, 1)
    INTO v_review_count, v_average
  FROM public.seller_reviews sr
  INNER JOIN public.deals d ON d.id = sr.deal_id
  WHERE sr.seller_id = p_seller_id
    AND d.seller_id = p_seller_id
    AND d.status = 'completed'
    AND sr.rating BETWEEN 1 AND 5;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
       'rating', q.rating,
       'comment', q.comment,
       'created_at', q.created_at
     ) ORDER BY q.created_at DESC), '[]'::jsonb)
    INTO v_reviews
  FROM (
    SELECT sr.rating, left(COALESCE(sr.comment, ''), 1000) AS comment, sr.created_at
    FROM public.seller_reviews sr
    JOIN public.deals d ON d.id = sr.deal_id
    WHERE sr.seller_id = p_seller_id
      AND d.seller_id = p_seller_id
      AND d.status = 'completed'
      AND sr.rating BETWEEN 1 AND 5
    ORDER BY sr.created_at DESC
    LIMIT 10
  ) q;

  SELECT jsonb_build_object(
    '5', count(*) FILTER (WHERE sr.rating = 5),
    '4', count(*) FILTER (WHERE sr.rating = 4),
    '3', count(*) FILTER (WHERE sr.rating = 3),
    '2', count(*) FILTER (WHERE sr.rating = 2),
    '1', count(*) FILTER (WHERE sr.rating = 1)
  ) INTO v_distribution
  FROM public.seller_reviews sr
  JOIN public.deals d ON d.id = sr.deal_id
  WHERE sr.seller_id = p_seller_id
    AND d.seller_id = p_seller_id
    AND d.status = 'completed';

  RETURN pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    'avatar_path', v_profile.avatar_path,
    'business_verified', EXISTS (SELECT 1 FROM public.hochu_business_verifications_v181 bv WHERE bv.seller_id = p_seller_id AND bv.status = 'verified' AND v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'average_rating', v_average,
    'rating_distribution', COALESCE(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
END;
$function$
;
