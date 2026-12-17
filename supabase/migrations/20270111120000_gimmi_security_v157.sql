-- ГИММИ 157 (CL2-SEC-03): дата создания желания задаёт сервер. Пользователь (роли authenticated/anon) не может подставить
-- created_at из будущего, чтобы закрепить желание первым в ленте, и не может изменить её позже.
-- Служебные вставки (postgres, service_role, функции SECURITY DEFINER) не затрагиваются.
create schema if not exists gimmi_v157_private;
revoke all on schema gimmi_v157_private from public, anon, authenticated;

create or replace function gimmi_v157_private.request_created_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.created_at := now();
    elsif new.created_at is distinct from old.created_at then new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;
revoke all on function gimmi_v157_private.request_created_at() from public, anon, authenticated;

drop trigger if exists aa_request_created_at_v157 on public.requests;
create trigger aa_request_created_at_v157 before insert or update of created_at on public.requests
  for each row execute function gimmi_v157_private.request_created_at();

-- ГИММИ 157 (CL2-SEC-04): рейтинг продавца нельзя накрутить двумя аккаунтами за секунды.
-- Отзыв учитывается в оценке, если: от выбора продавца до завершения сделки прошёл хотя бы 1 час; аккаунт покупателя
-- к моменту выбора существовал не меньше суток; это первый отзыв этого покупателя этому продавцу за 30 дней.
-- Неучтённые отзывы по-прежнему видны в списке (с отметкой), но не влияют на число отзывов и среднюю оценку.
create or replace function gimmi_v157_private.review_counted(p_review_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select d.completed_at is not null
       and d.completed_at - coalesce(d.selected_at, d.completed_at) >= interval '1 hour'
       and coalesce((select u.created_at from auth.users u where u.id = d.buyer_id), '-infinity'::timestamptz) <= coalesce(d.selected_at, d.completed_at) - interval '24 hours'
       and not exists (select 1 from public.seller_reviews s2 where s2.seller_id = sr.seller_id and s2.buyer_id = sr.buyer_id
                         and s2.id <> sr.id and s2.created_at < sr.created_at and s2.created_at > sr.created_at - interval '30 days')
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.id = p_review_id), false)
$$;
revoke all on function gimmi_v157_private.review_counted(uuid) from public, anon, authenticated;

create or replace function public.hochu_seller_reputation_v18(p_seller_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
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

  -- CL2-SEC-04: в числе отзывов, средней и распределении — только учтённые отзывы.
  with r as (
    select sr.id, sr.rating, sr.comment, sr.created_at, gimmi_v157_private.review_counted(sr.id) as counted
    from public.seller_reviews sr join public.deals d on d.id = sr.deal_id
    where sr.seller_id = p_seller_id and d.seller_id = p_seller_id and d.status = 'completed' and sr.rating between 1 and 5)
  select count(*) filter (where counted), round(avg(rating) filter (where counted)::numeric, 1), count(*) filter (where not counted),
         jsonb_build_object('5', count(*) filter (where counted and rating = 5), '4', count(*) filter (where counted and rating = 4),
           '3', count(*) filter (where counted and rating = 3), '2', count(*) filter (where counted and rating = 2), '1', count(*) filter (where counted and rating = 1)),
         coalesce((select jsonb_agg(jsonb_build_object('rating', q.rating, 'comment', q.comment, 'created_at', q.created_at, 'counted', q.counted) order by q.created_at desc)
                   from (select x.rating, left(coalesce(x.comment, ''), 1000) as comment, x.created_at, x.counted from r x order by x.created_at desc limit 10) q), '[]'::jsonb)
    into v_review_count, v_average, v_unchecked, v_distribution, v_reviews
  from r;

  return pg_catalog.jsonb_build_object(
    'seller_id', p_seller_id,
    'display_name', v_profile.display_name,
    'city', v_profile.city,
    'about', v_profile.about,
    'seller_type', v_profile.seller_type,
    'avatar_path', v_profile.avatar_path,
    'business_verified', exists (select 1 from public.hochu_business_verifications_v181 bv where bv.seller_id = p_seller_id and bv.status = 'verified' and v_profile.seller_type = 'business'),
    'completed_deals', v_completed,
    'review_count', v_review_count,
    'unchecked_review_count', v_unchecked,
    'average_rating', v_average,
    'rating_distribution', coalesce(v_distribution, '{}'::jsonb),
    'recent_reviews', v_reviews
  );
end;
$function$;

-- ГИММИ 157 (CL2-SEC-06): квота объёма файлов на пользователя (бесплатный тариф — 1 ГБ на всё хранилище).
-- Новая загрузка отклоняется, если у пользователя за 24 часа уже 200 МБ или всего 1 ГБ файлов.
-- Служебные загрузки (без auth.uid()) не ограничиваются.
create or replace function gimmi_v157_private.storage_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_day bigint; v_all bigint;
begin
  if v_uid is null then return new; end if;
  select coalesce(sum((o.metadata ->> 'size')::bigint) filter (where coalesce(o.created_at, o.updated_at, now()) > now() - interval '24 hours'), 0),
         coalesce(sum((o.metadata ->> 'size')::bigint), 0)
    into v_day, v_all
  from storage.objects o where o.owner = v_uid;
  if v_day >= 200 * 1024 * 1024 then
    raise exception 'За сутки загружено слишком много файлов (200 МБ). Попробуй завтра или удали ненужные файлы.' using errcode = '54000';
  end if;
  if v_all >= 1024 * 1024 * 1024 then
    raise exception 'Место для файлов закончилось (1 ГБ на аккаунт). Удали ненужные файлы.' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function gimmi_v157_private.storage_quota() from public, anon, authenticated;
drop trigger if exists gimmi_storage_quota_v157 on storage.objects;
create trigger gimmi_storage_quota_v157 before insert on storage.objects for each row execute function gimmi_v157_private.storage_quota();

-- Аватары открываются по публичной ссылке без политики чтения; список файлов бакета через API больше не отдаётся всем.
-- Владелец по-прежнему видит свои файлы (папка = его id).
drop policy if exists hochu_avatars_read on storage.objects;
drop policy if exists hochu_avatars_read_own_v157 on storage.objects;
create policy hochu_avatars_read_own_v157 on storage.objects as permissive for select to authenticated
  using (bucket_id = 'hochu-avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

-- ГИММИ 157 (CL2-SEC-09): антиспам.
-- 1) Лимит «10 новых диалогов за сутки» считает только диалоги, которые открыл сам пользователь (раньше входящие чаты
--    от других аккаунтов съедали лимит жертвы). Колонка opened_by — новая, у существующих чатов пустая.
alter table public.hochu_direct_chats_v237 add column if not exists opened_by uuid;
create index if not exists hochu_dc_v237_opened_by_idx on public.hochu_direct_chats_v237 (opened_by, created_at) where opened_by is not null;

create or replace function public.hochu_direct_chat_open_v237(p_other uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
 v_me uuid := auth.uid();
 v_chat uuid;
 v_low uuid;
 v_high uuid;
begin
 if v_me is null or not public.hochu_account_active_v10() then
  raise exception 'Требуется активный аккаунт';
 end if;
 if p_other is null or p_other = v_me then
  raise exception 'Неверный собеседник';
 end if;
 if not exists (select 1 from public.profiles where id = p_other) then
  raise exception 'Профиль не найден';
 end if;
 if exists (select 1 from public.hochu_suspensions where user_id = p_other) then
  raise exception 'Собеседник заблокирован';
 end if;
 v_low := least(v_me, p_other);
 v_high := greatest(v_me, p_other);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_me::text, 237));
 select id into v_chat from public.hochu_direct_chats_v237 where user_low = v_low and user_high = v_high;
 if v_chat is not null then
  return v_chat;
 end if;
 if (select count(*) from public.hochu_direct_chats_v237 where created_at > now() - interval '24 hours' and opened_by = v_me) >= 10 then
  raise exception 'Лимит новых диалогов: 10 за 24 часа';
 end if;
 insert into public.hochu_direct_chats_v237 (user_low, user_high, opened_by)
 values (v_low, v_high, v_me)
 on conflict (user_low, user_high) do update set user_low = excluded.user_low
 returning id into v_chat;
 return v_chat;
end;
$function$;

-- 2) Гостевые просмотры желания: не больше 20 в минуту с одного устройства и не больше 50 в час на одно желание.
create table if not exists gimmi_v157_private.guest_view_rate (
  k text primary key,                 -- 'd:<md5 устройства>' или 'r:<id желания>'
  window_start timestamptz not null,
  n int not null default 0
);
revoke all on gimmi_v157_private.guest_view_rate from public, anon, authenticated;

create or replace function gimmi_v157_private.guest_view_allowed(p_key text, p_window interval, p_max int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  insert into gimmi_v157_private.guest_view_rate as g (k, window_start, n) values (p_key, now(), 1)
  on conflict (k) do update set
    window_start = case when g.window_start < now() - p_window then now() else g.window_start end,
    n = case when g.window_start < now() - p_window then 1 else g.n + 1 end
  returning n into v_n;
  return v_n <= p_max;
end $$;
revoke all on function gimmi_v157_private.guest_view_allowed(text, interval, int) from public, anon, authenticated;

create or replace function public.gimi_wish_view_v143(p_request_id uuid, p_device text default null::text)
returns void language plpgsql security definer set search_path to '' as $function$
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
  /* CL2-SEC-09: частота гостевых отметок — с устройства и на желание. */
  if v_uid is null and not (gimmi_v157_private.guest_view_allowed('d:' || pg_catalog.md5(p_device), interval '1 minute', 20)
                           and gimmi_v157_private.guest_view_allowed('r:' || p_request_id::text, interval '1 hour', 50)) then return; end if;
  insert into gimi_v143_private.wish_views (request_id, viewer)
  values (p_request_id, pg_catalog.md5(p_request_id::text || ':' || v_key))
  on conflict do nothing;
end
$function$;

-- ГИММИ 157 (CL2-SEC-08): ключи push (секрет хука, VAPID) хранятся в Supabase Vault в зашифрованном виде, а не открытым
-- текстом в gimi_private.push_config_v67. Чтение — только из функций SECURITY DEFINER. Значения ключей не меняются,
-- подписки пользователей продолжают работать. Если Vault недоступен (локальная тестовая база), остаётся прежняя таблица.
create or replace function gimmi_v157_private.push_secret(p_key text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'supabase_vault') then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using 'gimmi_push_' || p_key;
  end if;
  if v is null then select value into v from gimi_private.push_config_v67 where key = p_key; end if;
  return v;
end $$;
revoke all on function gimmi_v157_private.push_secret(text) from public, anon, authenticated;

create or replace function public.gimi_push_hook_v67(p_secret text, p_gone text[] default '{}'::text[])
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v text;
begin
  v := gimmi_v157_private.push_secret('hook_secret');
  if v is null or p_secret is null or length(p_secret) > 512
     or pg_catalog.sha256(convert_to(p_secret, 'UTF8')) <> pg_catalog.sha256(convert_to(v, 'UTF8')) then
    return false;
  end if;
  if coalesce(array_length(p_gone, 1), 0) > 0 then
    delete from gimi_private.push_subscriptions_v67 where endpoint = any(p_gone[1:50]);
  end if;
  return true;
end $function$;

create or replace function gimi_private.push_dispatch_v67(p_user uuid, p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_subs jsonb; v_secret text; v_priv text; v_pub text;
begin
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
  from (select endpoint, p256dh, auth from gimi_private.push_subscriptions_v67 where user_id = p_user order by created_at desc limit 10) s;
  if v_subs is null then return; end if;
  v_secret := gimmi_v157_private.push_secret('hook_secret');
  v_priv := gimmi_v157_private.push_secret('vapid_private');
  v_pub := gimmi_v157_private.push_secret('vapid_public');
  if v_secret is null or v_priv is null or v_pub is null then return; end if;
  perform net.http_post(
    url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-push-v67',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', v_secret, 'vapid', jsonb_build_object('public', v_pub, 'private', v_priv),
      'subs', v_subs, 'title', left(coalesce(p_title, 'ГИММИ'), 120), 'body', left(coalesce(p_body, ''), 300), 'tag', p_tag),
    timeout_milliseconds := 8000);
end $function$;

-- Перенос значений в Vault: копия создаётся, проверяется побайтно, и только потом строка удаляется из открытой таблицы.
do $$
declare r record; v text;
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'supabase_vault') then
    raise notice 'Vault недоступен — ключи push остаются в gimi_private.push_config_v67'; return;
  end if;
  for r in select key, value from gimi_private.push_config_v67 where key in ('hook_secret', 'vapid_private', 'vapid_public') loop
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using 'gimmi_push_' || r.key;
    if v is null then
      execute 'select vault.create_secret($1, $2, $3)' using r.value, 'gimmi_push_' || r.key, 'ГИММИ push (CL2-SEC-08)';
      execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using 'gimmi_push_' || r.key;
    end if;
    if v is distinct from r.value then raise exception 'Копия ключа % в Vault не совпадает — перенос остановлен', r.key; end if;
    delete from gimi_private.push_config_v67 where key = r.key;
  end loop;
end $$;

-- Защита в глубину: функции pg_net вызываются только серверными задачами (от postgres), клиентским ролям они не нужны.
do $$ begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'net') then
    execute 'revoke usage on schema net from anon, authenticated';
    execute 'revoke all on all tables in schema net from anon, authenticated';
    execute 'revoke execute on all functions in schema net from anon, authenticated';
  end if;
end $$;

-- ГИММИ 157 (CL2-SEC-01): второй фактор (TOTP) для CONTROL.
-- Переключатель admin_mfa_required (по умолчанию выключен). Когда он включён, разделы CONTROL открываются только при входе
-- со вторым фактором (aal2), а сессия администратора действует не дольше 12 часов.
-- Включить переключатель можно только из сессии со вторым фактором — владелец не закроет себе доступ.
-- Права в политиках RLS (hochu_is_admin) не меняются.
insert into gimmi_v156_private.flags (key, enabled, description) values
  ('admin_mfa_required', false, 'CL2-SEC-01: CONTROL только со вторым фактором (TOTP), сессия администратора — до 12 часов')
on conflict (key) do nothing;

create or replace function gimmi_v156_private.admin_level()
returns text language plpgsql stable security definer set search_path to '' as $function$
declare v_level text; v_sid text; v_started timestamptz;
begin
  if auth.uid() is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  if public.hochu_is_owner_v11() then v_level := 'owner';
  elsif public.hochu_is_admin() then v_level := 'admin';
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

-- Сводка защиты для CONTROL: сколько администраторов и владельцев со вторым фактором.
create or replace function gimmi_v157_private.mfa_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  execute $q$
    with staff as (select user_id from public.hochu_owners union select user_id from public.hochu_admins)
    select jsonb_build_object('staff', count(*),
      'protected', count(*) filter (where exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status = 'verified')),
      'required', coalesce((select enabled from gimmi_v156_private.flags where key = 'admin_mfa_required'), false),
      'current_aal', coalesce(auth.jwt() ->> 'aal', 'aal1'))
    from staff s $q$ into v;
  return v;
exception when undefined_table then
  return jsonb_build_object('staff', null, 'protected', null, 'required', false, 'current_aal', coalesce(auth.jwt() ->> 'aal', 'aal1'));
end $$;
revoke all on function gimmi_v157_private.mfa_summary() from public, anon, authenticated;

create or replace function public.gimmi_flags_admin_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
      'legacy', gimmi_v156_private.legacy_switches(),
      'mfa', gimmi_v157_private.mfa_summary());
  end if;
  if p_action <> 'set' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if v_level <> 'owner' then raise exception 'Менять переключатели может только владелец площадки' using errcode = '42501'; end if;
  v_on := (p_data ->> 'enabled')::boolean;
  if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
  v_note := nullif(left(btrim(coalesce(p_data ->> 'note', '')), 200), '');
  -- CL2-SEC-01: требование второго фактора включается только из сессии со вторым фактором.
  if v_key = 'admin_mfa_required' and v_on and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Сначала подключите двухфакторную защиту и войдите с кодом — иначе потеряете доступ к CONTROL' using errcode = '42501';
  end if;
  select * into f from gimmi_v156_private.flags where key = v_key for update;
  if not found then raise exception 'Переключатель не найден' using errcode = 'P0002'; end if;
  if f.enabled = v_on then return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', false); end if;
  update gimmi_v156_private.flags set enabled = v_on, updated_by = v_uid, updated_at = now() where key = v_key;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values (v_key, v_on, v_uid, v_note);
  return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', true);
end $$;
