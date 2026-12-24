-- Откат 164.2.1 (п. 132): снова разрешает загрузку ZIP во вложениях переписки.
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'application/zip')
 where id = 'hochu-chat-files-v30' and allowed_mime_types is not null and not ('application/zip' = any(allowed_mime_types));

do $$
declare src text := pg_get_functiondef('hochu_service_private.file_access(text,boolean,boolean)'::regprocedure);
begin
  execute replace(src, ' if p_write and p_path ~ ''\.zip$'' then return false;end if; -- zip запрещён (164.2.1)' || chr(10), '');
end $$;
