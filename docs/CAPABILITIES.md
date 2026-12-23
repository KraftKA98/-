# Реестр возможностей ГИММИ

Перед созданием нового модуля проверьте, нет ли нужного здесь (CL2-DEV-07). Новую общую возможность — добавьте строкой.

| Возможность | Модуль (клиент) | База / функции | Тест |
|---|---|---|---|
| Общие помощники: esc, money, rpc, lazy, ошибки | `core-helpers-v156.js` (`gimmiCore`) | — | `core_v151_browser.cjs` |
| Хуки вместо обёрток, делегирование `data-action`, шаблон `html`, `report` | `core-helpers-v156.js` (`gimmiCore.hooks/actions/html/report`) | — | `dev_v157_test.mjs` |
| Точки хуков ядра: `request:shown`, `refresh:done` (`runAsync`), `offer:open` / `offer:opened`, `navigate:before` / `navigate:after`, `catalog:before` / `catalog:after`, `modal:closed`, `notices:loaded` (уведомления получены); медленная сеть — `gimmiCore.slowNet()` | `index.src.html`, `core-helpers-v156.js` | — | `hooks_v159_browser.cjs` |
| Кэш, схлопывание запросов, сброс после записи | `data-v151.js` (`gData`) | читающие RPC — STABLE | `infra_v151_test.mjs` |
| Данные вошедшего для общего обновления одним ответом («снимок аккаунта») | `stability-v29.js` (`refreshV164.snapshot`), `index.src.html` (`refreshPassV601`) | `gimmi_account_snapshot` (SECURITY INVOKER) | `batch_v164_test.sql`, `batch_v164_browser.cjs` |
| Несколько мелких чтений одним запросом: добавить функцию — в `BATCH` (`data-v151.js`) и в перечень `gimmi_batch` | `data-v151.js` | `gimmi_batch` (SECURITY INVOKER, закрытый перечень) | `batch_v164_test.sql`, `batch_v164_browser.cjs` |
| Стартовые данные главной одним запросом | `boot-v156.js` | `gimmi_home_bootstrap_v156` | `home_bootstrap_v156_browser.cjs` |
| Ранняя отрисовка ленты | `feed-early-v157.js` | — | `feed_early_v157_browser.cjs` |
| Лента без сети / при плохой связи | `pages-v138.js`, `boot-v156.js` (offline) | — | `sw_v156_browser.cjs` |
| Сервис-воркер, обновление версии | `sw.js`, `update-v152.js` | — | `sw_v156_browser.cjs`, `autoupdate_v156_browser.cjs` |
| Ленивая загрузка разделов и справочников | `data-v138.js` (`lazyScriptV138`) | — | `feed_early_v157_browser.cjs` (города) |
| Ответ продавца на отзыв | `review-reply-v164.js` (по требованию, точка `seller:shown`) | `gimmi_reviews.replies`, `gimmi_review_reply`, `gimmi_review_extras` | `reviews_v164_test.sql` |
| Звонки через сайт: вызов, разговор, журнал | `calls-entry.js` (`gimmiCallsEntry`), `calls-v164.js` (`gimmiCalls`, по требованию); кнопка — `data-action="call-start"` | `hochu_calls_v38`, `hochu_calls_private.gimmi_call_notice`, `hochu-call-ice-v38` | `calls_v164_test.sql`, `calls_v164_browser.cjs` |
| Выбор продавца: одно окно; дополнить его — подписчик `selection:summary` (`{offer, request, before, after, attention}`) | `summary-v122.js` (`openSelectionV58`) | `gimi_selection_v122` | `select_v164_browser.cjs`, `summary_v122_browser.cjs` |
| Старая ссылка на желание: что случилось и похожие открытые желания | `pages-v138.js` (`openMissingWishV138`), `launch-v65.js` | `gimmi_similar_wishes` | `similar_wishes_v164_test.sql`, `select_v164_browser.cjs` |
| Доход и затраты на активного пользователя | `control-v156.js`, раздел «Доход и затраты» (владелец) | `gimmi_money.costs`, `gimmi_money` | `money_v164_test.sql` |
| Шаги на сайте, воронка продавца, стоимость привлечения (только суммы, без пользователей); новый шаг — в `gimmi-v156.js`, в проверке `gimmi_growth.steps` и в `gimmi_step` | `gimmi-v156.js` (счёт), `control-v156.js`, вкладка «Рост» | `gimmi_growth.steps/ad_costs`, `gimmi_step`, `gimmi_growth`, `gimmi_growth_cost` | `growth_v164_test.sql`, `growth_v164_browser.cjs` |
| Фоновые задачи и очередь | — | `gimmi_ops_v151.tasks` (столбец `guard` — условие «есть работа»), `jobs`, `dispatch` | `ops_v151_dbtest.mjs`, `ops_v157_test.sql`, `ops_guard_v164_test.sql` |
| Побочные действия записи (рассылки, письма, CRM, «Вместе дешевле») — заданием, не в транзакции | — | `gimmi_outbox.capture/run/drain`, виды `outbox:requests/offers/deals` | `outbox_v159_test.sql` |
| Тихие часы и отложенные уведомления на устройство | `push-v67.js` (переключатель, часовой пояс) | `gimmi_push.route/flush`, `public.gimmi_push_prefs`, задача `push_flush_v164` | `push_quiet_v164_test.sql` |
| Оповещения владельца о событиях безопасности | — | `gimmi_alerts.scan()`, задача `security_alerts_v164` | `alerts_v164_test.sql` |
| Обезличенный счёт новых и повторных посещений | `gimmi-v156.js`, `control-v156.js` | `public.gimmi_session`, блок `sessions` в `gimmi_v156_private.funnel` | `sessions_v164_test.sql` |
| Реестр модулей базы, проверка полноты удаления аккаунта | — | `gimmi_core.modules`, `gimmi_core.personal_exceptions`, `gimmi_core.deletion_gaps()` | `modules_v159_test.sql` |
| Резервные копии и сроки хранения | `backup-weekly-v156.yml`, CONTROL → «Здоровье» | `gimmi_ops_v151.backups`, `retention_rules` | `ops_v157_test.sql` |
| Флаги функций | `gimmi-v156.js` | `gimmi_flags_v156` | `control_v156_test.sql` |
| CONTROL (панель владельца) | `control-v156.js` | `gimmi_control_v156`, `gimmi_ops_admin_v157` | `control_v156_test.sql` |
| Журнал ошибок и телеметрия | `diagnostics-v62.js`, `performance-v62.js` | `gimmi_diagnostics_*` | `diagnostics_v156_browser.cjs` |
| Согласия и редакции документов | `consent-v157.js` | `gimmi_v157_private.consents`, `doc_revisions` | `consents_v157_test.sql` |
| Видимость профиля (фото гостям, поисковики) | `consent-v157.js` | `gimmi_publicity_v157`, `gimmi_seo_hidden_v157` | `consents_v157_test.sql` |
| Двухфакторная защита | `mfa-v144.js` | `gimi_mfa_status_v144` | `security_v157_test.sql` |
| Безопасность чатов, жалобы | `safety-v151.js` | `gimmi_safety_v151` | `safety_v151_browser.cjs` |
| Выгрузка своих данных | `security-v144.js` | `gimi_data_export_v144` | `consents_v157_test.sql` |
| PRO-оповещения продавцам | — | `gimmi_ops_v151.task_pro_alerts_v157` → `hochu_pro_alert_batch_v192` | `dev_v157_test.sql` |
| Страницы желаний для поисковиков | `build-seo.mjs`, `gimmi-seo-pages-v140.yml` | `gimmi_seo_hidden_v157` | — |
| Замер скорости | `perf_v157_browser.cjs` | — | CI |
| Архитектурный бюджет | `scripts/ci/arch-budget-v157.mjs` | — | CI |
| Компоненты интерфейса (кнопки, поля, метки, чипы-фильтры, кнопки-ссылки, карточки, плашки, заглушки) и шкала шрифтов. Вид и состояния описаны только в `ui-kit-v159.css`; `.btn`, `.field`, `.chip`, `.mini-link` — псевдонимы `g-btn`, `g-input`, `g-chip`, `g-link` | `ui-kit-v159.css`, `tokens-v156.css`, каталог `design.html` (стили подставляет `build.mjs`; `?theme=dark`) | — | `kit_v164_test.mjs`, `kit_v164_browser.cjs`, `type_v159_browser.cjs` |
| Правила фирменного стиля: название, знак, цвета, шрифты, тон, обложки (проект, ждёт утверждения владельца). Обложки 1200×630 и 1080×1920 рисует один шаблон | `brand.html` (стили подставляет `build.mjs`), `scripts/covers-v164.mjs` | — | `brand_v164_test.mjs` |
| Вход и регистрация: окно, вкладки, согласия, пароль из утечек, ошибка под полем. Другие способы входа и пояснения — подписчики `auth:opened`, `auth:submit`, `auth:done` | `auth-v164.js` (`openAuth()`, `authSubmit`) | `gimi-password-range-v138` | `auth_v164_browser.cjs` |
| Доступ задач GitHub к базе без служебного ключа: пропуск OIDC, свой список функций у каждой задачи | `scripts/ci/jobs-client-v164.mjs` (`id-token: write` в задаче) | функция `gimmi-jobs` (`jobs-core.mjs`, `ALLOW`), `gimmi_applied_migrations()` | `jobs_v164_test.mjs`, `jobs_v164_test.sql` |
| Панель разделов каталога «Желания · Совместная закупка · Идём вместе» (одна на каталог и «Идём вместе»), фильтр «Совместные покупки / Вместе дешевле», переключатель «Списком / Карта спроса» | `catalogSectionsV163` в `catalog-v60.js`, `sections-v164.css`, `catalog-feed-v152.js` | — | `catalog_v152_browser.cjs` |
| Карточка желания (общий класс `g-wish--tile/row/full`, значок по категории `gimmiWishArtV159`), карточка-строка каталога, колонка фильтров на компьютере, первый экран кабинета продавца | `screens-v159.css`, `catalog-feed-v152.js`, `polish-v77.js`, `seller-home-v157.js` | — | `wish_v159_browser.cjs` |
| Рамка желания: уголки этапа на карточках `g-wish` (атрибуты `data-stage-v160`/`data-who-v160` у значка статуса), большая рамка `g-frame` и путь `ol.g-steps` на странице желания | `screens-v159.css` (раздел frame-v160), `clarity-v121.js` | — | `frame_v160_browser.cjs` |
| «Комната сделки»: предложения своего желания строками, лист продавца с перепиской и выбором, сравнение на месте, три панели на компьютере | `room-v161.js`, `screens-v159.css` (раздел room-v161) | — | `room_v161_browser.cjs` |
| Уведомление о рекомендательных технологиях и правила их применения | подвал главной `.foot-rec-v157`; при прямом входе в каталог или «Идём вместе» — строка `.g-rec-entry` под панелью разделов (`catalogSectionsV163.bar`); `recommendations.html` (`docs-src/recommendations.html`), раздел 9 Правил `#rec` | — | `design_v156_browser.cjs`, `catalog_v152_browser.cjs`, `docs_v164_browser.cjs` |
| Стили сайта — 8 файлов: `tokens-v156.css` (значения), `base-v164.css` (основа), `sections-v164.css` (разделы), `look-v164.css` (внешний вид), `features-v164.css` (функции), `ui-kit-v159.css` (компоненты), `screens-v159.css` (экраны), `late-v164.css` (не задерживают первый показ) | порядок — в `index.src.html`; новые правила — в `ui-kit` или `screens` | — | `gold_v164_test.mjs`, `type-scale-v156.mjs --check` |
| Стили модуля в слое каскада | `gimmiCore.style(id, css)` | — | `type_v159_browser.cjs` |
| Ссылка на Политику обработки персональных данных в форме (новая вкладка, ввод не теряется) | `gimmiCore.pdNote()` → `.g-pd-note` (ui-kit) | — | `docs_v164_browser.cjs` |
| Марка, модель и срок покупки желания (`brand`, `model`, `timing`, `timing_date`); список полей желания для запроса — `requestFieldsV138` | `gimmiCore.wishAttrs(row)` (core-helpers-v156.js) | столбец `requests.attributes`, функция `gimmi_wish_attributes` | `wish_attributes_v164_test.sql`, `wishattrs_v164_browser.cjs` |
| Черновики желаний и совместных покупок: сохранить форму, вернуть в форму, список «Мои дела» → «Черновики», черновик до входа, черновики сообщений и предложений | `drafts-v164.js` → `window.gimmiDrafts`: `attach(form, kind, prefill)`, `save(kind)`, `remove(kind, actor, id)`, `list(actor)`, `fields(form)`, `guest.read/drop`, `returning` (черновик ждёт открытия после входа), `view`, `flush()`, `bind(root)`/`clear(form)` для полей чата и предложения; точка `draft:restore` | — | `drafts_v164_browser.cjs`, полный сценарий гостя — `draft_v121_browser.cjs` (вручную) |
| Простая запись на устройстве; стереть черновики аккаунта | `gimmiCore.drafts.read/write/remove/keys/forgetAccount` (core-helpers-v156.js) | — | `drafts_v164_browser.cjs` |
| Профиль → «Документы и правила»: все документы списком | пункт `docs164()` в `pure-v153.js`, список — ленивый `docs-v164.js` (`gimmiDocsV164`), стили `.pdocs-v164` — `screens-v159.css` (раздел law-v164) | — | `docs_v164_browser.cjs` |
| Тёмная тема: тёмные пары цветов для любых новых стилей (писать отдельные тёмные правила не нужно) | сборка, `scripts/dark-theme-v164.mjs`; выбор — `gimi-theme-v78` | — | `dark_v164_test.mjs` |
| Прямая ссылка на каталог | `./?go=catalog` (`fixes-v158.js`) | — | `catalog_v152_browser.cjs` |
| «Путь желания» — показ, как работает сервис: сцена на первом экране компьютера (`#wishFrameHeroV164`) и лист «Как работает ГИММИ?» на телефоне | `wishframe-v157.js` (`wishFrameV157.open/close/state`), действие `wish-example`, стили `features-v164.css` и `screens-v159.css` | — | `wishframe_v157_browser.cjs` |
| Тарифы: страница с тремя уровнями, заявка на PRO и бизнес, подписка покупателя, свои заказы (`openBusinessPlans('buyer')` — сразу к подписке); заказы, оплата, цены и набор для договора — `tariff-builder-v35.js` | `tariffs-v164.js`, `tariff-builder-v35.js` (по требованию), входы — `business-tools.js` | `gimmi_tariffs`, `hochu_tariff_v35`, `gimi_buyer_v58` | `tariffs_v164_test.sql`, `tariffs_v164_browser.cjs` |
| Фирменный момент после публикации желания («Рамка желания», первые три раза) | подписчик `request:published` в `fixes-v158.js`, анимация — ленивый `publish-frame-v164.js` (`gimmiPublishFrameV164(request)`) | — | `pubframe_v164_browser.cjs` |
| «Ответ пришёл»: какие предложения своего желания уже видены, подсветка новых | `room-v161.js` (`arrivals`, `celebrate`), стили `.g-room-row.is-new`, `.g-room-new` | — | `arrive_v164_browser.cjs` |
| «Поделиться → ГИММИ» (фото и подпись из меню телефона в форму желания) и снимки окна установки | `manifest.webmanifest`, `takeShare` в `sw.js`, `share-in-v164.js` (по требованию, `gimmiShareIn`), `scripts/manifest-shots-v164.cjs` | — | `share_v164_browser.cjs` |
| Общие анимации `g-rise`, `g-fade`, `g-grow`, `g-pulse`, `g-beat`, `g-spin`, `g-slide` с параметрами (`--rise`, `--rise-scale`, `--pulse`…); новых `@keyframes` не заводим | `ui-kit-v159.css` | — | `skel_v164_test.mjs` |
| Код кабинета — модули, нужные только вошедшему, одним файлом `account-v164.js`; гость его не скачивает | список `account` в `build.mjs`, `refreshV164.account()` в `stability-v29.js`, `gimmiCore.preload` | — | `account_code_v164_browser.cjs` |
| Отзыв о сделке, которая не состоялась; доля срывов в оценке доверия | `clarity-v36.js`, `review-reply-v164.js`, `trust-v151.js` | миграция `gimmi_failed_reviews_v164` | `failed_reviews_v164_test.sql` |
| «Позвать продавца»: ссылка с кодом, «отправлено · открыто · с ответом» | действие `invite-seller-v158` в `fixes-v158.js`, строка — `extras-v143.js` | `gimmi_invites`: `gimmi_invite`, `gimmi_invite_open` | `invites_v164_test.sql`, `invites_v164_browser.cjs` |
| Перечень функций гостя и сверка прав с вызовами сайта | `docs/guest-functions.md` | права `anon` и `authenticated` | `anon_rights_v164_test.sql`, `client_rpc_v164_test.mjs` |
| Недельная сводка продавцу: новые желания в его разделах, отключение в один шаг | `auction-notifications.js` (`weekly-open`, `weekly-off`), `push-v67.js`, карточка в `control-v156.js` | `gimmi_digest` (`last_visit`, `week`, `run`), задача `gimmi-digest`, `gimmi_push_prefs(…, p_weekly)` | `digest_v164_test.sql`, `digest_v164_browser.cjs` |
| Признаки доверия продавца (только факты) и проверка телефона по ступеням | `trust-v151.js` | `gimmi_v151_trust.light`, `gimmi_v151_trust.phone_step()`, переключатель `phone_steps` (выключен) | `trust_steps_v164_test.sql`, `trust_v151_browser.cjs` |
| Фото профиля по временной ссылке: `avatarURL(path)` — обещание со ссылкой, `avatarMark(path, подпись)` — разметка со значком, который заменяется фото | `index.src.html` | `gimmi_avatar_readable`, правило `gimmi_avatars_read_v164`, корзина `hochu-avatars` закрыта | `avatars_private_v164_test.sql`, `avatars_private_v164_browser.cjs` |
