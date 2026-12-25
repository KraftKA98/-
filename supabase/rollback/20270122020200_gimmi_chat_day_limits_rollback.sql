-- Откат 20270122020200_gimmi_chat_day_limits.sql (новый аудит, п. 584): возвращает прежний предел —
-- не больше 200 голосовых и 200 файлов чата за всё время.
CREATE OR REPLACE FUNCTION hochu_trade_private.voice_access(p_path text, mode text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();k text;ctx uuid;begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() or p_path!~'^[0-9a-f-]{36}/(direct|offer)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|ogg|m4a)$' then return false;end if;
 k:=split_part(p_path,'/',2);ctx:=split_part(p_path,'/',3)::uuid;
 if mode='delete' then return split_part(p_path,'/',1)=a::text and not exists(select 1 from hochu_trade_private.voices where path=p_path);end if;
 if not hochu_comfort_private.access(k,ctx,a) then return false;end if;
 if mode='write' then return split_part(p_path,'/',1)=a::text and not exists(select 1 from hochu_trade_private.voices where path=p_path) and (select count(*) from storage.objects where bucket_id='hochu-voice-v55' and split_part(name,'/',1)=a::text)<200;
 elsif mode='delete' then return split_part(p_path,'/',1)=a::text and not exists(select 1 from hochu_trade_private.voices where path=p_path);
 else return split_part(p_path,'/',1)=a::text or exists(select 1 from hochu_trade_private.voices where path=p_path and kind=k and context_id=ctx);end if;
end$function$;

CREATE OR REPLACE FUNCTION hochu_service_private.file_access(p_path text, p_write boolean DEFAULT false, p_delete boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_chat uuid;begin
 if auth.uid() is null or p_path!~'^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf|txt|docx|xlsx|zip)$' then return false;end if;
 if p_write and p_path ~ '\.zip$' then return false;end if; -- zip запрещён (164.2.1)
 v_chat:=split_part(p_path,'/',2)::uuid;
 if p_delete then return split_part(p_path,'/',1)=auth.uid()::text and not exists(select 1 from hochu_service_private.chat_files where path=p_path);end if;
 if not hochu_service_private.chat_access(v_chat) then return false;end if;
 if p_write then return split_part(p_path,'/',1)=auth.uid()::text and not exists(select 1 from hochu_service_private.chat_files where path=p_path) and (select count(*) from storage.objects where bucket_id='hochu-chat-files-v30' and split_part(name,'/',1)=auth.uid()::text)<200;end if;
 return exists(select 1 from hochu_service_private.chat_files f where f.path=p_path and f.chat_id=v_chat and exists(select 1 from public.hochu_direct_messages_v237 m where m.id=f.message_id and m.chat_id=v_chat)) or split_part(p_path,'/',1)=auth.uid()::text;
end$function$;
