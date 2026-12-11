-- Откат Гими 125 («Ответить на несколько», серверная часть).
-- Порядок: 1) вернуть прежнюю версию сайта (без multireply-v125.js и features-v125.css); 2) выполнить этот файл.
-- Сайт v125 без этой функции продолжает работать: действие «Ответить на несколько» скрывается, а уже отправленные
-- структурированные ответы показываются обычным текстом («Ответ на 3 сообщения: 1) … 2) …»).
-- Данные прежних версий не затрагиваются: сами сообщения остаются в переписке как обычные сообщения с тем же текстом,
-- метки отправки v54 (hochu_comfort_private.sends) и v120 (gimi_v120_private.sent) остаются.
-- Удаляется только связь «исходное сообщение → ответ» (цитаты у таких сообщений больше не показываются).
drop trigger if exists gimi_multi_v125_deleted on public.messages;
drop trigger if exists gimi_multi_v125_deleted on public.hochu_direct_messages_v237;
drop function if exists public.gimi_multi_reply_v125(text, jsonb);
drop function if exists gimi_v125_private.message_deleted();
drop function if exists gimi_v125_private.as_uuid(text);
drop table if exists gimi_v125_private.items;
drop table if exists gimi_v125_private.multi;
drop schema if exists gimi_v125_private;
