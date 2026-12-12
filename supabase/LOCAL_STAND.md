# Локальный стенд ГИММИ (Supabase в Docker + Mailpit)

Стенд полностью отдельный: своя база, вход, API, хранилище, функции и почта. Рабочий проект не участвует;
схема `hochu_test`, которая лежит внутри рабочего проекта, не используется.

## Чего не хватает в репозитории
Поднять базу одной командой `supabase db reset` из репозитория нельзя: в `supabase/migrations` лежат только
миграции 101–108 и 116. Нет базовой схемы (всё, что создано до 16.11.2026 вне журнала миграций) и 54 миграций:

request_editing_and_photos, request_image_column_privileges, saved_search_alerts, saved_search_matching_refinements,
saved_search_query_aliases, saved_search_trigger_auth_guard, reverse_request_auctions, auction_consistent_state,
auction_feed_and_seller_dashboard, auction_end_notifications, saved_sellers, request_lifetime,
request_lifetime_guard_refinement, request_questions, fix_question_answer_variable, marketplace_v25, marketplace_v26,
social_business_v27, kindness_profiles_v28, support_chat_files_v30, account_deletion_v31, wish_guidance_schedule_v32,
outcomes_actions_v33, tariff_builder_v35, chat_search_v37, audio_calls_v38, phone_contacts_v39, selection_presence_v41,
auction_finish_v42, crowd_media_v43, crowd_pricing_v44, crowd_favorites_v45, attention_calls_v53,
comfort_comparison_chat_history_v54, comfort_send_token_full_pins_v54, comfort_foreign_key_indexes_v54,
trade_quantity_expiry_feedback_voice_v55, trade_renewal_stats_voice_cleanup_v55, trade_query_aliases_v55,
trade_explicit_query_names_v55, gimi_population_counters_v57, buyer_publication_quota_v58,
buyer_order_id_and_paid_packages_v58, selection_cost_snapshot_v58, buyer_ledger_explicit_deny_v58,
buyer_ledger_order_cleanup_v58, journey_quota_breakdown_reminders_v59, journey_actionable_reminders_v59,
launch_readiness_diagnostics_limits_v62, gimi_push_v67, gimi_push_v67_fix_endpoint_check,
gimi_free_publication_limit_30, gimi_push_offer_price_text_v72, gimi_social_login_v73
(версии 20261116104044 … 20261201193128 в журнале рабочего проекта).

Нет и кода шести серверных функций, которые работают в рабочем проекте: hochu-sales-ai-v27, hochu-share-v27,
hochu-ai-match-v171, hochu-call-ice-v38, hochu-delete-account-v31, hochu-payments-v35.

Поэтому схема стенда собрана из копии структуры (только структура: таблицы, правила, функции, триггеры, корзины
хранилища — без единой строки данных). Совпадение со структурой рабочего проекта сверено по сводке:
139 функций, 68 триггеров, 98 правил доступа, 8 корзин, RLS включён везде. Справочные строки не переносились;
строку настроек проверки фото создаёт миграция 116.

## Запуск
1. `supabase start -x studio,imgproxy,logflare,vector,postgres-meta,supavisor,realtime` в отдельной папке.
   В `config` — `site_url = http://localhost:8171/`, подтверждение почты включено, вход по телефону выключен.
2. Загрузить структуру и правила хранилища, применить `migrations/20261212120000_gimi_image_check_v116.sql`.
3. Сквозной путь: `LOCAL_SUPABASE_DIR=… node supabase/tests/local_supabase_v116_e2e.cjs [папка скриншотов]`.
   Тест сам отдаёт сайт на `http://localhost:8171/`, подменяя в отдаваемой копии адрес и ключ рабочего проекта
   на локальные, и первым делом проверяет, что сборка смотрит на локальные API и хранилище. Любое обращение
   к `*.supabase.co` блокируется и считается ошибкой. Письма подтверждения берутся из Mailpit (порт 54324).
4. Проверка фото в среде функций: `supabase functions serve`, затем
   `FIXTURES=… node supabase/tests/image_function_local_v116_test.mjs`.
   В контейнере нет доступа к npm, поэтому в копии функции на стенде импорт `npm:@supabase/supabase-js`
   заменён на те же файлы библиотеки, скачанные заранее; остальной код функции — без изменений.

Ограничения стенда: нет realtime (чат обновляется опросом), нет push, SMS и платежей; сайт идёт по http.
