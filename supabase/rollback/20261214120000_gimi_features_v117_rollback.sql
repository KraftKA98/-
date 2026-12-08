-- Откат миграции 117 (альтернативы, доставка в совместных покупках, объединение желаний, итоги закрытия).
--
-- Безопасный порядок:
--   1) сначала вернуть прежний фронтенд (git revert коммита v117 в main и дождаться публикации GitHub Pages) —
--      старый интерфейс не обращается к новым функциям и столбцам;
--   2) затем выполнить ШАГ 1 этого файла: он отключает новые функции и триггеры, но НЕ удаляет данные пользователей;
--   3) ШАГ 2 (удаление данных) выполняется только отдельным осознанным решением и здесь закомментирован.
--
-- После ШАГА 1 желания, предложения, группы, сделки, квоты и уведомления работают как до миграции:
-- новые столбцы остаются со значениями по умолчанию и никем не читаются.

-- ───────── ШАГ 1. Отключить новое поведение, данные сохранить ─────────
drop trigger if exists zz_close_outcome_v117 on public.requests;
drop trigger if exists zz_delete_outcome_v117 on public.requests;
drop trigger if exists a_alt_guard_v117 on public.requests;
drop trigger if exists a_alt_guard_v117 on public.offers;

drop function if exists public.gimi_wish_match_v117(text, jsonb);
drop function if exists public.gimi_crowd_delivery_v117(text, jsonb);
drop function if exists public.gimi_close_comments_v117(date, date);
drop function if exists public.gimi_owner_close_stats_v117(date, date);
drop function if exists public.gimi_request_outcomes_v117(uuid);
drop function if exists public.gimi_request_close_v117(uuid, text, text);
drop function if exists public.gimi_request_alternatives_v117(uuid, text[], text);

-- Служебная схема с таблицами остаётся закрытой для клиентов (прав у anon и authenticated на неё нет).

-- ───────── ШАГ 2. Полное удаление данных v117 — только по отдельному решению ─────────
-- Удаляет выбор альтернатив, отметки альтернатив в предложениях, историю причин закрытия,
-- условия доставки, подтверждения и приглашения. Сами желания, предложения, группы и сделки не затрагиваются.
--
-- alter table public.offers drop constraint if exists offers_alternative_v117;
-- alter table public.offers drop column if exists alternative_diff, drop column if exists is_alternative;
-- alter table public.requests drop constraint if exists requests_alt_options_v117, drop constraint if exists requests_alt_note_v117;
-- alter table public.requests drop column if exists alt_note, drop column if exists alt_options;
-- drop schema if exists gimi_v117_private cascade;
