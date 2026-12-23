-- ГИММИ 164.3.80 (аудит, п. 194), шаг 1: кто может открыть фото профиля по временной ссылке.
-- Вошедший — действующее фото любого профиля; гость — только если человек разрешил показывать фото гостям.
-- Прежнее (заменённое) фото открыть нельзя никому, кроме владельца (правило hochu_avatars_read_own_v157).
create or replace function public.gimmi_avatar_readable(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then split_part(p_name, '/', 1)::uuid end
       and p.avatar_path = p_name
       and case when (select auth.uid()) is null
                then exists (select 1 from gimmi_v157_private.publicity b where b.user_id = p.id and b.photo_guests)
                else (select hochu_deletion_private.allowed()) end)
$$;
revoke all on function public.gimmi_avatar_readable(text) from public;
grant execute on function public.gimmi_avatar_readable(text) to anon, authenticated;

drop policy if exists gimmi_avatars_read_v164 on storage.objects;
create policy gimmi_avatars_read_v164 on storage.objects for select to anon, authenticated
  using (bucket_id = 'hochu-avatars' and public.gimmi_avatar_readable(name));
