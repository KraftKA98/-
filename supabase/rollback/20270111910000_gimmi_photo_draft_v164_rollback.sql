-- Откат 20270111910000: «Заполнить по фото» и счёт обращений.
drop function if exists public.gimmi_photo_draft_claim();
drop schema if exists gimmi_photo cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_photo';
delete from gimmi_v156_private.flag_log where key = 'photo_draft';
delete from gimmi_v156_private.flags where key = 'photo_draft';
