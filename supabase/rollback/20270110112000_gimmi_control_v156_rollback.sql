-- Откат ГИММИ 156 (CONTROL: воронка, источники, оценка ГИММИ, совпадения фото, здоровье, поиск пользователей).
-- Удаляются только функции; журнал просмотров карточек (card_views) остаётся в схеме gimmi_v156_private
-- и уходит в архив вместе с ней при откате 20270110110000.
drop function if exists public.gimmi_control_v156(text, jsonb);
drop function if exists public.gimmi_admin_users_v156(text, jsonb);
drop function if exists gimmi_v156_private.funnel(int);
drop function if exists gimmi_v156_private.sources(int);
drop function if exists gimmi_v156_private.nps_report(int);
drop function if exists gimmi_v156_private.photo_list(text);
drop function if exists gimmi_v156_private.health();
drop function if exists gimmi_v156_private.mask_phone(text);
drop function if exists gimmi_v156_private.mask_email(text);
