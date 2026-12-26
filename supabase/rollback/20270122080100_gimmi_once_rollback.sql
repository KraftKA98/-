-- Откат 20270122080100_gimmi_once: обёртки возвращаются к прежнему виду, схема с номерами отправки удаляется
-- (в ней только номера и ответы за двое суток — данных пользователей, которых нет в основных таблицах, там нет).
CREATE OR REPLACE FUNCTION public.hochu_social_v27(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_social_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_workspace_v25(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_workspace_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_service_v30(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin if not hochu_deletion_private.allowed() then raise exception 'Аккаунт удаляется или удалён' using errcode='42501';end if;return hochu_service_private.api(p_action,p_data);end$function$
;

CREATE OR REPLACE FUNCTION public.hochu_growth_v26(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_growth_private.api(p_action,p_data)$function$
;

CREATE OR REPLACE FUNCTION public.hochu_guidance_v32(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_guidance_private.api(p_action,p_data)$function$
;

-- выгрузка данных: список таблиц — прежний (без gimmi_once.sent)
CREATE OR REPLACE FUNCTION gimi_v144_private.other_columns()
 RETURNS TABLE(s name, t name, col name, strip text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with skip_tables (x) as (select unnest(array[
    -- Таблицы, которые собраны в именованные разделы выгрузки либо не содержат данных пользователя (служебные счётчики и отпечатки).
    'public.profiles','public.requests','public.offers','public.deals','public.messages','public.notifications',
    'public.seller_reviews','public.saved_searches','public.saved_sellers','public.seller_subscriptions',
    'public.hochu_direct_chats_v237','public.hochu_direct_messages_v237','public.hochu_business_verifications_v181',
    'public.hochu_rate_events_v15','hochu_guidance_private.tariff_orders','hochu_guidance_private.tariff_drafts',
    'hochu_calls_private.phone_contacts','hochu_social_private.favorites','hochu_crowd_media_private.favorites',
    'hochu_growth_private.buyer_reviews','gimi_meet_private.consents','gimi_launch_private.rate_windows',
    'hochu_deletion_private.reauth_v133','gimi_v144_private.export_log',
    'gimmi_v157_private.consents','gimmi_v157_private.publicity',
    -- ГИММИ 158 (AUDIT-113): разделы собраны с понятными названиями.
    'gimmi_v156_private.nps','gimmi_v156_private.user_sources','gimmi_v156_private.choice_reasons'])),
  skip_cols (x) as (select unnest(array[
    -- Столбцы, где человек указан не как хозяин записи: чужие заметки, блокировки, подписки на него, решения модерации.
    'hochu_workspace_private.blocks.other_id','hochu_social_private.follows.target_id','hochu_trade_private.notes.seller_id',
    'public.hochu_pro_audit_v19.actor_id','hochu_questions_private.questions.answered_by','gimi_v126_private.ideas.replied_by',
    'gimi_v122_private.term_changes.decided_by','hochu_guidance_private.schedule.delayed_by',
    -- Новый аудит, п. 559: жалобы НА человека (автор и текст — чужие), чужое фото, похожее на его, пометки фильтра
    -- к сообщениям, которые писали ему, и решения, которые он принимал как модератор.
    'public.hochu_reports.reported_user_id','gimmi_v156_private.photo_flags.match_owner',
    'gimmi_v151_safety.chat_events.recipient_id','gimmi_v151_safety.chat_events.decided_by',
    'gimmi_v151_safety.queue.decided_by','gimmi_v151_safety.decisions.actor',
    -- Новый аудит, п. 593: просьба снять вход с кодом — сотрудник, который её записал или отменил, не хозяин записи.
    'gimmi_access.mfa_resets.asked_by','gimmi_access.mfa_resets.cancelled_by'])),
  strip_cols (x) as (select unnest(array[
    -- Новый аудит, п. 559: чужие номера внутри своих записей — модератор, сотрудник, хозяин похожего фото
    -- (путь к файлу начинается с номера его владельца).
    'gimmi_v151_safety.chat_events.decided_by','gimmi_v151_safety.queue.decided_by',
    'gimmi_v156_private.photo_flags.match_owner','gimmi_v156_private.photo_flags.match_path',
    'gimi_v147_private.marks.match_owner','gimi_v147_private.marks.match_path',
    'public.hochu_pro_audit_v19.actor_id','gimi_v126_private.ideas.replied_by',
    -- Новый аудит, п. 593: в своей записи о снятии защиты человек видит срок и заметку, но не номер сотрудника.
    'gimmi_access.mfa_resets.asked_by','gimmi_access.mfa_resets.cancelled_by']))
  select n.nspname, c.relname, a.attname,
         coalesce((select array_agg(pg_catalog.split_part(z.x, '.', 3)) from strip_cols z
                    where pg_catalog.starts_with(z.x, n.nspname || '.' || c.relname || '.')), '{}'::text[])
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class c on c.oid = k.conrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
   where k.contype = 'f' and pg_catalog.array_length(k.conkey, 1) = 1
     and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
     and n.nspname not in ('auth', 'storage')
     and not exists (select 1 from skip_tables z where z.x = n.nspname || '.' || c.relname)
     and not exists (select 1 from skip_cols z where z.x = n.nspname || '.' || c.relname || '.' || a.attname)
     and a.attname !~ '(reviewer_id|reviewed_by|granted_by|hidden_by)'
   order by 1, 2, 3
$function$;
delete from gimmi_core.modules where schema_name = 'gimmi_once';
drop schema if exists gimmi_once cascade;
