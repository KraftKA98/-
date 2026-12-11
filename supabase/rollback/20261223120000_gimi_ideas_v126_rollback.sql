-- Откат Гими 126 — раздел «Идеи для Гими» (миграция 20261223120000_gimi_ideas_v126.sql).
-- Убирает только объекты этой миграции: функцию раздела, закрытую схему с таблицами идей, голосов, жалоб,
-- журнала и связей уведомлений, а также собственные записи в общих таблицах (уведомления об идеях и счётчики частоты).
-- ВНИМАНИЕ: вместе со схемой безвозвратно удаляются все идеи, голоса, жалобы и ответы администрации.
-- Если их нужно сохранить, сначала выгрузите таблицы gimi_v126_private.ideas, votes, reports, events.
-- Порядок: сначала вернуть прежнюю версию сайта (без ideas-v126.js), затем выполнить этот файл.
-- Повторный запуск безопасен.

-- Уведомления об идеях после отката вели бы в никуда: удаляются ровно те, что создал раздел (по таблице связей).
do $$
begin
  if to_regclass('gimi_v126_private.notices') is not null then
    delete from public.notifications n using gimi_v126_private.notices x where n.id = x.notification_id;
  end if;
end $$;

-- Счётчики ограничения частоты, заведённые разделом в общей таблице.
delete from gimi_launch_private.rate_windows
 where kind in ('idea_create_v126', 'idea_edit_v126', 'idea_vote_v126', 'idea_report_v126');

drop function if exists public.gimi_ideas_v126(text, jsonb);
drop schema if exists gimi_v126_private cascade;
