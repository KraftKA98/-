-- Откат 20270111620000_gimmi_jobs_v164: сверка миграций в CI снова потребует SUPABASE_ACCESS_TOKEN.
drop function if exists public.gimmi_applied_migrations();
