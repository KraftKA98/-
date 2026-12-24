-- Откат 20270111890000: подбор по специализации и её хранение в аккаунте. Сохранённые специализации удаляются.
delete from gimmi_ops_v151.tasks where name = 'gimmi-match-meaning';
drop function if exists public.gimmi_match_feed(), public.gimmi_seller_about(text), public.gimmi_match_save(text, jsonb), public.gimmi_match_pending(text, integer);
drop schema if exists gimmi_match cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_match';
delete from gimmi_v156_private.flag_log where key in ('match_feed', 'match_meaning');
delete from gimmi_v156_private.flags where key in ('match_feed', 'match_meaning');
