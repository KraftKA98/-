-- Откат 164.2.2. Возвращаются индекс и прежнее состояние RLS.
-- irreversible: задания pg_cron (п. 116) и схема hochu_test (п. 138) не восстанавливаются — задания выполняет диспетчер
-- gimmi_ops_v151, схема была пустой и не использовалась; её описание есть в supabase/schema/baseline-v150.1.sql.
create index if not exists bids_seller_idx_v156 on gimmi_pure.bids (seller);
drop index if exists gimi_v147_private.marks_owner_idx;
alter table gimmi_ctl157_private.concierge_log disable row level security;
alter table gimmi_mail157_private.outbox disable row level security;
alter table gimmi_mailpref157_private.prefs disable row level security;
alter table gimmi_own157_private.settings disable row level security;
alter table gimmi_trade157_private.estimates disable row level security;
alter table gimmi_trade157_private.wishes disable row level security;
alter table gimmi_v157_private.guest_view_rate disable row level security;
