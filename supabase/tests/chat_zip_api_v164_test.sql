-- ГИММИ 164.3.7 (аудит, п. 132): ZIP во вложениях чата не принимается.
do $$
begin
  if exists (select 1 from storage.buckets where id = 'hochu-chat-files-v30' and allowed_mime_types && array['application/zip', 'application/x-zip-compressed']) then
    raise exception 'FAIL хранилище чата принимает ZIP'; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'hochu_service_private' and p.proname in ('api', 'file_access') and p.prosrc ~ 'application/zip') then
    raise exception 'FAIL серверная проверка файла всё ещё знает ZIP'; end if;
  raise notice 'ok chat_zip_api_v164';
end $$;
