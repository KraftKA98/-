-- Откат 20270126030500_gimmi_repute (новый аудит, п. 518): заявки и проверенные строки об отзывах с другой площадки убираются.
-- Уведомления о проверке остаются обычными записями.
drop function if exists public.gimmi_repute(text, jsonb);
drop function if exists gimmi_repute.platform(text);
drop table if exists gimmi_repute.claims;
delete from gimmi_core.modules where schema_name = 'gimmi_repute';
drop schema if exists gimmi_repute;
delete from gimmi_v156_private.flags where key = 'outside_reviews';
