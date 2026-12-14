-- Гимми 147: отпечатки удалённых фото не храним. Раз в 10 минут удаляются отпечатки файлов, которых больше нет в хранилище,
-- и пометки удалённых откликов (вместе с аккаунтом продавца удаляются и его отклики). Пометка заменённого фото остаётся в админке, пока жив отклик.
create or replace function gimi_v147_private.sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  delete from gimi_v147_private.prints p where not exists (select 1 from storage.objects o where o.bucket_id = p.bucket and o.name = p.path);
  delete from gimi_v147_private.marks m where (m.offer_id is not null and not exists (select 1 from public.offers o where o.id = m.offer_id))
    or (m.offer_id is null and not exists (select 1 from storage.objects o where o.bucket_id = m.bucket and o.name = m.path));
  if not exists (select 1 from public.offer_images i where i.created_at > now() - interval '2 days' and not exists (select 1 from gimi_v147_private.prints p where p.bucket = 'hochu-offer-images' and p.path = i.path)) then return; end if;
  select sweep_token into v_token from gimi_v147_private.settings;
  perform net.http_post(url := 'https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/gimi-photo-auth-v147', headers := jsonb_build_object('Content-Type', 'application/json', 'x-gimi-sweep', v_token), body := '{"sweep":true}'::jsonb, timeout_milliseconds := 20000);
end $$;
revoke all on function gimi_v147_private.sweep() from public, anon, authenticated;
