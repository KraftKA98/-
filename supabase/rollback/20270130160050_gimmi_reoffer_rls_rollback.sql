-- Возврат только флагов трёх таблиц; доступ к схеме закрыт как до миграции.
-- Не применять отдельно, если владельцем были впоследствии добавлены политики/выданы права.
set local lock_timeout = '2s';
alter table gimmi_reoffer.stock disable row level security;
alter table gimmi_reoffer.seen disable row level security;
alter table gimmi_reoffer.sent disable row level security;
