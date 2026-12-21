-- ГИММИ 164.2.1 (аудит, п. 132): архивы ZIP больше не принимаются во вложениях переписки.
-- Уже отправленные архивы остаются доступны участникам переписки: запрет действует только на новую загрузку.
update storage.buckets set allowed_mime_types = array_remove(allowed_mime_types, 'application/zip')
 where id = 'hochu-chat-files-v30' and allowed_mime_types is not null;

do $$
declare
  src text := pg_get_functiondef('hochu_service_private.file_access(text,boolean,boolean)'::regprocedure);
  anchor text := ' v_chat:=split_part(p_path,''/'',2)::uuid;';
begin
  if position('zip запрещён' in src) > 0 then return; end if;
  if position(anchor in src) = 0 then raise exception 'file_access: не найдено место вставки'; end if;
  execute replace(src, anchor, ' if p_write and p_path ~ ''\.zip$'' then return false;end if; -- zip запрещён (164.2.1)' || chr(10) || anchor);
end $$;
