-- Откат Гимми 145: убрать корпоративные сведения желаний и откликов, настройки, ограничение по сумме и хранилище вложений.
-- Сами желания и отклики остаются обычными. Файлы из хранилища gimi-corp-files-v145 перед откатом удалите в панели Supabase (Storage).
drop trigger if exists c_corp_min_v145 on public.offers;
drop policy if exists gimi_corp_files_insert_v145 on storage.objects;
drop policy if exists gimi_corp_files_read_v145 on storage.objects;
drop policy if exists gimi_corp_files_delete_v145 on storage.objects;
drop function if exists public.gimi_corp_lookup_hit_v145();
drop function if exists public.gimi_corp_feed_v145();
drop function if exists public.gimi_corp_offers_v145(uuid);
drop function if exists public.gimi_corp_offer_save_v145(uuid, jsonb);
drop function if exists public.gimi_corp_list_v145(uuid[]);
drop function if exists public.gimi_corp_save_v145(uuid, jsonb);
drop function if exists public.gimi_corp_profile_v145(text, jsonb);
drop function if exists public.gimi_corp_settings_set_v145(jsonb);
drop function if exists public.gimi_corp_settings_v145();
drop function if exists gimi_v145_private.file_access(text);
drop function if exists gimi_v145_private.offer_min_guard();
drop table if exists gimi_v145_private.lookup_hits, gimi_v145_private.corp_offers, gimi_v145_private.corp_requests, gimi_v145_private.seller_b2b, gimi_v145_private.companies, gimi_v145_private.settings;
drop schema if exists gimi_v145_private;
-- Пустое хранилище удаляется в панели Supabase: Storage → gimi-corp-files-v145 → Delete bucket.
