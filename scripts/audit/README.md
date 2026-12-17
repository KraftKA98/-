# Скрипты замеров аудита CL2 (CL2-DEV-11)

Перенесены из временной папки аудита, чтобы замеры можно было повторить. Только чтение: сайт и базу не меняют.
Результаты пишутся в `audit-out/` (или в папку из `AUDIT_OUT`), папка в `.gitignore`.

| Скрипт | Что меряет | Запуск |
|---|---|---|
| `cold.cjs` | Холодная загрузка: FCP, LCP, «лента видна», длинные задачи | `node scripts/audit/cold.cjs mobile slow4g 4 3 https://kraftka98.github.io/-/ live` |
| `nav.cjs` | Открытие карточки желания: отклик, запросы | `node scripts/audit/nav.cjs …` (аргументы — в начале файла) |
| `idle.cjs` | Простой главной: таймеры, анимации, процессор | `node scripts/audit/idle.cjs <url> <метка> mobile` |
| `offline.cjs` | Запуск без сети / при недоступном API | `node scripts/audit/offline.cjs <url>` |
| `coverage.cjs` | Доля неиспользуемого JS и CSS на главной | `node scripts/audit/coverage.cjs …` |
| `analyze-js.cjs` | Глобальные имена, обёртки, опросы, пустые catch | `npm i --no-save acorn acorn-walk && node scripts/audit/analyze-js.cjs > js-report.json` |
| `analyze-css.cjs` | Конфликты, !important, цвета, токены | `npm i --no-save postcss && node scripts/audit/analyze-css.cjs > css-report.json` |

Регулярная проверка в CI — `supabase/tests/perf_v157_browser.cjs` (скорость на стенде) и `scripts/ci/arch-budget-v157.mjs` (счётчики «только вниз»).
