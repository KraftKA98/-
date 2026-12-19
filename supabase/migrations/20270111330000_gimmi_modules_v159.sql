-- ГИММИ 159.2 (AUDIT-022): реестр модулей базы и покрытие удаления аккаунта.
-- 1. gimmi_core.modules — каждая прикладная схема с предметной областью и способом удаления данных
--    пользователя: purge — строки удаляет hochu_deletion_private.purge по столбцам пользователя;
--    cascade — строки уходят каскадом от auth.users или от удаляемых строк; service — служебные записи
--    самого удаления; none — личных данных нет. Новая схема без строки в реестре не проходит тест в CI.
-- 2. hochu_deletion_private.app_table() читает реестр вместо списка схем в теле функции. Набор таблиц
--    тот же (девять схем purge + таблицы public) — проверяется тестом modules_v159_test.sql.
-- 3. gimmi_core.personal_exceptions — столбцы с id пользователя, которые сознательно не удаляются
--    вместе с аккаунтом, с причиной. Всё прочее должно быть покрыто (тест deletion coverage).
-- 4. Фото: отпечатки и отметки проверки фото (gimi_v147_private) удаляются вместе с аккаунтом
--    владельца — внешний ключ на auth.users с каскадом (раньше оставались после удаления).
-- Переименование схем по предметным областям — отдельными шагами, с обёртками для старых имён.

create schema if not exists gimmi_core;
revoke all on schema gimmi_core from public, anon, authenticated;

create table if not exists gimmi_core.modules (
  schema_name text primary key,
  domain text not null check (domain in ('core', 'market', 'deal', 'chat', 'moderation', 'notify', 'billing', 'ops', 'analytics', 'legal', 'test')),
  deletion text not null check (deletion in ('purge', 'cascade', 'service', 'none')),
  title text not null default '' check (char_length(title) <= 200),
  created_at timestamptz not null default now()
);
comment on table gimmi_core.modules is 'ГИММИ 159 (AUDIT-022): реестр прикладных схем — предметная область и способ удаления данных пользователя';

create table if not exists gimmi_core.personal_exceptions (
  table_name text not null,
  column_name text not null,
  reason text not null check (char_length(reason) between 10 and 300),
  primary key (table_name, column_name)
);
comment on table gimmi_core.personal_exceptions is 'ГИММИ 159 (AUDIT-022): столбцы с id пользователя, которые не удаляются вместе с аккаунтом, и почему';

alter table gimmi_core.modules enable row level security;
alter table gimmi_core.personal_exceptions enable row level security;
revoke all on gimmi_core.modules, gimmi_core.personal_exceptions from public, anon, authenticated;

insert into gimmi_core.modules (schema_name, domain, deletion, title) values
  ('public', 'core', 'cascade', 'Основные таблицы: желания, предложения, сделки, сообщения, профили'),
  ('gimi_private', 'core', 'cascade', 'Служебные данные ядра'),
  ('gimmi_pure', 'core', 'cascade', 'Чистые функции и справочники'),
  ('gimi_launch_private', 'core', 'cascade', 'Ограничения частоты'),
  ('gimi_v144_private', 'core', 'cascade', 'Двухфакторный вход'),
  ('gimi_buyer_private', 'market', 'cascade', 'Лимиты публикаций покупателя'),
  ('gimi_same_private', 'market', 'cascade', '«Хочу то же»'),
  ('gimi_v117_private', 'market', 'cascade', 'Альтернативы, итоги закрытия, доставка'),
  ('gimi_v122_private', 'market', 'cascade', 'Цена за единицу'),
  ('gimi_v124_private', 'market', 'cascade', 'Версии предложений'),
  ('gimi_v126_private', 'market', 'cascade', 'Идеи'),
  ('gimi_v145_private', 'market', 'cascade', 'Корпоративные закупки'),
  ('gimi_v146_private', 'market', 'cascade', 'Выгрузки и ссылки'),
  ('gimi_v148_private', 'market', 'cascade', 'Магазины: подбор товаров'),
  ('gimmi_market', 'market', 'cascade', 'Рынок: напоминания и группы'),
  ('gimmi_trade157_private', 'market', 'cascade', 'Обмен с доплатой'),
  ('gimmi_v151_biz', 'market', 'cascade', 'Интеграции с CRM и учётом'),
  ('gimmi_v151_stars', 'market', 'cascade', '«Вместе дешевле»'),
  ('gimmi_v156_private', 'market', 'cascade', 'Подсказки автору, причины выбора, скорость ответа'),
  ('hochu_auction_private', 'market', 'purge', 'Торги'),
  ('hochu_crowd_media_private', 'market', 'cascade', 'Фото совместных покупок'),
  ('hochu_growth_private', 'market', 'purge', 'Магазины, рекомендации, квитанции'),
  ('hochu_kindness_private', 'market', 'purge', 'Добрые дела'),
  ('hochu_lifetime_private', 'market', 'cascade', 'Срок жизни желаний'),
  ('hochu_saved_seller_private', 'market', 'cascade', 'Избранные продавцы'),
  ('hochu_search_private', 'market', 'purge', 'Сохранённые поиски'),
  ('hochu_service_private', 'market', 'purge', 'Обращения в поддержку'),
  ('hochu_social_private', 'market', 'purge', 'Соцсеть и бизнес-мониторинг'),
  ('hochu_trade_private', 'market', 'cascade', 'Порог цены, голосовые'),
  ('gimi_journey_private', 'deal', 'cascade', 'Напоминания по сделкам'),
  ('gimi_meet_private', 'deal', 'cascade', '«Идём вместе»'),
  ('gimi_v119_private', 'deal', 'cascade', 'Наличие и условия сделки'),
  ('gimi_v120_private', 'deal', 'cascade', 'Команда продавца в сделке'),
  ('gimi_v123_private', 'deal', 'cascade', 'Помощь по сделке'),
  ('gimmi_v151_demand', 'deal', 'cascade', 'Документы и гарантии'),
  ('hochu_workspace_private', 'deal', 'purge', 'Этапы сделки, блокировки'),
  ('gimi_v125_private', 'chat', 'cascade', 'Несколько товаров в сообщении'),
  ('hochu_calls_private', 'chat', 'cascade', 'Звонки и телефоны'),
  ('hochu_comfort_private', 'chat', 'cascade', 'Ответы, закрепы, история цены'),
  ('hochu_questions_private', 'chat', 'purge', 'Вопросы к желанию'),
  ('gimi_v147_private', 'moderation', 'cascade', 'Проверка фото'),
  ('gimmi_v151_safety', 'moderation', 'cascade', 'Безопасность объявлений и чата'),
  ('gimmi_v151_trust', 'moderation', 'cascade', 'Доверие к продавцу'),
  ('gimi_v143_private', 'notify', 'cascade', 'Напоминание «скоро закроется»'),
  ('gimmi_mail157_private', 'notify', 'cascade', 'Очередь писем'),
  ('gimmi_mailpref157_private', 'notify', 'cascade', 'Настройки писем'),
  ('hochu_guidance_private', 'billing', 'purge', 'Тарифы, заказы, подсказки'),
  ('gimmi_ctl157_private', 'ops', 'none', 'Панель владельца'),
  ('gimmi_ops_v151', 'ops', 'none', 'Диспетчер фоновых задач'),
  ('gimmi_outbox', 'ops', 'none', 'Побочные действия записи (очередь)'),
  ('gimmi_own157_private', 'ops', 'none', 'Лимиты тарифа'),
  ('gimmi_core', 'ops', 'none', 'Реестр модулей'),
  ('gimmi_v151_insight', 'analytics', 'cascade', 'Интерес к предложениям'),
  ('gimmi_v157_private', 'legal', 'cascade', 'Согласия и редакции документов'),
  ('gimmi_v158_private', 'legal', 'cascade', 'Архив согласий и заказов'),
  ('hochu_deletion_private', 'legal', 'service', 'Удаление аккаунтов: очередь и квитанции'),
  ('hochu_test', 'test', 'none', 'Проверочные таблицы')
on conflict (schema_name) do update set domain = excluded.domain, deletion = excluded.deletion, title = excluded.title;

insert into gimmi_core.personal_exceptions (table_name, column_name, reason) values
  ('gimmi_v156_private.card_views', 'admin_id', 'Журнал просмотров карточек администраторами: кто из администраторов смотрел данные — обязательный след проверки'),
  ('hochu_deletion_private.jobs', 'user_id', 'Квитанция удаления аккаунта: хранится 30 дней, затем удаляется задачей hochu-deletion-receipts-v31'),
  ('hochu_deletion_private.markers', 'user_id', 'Служебная отметка процесса удаления аккаунта, удаляется вместе с квитанцией'),
  ('hochu_test.buyers', 'buyer_id', 'Проверочная схема без реальных данных'),
  ('hochu_test.confirmations', 'buyer_id', 'Проверочная схема без реальных данных'),
  ('hochu_test.snapshot_guard_103', 'buyer_id', 'Проверочная схема без реальных данных')
on conflict (table_name, column_name) do update set reason = excluded.reason;

-- Таблицы удаления — по реестру (тот же набор, что был записан в теле функции).
create or replace function hochu_deletion_private.app_table(p_rel oid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where c.oid = p_rel and c.relkind = 'r'
      and (exists (select 1 from gimmi_core.modules m where m.schema_name = n.nspname and m.deletion = 'purge')
           or n.nspname = 'public' and (c.relname like 'hochu_%' or c.relname in
             ('profiles', 'requests', 'offers', 'messages', 'deals', 'notifications', 'seller_reviews', 'seller_subscriptions', 'saved_searches', 'saved_sellers'))))
$$;

-- Отпечатки и отметки фото уходят вместе с аккаунтом владельца (сирот на момент миграции нет; если есть — миграция остановится).
alter table gimi_v147_private.prints drop constraint if exists prints_owner_fk_v159;
alter table gimi_v147_private.prints add constraint prints_owner_fk_v159 foreign key (owner_id) references auth.users(id) on delete cascade not valid;
alter table gimi_v147_private.prints validate constraint prints_owner_fk_v159;
alter table gimi_v147_private.marks drop constraint if exists marks_owner_fk_v159;
alter table gimi_v147_private.marks add constraint marks_owner_fk_v159 foreign key (owner_id) references auth.users(id) on delete cascade not valid;
alter table gimi_v147_private.marks validate constraint marks_owner_fk_v159;

-- Проверка покрытия для CI и панели владельца: схемы вне реестра и столбцы с id пользователя без способа удаления.
create or replace function gimmi_core.deletion_gaps()
returns table (kind text, object text)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive sys(nspname) as (
    values ('auth'), ('storage'), ('extensions'), ('cron'), ('net'), ('vault'), ('realtime'), ('graphql'), ('graphql_public'),
           ('pgsodium'), ('pgsodium_masks'), ('supabase_functions'), ('supabase_migrations'), ('pgbouncer'), ('information_schema')
  ), app as (
    select n.oid, n.nspname from pg_catalog.pg_namespace n
    where n.nspname not like 'pg\_%' and n.nspname not in (select nspname from sys)
  ), base as (
    select c.oid from pg_catalog.pg_class c
    where c.relkind in ('r', 'p') and (hochu_deletion_private.app_table(c.oid) or c.oid = 'auth.users'::regclass)
  ), bound(oid) as (
    select oid from base
    union
    select con.conrelid from pg_catalog.pg_constraint con join bound b on b.oid = con.confrelid
    where con.contype = 'f' and con.confdeltype = 'c'
  ), cols as (
    select c.oid as rel, a.attnum, app.nspname || '.' || c.relname as tbl, a.attname::text as col
    from app join pg_catalog.pg_class c on c.relnamespace = app.oid
    join pg_catalog.pg_attribute a on a.attrelid = c.oid
    where c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped and a.atttypid = 'uuid'::regtype
      and a.attname in ('user_id', 'owner_id', 'buyer_id', 'seller_id', 'sender_id', 'author_id', 'actor_id', 'admin_id', 'creator_id',
                        'recipient_id', 'referrer_id', 'payer_id', 'opened_by', 'user_low', 'user_high', 'reporter_id', 'other_id',
                        'employee_id', 'member_id', 'invitee_id', 'inviter_id', 'viewer_id', 'follower_id', 'blocked_id', 'blocker_id',
                        'recipient', 'profile_id', 'account_id', 'moderator_id', 'client_id', 'customer_id', 'partner_id', 'participant_id')
  )
  select 'schema', app.nspname::text from app where not exists (select 1 from gimmi_core.modules m where m.schema_name = app.nspname)
  union all
  select 'column', x.tbl || '.' || x.col from cols x
  where not hochu_deletion_private.app_table(x.rel)
    and not exists (select 1 from pg_catalog.pg_constraint con
                    where con.contype = 'f' and con.conrelid = x.rel and con.conkey = array[x.attnum]
                      and con.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass) and con.confdeltype in ('c', 'n', 'd'))
    and x.rel not in (select oid from bound)
    and not exists (select 1 from gimmi_core.personal_exceptions e where e.table_name = x.tbl and e.column_name = x.col)
  union all
  select 'registry', m.schema_name from gimmi_core.modules m where not exists (select 1 from app where app.nspname = m.schema_name)
  order by 1, 2
$$;

revoke all on all functions in schema gimmi_core from public, anon, authenticated;
grant usage on schema gimmi_core to service_role;
grant execute on function gimmi_core.deletion_gaps() to service_role;
