-- Откат Гимми 139: убрать добавленные индексы и вернуть прежний текст правил чтения личных чатов.
drop index if exists gimi_buyer_private.publications_paid_order_fk_v139;
drop index if exists gimi_meet_private.consents_meet_fk_v139;
drop index if exists gimi_meet_private.meets_chosen_proposal_fk_v139;
drop index if exists gimi_meet_private.meets_repeat_of_fk_v139;
drop index if exists gimi_meet_private.next_subs_sent_meet_fk_v139;
drop index if exists gimi_meet_private.next_subs_source_meet_fk_v139;
drop index if exists gimi_meet_private.next_subs_user_fk_v139;
drop index if exists gimi_same_private.links_buyer_fk_v139;
drop index if exists gimi_v119_private.wait_answers_buyer_fk_v139;
drop index if exists gimi_v120_private.assignments_deal_fk_v139;
drop index if exists gimi_v120_private.assignments_employee_fk_v139;
drop index if exists gimi_v120_private.assignments_shop_fk_v139;
drop index if exists gimi_v120_private.member_settings_user_fk_v139;
drop index if exists gimi_v120_private.sent_employee_fk_v139;
drop index if exists gimi_v122_private.term_changes_decided_by_fk_v139;
drop index if exists gimi_v122_private.term_changes_proposed_by_fk_v139;
drop index if exists gimi_v126_private.events_actor_fk_v139;
drop index if exists gimi_v126_private.ideas_hidden_by_fk_v139;
drop index if exists gimi_v126_private.ideas_replied_by_fk_v139;
drop index if exists gimi_v126_private.reports_reviewed_by_fk_v139;
alter policy hochu_dc_v237_select on public.hochu_direct_chats_v237
  using ((auth.uid() = user_low) or (auth.uid() = user_high));
alter policy hochu_dm_v237_select on public.hochu_direct_messages_v237
  using (exists (select 1 from public.hochu_direct_chats_v237 c
                 where c.id = hochu_direct_messages_v237.chat_id
                   and (c.user_low = auth.uid() or c.user_high = auth.uid())));
