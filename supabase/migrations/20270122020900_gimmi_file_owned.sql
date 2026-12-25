-- Новый аудит, пп. 561, 562: вторая линия проверки файлов спора, документов сделки, файлов компании и ленты.
-- Серверная проверка (функция gimi-image-check-v116) пересобирает картинку без места съёмки и сверяет начало PDF.
-- Прежде чем тронуть файл, она спрашивает базу, что его загрузил именно этот человек и что файл свежий:
-- в документах сделки папка — это сделка, по адресу владельца не узнать, а давно приложенные материалы спора
-- функция менять и удалять не должна. Вызывает только служебная роль.
-- Откат: supabase/rollback/20270122020900_gimmi_file_owned_rollback.sql
create or replace function public.gimmi_file_owned(p_bucket text, p_name text, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select p_user is not null
     and p_bucket in ('hochu-deal-evidence-v26', 'gimmi-docs-v151', 'gimi-corp-files-v145', 'hochu-social-v27')
     and exists (select 1 from storage.objects o
                  where o.bucket_id = p_bucket and o.name = p_name
                    and (o.owner = p_user or o.owner_id = p_user::text)
                    and coalesce(o.created_at, now()) > now() - interval '1 hour');
$function$;
revoke all on function public.gimmi_file_owned(text, text, uuid) from public, anon, authenticated;
grant execute on function public.gimmi_file_owned(text, text, uuid) to service_role;
comment on function public.gimmi_file_owned(text, text, uuid) is
  'Новый аудит, пп. 561, 562: файл в корзине спора, документов, компании или ленты загружен этим человеком меньше часа назад. Только для серверной проверки файлов.';
