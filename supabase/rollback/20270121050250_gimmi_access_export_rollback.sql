-- Откат 20270121050250_gimmi_access_export.sql: прежний список столбцов выгрузки (как в 20270121010300).
-- После отката в «Скачать мои данные» снова попадают номера сотрудников из просьб снять вход с кодом.

create or replace function gimi_v144_private.other_columns()
returns table (s name, t name, col name, strip text[])
language sql stable security definer set search_path = '' as $function$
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
    'gimmi_v151_safety.queue.decided_by','gimmi_v151_safety.decisions.actor'])),
  strip_cols (x) as (select unnest(array[
    -- Новый аудит, п. 559: чужие номера внутри своих записей — модератор, сотрудник, хозяин похожего фото
    -- (путь к файлу начинается с номера его владельца).
    'gimmi_v151_safety.chat_events.decided_by','gimmi_v151_safety.queue.decided_by',
    'gimmi_v156_private.photo_flags.match_owner','gimmi_v156_private.photo_flags.match_path',
    'gimi_v147_private.marks.match_owner','gimi_v147_private.marks.match_path',
    'public.hochu_pro_audit_v19.actor_id','gimi_v126_private.ideas.replied_by']))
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
revoke all on function gimi_v144_private.other_columns() from public, anon, authenticated;
