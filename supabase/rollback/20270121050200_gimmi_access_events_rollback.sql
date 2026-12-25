-- Откат 20270121050200: события безопасности аккаунта. Уже показанные уведомления остаются в колокольчике как обычные;
-- просьбы снять вход с кодом и счётчик попыток проверки пароля удаляются вместе с таблицами.
drop trigger if exists gimmi_access_users on auth.users;
drop trigger if exists gimmi_access_factors on auth.mfa_factors;
drop trigger if exists gimmi_access_identities on auth.identities;
delete from gimmi_ops_v151.jobs where kind in ('outbox:account', 'access:mfa_reset') and status in ('pending', 'failed', 'running');
delete from gimmi_ops_v151.handlers where kind in ('outbox:account', 'access:mfa_reset');
drop function if exists public.gimmi_mfa_reset(text, jsonb), public.gimmi_password_check(text);
drop function if exists gimmi_access.mfa_reset_run(jsonb), gimmi_access.notify(jsonb), gimmi_access.capture(),
  gimmi_access.enqueue(uuid, text, jsonb), gimmi_access.mask(text);
drop table if exists gimmi_access.mfa_resets, gimmi_access.password_checks;
