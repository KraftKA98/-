-- Откат 20270123010700_gimmi_neutral_name.sql (новый аудит, п. 570): имя нового профиля — то, которое прислал сайт. Столбец с отметкой остаётся.
CREATE OR REPLACE FUNCTION gimmi_moderation.name_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_text text;
begin
  -- Правка с сайта или из серверной функции; служебные правки базы не проверяются.
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then return new; end if;
  if tg_op = 'UPDATE' and new.display_name is not distinct from old.display_name then return new; end if;
  v_text := gimmi_moderation.name_refusal(new.id, new.display_name);
  if v_text is null then return new; end if;
  if tg_op = 'INSERT' then
    new.display_name := gimmi_moderation.neutral_name(new.id);
    return new;
  end if;
  raise exception using errcode = '23514', message = v_text, hint = 'name_refused';
end $function$;

revoke update (name_asked_at) on public.profiles from authenticated;
