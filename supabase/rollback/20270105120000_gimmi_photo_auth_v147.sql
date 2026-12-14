-- Откат ГИМИ v147 (проверка подлинности фото). Отпечатки и пометки удаляются.
select cron.unschedule('gimi-photo-sweep-v147') where exists (select 1 from cron.job where jobname = 'gimi-photo-sweep-v147');
drop policy if exists gimi_photo_admin_read_v147 on storage.objects;
drop function if exists public.gimi_photo_marked_v147(text, text);
drop function if exists public.gimi_photo_replace_v147(text, text);
drop function if exists public.gimi_photo_print_v147(text, text, text, text, text, boolean);
drop function if exists public.gimi_photo_mark_v147(text, text, text, text, jsonb, jsonb, text, boolean);
drop function if exists public.gimi_photo_pending_v147(text, integer);
drop function if exists public.gimi_photo_marks_v147(text[]);
drop function if exists public.gimi_photo_admin_v147(text, jsonb);
drop schema if exists gimi_v147_private cascade;
