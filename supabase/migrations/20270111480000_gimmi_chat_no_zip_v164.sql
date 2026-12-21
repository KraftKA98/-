-- Аудит, п. 132: архивы ZIP не принимаются во вложениях чата ни хранилищем, ни серверной проверкой.
-- Хранилище ZIP уже не принимает; здесь убирается последнее упоминание в проверке файла и закрепляется список типов.
do $do$
declare def text; piece constant text := $s$ when 'zip' then 'application/zip'$s$;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'hochu_service_private' and p.proname = 'api';
  if position(piece in def) > 0 then execute replace(def, piece, ''); end if;
end $do$;

update storage.buckets
   set allowed_mime_types = array_remove(array_remove(allowed_mime_types, 'application/zip'), 'application/x-zip-compressed')
 where id = 'hochu-chat-files-v30' and allowed_mime_types && array['application/zip', 'application/x-zip-compressed'];
