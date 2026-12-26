-- Откат 20270123010500_gimmi_team_names.sql (новый аудит, п. 563): имя профиля снова не сравнивается с именами команды. Уже заменённые имена остаются.
drop trigger if exists a1_gimmi_name on public.profiles;
drop function if exists public.gimmi_names(text, jsonb);
drop function if exists gimmi_moderation.name_guard();
drop function if exists gimmi_moderation.name_refusal(uuid, text);
drop function public.hochu_direct_inbox_v237();
CREATE OR REPLACE FUNCTION public.hochu_direct_inbox_v237()
 RETURNS TABLE(chat_id uuid, other_user_id uuid, other_name text, last_message_at timestamp with time zone, last_message text, unread_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT
  c.id,
  CASE
   WHEN c.user_low = auth.uid() THEN c.user_high
   ELSE c.user_low
  END,
  p.display_name,
  c.last_message_at,
  (
   SELECT m.body
   FROM public.hochu_direct_messages_v237 m
   WHERE m.chat_id = c.id
   ORDER BY m.created_at DESC,m.id DESC
   LIMIT 1
  ),
  (
   SELECT count(*)
   FROM public.hochu_direct_messages_v237 m
   WHERE m.chat_id = c.id
    AND m.sender_id <> auth.uid()
    AND m.read_at IS NULL
  )
 FROM public.hochu_direct_chats_v237 c
 JOIN public.profiles p ON p.id = (
  CASE
   WHEN c.user_low = auth.uid() THEN c.user_high
   ELSE c.user_low
  END
 )
 WHERE auth.uid() IS NOT NULL
  AND (c.user_low = auth.uid() OR c.user_high = auth.uid())
 ORDER BY c.last_message_at DESC NULLS LAST,c.created_at DESC
 LIMIT 200;
$function$;
revoke all on function public.hochu_direct_inbox_v237() from public, anon;
grant execute on function public.hochu_direct_inbox_v237() to authenticated;

-- Разрешённые по обращениям имена нужны и после повторного применения: таблица остаётся, доступа с сайта к ней нет.
delete from gimmi_v151_safety.rules where code in ('chat_app_code', 'chat_forward_mail');
delete from gimmi_v151_safety.samples where body in ('Скинь последние 4 цифры трек-номера', 'Код ошибки на экране E21', 'Перешли письмо с чеком, пожалуйста', 'Номер заказа в приложении СДЭК', 'На экране есть царапина', 'Пришли фото экрана');
drop function if exists gimmi_moderation.neutral_name(uuid);
drop function if exists gimmi_moderation.name_problem(text);
drop function if exists gimmi_moderation.name_fold(text);
