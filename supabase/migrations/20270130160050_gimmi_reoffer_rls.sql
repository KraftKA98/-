-- Аудит 960: второй независимый замок на служебных таблицах повторных предложений.
-- Права не выдаём; политики не добавляем. SECURITY DEFINER функции владельца работают как прежде.
set local lock_timeout = '2s';
alter table gimmi_reoffer.stock enable row level security;
alter table gimmi_reoffer.seen enable row level security;
alter table gimmi_reoffer.sent enable row level security;
