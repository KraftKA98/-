-- Откат Гими 120 (ответственный сотрудник магазина по сделке).
-- Порядок: 1) вернуть на сайт предыдущую версию (v119); 2) выполнить этот файл.
-- Данные назначений, права «назначать ответственных», рабочие имена и история назначений удаляются.
-- Сообщения, отправленные сотрудниками в диалогах сделок, остаются в переписке (их автор сохранён в самом сообщении);
-- отметки этапов, сделанные сотрудниками, остаются в истории сделки.
drop trigger if exists zz_team_chat_notice_v120 on public.messages;
drop trigger if exists zz_team_left_v120 on hochu_social_private.team;
drop function if exists public.gimi_deal_team_v120(text, jsonb);
drop schema if exists gimi_v120_private cascade;
delete from gimi_launch_private.rate_windows where kind in ('team_member_v120', 'team_assign_v120', 'team_step_v120');
