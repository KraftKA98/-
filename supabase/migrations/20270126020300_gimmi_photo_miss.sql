-- ГИММИ: новый аудит, п. 536 — старые нечитаемые фото не останавливают проверку новых.
-- Было: фоновая досчитка отпечатков брала восемь самых старых фото без отпечатка. Однотонные, повреждённые и часть WebP
-- сервер прочитать не может и никак это не отмечал — они оставались «самыми старыми» навсегда, до новых фото очередь не доходила.
-- Стало:
--  1) неудача записывается: причина и число попыток (gimi_v147_private.misses, функция gimmi_photo_miss — только сервер);
--     после трёх попыток фото из очереди уходит. Файл заменили — попытки считаются заново. Сбой связи («error», «storage»)
--     через сутки пробуется ещё раз;
--  2) первыми идут фото предложений за последние двое суток, затем остальные; при равных — те, у кого меньше попыток;
--  3) задача не зовёт функцию, если проверять нечего (остались только нечитаемые);
--  4) в настройках «Проверка фото» модератор видит, сколько фото не читается и почему.
-- Совместимость: выложенная функция gimi-photo-auth-v147 неудач не записывает — получает новую очерёдность и работает
-- как раньше; новая функция со старой базой работает без журнала неудач (вызов gimmi_photo_miss не обязателен).

create table if not exists gimi_v147_private.misses (
  bucket text not null,
  path text not null,
  reason text not null default 'error',
  tries integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (bucket, path)
);
alter table gimi_v147_private.misses enable row level security;
revoke all on table gimi_v147_private.misses from public, anon, authenticated;

-- Очередь исчерпана для фото: три попытки, файл с тех пор не меняли; сбой связи через сутки пробуем снова.
create or replace function gimi_v147_private.gave_up(p_bucket text, p_path text, p_changed timestamptz)
returns boolean language sql stable security definer set search_path = '' as $function$
  select exists (select 1 from gimi_v147_private.misses m
    where m.bucket = p_bucket and m.path = p_path and m.tries >= 3 and m.last_at >= coalesce(p_changed, '-infinity')
      and (m.reason not in ('error', 'storage') or m.last_at > now() - interval '1 day'))
$function$;
revoke all on function gimi_v147_private.gave_up(text, text, timestamptz) from public, anon, authenticated;

-- Запись неудачи. Зовёт только серверная функция (ключ службы и токен досчитки).
create or replace function public.gimmi_photo_miss(p_token text, p_bucket text, p_path text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_changed timestamptz; v_tries integer;
begin
  perform gimi_v147_private.service_only();
  if not (coalesce(p_token, '') <> '' and exists (select 1 from gimi_v147_private.settings where sweep_token = p_token)) then return jsonb_build_object('ok', false); end if;
  if p_bucket not in ('hochu-offer-images', 'hochu-request-images') then return jsonb_build_object('ok', false, 'reason', 'bad_input'); end if;
  select coalesce(o.updated_at, o.created_at) into v_changed from storage.objects o where o.bucket_id = p_bucket and o.name = p_path;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  insert into gimi_v147_private.misses as m (bucket, path, reason)
  values (p_bucket, p_path, case when p_reason ~ '^[a-z0-9_]{1,24}$' then p_reason else 'error' end)
  on conflict (bucket, path) do update set reason = excluded.reason, last_at = now(),
    tries = case when m.last_at < coalesce(v_changed, '-infinity') then 1 else m.tries + 1 end
  returning m.tries into v_tries;
  return jsonb_build_object('ok', true, 'tries', v_tries, 'gave_up', v_tries >= 3);
end $function$;
revoke all on function public.gimmi_photo_miss(text, text, text, text) from public, anon, authenticated;
grant execute on function public.gimmi_photo_miss(text, text, text, text) to service_role;

create or replace function public.gimi_photo_pending_v147(p_token text, p_limit integer default 10)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform gimi_v147_private.service_only();
  if not (coalesce(p_token, '') <> '' and exists (select 1 from gimi_v147_private.settings where sweep_token = p_token)) then return jsonb_build_object('ok', false); end if;
  -- Новый аудит, п. 536: сначала фото предложений за двое суток, затем остальные по возрасту; при равных — меньше попыток.
  -- Фото, которое трижды не прочиталось, в очередь не попадает (gave_up).
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('bucket', x.bucket, 'path', x.path, 'silent', x.silent) order by x.fresh desc, x.tries, x.created_at)
    from (select y.*, coalesce((select m.tries from gimi_v147_private.misses m where m.bucket = y.bucket and m.path = y.path), 0) tries
          from (select 'hochu-offer-images' bucket, i.path, i.created_at < now() - interval '1 day' silent, i.created_at, i.created_at > now() - interval '2 days' fresh, coalesce(o.updated_at, o.created_at) changed
                  from public.offer_images i join storage.objects o on o.bucket_id = 'hochu-offer-images' and o.name = i.path
                  where not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)
                union all
                select 'hochu-request-images', u.path, true, r.created_at, false, coalesce(o.updated_at, o.created_at)
                  from public.requests r cross join lateral unnest(r.image_paths) u(path) join storage.objects o on o.bucket_id = 'hochu-request-images' and o.name = u.path
                  where not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-request-images' and p.path = u.path)) y
          where not gimi_v147_private.gave_up(y.bucket, y.path, y.changed)
          order by y.fresh desc, 7, y.created_at limit greatest(1, least(coalesce(p_limit, 10), 25))) x), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION gimi_v147_private.sweep()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_token text;
begin
  delete from gimi_v147_private.prints p where not exists (select 1 from storage.objects o where o.bucket_id = p.bucket and o.name = p.path);
  delete from gimi_v147_private.marks m where (m.offer_id is not null and not exists (select 1 from public.offers o where o.id = m.offer_id))
    or (m.offer_id is null and not exists (select 1 from storage.objects o where o.bucket_id = m.bucket and o.name = m.path));
  -- Новый аудит, п. 536: записи о неудачах уходят вместе с файлом и когда отпечаток всё-таки появился.
  delete from gimi_v147_private.misses m where not exists (select 1 from storage.objects o where o.bucket_id = m.bucket and o.name = m.path)
    or exists (select 1 from gimi_v147_private.prints p where p.bucket = m.bucket and p.path = m.path);
  -- Функцию зовём, только когда есть что проверять: свежее фото предложения без отпечатка, которое ещё не признано нечитаемым.
  if not exists (select 1 from public.offer_images i join storage.objects o on o.bucket_id = 'hochu-offer-images' and o.name = i.path
                 where i.created_at > now() - interval '2 days'
                   and not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)
                   and not gimi_v147_private.gave_up('hochu-offer-images', i.path, coalesce(o.updated_at, o.created_at))) then return; end if;
  select sweep_token into v_token from gimi_v147_private.settings;
  perform gimmi_ops_v151.call('gimi-photo-auth-v147', net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-photo-auth-v147', headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimi-sweep', v_token), body := '{"sweep":true}'::jsonb, timeout_milliseconds := 20000));
end $function$;

CREATE OR REPLACE FUNCTION public.gimi_photo_admin_v147(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_set gimi_v147_private.settings; v_today date := (now() at time zone 'Asia/Yekaterinburg')::date; v_list text[];
begin
  if (select auth.uid()) is null or not public.hochu_is_admin() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if p_action = 'list' then
    return coalesce((select jsonb_agg(to_jsonb(x)) from (
      select m.bucket, m.path, m.level, m.kind, m.status, m.silent, m.created_at, m.offer_id, m.owner_id, coalesce(po.display_name, '') owner_name,
             m.match_bucket, m.match_path, m.match_owner, coalesce(pm.display_name, '') match_name, m.distance, m.similarity, m.pages, o.request_id
      from gimi_v147_private.marks m
      left join public.profiles po on po.id = m.owner_id
      left join public.profiles pm on pm.id = m.match_owner
      left join public.offers o on o.id = m.offer_id
      where m.level = any (case when coalesce(p_data->>'level', '') in ('dup', 'ads', 'web') then array[p_data->>'level'] else array['dup', 'ads'] end)
        and (coalesce(p_data->>'status', '') = '' or m.status = p_data->>'status')
      order by m.created_at desc limit 100) x), '[]'::jsonb);
  elsif p_action = 'status' then
    if p_data->>'status' not in ('new', 'false_positive', 'confirmed') then raise exception 'Неверный статус' using errcode = '22023'; end if;
    update gimi_v147_private.marks set status = p_data->>'status', updated_at = now() where bucket = p_data->>'bucket' and path = p_data->>'path';
    return jsonb_build_object('ok', found);
  elsif p_action = 'save' then
    if not public.hochu_is_owner_v11() then raise exception 'Настройки меняет владелец площадки' using errcode = '42501'; end if;
    if p_data ? 'ads' then select array_agg(distinct lower(btrim(v))) into v_list from jsonb_array_elements_text(p_data->'ads') v where btrim(v) ~* '^[a-z0-9.-]+\.[a-z0-9-]{2,}$';
      update gimi_v147_private.settings set ads = coalesce(v_list[1:200], '{}'); end if;
    if p_data ? 'shops' then select array_agg(distinct lower(btrim(v))) into v_list from jsonb_array_elements_text(p_data->'shops') v where btrim(v) ~* '^[a-z0-9.-]+\.[a-z0-9-]{2,}$';
      update gimi_v147_private.settings set shops = coalesce(v_list[1:500], '{}'); end if;
    update gimi_v147_private.settings set
      layer2 = coalesce((p_data->>'layer2')::boolean, layer2),
      daily_limit = coalesce((p_data->>'daily_limit')::integer, daily_limit),
      max_distance = coalesce((p_data->>'max_distance')::integer, max_distance),
      min_similarity = coalesce((p_data->>'min_similarity')::numeric, min_similarity),
      updated_at = now();
  elsif p_action <> 'settings' then raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  select * into v_set from gimi_v147_private.settings;
  return jsonb_build_object('layer2', v_set.layer2, 'daily_limit', v_set.daily_limit, 'max_distance', v_set.max_distance, 'min_similarity', v_set.min_similarity, 'ads', to_jsonb(v_set.ads), 'shops', to_jsonb(v_set.shops),
    'used_today', coalesce((select n from gimi_v147_private.usage where day = v_today), 0),
    'used_month', coalesce((select sum(n) from gimi_v147_private.usage where day >= date_trunc('month', v_today)::date), 0),
    'prints', (select count(*) from gimi_v147_private.prints),
    'open_cases', (select count(*) from gimi_v147_private.marks where level in ('dup', 'ads') and status = 'new'),
    'unreadable', (select count(*) from gimi_v147_private.misses m where m.tries >= 3 and not exists (select 1 from gimi_v147_private.prints p where p.bucket = m.bucket and p.path = m.path)),
    'misses', (select coalesce(jsonb_object_agg(x.reason, x.n), '{}'::jsonb) from (select m.reason, count(*) n from gimi_v147_private.misses m
                 where m.tries >= 3 and not exists (select 1 from gimi_v147_private.prints p where p.bucket = m.bucket and p.path = m.path) group by m.reason) x),
    'can_save', public.hochu_is_owner_v11());
end $function$;

