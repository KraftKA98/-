# Правила работы с кодом ГИММИ

Общие правила для всех исполнителей: людей, Claude, Codex и других ИИ-агентов (CL2-DEV-07). Короче и важнее всего — раздел «Нельзя».

## Нельзя
- Удалять существующий функционал, пользовательские данные и таблицы без согласования с владельцем.
- Подменять реальные данные демонстрационными.
- Ослаблять безопасность: RLS, права функций (`grant execute`), CSP, проверки владельца и модератора.
- Класть в код и репозиторий секреты (сервисный ключ Supabase, токены, пароли). Публичный ключ — только в `config.js`.
- Передавать личные данные пользователя в адресах ссылок и запросов.
- Включать функцию, которая передаёт данные пользователей новому получателю (SMS-агрегатор, VK ID, платёжный сервис, поиск по фото, подсказка по ИНН, ИИ-сервис, почтовая рассылка), пока в действующих Политике и Согласии нет абзаца об этой передаче. Порядок: абзац в документах → запись в реестре обработок (`docs/data-registry.md`) → только потом переключатель или ключ и его состояние в `docs-src/feature-flags.json` (аудит, п. 175, 191, 201). Сверяет `node scripts/doc-flags-v164.mjs`; она входит в модульные тесты и сборку документов.
- Менять домен и DNS, подключать платные услуги.
- Переписывать историю git (force-push, rebase опубликованных веток).
- Название — **ГИММИ** (две «М»). Логотип и мягкую зелёную палитру не менять.

## Как устроен сайт
- Источник страницы — `index.src.html` и файлы `*.js` / `*.css` в корне. Стили — восемь файлов (`tokens`, `base`, `sections`, `look`, `features`, `ui-kit`, `screens`, `late`; карта — `docs/CAPABILITIES.md`), новый файл стилей не заводим. Собранных файлов в репозитории нет (п. 092): `index.html`, `bundle-*`, `lazy/`, `sw.js` (из `sw.src.js`), `design.html` и `brand.html` (из `*.src.html`), `version.json`, `performance.json` создаёт `node build.mjs` — у себя перед проверкой, на GitHub перед публикацией. Они в `.gitignore`, коммитить их нельзя; список — `scripts/ci/built-files-v164.mjs`.
- Версия — `release.json`, описание выпуска — `RELEASE_V*.md`, ход работ по аудиту — `docs/cl2-progress.md`.
- База — Supabase, проект `vpgzqrwjttyasympoxjm`. Изменения — только миграциями `supabase/migrations/<метка>_<имя>.sql`; метка не раньше последней.
- Новая схема — `gimmi_<область>` и строка в реестре `gimmi_core.modules` (область и правило удаления данных); новая функция — с приставкой `gimmi_` и без суффикса `_v<номер>`; при изменении сигнатуры — новый параметр со значением по умолчанию, а не новая функция. Старые имена переименовываются только при переписывании модуля (счётчик `versionedRpc` в arch-budget не растёт). Столбец с id пользователя — в таблице, которая удаляется вместе с аккаунтом (проверка: `select * from gimmi_core.deletion_gaps()` пусто).
- У каждой новой миграции — откат `supabase/rollback/<имя>_rollback.sql` или строка `-- irreversible: причина`, проверенный на стенде.
- Фоновые задачи базы — диспетчер `gimmi_ops_v151` (таблица `tasks`), а не новые расписания pg_cron или GitHub. Если задаче GitHub нужна база — только через функцию `gimmi-jobs` (пропуск OIDC и список разрешённых функций), без служебного ключа в секретах GitHub.
- Рассылки, письма, выгрузки и другие побочные действия записи — не новым AFTER-триггером, а шагом в `gimmi_outbox` (`gimmi_outbox.steps` + обработчик в `gimmi_outbox.run`). В тестах очередь обрабатывается сразу: `select gimmi_outbox.drain()`.

## Как писать новый код
- Новое поведение после показа карточки, экрана и т. п. — подписчик `gimmiCore.hooks.on('request:shown', fn)`, а не новая обёртка глобальной функции (`showRequest = function…`). Точки ядра: `request:shown`, `refresh:done`, `offer:open`/`offer:opened`, `navigate:before`/`navigate:after`, `catalog:before`/`catalog:after`, `modal:closed`, `auth:opened`/`auth:submit`/`auth:done`, `draft:restore`, `notices:loaded`, `selection:summary`, `seller:chosen`, `view:entered` (открыт экран или окно: `{key, modal}`), `wish:photos` (перерисованы фото в форме желания: `{host, state}`), `notices:settings` (открыты настройки уведомлений: `{row}`). Переопределять `showRequest`, `refreshAll`, `openOffer`, `navigate`, `renderCatalog`, `openAuth`, `authSubmit` нельзя (счётчик `coreOverrides` = 0).
- Кнопки и формы в новых шаблонах — `data-action="имя"` (для других событий `data-action-change`, `-input`, `-submit`, `-toggle`) + `gimmiCore.actions.on('имя', fn)`. Встроенных обработчиков `onclick=…` и встроенных `<script>` на сайте нет: политика содержимого их не выполнит (п. 135). `data-on-click="функция('…')"` (`handlers-v164.js`) — только перенесённые старые кнопки, счётчик `attrCalls` не растёт.
- Разметка из данных — `gimmiCore.html` с автоматическим экранированием или `gimmiCore.esc`.
- Карточку желания рисует и меняет один модуль — `wish-card-v164.js`. Нужна новая метка или строка на карточке — источник `gimmiCard.from('имя', r => разметка)` и место для неё в этом модуле, потом `gimmiCard.paint()`, когда данные пришли. Дописывать узлы в `.wish-card` из других модулей нельзя (сторож — `card_module_v164_test.mjs`).
- Новая карточка желания — корневой класс `g-wish` с вариантом места (`g-wish--tile`, `--row`, `--full`) и `data-category`; значок категории — `gimmiWishArtV159(категория, название)`. Раскладка конкретного экрана — в слое `screens` (`screens-v159.css`).
- Оформление — компоненты `g-*` из `ui-kit-v159.css` (каталог `design.html`) и токены `tokens-v156.css`. Вид и состояния кнопки, поля, метки, чипа-фильтра и кнопки-ссылки описаны только там; `.btn`, `.field`, `.chip`, `.mini-link` — их прежние имена. На экране можно менять место и размер, но не цвет и состояния. Новые стили — в своём слое (`@layer components` или `@layer screens`), без `!important`; стили из скрипта — `gimmiCore.style(id, css)`. Размер шрифта — только ступени шкалы 13/14/16/18/22/28/40/56, насыщенность — 400/600/750; без `style="font-size…"` в шаблонах.
- Модуль, который нужен только вошедшему, — в список `account` в `build.mjs` (файл `account-v164.js`), а не тегом в `index.src.html`: гость его не скачивает. Общий код не дополняет при запуске функции из этого списка и из файлов по требованию: их ещё нет (проверка — `lazy_names_v164_test.mjs`). Редкое окно — файл по требованию (`lazyScriptV138` или `gimmiCore.lazy`).
- Вызовы сервера — `db.rpc` (кэш и схлопывание в `data-v151.js`) или `gimmiCore.rpc` (тайм-аут, повтор).
- Ошибки не глушить: `catch (e) { gimmiCore.report('код', 'модуль', e) }` или комментарий `/* ignore: причина */`.
- Без новых `setInterval` и `MutationObserver` на весь документ: событие (`gimmi:account`, `gimmi:refreshed`) или наблюдатель на конкретном узле.
- Новые SQL-функции — `security definer`, `set search_path = ''`, `revoke all … from public, anon` и явный `grant` только нужной роли. Функция для гостя — ещё и строка в `docs/guest-functions.md`.
- Комментарии — по-русски. Тексты интерфейса — по-русски, на «ты».
- Перед созданием модуля — проверить `docs/CAPABILITIES.md`: возможно, нужное уже есть.

## Проверки перед публикацией
Все команды запускаются из корня репозитория.
- Задача «Сборка» в CI:
  - `node scripts/ci/check-site-v151.mjs` — бюджеты размера; запускать после коммита;
  - `node scripts/ci/migrations-order-v156.mjs origin/main`;
  - `node scripts/ci/migrations-rollback-v157.mjs`;
  - `node scripts/ci/db-naming-v159.mjs` — имена новых схем и функций;
  - `node scripts/ci/pages-site-v156.mjs --jekyll --check`;
  - `node scripts/type-scale-v156.mjs --check`;
  - `node scripts/ci/tests-manifest-v157.mjs check && node scripts/ci/tests-manifest-v157.mjs waits`;
  - `node scripts/consent-revisions-v157.mjs --check`;
  - `node scripts/ci/arch-budget-v157.mjs` — счётчики обёрток, опросов, наблюдателей, пустых catch, `onclick`, `!important`, неподключённых модулей могут только уменьшаться.
- Задача «Анализ» в CI:
  - `npx eslint .` — только правила-ошибки (сравнение с собой, дубли ключей, недостижимый код, имя нигде не объявлено и т. п.);
  - `node scripts/ci/deno-check-v164.mjs` — типы серверных функций; ошибок по каждой функции может быть только меньше записанных.
- Тесты:
  - наборы: `scripts/ci/run-tests-v151.sh unit|db|browser`;
  - стенд PostgreSQL: `supabase/tests/ci/make-stand.sh <база>`;
  - каждый новый тест вносится в `supabase/tests/tests.json`.
- Публикация: ветка → проверки → `main` → зелёный «CI v151» → «Deploy Pages v151» собирает и выкладывает сайт (20–30 минут). Источник Pages — «GitHub Actions», на «Deploy from a branch» не переключать. Откат сайта — workflow `rollback-v151`.
