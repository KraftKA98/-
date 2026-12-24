-- ГИММИ 164.3.3 (аудит, п. 200): причина жалобы «пользователю нет 18 лет».
-- Порядок действий модератора — docs/moderation-minor-v164.md.
alter table public.hochu_reports drop constraint if exists hochu_reports_reason_check;
alter table public.hochu_reports add constraint hochu_reports_reason_check
  check (reason = any (array['spam','fraud','prohibited','abuse','other','prepay','offsite','underage']));
