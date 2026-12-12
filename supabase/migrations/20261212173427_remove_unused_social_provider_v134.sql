-- Remove obsolete provider credentials; VK ID is the only external login supported by this endpoint.
delete from gimi_private.social_config_v73 where key ilike '%telegram%' or key like 'tg\_%' escape '\';

create or replace function public.gimi_social_config_v73()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from gimi_private.social_config_v73 where key in ('vk_client_id', 'vk_client_secret');
$$;
revoke all on function public.gimi_social_config_v73() from public, anon, authenticated;
grant execute on function public.gimi_social_config_v73() to service_role;
