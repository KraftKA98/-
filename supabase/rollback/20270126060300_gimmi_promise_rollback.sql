-- Откат 20270126060300_gimmi_promise: обещания ответить, их напоминания и функция убираются. Уже пришедшие уведомления остаются.
delete from gimmi_ops_v151.tasks where name = 'gimmi-promise-remind';
drop function if exists public.gimmi_promise(uuid, text, timestamptz, text);
drop function if exists gimmi_market.promise_tick();
drop function if exists gimmi_market.promise_pause(uuid);
drop function if exists gimmi_market.promise_live(gimmi_market.promises);
drop table if exists gimmi_market.promises;
