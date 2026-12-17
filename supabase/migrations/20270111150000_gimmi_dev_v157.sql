-- ГИММИ 157.6 (CL2-DEV-01): PRO-оповещения и окончание PRO — задачами диспетчера базы, а не расписанием GitHub.
-- Расписания GitHub срабатывали в 50–100 раз реже плана (PRO-оповещения 1–2 раза в сутки вместо 96).
-- Диспетчер (pg_cron → gimmi_ops_v151.dispatch, раз в минуту) вызывает те же функции без сети и без сервисного ключа.
-- Функции hochu_pro_*_batch проверяют роль service_role по claims запроса: задача ставит её только на время вызова
-- (set_config(..., true) — до конца транзакции задачи) и сразу снимает. Вызвать обёртки могут только владелец и диспетчер.
-- Workflow GitHub остаются с ручным запуском (на случай проверки), расписания у них сняты в том же выпуске.

create or replace function gimmi_ops_v151.task_pro_alerts_v157()
returns jsonb language plpgsql set search_path = '' as $$
declare v jsonb; v_prev text := pg_catalog.current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.hochu_pro_alert_batch_v192(250);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_prev, ''), true);
  return v;
end $$;

create or replace function gimmi_ops_v151.task_pro_expiry_v157()
returns jsonb language plpgsql set search_path = '' as $$
declare v jsonb; v_prev text := pg_catalog.current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.hochu_pro_expiry_batch_v193(100);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_prev, ''), true);
  return v;
end $$;

revoke all on function gimmi_ops_v151.task_pro_alerts_v157() from public, anon, authenticated;
revoke all on function gimmi_ops_v151.task_pro_expiry_v157() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, description)
values ('hochu-pro-alerts-v157', 'gimmi_ops_v151.task_pro_alerts_v157()', interval '15 minutes', 40, true,
        'PRO-оповещения продавцам (было расписание GitHub hochu-pro-alerts-v192)'),
       ('hochu-pro-expiry-v157', 'gimmi_ops_v151.task_pro_expiry_v157()', interval '1 day', 60, true,
        'Окончание PRO и напоминания (было расписание GitHub hochu-pro-expiry-v193)')
on conflict (name) do nothing;
