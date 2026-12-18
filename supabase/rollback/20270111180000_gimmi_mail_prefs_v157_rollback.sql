-- Откат 20270111180000_gimmi_mail_prefs_v157: убирает настройки писем, отписку и письма о вопросах.
drop function if exists public.gimmi_mail_v157(text, jsonb);
drop trigger if exists zz_mail_question_v157 on hochu_questions_private.questions;
drop trigger if exists aa_mail_prefs_v157 on gimmi_mail157_private.outbox;
delete from gimmi_mail157_private.outbox where kind in ('question', 'answer');
alter table gimmi_mail157_private.outbox drop constraint if exists outbox_kind_check;
alter table gimmi_mail157_private.outbox add constraint outbox_kind_check check (kind in ('offers', 'chosen'));
drop schema if exists gimmi_mailpref157_private cascade;
