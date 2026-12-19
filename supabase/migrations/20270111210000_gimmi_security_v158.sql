-- ГИММИ 158 (AUDIT-3, партия 2): безопасность и модерация.
--   AUDIT-010  фильтр запрещённого — на всех публичных текстах: город желания, профиль, «Сдам старый в зачёт»,
--              совместные покупки, «Идём вместе», «Вместе дешевле», корпоративные заявки.
--   AUDIT-059  правило listing_contact: телефон или ник мессенджера в тексте желания отправляет его на проверку модератору.
--   AUDIT-011  при включённом флаге admin_mfa_required все проверки администратора и владельца требуют вход с кодом (aal2).
--   AUDIT-057  номер в личном чате — только если собеседник сам уже написал в этом диалоге.
--   AUDIT-058  дату регистрации профиля нельзя изменить; «на ГИММИ с …» — из auth.users.
--   AUDIT-063  вошедший видит открытые желания, свои и те, где он предложил; профили — только свой (остальное — через функции).
--   AUDIT-075  политики фото предложений сравнивают uuid, а не текст (работает индекс).
--   AUDIT-116  web-push: только адреса push-сервисов, чужую подписку перехватить нельзя.
--   AUDIT-117  у клиентских ролей нет TRUNCATE/TRIGGER/REFERENCES и UPDATE/DELETE без политик.
--   AUDIT-118  в корпоративные файлы нельзя загрузить SVG напрямую (сайт сам переводит логотип в PNG);
--              архивы в чате остаются, но с предупреждением о вирусах и макросах.
--   AUDIT-119  адреса входа через VK (…@login.гими.рф) не регистрируются обычной формой.
-- Откат: supabase/rollback/20270111210000_gimmi_security_v158_rollback.sql.

-- ── AUDIT-010: общий фильтр текста ──
CREATE OR REPLACE FUNCTION gimmi_v151_safety.listing_text(p_table text, p_row jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  -- ГИММИ 158 (AUDIT-010): город желания тоже проверяется фильтром запрещённого.
  select case when p_table = 'requests'
    then pg_catalog.concat_ws(' | ', p_row->>'title', p_row->>'description', p_row->>'category', p_row->>'alt_note', p_row->>'city')
    else pg_catalog.concat_ws(' | ', p_row->>'description', p_row->>'alternative_diff') end
$function$;

drop trigger if exists a0_gimmi_safety_v151 on public.requests;
create trigger a0_gimmi_safety_v151 before insert or update of title, description, category, alt_note, city on public.requests
  for each row execute function gimmi_v151_safety.listing_before();
drop trigger if exists aa_gimmi_safety_after_v151 on public.requests;
create trigger aa_gimmi_safety_after_v151 after insert or update of title, description, category, alt_note, city on public.requests
  for each row execute function gimmi_v151_safety.listing_after();

-- Проверка любых публичных текстовых полей: имена колонок — аргументы триггера. Блокирующее правило — отказ с понятным текстом.
create or replace function gimmi_v151_safety.text_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_new text := ''; v_old text := ''; v_block jsonb; c text; j jsonb := to_jsonb(new);
begin
  foreach c in array tg_argv loop v_new := v_new || ' | ' || coalesce(j->>c, ''); end loop;
  if tg_op = 'UPDATE' then
    foreach c in array tg_argv loop v_old := v_old || ' | ' || coalesce(to_jsonb(old)->>c, ''); end loop;
    if v_new = v_old then return new; end if;
  end if;
  select to_jsonb(h) into v_block from gimmi_v151_safety.scan(v_new, 'listing') h where h.severity = 'block' limit 1;
  if v_block is not null then
    raise exception using errcode = '23514', message = gimmi_v151_safety.reject_text(v_block->>'message', v_block->>'section'),
      hint = 'safety_v151:' || (v_block->>'code');
  end if;
  return new;
end $$;
revoke all on function gimmi_v151_safety.text_guard() from public, anon, authenticated;

drop trigger if exists a0_gimmi_text_v158 on public.profiles;
create trigger a0_gimmi_text_v158 before insert or update of display_name, about, city on public.profiles
  for each row execute function gimmi_v151_safety.text_guard('display_name', 'about', 'city');
drop trigger if exists a0_gimmi_text_v158 on gimmi_trade157_private.wishes;
create trigger a0_gimmi_text_v158 before insert or update of model, memory, note on gimmi_trade157_private.wishes
  for each row execute function gimmi_v151_safety.text_guard('model', 'memory', 'note');
drop trigger if exists a0_gimmi_text_v158 on public.hochu_crowd_campaigns_v200;
create trigger a0_gimmi_text_v158 before insert or update of title, city, description on public.hochu_crowd_campaigns_v200
  for each row execute function gimmi_v151_safety.text_guard('title', 'city', 'description');
drop trigger if exists a0_gimmi_text_v158 on public.hochu_crowd_bids_v200;
create trigger a0_gimmi_text_v158 before insert or update of details on public.hochu_crowd_bids_v200
  for each row execute function gimmi_v151_safety.text_guard('details');
drop trigger if exists a0_gimmi_text_v158 on gimi_meet_private.meets;
create trigger a0_gimmi_text_v158 before insert or update of title, city, time_hint, description on gimi_meet_private.meets
  for each row execute function gimmi_v151_safety.text_guard('title', 'city', 'time_hint', 'description');
drop trigger if exists a0_gimmi_text_v158 on gimi_meet_private.proposals;
create trigger a0_gimmi_text_v158 before insert or update of address, note on gimi_meet_private.proposals
  for each row execute function gimmi_v151_safety.text_guard('address', 'note');
drop trigger if exists a0_gimmi_text_v158 on gimmi_v151_stars.stars;
create trigger a0_gimmi_text_v158 before insert or update of title, city, condition on gimmi_v151_stars.stars
  for each row execute function gimmi_v151_safety.text_guard('title', 'city', 'condition');
drop trigger if exists a0_gimmi_text_v158 on gimmi_v151_stars.offers;
create trigger a0_gimmi_text_v158 before insert or update of details, rules on gimmi_v151_stars.offers
  for each row execute function gimmi_v151_safety.text_guard('details', 'rules');
drop trigger if exists a0_gimmi_text_v158 on gimi_v145_private.companies;
create trigger a0_gimmi_text_v158 before insert or update of name, contact_name, contact_role on gimi_v145_private.companies
  for each row execute function gimmi_v151_safety.text_guard('name', 'contact_name', 'contact_role');
drop trigger if exists a0_gimmi_text_v158 on gimi_v145_private.corp_requests;
create trigger a0_gimmi_text_v158 before insert or update of company_name, contact_name, contact_role on gimi_v145_private.corp_requests
  for each row execute function gimmi_v151_safety.text_guard('company_name', 'contact_name', 'contact_role');
drop trigger if exists a0_gimmi_text_v158 on gimi_v145_private.corp_offers;
create trigger a0_gimmi_text_v158 before insert or update of comment on gimi_v145_private.corp_offers
  for each row execute function gimmi_v151_safety.text_guard('comment');

-- ── AUDIT-059: контакты в тексте желания — на проверку модератору ──
insert into gimmi_v151_safety.rules (code, scope, kind, severity, section, title, message, advice, pattern, builtin)
values ('listing_contact', 'listing', 'contact', 'review', 'deception', 'Контакты в тексте',
  'в тексте есть телефон или ник в мессенджере. Модератор проверит желание: контакты в описании видят все, включая ботов.',
  'Убери номер и ник из текста — продавцы напишут тебе в переписке на ГИММИ, а номер ты откроешь сам, когда захочешь.',
  '(?:^|[^0-9])(?:\+ ?7|8)[ ()-]{0,3}9[0-9]{2}[ ()-]{0,3}[0-9]{3}[ -]{0,2}[0-9]{2}[ -]{0,2}[0-9]{2}(?:[^0-9]|$)|(?:^|[^a-z0-9_.])@[a-z][a-z0-9_]{3,31}(?:[^a-z0-9_.@]|$)|(?:t\.me|wa\.me|vk\.me)/[a-z0-9_]',
  true)
on conflict (code) do nothing;

-- ── AUDIT-011: двухфакторная защита для всех проверок администратора и владельца ──
create or replace function public.hochu_is_admin()
 returns boolean language sql stable security definer set search_path = '' as $function$
  select exists(select 1 from public.hochu_admins a where a.user_id = (select auth.uid()))
     and (not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'admin_mfa_required'), false)
          or coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2');
$function$;
create or replace function public.hochu_is_owner_v11()
 returns boolean language sql stable security definer set search_path = '' as $function$
  select exists(select 1 from public.hochu_owners o where o.user_id = (select auth.uid()))
     and (not coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'admin_mfa_required'), false)
          or coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2');
$function$;
CREATE OR REPLACE FUNCTION gimmi_v156_private.admin_level()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_level text; v_sid text; v_started timestamptz;
begin
  if auth.uid() is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  -- ГИММИ 158 (AUDIT-011): членство проверяется по таблицам — hochu_is_admin/owner теперь сами требуют код (aal2) при включённом флаге,
  -- а здесь нужен точный ответ «нужна двухфакторная защита», а не «раздел только для администраторов».
  if exists (select 1 from public.hochu_owners o where o.user_id = auth.uid()) then v_level := 'owner';
  elsif exists (select 1 from public.hochu_admins a where a.user_id = auth.uid()) then v_level := 'admin';
  else raise exception 'Раздел доступен только администраторам' using errcode = '42501';
  end if;
  if coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = 'admin_mfa_required'), false) then
    if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
      raise exception 'Включите двухфакторную защиту и войдите с кодом из приложения' using errcode = '42501', hint = 'mfa_required';
    end if;
    v_sid := auth.jwt() ->> 'session_id';
    if v_sid is not null then
      begin
        execute 'select created_at from auth.sessions where id = $1::uuid' into v_started using v_sid;
      exception when others then v_started := null;
      end;
      if v_started is not null and v_started < now() - interval '12 hours' then
        raise exception 'Сессия администратора старше 12 часов — войдите заново' using errcode = '42501', hint = 'session_expired';
      end if;
    end if;
  end if;
  return v_level;
end $function$;

-- ── AUDIT-057: номер в личном чате — после ответа собеседника ──
CREATE OR REPLACE FUNCTION hochu_calls_private.phone_api_v39(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();n text;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;lo uuid;hi uuid;peer uuid;h boolean;own hochu_calls_private.phone_contacts;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войдите в доступный аккаунт' using errcode='42501';end if;
 if p_action='save' then
  n:=regexp_replace(btrim(coalesce(p_data->>'phone','')),'[[:space:]()-]','','g');
  if n~'^[78][0-9]{10}$' then n:='+7'||substr(n,2);end if;
  if n<>'' and n!~'^\+[1-9][0-9]{7,14}$' then raise exception 'Введите телефон в международном формате, например +79991234567';end if;
  h:=coalesce((p_data->>'hidden')::boolean,true);
  insert into hochu_calls_private.phone_contacts(user_id,phone,hidden) values(a,n,h) on conflict(user_id) do update set phone=excluded.phone,hidden=excluded.hidden,updated_at=clock_timestamp() returning * into own;
  return jsonb_build_object('phone',own.phone,'hidden',own.hidden);
 elsif p_action='settings' then
  select * into own from hochu_calls_private.phone_contacts where user_id=a;
  return jsonb_build_object('phone',coalesce(own.phone,''),'hidden',coalesce(own.hidden,true));
 elsif p_action='contact' then
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Контакт недоступен' using errcode='42501';end if;
  peer:=case when a=lo then hi else lo end;
  -- ГИММИ 158 (AUDIT-057): в личном чате номер открывается только после того, как собеседник сам написал в этом диалоге.
  if k='direct' and not exists(select 1 from public.hochu_direct_messages_v237 m where m.chat_id=ctx and m.sender_id=peer) then
   return jsonb_build_object('status','need_reply');
  end if;
  select * into own from hochu_calls_private.phone_contacts where user_id=peer;
  if own.user_id is null or own.phone='' then return jsonb_build_object('status','missing');end if;
  if own.hidden then return jsonb_build_object('status','hidden');end if;
  return jsonb_build_object('status','available','phone',own.phone);
 end if;
 raise exception 'Неизвестное действие';
end$function$;

-- ── AUDIT-058: дата регистрации ──
revoke insert, update on public.profiles from authenticated;
grant insert (id, display_name, city, about, seller_type, avatar_path) on public.profiles to authenticated;
grant update (display_name, city, about, seller_type, avatar_path) on public.profiles to authenticated;
CREATE OR REPLACE FUNCTION public.gimmi_person_v157(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_since timestamptz;
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  -- ГИММИ 158 (AUDIT-058): «на ГИММИ с …» — дата регистрации из auth.users, её нельзя изменить из клиента.
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then return null; end if;
  select date_trunc('month', u.created_at) into v_since from auth.users u where u.id = p_user_id;
  return jsonb_build_object(
    'since', v_since,
    'response_min', (select case when count(*) >= 3 then round(percentile_cont(0.5) within group (order by extract(epoch from (o.created_at - r.created_at)) / 60)) end
                     from public.offers o join public.requests r on r.id = o.request_id
                     where o.seller_id = p_user_id and o.created_at > now() - interval '180 days' and o.created_at >= r.created_at),
    'categories', coalesce((select jsonb_agg(c.category order by c.n desc, c.category) from (
                     select r.category, count(*) n from public.offers o join public.requests r on r.id = o.request_id
                     where o.seller_id = p_user_id and coalesce(r.category, '') <> '' group by r.category order by count(*) desc, r.category limit 5) c), '[]'::jsonb),
    'active_offers', (select count(*) from public.offers o join public.requests r on r.id = o.request_id
                      where o.seller_id = p_user_id and r.status = 'open' and not r.is_hidden),
    'open_wishes', (select count(*) from public.requests r where r.buyer_id = p_user_id and r.status = 'open' and not r.is_hidden));
end $function$;

-- ── AUDIT-063: чтение желаний и профилей ──
-- Проверка «я предложил в этом желании» — отдельной функцией: прямой подзапрос к offers зацикливает политики offers ↔ requests.
create or replace function public.gimmi_offered_v158(p_request uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = (select auth.uid()));
$$;
revoke all on function public.gimmi_offered_v158(uuid) from public, anon;
grant execute on function public.gimmi_offered_v158(uuid) to authenticated;
drop policy if exists requests_read on public.requests;
create policy requests_read on public.requests for select to authenticated using (
  status = 'open'
  or buyer_id = (select auth.uid())
  or (select public.hochu_is_admin())
  or public.gimmi_offered_v158(id));
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or (select public.hochu_is_admin()));

-- ── AUDIT-075: фото предложений — сравнение uuid (индекс offers_pkey) ──
drop policy if exists hochu_offer_files_read on storage.objects;
create policy hochu_offer_files_read on storage.objects for select to authenticated using (
  bucket_id = 'hochu-offer-images' and exists (
    select 1 from public.offers o join public.requests r on r.id = o.request_id
     where o.id = case when split_part(objects.name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(objects.name, '/', 2)::uuid end
       and o.seller_id = case when split_part(objects.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(objects.name, '/', 1)::uuid end
       and (o.seller_id = (select auth.uid()) or r.buyer_id = (select auth.uid()))));
drop policy if exists hochu_offer_files_insert on storage.objects;
create policy hochu_offer_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'hochu-offer-images' and split_part(name, '/', 1) = ((select auth.uid()))::text and exists (
    select 1 from public.offers o
     where o.id = case when split_part(objects.name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(objects.name, '/', 2)::uuid end
       and o.seller_id = (select auth.uid())));

-- ── AUDIT-116: web-push ──
CREATE OR REPLACE FUNCTION public.gimi_push_v67(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_data->>'endpoint';
  v_last timestamptz;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if p_action = 'subscribe' then
    if v_endpoint is null or char_length(v_endpoint) not between 20 and 2000 or v_endpoint !~ '^https://\S+$'
       or coalesce(p_data->>'p256dh', '') = '' or coalesce(p_data->>'auth', '') = '' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    -- ГИММИ 158 (AUDIT-116): только адреса push-сервисов браузеров; чужую подписку перехватить нельзя.
    if substring(v_endpoint from '^https://([^/:?#]+)') !~ '^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|android\.googleapis\.com)$' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    if exists (select 1 from gimi_private.push_subscriptions_v67 s where s.endpoint = v_endpoint and s.user_id <> v_uid) then
      raise exception 'Подписка этого устройства принадлежит другому аккаунту. Выйди из него на этом устройстве и включи уведомления снова' using errcode = '42501';
    end if;
    delete from gimi_private.push_subscriptions_v67 where id in (
      select id from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint <> v_endpoint
      order by created_at desc offset 9);
    insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth, user_agent)
    values (v_uid, v_endpoint, p_data->>'p256dh', p_data->>'auth', left(coalesce(p_data->>'user_agent', ''), 300))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
    return jsonb_build_object('subscribed', true);
  elsif p_action = 'unsubscribe' then
    delete from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint;
    return jsonb_build_object('subscribed', false);
  elsif p_action = 'status' then
    return jsonb_build_object(
      'devices', (select count(*) from gimi_private.push_subscriptions_v67 where user_id = v_uid),
      'this_device', exists(select 1 from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint));
  elsif p_action = 'test' then
    select max(last_test_at) into v_last from gimi_private.push_subscriptions_v67 where user_id = v_uid;
    if v_last is not null and v_last > now() - interval '20 seconds' then
      raise exception 'Too many test notifications' using errcode = '54000';
    end if;
    update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = v_uid;
    if not found then raise exception 'No devices' using errcode = 'P0002'; end if;
    perform gimi_private.push_dispatch_v67(v_uid, 'ГИММИ', 'Уведомления работают. Так придёт новое предложение продавца.', 'test');
    return jsonb_build_object('sent', true);
  end if;
  raise exception 'Unknown action' using errcode = '22023';
end $function$;

-- ── AUDIT-117: лишние права клиентских ролей ──
revoke truncate, trigger, references on public.requests, public.hochu_reports, public.offer_images, public.seller_subscriptions,
  public.messages, public.offers, public.profiles from anon, authenticated;
revoke update, delete on public.hochu_reports, public.offer_images from anon, authenticated;

-- ── AUDIT-118: SVG в корпоративных файлах — только через сайт, в виде PNG ──
update storage.buckets set allowed_mime_types = array_remove(allowed_mime_types, 'image/svg+xml') where id = 'gimi-corp-files-v145';

-- ── AUDIT-119: служебные адреса входа через VK ──
create or replace function gimmi_v151_safety.social_email_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(coalesce(new.email, '')) like '%@login.xn--c1akap.xn--p1ai' and coalesce(new.raw_app_meta_data ->> 'social_key', '') = '' then
    raise exception 'Этот адрес нельзя использовать для регистрации' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function gimmi_v151_safety.social_email_guard() from public, anon, authenticated;
drop trigger if exists a0_gimmi_social_email_v158 on auth.users;
create trigger a0_gimmi_social_email_v158 before insert or update of email on auth.users
  for each row execute function gimmi_v151_safety.social_email_guard();

-- ── AUDIT-063: в «Доверии» дата регистрации — до месяца, подтверждённый телефон — только вошедшим ──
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
 if actor is null then raise exception 'Войдите в аккаунт' using errcode='42501';end if;
 if p_action not in ('deal_get','block_list','preferences_get','hidden_list','templates_get','floor_get','stats','discover') and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
 if p_action in ('deal_get','deal_step') then
  id:=(p_data->>'deal_id')::uuid;
  if p_action='deal_step' then select * into d from public.deals where deals.id=id for update;else select * into d from public.deals where deals.id=id;end if;
  if not found or actor not in (d.buyer_id,d.seller_id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into f from hochu_workspace_private.flow where deal_id=id;
  is_buyer:=actor=d.buyer_id;
  select coalesce(m.service,false) into service from public.requests r left join hochu_workspace_private.category_map m on m.category=r.category where r.id=d.request_id;
  if p_action='deal_step' then
   if f.revision is distinct from (p_data->>'revision')::bigint then raise exception 'Этап изменился. Обновите сделку' using errcode='40001';end if;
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
   if next_stage is null then raise exception 'Этот переход недоступен вашей роли на текущем этапе' using errcode='42501';end if;
   update hochu_workspace_private.flow set stage=next_stage,buyer_agreed=f.buyer_agreed,seller_agreed=f.seller_agreed,revision=revision+1,cancel_reason=case when step='cancel' then reason else null end,updated_at=clock_timestamp() where deal_id=id;
   if step='cancel' then update public.deals set status='cancelled' where deals.id=id;end if;
   insert into hochu_workspace_private.events(deal_id,actor_id,stage,note) values(id,actor,case when step='agree' and next_stage='selected' then 'agreement' else next_stage end,case when step='cancel' then reason else '' end);
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when is_buyer then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Обновлён этап сделки',case next_stage when 'cancelled' then 'Участник отменил сделку. Причина указана в истории.' when 'agreed' then 'Обе стороны согласовали условия.' when 'received' then 'Покупатель подтвердил получение.' else 'Откройте сделку, чтобы посмотреть новый этап.' end);
   select * into f from hochu_workspace_private.flow where deal_id=id;
  end if;
  return jsonb_build_object('deal_id',d.id,'offer_id',d.offer_id,'request_id',d.request_id,'title',(select title from public.requests where requests.id=d.request_id),'stage',f.stage,'revision',f.revision,'buyer_agreed',f.buyer_agreed,'seller_agreed',f.seller_agreed,'is_buyer',is_buyer,'service',service,'cancel_reason',f.cancel_reason,'events',coalesce((select jsonb_agg(jsonb_build_object('stage',e.stage,'note',e.note,'actor',case when e.actor_id=d.buyer_id then 'buyer' else 'seller' end,'created_at',e.created_at) order by e.id) from hochu_workspace_private.events e where e.deal_id=id),'[]'::jsonb));
 elsif p_action='block_set' then
  other:=(p_data->>'user_id')::uuid;if other is null or other=actor then raise exception 'Выберите другого пользователя';end if;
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
    if exists(select 1 from jsonb_array_elements(p_data->item) x where jsonb_typeof(x)<>'string' or char_length(btrim(x#>>'{}')) not between 1 and 100) then raise exception 'Проверьте значения подбора';end if;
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
  return jsonb_build_object('offers',(select count(*) from public.offers where seller_id=actor),'selected',(select count(*) from public.deals where seller_id=actor),'completed',(select count(*) from public.deals where seller_id=actor and status='completed'),'cancelled',(select count(*) from public.deals where seller_id=actor and status='cancelled'),'active',(select count(*) from public.deals where seller_id=actor and status='selected'),'average_rating',(select round(avg(rating),2) from public.seller_reviews where seller_id=actor),'reviews',(select count(*) from public.seller_reviews where seller_id=actor));
 end if;
 raise exception 'Неизвестное действие';
end$function$

;

-- AUDIT-011: функции владельца проверяли таблицу напрямую и обходили требование кода — теперь через hochu_is_owner_v11().
CREATE OR REPLACE FUNCTION public.hochu_owner_analytics_v13()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not public.hochu_is_owner_v11() then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 select jsonb_build_object(
  'users_today',(select count(*) from auth.users where created_at >= current_date),
  'users_7d',(select count(*) from auth.users where created_at >= now()-interval '7 days'),
  'users_30d',(select count(*) from auth.users where created_at >= now()-interval '30 days'),
  'requests_30d',(select count(*) from public.requests where created_at >= now()-interval '30 days'),
  'offers_30d',(select count(*) from public.offers where created_at >= now()-interval '30 days'),
  'completed_deals',(select count(*) from public.deals where status='completed'),
  'completed_value',(select coalesce(sum(o.price),0) from public.deals d join public.offers o on o.id=d.offer_id where d.status='completed'),
  'conversion_percent',(select case when count(*)=0 then 0 else round(100.0*(select count(*) from public.deals where status='completed')/count(*),1) end from public.requests),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',to_char(s.day,'DD.MM'),'users',(select count(*) from auth.users u where u.created_at>=s.day and u.created_at<s.day+interval '1 day'),'requests',(select count(*) from public.requests r where r.created_at>=s.day and r.created_at<s.day+interval '1 day'),'offers',(select count(*) from public.offers o where o.created_at>=s.day and o.created_at<s.day+interval '1 day')) order by s.day),'[]'::jsonb) from generate_series(current_date-13,current_date,interval '1 day') as s(day)),
  'categories',(select coalesce(jsonb_agg(jsonb_build_object('category',t.category,'requests',t.n) order by t.n desc,t.category),'[]'::jsonb) from (select category,count(*) n from public.requests group by category order by n desc,category limit 10) t)
 ) into result;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_owner_users_v12()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not public.hochu_is_owner_v11() then
  raise exception 'Owner access required';
 end if;
 return coalesce((
  select jsonb_agg(to_jsonb(t) order by t.created_at desc)
  from (
   select u.id as user_id,u.email,u.created_at,p.display_name,
    exists(select 1 from public.hochu_owners o where o.user_id=u.id) as is_owner,
    exists(select 1 from public.hochu_admins a where a.user_id=u.id) as is_admin,
    exists(select 1 from public.hochu_suspensions s where s.user_id=u.id) as is_suspended,
    (select count(*) from public.requests r where r.buyer_id=u.id) as requests_count,
    (select count(*) from public.offers f where f.seller_id=u.id) as offers_count,
    (select count(*) from public.deals d where d.buyer_id=u.id or d.seller_id=u.id) as deals_count
   from auth.users u left join public.profiles p on p.id=u.id
   order by u.created_at desc limit 500
  ) t
 ),'[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_owner_dashboard_v11()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not public.hochu_is_owner_v11() then
  raise exception 'Доступ запрещён' using errcode='42501';
 end if;
 select jsonb_build_object(
  'users',(select count(*) from auth.users),
  'requests',(select count(*) from public.requests),
  'offers',(select count(*) from public.offers),
  'deals',(select count(*) from public.deals),
  'open_reports',(select count(*) from public.hochu_reports where status='new'),
  'moderators',(select count(*) from public.hochu_admins),
  'admins',(select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'email',u.email,'is_owner',o.user_id is not null) order by u.email),'[]'::jsonb)
    from public.hochu_admins a join auth.users u on u.id=a.user_id left join public.hochu_owners o on o.user_id=a.user_id)
 ) into result;
 return result;
end $function$;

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


-- AUDIT-057: меню «Связаться» показывает ту же причину, что и функция номера.
CREATE OR REPLACE FUNCTION public.gimi_contact_v122(p_kind text, p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := auth.uid();
  v_id uuid;
  v_peer uuid;
  v_role text;                 -- buyer | seller | staff | user
  v_thread_kind text;          -- offer | direct | team
  v_thread_id uuid;            -- предложение | личный чат | сделка (для сотрудника)
  v_offer uuid; v_buyer uuid; v_seller uuid; v_deal uuid; v_request uuid;
  v_hidden boolean := false;
  v_note text;
  v_tasks text[];
  v_blocked boolean; v_peer_restricted boolean; v_pair_ok boolean;
  v_message jsonb; v_call jsonb; v_phone jsonb;
  v_count integer; v_at timestamptz; v_now timestamptz := clock_timestamp();
  v_args text[]; v_cap integer; v_window timestamptz;
  v_contact record;
begin
  if a is null or not public.hochu_account_active_v10() then
    raise exception 'Аккаунт недоступен или ограничен: связь с другими пользователями закрыта' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('user', 'chat', 'request', 'offer', 'deal')
     or p_id is null or p_id !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'Некорректный запрос способа связи' using errcode = '22023';
  end if;
  v_id := p_id::uuid;

  -- ── С кем и в какой переписке: всё берётся из базы, клиент передаёт только идентификатор карточки ──
  if p_kind = 'user' then
    if v_id = a then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
    if not exists (select 1 from public.profiles p where p.id = v_id) then
      return jsonb_build_object('ok', false, 'reason', 'user_unavailable');
    end if;
    v_peer := v_id; v_role := 'user'; v_thread_kind := 'direct';

  elsif p_kind = 'chat' then
    -- Открытый личный чат: собеседник определяется по самому чату, чужой чат отвечает как несуществующий.
    select case when c.user_low = a then c.user_high else c.user_low end into v_peer
      from public.hochu_direct_chats_v237 c where c.id = v_id and a in (c.user_low, c.user_high);
    if v_peer is null then
      raise exception 'Переписка недоступна: вы не участник этого диалога' using errcode = '42501';
    end if;
    v_role := 'user'; v_thread_kind := 'direct';

  elsif p_kind = 'request' then
    select r.id, r.buyer_id, r.is_hidden,
           case when r.status <> 'open' or (r.expires_at is not null and r.expires_at <= v_now) then 'wish_closed' end
      into v_request, v_buyer, v_hidden, v_note
      from public.requests r where r.id = v_id;
    if v_request is not null and v_buyer = a then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
    select o.id into v_offer from public.offers o where o.request_id = v_id and o.seller_id = a;
    if v_offer is not null then
      -- У продавца уже есть предложение по этому желанию: продолжаем ту же переписку.
      v_peer := v_buyer; v_role := 'seller'; v_thread_kind := 'offer'; v_thread_id := v_offer; v_note := null;
    else
      -- Скрытое, удалённое и несуществующее желание отвечают одинаково: покупателя по нему не узнать.
      if v_request is null or (v_hidden and not public.hochu_is_admin()) then
        return jsonb_build_object('ok', false, 'reason', 'wish_unavailable');
      end if;
      v_peer := v_buyer; v_role := 'user'; v_thread_kind := 'direct';
    end if;

  else
    if p_kind = 'offer' then
      select o.id, o.seller_id, r.buyer_id, r.is_hidden into v_offer, v_seller, v_buyer, v_hidden
        from public.offers o join public.requests r on r.id = o.request_id where o.id = v_id;
      select d.id into v_deal from public.deals d where d.offer_id = v_offer limit 1;
    else
      select d.id, d.offer_id, d.seller_id, d.buyer_id, coalesce(r.is_hidden, false) into v_deal, v_offer, v_seller, v_buyer, v_hidden
        from public.deals d left join public.requests r on r.id = d.request_id where d.id = v_id;
    end if;
    if v_offer is not null and a = v_buyer then
      v_peer := v_seller; v_role := 'buyer'; v_thread_kind := 'offer'; v_thread_id := v_offer;
    elsif v_offer is not null and a = v_seller then
      v_peer := v_buyer; v_role := 'seller'; v_thread_kind := 'offer'; v_thread_id := v_offer;
    else
      -- Сотрудник магазина, назначенный на сделку (v120): действует только пока назначение действительно.
      if v_deal is not null then
        select t.tasks into v_tasks from gimi_v120_private.assigned(v_deal, a) t where t.id is not null;
      end if;
      if v_tasks is null then
        -- Чужая или несуществующая переписка: одинаковый отказ, без подробностей.
        raise exception 'Переписка недоступна: вы не участник этого диалога' using errcode = '42501';
      end if;
      v_peer := v_buyer; v_role := 'staff'; v_thread_kind := 'team'; v_thread_id := v_deal;
    end if;
  end if;

  if v_thread_kind = 'direct' then
    select c.id into v_thread_id from public.hochu_direct_chats_v237 c
     where c.user_low = least(a, v_peer) and c.user_high = greatest(a, v_peer);
  end if;

  -- ── Общие ограничения пары: те же, что в hochu_calls_private.allowed_pair и guard_contact ──
  v_blocked := hochu_workspace_private.blocked(a, v_peer) or not exists (select 1 from auth.users u where u.id = v_peer);
  v_peer_restricted := exists (select 1 from public.hochu_suspensions s where s.user_id = v_peer);
  v_pair_ok := not v_blocked and not v_peer_restricted;

  -- ── Сотрудник магазина: только переписка сделки в пределах назначенных задач ──
  if v_role = 'staff' then
    v_message := case
      when not ('chat' = any(v_tasks)) then jsonb_build_object('available', false, 'reason', 'staff_no_chat')
      when v_hidden or not hochu_calls_private.allowed_pair(v_seller, v_buyer) or hochu_workspace_private.blocked(a, v_buyer)
        then jsonb_build_object('available', false, 'reason', 'blocked')
      else jsonb_build_object('available', true) end;
    return jsonb_build_object('ok', true, 'kind', p_kind, 'role', v_role,
      'peer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_peer), 'Покупатель'),
      'thread', jsonb_build_object('kind', 'team', 'id', v_thread_id),
      'message', v_message,
      'call', jsonb_build_object('available', false, 'reason', 'staff_only_chat'),
      'phone', jsonb_build_object('available', false, 'reason', 'staff_only_chat'));
  end if;

  -- ── Написать сообщение ──
  if v_thread_kind = 'offer' then
    -- Читать переписку участник может всегда; отправку при блокировке отклоняет guard_contact.
    v_message := case when v_blocked then jsonb_build_object('available', false, 'reason', 'blocked', 'can_read', true)
                      else jsonb_build_object('available', true) end;
  elsif v_peer_restricted then
    v_message := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif v_blocked then
    v_message := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_thread_id is not null then
    v_message := jsonb_build_object('available', true);
  else
    -- Нового диалога ещё нет: действует лимит hochu_direct_chat_open_v237 — 10 новых диалогов за 24 часа.
    select count(*), min(c.created_at) into v_count, v_at from public.hochu_direct_chats_v237 c
     where c.created_at > now() - interval '24 hours' and (c.user_low = a or c.user_high = a);
    v_message := case when v_count >= 10
      then jsonb_build_object('available', false, 'reason', 'dialog_limit', 'retry_at', v_at + interval '24 hours')
      else jsonb_build_object('available', true, 'new_dialog', true) end;
  end if;

  -- ── Позвонить через сайт: порядок проверок как в hochu_calls_private.api('start') ──
  if v_thread_id is null then
    v_call := jsonb_build_object('available', false, 'reason', 'need_dialog');
  elsif v_blocked then
    v_call := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_peer_restricted then
    v_call := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif not coalesce((select f.incoming from hochu_calls_private.preferences f where f.user_id = v_peer), true) then
    v_call := jsonb_build_object('available', false, 'reason', 'incoming_off');
  elsif exists (
      -- Занятость считается только по действующим вызовам: устаревшие сервер снимает сам при следующем обращении.
      select 1 from hochu_calls_private.slots s join hochu_calls_private.calls c on c.id = s.call_id
       where s.user_id in (a, v_peer) and c.state in ('ringing', 'accepted')
         and c.created_at >= v_now - interval '2 hours'
         and not (c.state = 'ringing' and c.created_at < v_now - interval '45 seconds')
         and not (c.state = 'accepted' and (c.caller_seen < v_now - interval '60 seconds' or c.callee_seen < v_now - interval '60 seconds'))
         and hochu_calls_private.allowed_pair(c.caller_id, c.callee_id)) then
    v_call := jsonb_build_object('available', false, 'reason', 'busy');
  else
    -- Лимит вызовов: 5 за 10 минут (hochu_calls_private.api) …
    select count(*), min(x.created_at) into v_count, v_at from (
      select c.created_at from hochu_calls_private.calls c
       where c.caller_id = a and c.created_at > v_now - interval '10 minutes' order by c.created_at desc limit 5) x;
    if v_count >= 5 then
      v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_at + interval '10 minutes');
    else
      -- … и общий ограничитель частоты на таблице вызовов (триггер launch_call_v62: в минуту и в час).
      select string_to_array(encode(t.tgargs, 'escape'), '\000') into v_args from pg_catalog.pg_trigger t
       where t.tgrelid = 'hochu_calls_private.calls'::regclass and t.tgname = 'launch_call_v62' and not t.tgisinternal;
      if v_args is not null and v_args[1] is not null and v_args[2] ~ '^[0-9]+$' and v_args[3] ~ '^[0-9]+$' then
        v_cap := v_args[2]::integer; v_window := to_timestamp(floor(extract(epoch from v_now) / 60) * 60);
        if exists (select 1 from gimi_launch_private.rate_windows w where w.actor = a and w.kind = v_args[1] and w.seconds = 60 and w.window_at = v_window and w.used >= v_cap) then
          v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_window + interval '60 seconds');
        else
          v_cap := v_args[3]::integer; v_window := to_timestamp(floor(extract(epoch from v_now) / 3600) * 3600);
          if exists (select 1 from gimi_launch_private.rate_windows w where w.actor = a and w.kind = v_args[1] and w.seconds = 3600 and w.window_at = v_window and w.used >= v_cap) then
            v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_window + interval '3600 seconds');
          end if;
        end if;
      end if;
      v_call := coalesce(v_call, jsonb_build_object('available', true));
    end if;
  end if;

  -- ── Позвонить по телефону: те же условия, что в hochu_calls_private.phone_api_v39('contact'); номер не читается ──
  if v_thread_id is null then
    v_phone := jsonb_build_object('available', false, 'reason', 'need_dialog');
  elsif v_blocked then
    v_phone := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_peer_restricted then
    v_phone := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif v_thread_kind = 'direct' and not exists (
      select 1 from public.hochu_direct_messages_v237 m where m.chat_id = v_thread_id and m.sender_id = v_peer) then
    -- ГИММИ 158 (AUDIT-057): как в phone_api_v39 — номер после ответа собеседника.
    v_phone := jsonb_build_object('available', false, 'reason', 'need_reply');
  else
    select (f.phone <> '') as filled, f.hidden into v_contact from hochu_calls_private.phone_contacts f where f.user_id = v_peer;
    v_phone := case
      when not found or not v_contact.filled then jsonb_build_object('available', false, 'reason', 'phone_missing')
      when v_contact.hidden then jsonb_build_object('available', false, 'reason', 'phone_hidden')
      else jsonb_build_object('available', true) end;
  end if;

  return jsonb_build_object('ok', true, 'kind', p_kind, 'role', v_role,
    'peer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_peer), 'Пользователь'),
    'thread', jsonb_build_object('kind', v_thread_kind, 'id', v_thread_id),
    'message', v_message, 'call', v_call, 'phone', v_phone)
    -- Собеседник личного чата нужен клиенту, чтобы открыть диалог прежней функцией; он и так известен по карточке.
    || case when v_thread_kind = 'direct' then jsonb_build_object('peer_id', v_peer) else '{}'::jsonb end
    || case when v_note is not null then jsonb_build_object('note', v_note) else '{}'::jsonb end;
end $function$;
