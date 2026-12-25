-- Откат 20270122020600_gimmi_photo_names.sql (новый аудит, п. 566): правила вставки фото снова без проверки имени и числа
-- файлов, задача уборки и её функции удалены. Очередь file_trash не чистится.
delete from gimmi_ops_v151.tasks where name = 'gimmi-photo-sweep';
drop function if exists gimmi_ops_v151.task_photo_sweep();
drop function if exists gimmi_ops_v151.photo_sweep(text, integer);
drop function if exists gimmi_ops_v151.photo_orphans(text, integer);
alter policy hochu_avatars_insert on storage.objects with check (((bucket_id = 'hochu-avatars'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text)));
alter policy hochu_offer_files_insert on storage.objects with check (((bucket_id = 'hochu-offer-images'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM public.offers o
  WHERE ((o.id =
        CASE
            WHEN (split_part(objects.name, '/'::text, 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN (split_part(objects.name, '/'::text, 2))::uuid
            ELSE NULL::uuid
        END) AND (o.seller_id = ( SELECT auth.uid() AS uid)))))));
alter policy hochu_request_files_insert_v240 on storage.objects with check (((bucket_id = 'hochu-request-images'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND ( SELECT public.hochu_account_active_v10() AS hochu_account_active_v10) AND (EXISTS ( SELECT 1
   FROM public.requests r
  WHERE ((r.id =
        CASE
            WHEN (split_part(objects.name, '/'::text, 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN (split_part(objects.name, '/'::text, 2))::uuid
            ELSE NULL::uuid
        END) AND (r.buyer_id = ( SELECT auth.uid() AS uid)) AND (r.status = 'open'::text) AND (NOT r.is_hidden) AND (NOT (EXISTS ( SELECT 1
           FROM public.deals d
          WHERE (d.request_id = r.id)))))))));
drop function if exists public.gimmi_photo_slot(text, text);
