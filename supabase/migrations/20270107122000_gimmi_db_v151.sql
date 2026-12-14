-- ГИММИ 151 (CL-054): безопасная оптимизация структуры базы. Полный отчёт ревизии — supabase/DB_REVIEW_V151.md,
-- то, что требует одобрения владельца (удаление дублей индексов, чистка журналов, отзыв EXECUTE и т. п.), —
-- supabase/APPROVAL_V151.md. Здесь ничего не удаляется: только недостающие индексы (if not exists), откат — drop index.
--
-- Что проверено и НЕ потребовало изменений (по данным рабочего проекта на 14.12.2026):
--   * советник производительности: auth_rls_initplan — 0, multiple_permissive_policies — 0, unindexed_foreign_keys — 0
--     (исправлено ещё в v139); в политиках нет «голых» auth.uid()/auth.jwt()/функций без аргументов — все обёрнуты (select …);
--   * внешних ключей без индекса — 0, таблиц без первичного ключа — 0, таблиц без RLS в прикладных схемах — 0.
--
-- Индексы под фоновые проверки, которые раз в минуту / 5 минут перебирают таблицы по условию без подходящего индекса.
-- Таблицы сейчас маленькие, поэтому выигрыш сегодня незаметен (планировщик выберет полный просмотр); индексы нужны,
-- чтобы стоимость этих ежеминутных проверок не росла вместе с таблицами. Все частичные — почти не занимают места.
do $$ begin
  -- Совместные покупки: SELECT … WHERE status='confirming' AND confirmation_deadline<=now() ORDER BY confirmation_deadline, id
  -- LIMIT 100 FOR UPDATE SKIP LOCKED (public.hochu_crowd_expire_batch_v215, каждую минуту).
  if to_regclass('public.hochu_crowd_deals_v210') is not null then
    create index if not exists gimmi_crowd_deals_due_v151 on public.hochu_crowd_deals_v210 (confirmation_deadline, id)
      where status = 'confirming';
  end if;
  -- Звонки: DELETE … WHERE created_at < clock_timestamp() - 30 days (hochu_calls_private.clean, каждую минуту).
  if to_regclass('hochu_calls_private.calls') is not null then
    create index if not exists gimmi_calls_created_v151 on hochu_calls_private.calls (created_at);
  end if;
  -- Рынок: DELETE … WHERE created_at < now() - 90 days и соединение по c.created_at >= w.created_at (gimmi_market.tick, каждую минуту).
  if to_regclass('gimmi_market.watches') is not null then
    create index if not exists gimmi_watches_created_v151 on gimmi_market.watches (created_at);
  end if;
  -- Удаление аккаунтов: захват задания WHERE stage<>'done' AND lease_until<now() ORDER BY created_at
  -- (hochu_deletion_private.worker, вызывается серверной функцией каждую минуту) и чистка квитанций stage='done'.
  if to_regclass('hochu_deletion_private.jobs') is not null then
    create index if not exists gimmi_deletion_jobs_open_v151 on hochu_deletion_private.jobs (created_at) where stage <> 'done';
    create index if not exists gimmi_deletion_jobs_done_v151 on hochu_deletion_private.jobs (finished_at) where stage = 'done';
  end if;
  -- Регулярные покупки: WHERE enabled AND next_at<=now() ORDER BY next_at LIMIT 100 (hochu_social_private.tick, раз в 5 минут).
  if to_regclass('hochu_social_private.recurring') is not null then
    create index if not exists gimmi_recurring_due_v151 on hochu_social_private.recurring (next_at) where enabled;
  end if;
end $$;
