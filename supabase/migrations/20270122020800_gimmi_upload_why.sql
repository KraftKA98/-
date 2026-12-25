-- Новый аудит, пп. 584 и 582: понятная причина отказа в загрузке файла.
-- Было: хранилище отвечало одним «нет доступа», сайт показывал общую фразу про переписку, ограничение и предел сразу.
-- Стало: сайт после отказа спрашивает причину и показывает одну из коротких фраз: «Переписка закрыта»,
-- «Аккаунт ограничен», «Сегодня отправлено 100 голосовых — завтра можно снова» и т. п.
-- Функция отвечает только про собственную папку вызвавшего и ничего не меняет. Выложенный сайт её не вызывает.
-- Откат: supabase/rollback/20270122020800_gimmi_upload_why_rollback.sql
create function public.gimmi_upload_why(p_bucket text, p_path text)
returns text language plpgsql stable security definer set search_path = '' as $function$
declare a uuid := auth.uid(); v_deal uuid; v_n bigint;
  u constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
begin
  if a is null or p_bucket is null or p_path is null then return null; end if;
  if not public.hochu_account_active_v10() then return 'Аккаунт ограничен'; end if;
  if p_bucket = 'hochu-voice-v55' then
    if p_path !~ ('^' || a::text || '/(direct|offer)/' || u || '/' || u || '\.(webm|ogg|m4a)$') then return null; end if;
    if not hochu_comfort_private.access(split_part(p_path, '/', 2), split_part(p_path, '/', 3)::uuid, a) then return 'Переписка закрыта'; end if;
    select count(*) into v_n from storage.objects o
     where o.bucket_id = p_bucket and split_part(o.name, '/', 1) = a::text and coalesce(o.created_at, now()) > now() - interval '24 hours';
    if v_n >= 100 then return 'Сегодня отправлено 100 голосовых — завтра можно снова'; end if;
  elsif p_bucket = 'hochu-chat-files-v30' then
    if p_path !~ ('^' || a::text || '/' || u || '/' || u || '\.(jpg|png|webp|pdf|txt|docx|xlsx)$') then return null; end if;
    if not hochu_service_private.chat_access(split_part(p_path, '/', 2)::uuid) then return 'Переписка закрыта'; end if;
    select count(*) into v_n from storage.objects o
     where o.bucket_id = p_bucket and split_part(o.name, '/', 1) = a::text and coalesce(o.created_at, now()) > now() - interval '24 hours';
    if v_n >= 50 then return 'Сегодня отправлено 50 файлов — завтра можно снова'; end if;
  elsif p_bucket = 'hochu-deal-evidence-v26' then
    if p_path !~ ('^' || u || '/' || a::text || '/' || u || '\.(jpg|jpeg|png|webp|pdf)$') then return null; end if;
    v_deal := split_part(p_path, '/', 1)::uuid;
    if not exists (select 1 from public.deals d where d.id = v_deal and a in (d.buyer_id, d.seller_id)
                      and (d.status = 'selected' or d.completed_at > now() - interval '14 days')) then
      return 'Сделка закрыта — приложить файл уже нельзя'; end if;
    select count(*) into v_n from storage.objects o
     where o.bucket_id = p_bucket and o.name like v_deal::text || '/' || a::text || '/%' and o.name <> p_path
       and (coalesce(o.created_at, now()) > now() - interval '1 hour' or exists (select 1 from hochu_growth_private.evidence e where e.object_path = o.name));
    if v_n >= 20 then return 'Ты приложил 20 материалов — это предел. Допиши важное в споре'; end if;
  elsif p_bucket = 'gimmi-docs-v151' then
    if p_path !~ ('^' || u || '/' || u || '\.(pdf|jpg|jpeg|png|heic)$') then return null; end if;
    v_deal := split_part(p_path, '/', 1)::uuid;
    if not exists (select 1 from public.deals d where d.id = v_deal and a in (d.buyer_id, d.seller_id) and d.status <> 'cancelled') then
      return 'Сделка отменена или недоступна — документ добавить нельзя'; end if;
    select count(*) into v_n from storage.objects o
     where o.bucket_id = p_bucket and o.name like v_deal::text || '/%' and o.name <> p_path and coalesce(o.owner_id, o.owner::text) = a::text
       and (coalesce(o.created_at, now()) > now() - interval '1 hour' or exists (select 1 from gimmi_v151_demand.documents x where x.path = o.name));
    if v_n >= 10 then return 'Ты приложил 10 документов к этой сделке — это предел. Удали лишний, чтобы добавить новый'; end if;
  elsif p_bucket in ('hochu-request-images', 'hochu-offer-images', 'hochu-avatars') then
    if split_part(p_path, '/', 1) = a::text and p_path ~ ('^' || u || '(/' || u || ')?/' || u || '\.(jpg|png|webp)$')
       and not public.gimmi_photo_slot(p_bucket, p_path) then
      return 'Сегодня сюда загружено 20 фото — это предел. Завтра можно снова'; end if;
  end if;
  return null;
end $function$;
revoke all on function public.gimmi_upload_why(text, text) from public, anon;
grant execute on function public.gimmi_upload_why(text, text) to authenticated;
