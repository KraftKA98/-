-- Откат ГИММИ 151 (CL-054): удаляет только индексы, добавленные миграцией 20270107122000. Данные не затрагиваются.
drop index if exists public.gimmi_crowd_deals_due_v151;
drop index if exists hochu_calls_private.gimmi_calls_created_v151;
drop index if exists gimmi_market.gimmi_watches_created_v151;
drop index if exists hochu_deletion_private.gimmi_deletion_jobs_open_v151;
drop index if exists hochu_deletion_private.gimmi_deletion_jobs_done_v151;
drop index if exists hochu_social_private.gimmi_recurring_due_v151;
