# ГИММИ 151 — что требует одобрения владельца (CL-053, CL-054)

Здесь то, что НЕ применено автоматически: удаление, чистка, отзыв прав. Исключение — D1 (переключение задач),
применённое при выпуске 151 (см. пометку в пункте).
Данные сняты с рабочего проекта 14.12.2026 только чтением. Команды выполняются в SQL Editor Supabase от `postgres`.
Перед каждым пунктом — проверка «как проверить», после — команда отката. Порядок не важен, кроме пункта D1.

## D. Диспетчер фоновых задач

### D1. Переключить 14 задач pg_cron на диспетчер — миграция `20270107129000_gimmi_ops_switch_v151.sql`
> **Применено 14.12.2026 при выпуске 151** (CL-053 утверждён, проверки «до» пройдены: 15 проходов диспетчера подряд
> `succeeded`, 21–195 мс). Пункт оставлен здесь ради описания риска и команды отката — откатить можно в любой момент.

* **Что.** Выключает (не удаляет) 14 задач pg_cron (`cron.alter_job(jobid, active := false)`) и включает их двойники в
  `gimmi_ops_v151.tasks`. Задача pg_cron `gimmi-health-v149` остаётся в cron (сторож сайта не должен зависеть от диспетчера).
* **Зачем.** 9 841 → 1 728 запусков pg_cron в сутки (расчёт по расписанию), журнал ошибок и повторов, уведомления
  администраторам, «Повторить/выключить» в админке.
* **Риск.** Если диспетчер сломается, остановятся все 14 задач сразу (раньше — по одной). Смягчение: ошибки и прерывания
  приходят уведомлением администраторам; вкладка «Фоновые задачи» показывает пульс; откат — одна команда.
  Переключение само отказывается работать, если задача `gimmi-dispatch-v151` не создана или выключена, и не трогает
  задачу, чья команда в `cron.job` изменилась после переноса.
* **Как проверить до.** После миграции 121000 подождать 2–3 минуты:
  `select last_tick_at, last_summary from gimmi_ops_v151.state;` — проход раз в минуту;
  `select status, return_message from cron.job_run_details where jobid = (select jobid from cron.job where jobname='gimmi-dispatch-v151') order by runid desc limit 5;` — `succeeded`.
* **Как проверить после.** Через 10 минут: `select name, last_status, last_error, runs from gimmi_ops_v151.tasks order by name;`
  — у минутных задач `runs` ≈ 10, статус `ok`; `select jobname, active from cron.job order by jobid;` — активны только
  `gimmi-health-v149` и `gimmi-dispatch-v151`.
* **Применение.** Файл `supabase/migrations/20270107129000_gimmi_ops_switch_v151.sql` (последним из миграций 151).
* **Откат.** Файл `supabase/rollback/20270107129000_gimmi_ops_switch_v151_rollback.sql` — включает обратно ровно те
  задачи pg_cron, которые были выключены (их jobid записаны в `gimmi_ops_v151.switches`), и выключает двойники.

### D2. Ограничение: тайм-аут отдельной задачи «мягкий»
PostgreSQL не позволяет перезапустить `statement_timeout` внутри процедуры, поэтому зависшую задачу диспетчер не может
прервать сам. Что есть: ожидание чужих блокировок ограничено тайм-аутом задачи (`lock_timeout`), проход не берёт новые
задачи после 50 с, общий тайм-аут сервера прерывает весь проход, а захваченная задача остаётся в состоянии `running` и
при следующем проходе помечается «прервана» с уведомлением. На сегодня самая долгая задача шла 1,6 с (`gimmi-watch-v149`,
максимум за 3 дня по `cron.job_run_details`). Одобрения не требует — для сведения.

## A. Оптимизация базы — не применено

### A1. Почти-дубль индексов на `public.hochu_direct_messages_v237`
* **Что.** `hochu_dm_v237_chat_time_idx (chat_id, created_at DESC, id)` и `chat_direct_history_v37_idx (chat_id, created_at DESC, id DESC)`.
* **Почему не удалено.** Это не точный дубль: порядок по `id` разный, и оба читаются (1 123 и 191 раз с 03.11).
  Таблица маленькая (4 строки), выигрыш — один небольшой индекс на запись сообщения.
* **Рекомендация.** Не трогать сейчас. Если удалять — `chat_direct_history_v37_idx`, после проверки, что запросы
  истории личных сообщений сортируют по `created_at desc, id` (а не `id desc`).
* **Как проверить.** `select indexrelname, idx_scan from pg_stat_user_indexes where relname='hochu_direct_messages_v237';`
  неделю после удаления — нет роста `seq_scan` у таблицы, история чатов открывается.
* **Применение.** `drop index concurrently if exists public.chat_direct_history_v37_idx;`
* **Откат.** `create index concurrently if not exists chat_direct_history_v37_idx on public.hochu_direct_messages_v237 (chat_id, created_at desc, id desc);`

### A2. Почти-дубль индексов на `public.notifications (question_id)`
* **Что.** `g62_fk_4c97d187763dbc4e (question_id)` и частичный `notifications_question_idx (question_id) where question_id is not null`.
  Оба ни разу не читались. Для проверки внешнего ключа (`question_id = $1`) достаточно частичного.
* **Риск.** Минимальный; при удалении вопроса проверка внешнего ключа пойдёт по частичному индексу.
* **Применение.** `drop index concurrently if exists public.g62_fk_4c97d187763dbc4e;`
* **Откат.** `create index concurrently if not exists g62_fk_4c97d187763dbc4e on public.notifications (question_id);`
* **Как проверить.** `explain select 1 from public.notifications where question_id = '00000000-0000-0000-0000-000000000001';` — `Index Only Scan using notifications_question_idx` (проверено на стенде после удаления дубля с `enable_seqscan=off`).

### A3. Чистка журнала pg_cron `cron.job_run_details` (48 МБ, 161 458 строк старше 7 дней)
* **Что.** Подготовлена задача диспетчера `gimmi-cron-log-cleanup-v151` (функция `gimmi_ops_v151.cron_log_cleanup()`),
  ВЫКЛЮЧЕНА. Раз в сутки в 03:41 UTC удаляет записи старше 7 дней порциями по 50 000.
* **Зачем.** Журнал — больше половины базы (85 МБ). После D1 он будет расти на ~1 700 строк в сутки вместо ~9 800.
* **Риск.** Удалённые строки журнала не восстановить (это только история запусков, данных сайта там нет). Место на диске
  освобождается для повторного использования, но файл таблицы не сжимается (`VACUUM FULL` может только владелец таблицы —
  `supabase_admin`).
* **Как проверить.** `select count(*), pg_size_pretty(pg_total_relation_size('cron.job_run_details')) from cron.job_run_details;`
  до и через сутки; `select last_status, last_error from gimmi_ops_v151.tasks where name='gimmi-cron-log-cleanup-v151';`.
* **Применение.** `update gimmi_ops_v151.tasks set enabled = true where name = 'gimmi-cron-log-cleanup-v151';`
  (или кнопка «Включить» во вкладке «Фоновые задачи» владельцем).
* **Откат.** `update gimmi_ops_v151.tasks set enabled = false where name = 'gimmi-cron-log-cleanup-v151';` (удалённое не вернуть).

### A4. `net._http_response` — чистка не нужна
pg_net сам удаляет ответы старше 6 часов (`pg_net.ttl = 6 hours`, видно в `pg_stat_statements`), в таблице 494 строки.
Удалять чаще нельзя: `gimmi_market.check_site()` читает ответ своего прошлого запроса (5 минут назад). Действий нет.

### A5. 56 неиспользуемых индексов (советник `unused_index`)
* **Что.** 39 из них обслуживают внешние ключи (их создали в v62/v139 по советнику `unindexed_foreign_keys`) — их
  удаление вернёт замечания советника и замедлит удаление родительских строк. 17 прочих — на почти пустых таблицах,
  вместе около 250 КБ: `next_subs_notice_v107, links_source_v108, closures_closed_at_v117, multi_context_v125,
  ideas_hidden_idx_v126, ideas_title_key_v126, ideas_tokens_v126, ideas_votes_idx_v126, marks_offer_v147, prints_hash_v147,
  prints_owner_v147, items_tsv_v148, service_ticket_queue_idx, social_posts_feed_idx, crowd_images_v43_idx,
  request_expiry_due_idx, saved_searches_categories_idx`.
* **Рекомендация.** Не удалять: таблицы пустые или из единиц строк, поэтому планировщик и не мог воспользоваться
  индексами; у части (например, `request_expiry_due_idx` для `expire_due`, `items_tsv_v148` для подбора магазинов)
  назначение очевидно и понадобится при росте. Вернуться к вопросу, когда в таблицах будут тысячи строк.
* **Если всё же удалять (по одному).** `drop index concurrently if exists <схема>.<имя>;` откат — `create index concurrently …`
  по определению из `select pg_get_indexdef('<схема>.<имя>'::regclass);`, снятому ДО удаления.

### A6. Отзыв EXECUTE у `SECURITY DEFINER` функций (советник: 18 для `anon`, 96 для `authenticated`)
* **Что выяснено.** Это RPC сайта: почти все вызываются клиентом (`*.js`) или серверными функциями, а проверки прав
  стоят внутри (`auth.uid()`, владелец, админ). Массовый отзыв сломает сайт — **не делать**.
* **Кандидаты на точечный отзыв у гостя (`anon`).** `hochu_crowd_price_v202`, `hochu_crowd_price_history_v203`: в коде
  сайта и серверных функций этого репозитория не вызываются, вызовов от `anon`/`authenticated` в `pg_stat_statements`
  с 03.11 нет (только от `postgres`). `hochu_is_admin` гостю всегда отвечает `false` — вреда нет, отзыв не обязателен.
  `gimi_push_hook_v67` вызывается от `anon` (14 раз) серверной функцией push и защищён секретом — оставить.
* **Риск.** Если функцию всё же зовёт старая версия страницы из кэша — гость получит ошибку в этом блоке.
* **Применение.** `revoke execute on function public.hochu_crowd_price_v202 from anon;`
  `revoke execute on function public.hochu_crowd_price_history_v203 from anon;`
  (если имя перегружено — указать аргументы, их покажет `select oid::regprocedure from pg_proc where proname='hochu_crowd_price_v202';`).
* **Откат.** `grant execute on function public.hochu_crowd_price_v202 to anon;` и то же для `_history_v203`.
* **Как проверить.** Гостем открыть «Совместные покупки» и карточку группы — без ошибок в консоли.

### A7. Тестовые механизмы в рабочей базе
* `hochu_test` — схема с 5 таблицами (все пустые) и 5 функциями-триггерами; на неё ничего вне схемы не ссылается.
  Архивирование = выгрузка (`pg_dump -n hochu_test`) и `drop schema hochu_test cascade` — **удаление, только по решению владельца**.
  Откат — восстановление из выгрузки. Пока рекомендация: оставить, вреда нет.
* Режим оплаты встреч `gimi_meet_private.setting('pay_mode') = 'test'`: функция `gimi_meet_test_pay_v102` доступна
  вошедшим пользователям и проводит тестовые оплаты по их собственным тестовым платежам. Это продуктовое решение
  (до подключения реальной оплаты); при запуске настоящих платежей — переключить режим и отозвать
  `revoke execute on function public.gimi_meet_test_pay_v102(text, uuid) from authenticated;` (откат — `grant execute … to authenticated;`).
* `hochu_pro_grant_test_v19` — проверяет владельца площадки внутри, действий не требует.

### A8. Защита от утёкших паролей (советник `auth_leaked_password_protection`)
Настройка Auth, а не базы: Dashboard → Authentication → Policies/Password → «Leaked password protection». На сайте уже
есть своя проверка по диапазону хэшей (`gimi-password-range-v138`), включение на стороне Auth — дополнительная защита.
Откат — выключить переключатель.

### A9. Пустые схемы и таблицы (11 схем, 140 таблиц)
Это функции сайта, которыми пока не пользовались (идеи, встречи-«повторить», команды продавцов и т. п.). Архивировать
не рекомендуется без продуктового решения: таблицы пустые, место почти не занимают, а функции сайта на них ссылаются.
