-- Откат миграции 20261220130000_gimi_voice_text_v123: текст голосового сообщения.
-- Удаляет только своё: две функции, закрытую схему с настройками, текстами и статистикой расхода,
-- свои счётчики ограничений частоты. Голосовые сообщения, их файлы и существующие функции не затрагиваются.
-- Сохранённые тексты голосовых при откате удаляются безвозвратно (сами записи остаются).
-- Если серверная функция gimi-voice-text-v123 была развёрнута, после отката она отвечает «недоступно»;
-- страница без этих функций показывает «Расшифровка пока недоступна».

drop function if exists public.gimi_voice_text_v123(text, jsonb);
drop function if exists public.gimi_voice_text_worker_v123(text, jsonb);
drop schema if exists gimi_v123_voice_private cascade;
delete from gimi_launch_private.rate_windows where kind in ('voice_text_get', 'voice_text_hour', 'voice_text_day');
