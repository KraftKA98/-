-- Новый аудит, п. 570: имя нового человека — нейтральное, а не начало его почты.
-- 1. При создании профиля начало почты, «Пользователь» и пустое имя заменяются на «Покупатель NNNN» — и для прежней страницы сайта.
-- 2. profiles.name_asked_at — когда человека спросили «Как тебя называть?»: спрашиваем один раз, на всех его устройствах.
-- У прежних людей имя само не меняется: сайт только один раз спросит.
-- Откат: supabase/rollback/20270123010700_gimmi_neutral_name_rollback.sql
alter table public.profiles add column if not exists name_asked_at timestamptz;
grant update (name_asked_at) on public.profiles to authenticated;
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
  -- Новый аудит, п. 570: начало почты именем нового профиля не становится — ставится «Покупатель 4821».
  if tg_op = 'INSERT' and (pg_catalog.btrim(new.display_name) in ('', 'Пользователь')
     or pg_catalog.lower(pg_catalog.btrim(new.display_name)) = (select pg_catalog.lower(pg_catalog.split_part(u.email, '@', 1)) from auth.users u where u.id = new.id)) then
    new.display_name := gimmi_moderation.neutral_name(new.id);
    return new;
  end if;
  if v_text is null then return new; end if;
  if tg_op = 'INSERT' then
    new.display_name := gimmi_moderation.neutral_name(new.id);
    return new;
  end if;
  raise exception using errcode = '23514', message = v_text, hint = 'name_refused';
end $function$;
