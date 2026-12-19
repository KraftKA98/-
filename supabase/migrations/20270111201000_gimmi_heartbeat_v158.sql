-- ГИММИ 158 (AUDIT-016): «сердцебиение» диспетчера фоновых задач для внешней проверки доступности.
-- Отдаёт только возраст последнего такта gimmi_ops_v151 в минутах — без данных людей и без содержимого заданий.
-- Внешняя проверка (gimmi-health-v149.yml) считает сбоем молчание диспетчера дольше 30 минут.
-- Откат: supabase/rollback/20270111201000_gimmi_heartbeat_v158_rollback.sql.

create or replace function public.gimmi_heartbeat_v158()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tick_age_min', (select round(extract(epoch from clock_timestamp() - s.last_tick_at) / 60)::int from gimmi_ops_v151.state s where s.id),
    'at', date_trunc('minute', clock_timestamp()))
$$;
revoke all on function public.gimmi_heartbeat_v158() from public, anon, authenticated;
grant execute on function public.gimmi_heartbeat_v158() to anon, authenticated;
comment on function public.gimmi_heartbeat_v158() is 'ГИММИ 158: возраст последнего такта диспетчера (минуты) для внешнего мониторинга.';
