-- Гимми 139 — скорость базы, поведение сайта не меняется.
-- 1) Индексы на внешние ключи, у которых не было покрывающего индекса (замечание Supabase «Unindexed foreign keys»).
-- 2) Правила чтения личных чатов: auth.uid() → (select auth.uid()), чтобы пользователь определялся
--    один раз на запрос, а не для каждой строки («Auth RLS Initialization Plan»). Условия доступа те же.
-- Откат: supabase/rollback/20261229120000_gimmi_fk_indexes_rls_v139_rollback.sql
create index if not exists publications_paid_order_fk_v139 on gimi_buyer_private.publications (paid_order_id);
create index if not exists consents_meet_fk_v139 on gimi_meet_private.consents (meet_id);
create index if not exists meets_chosen_proposal_fk_v139 on gimi_meet_private.meets (chosen_proposal_id);
create index if not exists meets_repeat_of_fk_v139 on gimi_meet_private.meets (repeat_of);
create index if not exists next_subs_sent_meet_fk_v139 on gimi_meet_private.next_subs (sent_meet_id);
create index if not exists next_subs_source_meet_fk_v139 on gimi_meet_private.next_subs (source_meet_id);
create index if not exists next_subs_user_fk_v139 on gimi_meet_private.next_subs (user_id);
create index if not exists links_buyer_fk_v139 on gimi_same_private.links (buyer_id);
create index if not exists wait_answers_buyer_fk_v139 on gimi_v119_private.wait_answers (buyer_id);
create index if not exists assignments_deal_fk_v139 on gimi_v120_private.assignments (deal_id);
create index if not exists assignments_employee_fk_v139 on gimi_v120_private.assignments (employee_id);
create index if not exists assignments_shop_fk_v139 on gimi_v120_private.assignments (shop_id);
create index if not exists member_settings_user_fk_v139 on gimi_v120_private.member_settings (user_id);
create index if not exists sent_employee_fk_v139 on gimi_v120_private.sent (employee_id);
create index if not exists term_changes_decided_by_fk_v139 on gimi_v122_private.term_changes (decided_by);
create index if not exists term_changes_proposed_by_fk_v139 on gimi_v122_private.term_changes (proposed_by);
create index if not exists events_actor_fk_v139 on gimi_v126_private.events (actor_id);
create index if not exists ideas_hidden_by_fk_v139 on gimi_v126_private.ideas (hidden_by);
create index if not exists ideas_replied_by_fk_v139 on gimi_v126_private.ideas (replied_by);
create index if not exists reports_reviewed_by_fk_v139 on gimi_v126_private.reports (reviewed_by);

alter policy hochu_dc_v237_select on public.hochu_direct_chats_v237
  using (((select auth.uid()) = user_low) or ((select auth.uid()) = user_high));
alter policy hochu_dm_v237_select on public.hochu_direct_messages_v237
  using (exists (select 1 from public.hochu_direct_chats_v237 c
                 where c.id = hochu_direct_messages_v237.chat_id
                   and (c.user_low = (select auth.uid()) or c.user_high = (select auth.uid()))));
