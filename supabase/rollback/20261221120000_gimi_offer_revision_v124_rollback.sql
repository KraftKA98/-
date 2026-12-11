/* Откат Гими v124 (серверная часть): убирает только учёт версий предложений и отметки просмотра.
   Порядок: сначала вернуть прежнюю версию сайта (без updated-v124.js), затем выполнить этот файл.
   Сайт v124 без этой функции продолжает работать: отметка «Предложение обновлено» просто не показывается
   (модуль видит, что функции нет, и больше её не вызывает до перезагрузки страницы).
   Данные прежних версий не затрагиваются: предложения, сделки и их снимки условий, наличие (v119), история условий (v54),
   продления срока цены остаются как были. Удаляются только версии, журнал снимков и отметки просмотра v124.
   Повторное применение миграции после отката снова заведёт версию 1 для всех предложений и отметит их просмотренными. */
drop trigger if exists zz_offer_revision_v124 on public.offers;
drop trigger if exists zz_offer_revision_v124 on public.offer_images;
drop trigger if exists zz_offer_revision_v124 on hochu_trade_private.renewals;
drop trigger if exists zz_offer_revision_v124 on gimi_v119_private.availability;
drop function if exists public.gimi_offer_updates_v124(text, jsonb);
drop function if exists gimi_v124_private.on_offer();
drop function if exists gimi_v124_private.on_related();
drop function if exists gimi_v124_private.rebase(text[]);
drop function if exists gimi_v124_private.touch(uuid, boolean);
drop function if exists gimi_v124_private.terms(uuid);
drop function if exists gimi_v124_private.as_uuid(text);
drop table if exists gimi_v124_private.views;
drop table if exists gimi_v124_private.history;
drop table if exists gimi_v124_private.revisions;
drop schema if exists gimi_v124_private;
delete from gimi_launch_private.rate_windows where kind = 'offer_seen_v124';
