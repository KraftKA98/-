-- Откат 20270126020300_gimmi_photo_miss: прежние очередь, задача и настройки; журнал неудач убирается.
CREATE OR REPLACE FUNCTION public.gimi_photo_pending_v147(p_token text, p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform gimi_v147_private.service_only();
  if not (coalesce(p_token, '') <> '' and exists (select 1 from gimi_v147_private.settings where sweep_token = p_token)) then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('bucket', x.bucket, 'path', x.path, 'silent', x.silent))
    from (select 'hochu-offer-images' bucket, i.path, i.created_at < now() - interval '1 day' silent, i.created_at from public.offer_images i
            where not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)
              and exists (select 1 from storage.objects o where o.bucket_id = 'hochu-offer-images' and o.name = i.path)
          union all
          select 'hochu-request-images', u.path, true, r.created_at from public.requests r cross join lateral unnest(r.image_paths) u(path)
            where not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-request-images' and p.path = u.path)
              and exists (select 1 from storage.objects o where o.bucket_id = 'hochu-request-images' and o.name = u.path)
          order by 4 limit greatest(1, least(coalesce(p_limit, 10), 25))) x), '[]'::jsonb));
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
  if not exists (select 1 from public.offer_images i where i.created_at > now() - interval '2 days' and not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)) then return; end if;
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
    'can_save', public.hochu_is_owner_v11());
end $function$;

drop function if exists public.gimmi_photo_miss(text, text, text, text);
drop function if exists gimi_v147_private.gave_up(text, text, timestamptz);
drop table if exists gimi_v147_private.misses;
