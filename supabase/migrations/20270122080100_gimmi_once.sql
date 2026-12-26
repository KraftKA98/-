-- Новый аудит, п. 525: «номер отправки» — повтор после оборванного ответа не создаёт вторую запись.
-- Сервер всё сделал, а ответ не дошёл (метро, лифт): человек нажимает ещё раз, и появляются две регулярные покупки, два шаблона,
-- два ответа в поддержку. Форма теперь присылает номер (client_key в p_data, один на форму до ответа «готово»); база помнит
-- номер и на повтор возвращает прежний ответ, ничего не выполняя второй раз.
-- Механизм общий: схема gimmi_once и пять тонких обёрток public.hochu_*(p_action, p_data). Внутренние функции не меняются
-- и номера не видят. Без номера (уже выложенный сайт) всё работает по-прежнему.
-- Номера и ответы хранятся двое суток и удаляются вместе с аккаунтом.

create schema if not exists gimmi_once;
revoke all on schema gimmi_once from public, anon;
grant usage on schema gimmi_once to authenticated, service_role;

create table if not exists gimmi_once.sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  key uuid not null,
  kind text not null check (char_length(kind) between 1 and 120),
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key, kind)
);
alter table gimmi_once.sent enable row level security;   -- политик нет: читают и пишут только функции ниже
revoke all on table gimmi_once.sent from public, anon, authenticated;
comment on table gimmi_once.sent is 'Номера отправки форм и ответы на них (п. 525): повтор с тем же номером получает прежний ответ. Хранение — двое суток.';

insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_once', 'core', 'cascade', 'Номера отправки форм: повтор после обрыва связи не создаёт вторую запись')
on conflict (schema_name) do nothing;

-- Ответ на этот номер уже есть? Замок на (человек, номер) держится до конца транзакции: два одновременных одинаковых
-- запроса выполняются по очереди, и второй видит ответ первого.
create or replace function gimmi_once.find(p_kind text, p_key uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); v jsonb;
begin
  if v_uid is null or p_key is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_key::text, 525));
  select jsonb_build_object('r', s.result) into v from gimmi_once.sent s where s.user_id = v_uid and s.key = p_key and s.kind = p_kind;
  return v;
end $function$;

-- Запомнить ответ. Заодно убираются номера этого человека старше двух суток и сверх последних 200;
-- ответ больше 64 КБ не запоминается (это чтение большого списка, повтор для него безвреден).
create or replace function gimmi_once.keep(p_kind text, p_key uuid, p_result jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or p_key is null then return; end if;
  if pg_column_size(p_result) > 65536 then return; end if;
  delete from gimmi_once.sent s where s.user_id = v_uid and (s.created_at < now() - interval '2 days'
    or s.created_at < (select o.created_at from gimmi_once.sent o where o.user_id = v_uid order by o.created_at desc offset 199 limit 1));
  insert into gimmi_once.sent (user_id, key, kind, result) values (v_uid, p_key, p_kind, p_result) on conflict do nothing;
end $function$;

revoke all on function gimmi_once.find(text, uuid) from public, anon;
revoke all on function gimmi_once.keep(text, uuid, jsonb) from public, anon;
grant execute on function gimmi_once.find(text, uuid) to authenticated, service_role;
grant execute on function gimmi_once.keep(text, uuid, jsonb) to authenticated, service_role;

create or replace function public.hochu_social_v27(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare v_key uuid; v jsonb;
begin
  -- без номера отправки (уже выложенный сайт) — как раньше; гостю номер не нужен
  if p_data is null or jsonb_typeof(p_data) <> 'object' or not p_data ? 'client_key' then return hochu_social_private.api(p_action, p_data); end if;
  if auth.uid() is null then return hochu_social_private.api(p_action, p_data - 'client_key'); end if;
  v_key := (p_data->>'client_key')::uuid;
  v := gimmi_once.find('social:' || p_action, v_key);
  if v is not null then return v->'r'; end if;
  v := hochu_social_private.api(p_action, p_data - 'client_key');
  perform gimmi_once.keep('social:' || p_action, v_key, v);
  return v;
end $function$;

create or replace function public.hochu_workspace_v25(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare v_key uuid; v jsonb;
begin
  -- без номера отправки (уже выложенный сайт) — как раньше; гостю номер не нужен
  if p_data is null or jsonb_typeof(p_data) <> 'object' or not p_data ? 'client_key' then return hochu_workspace_private.api(p_action, p_data); end if;
  if auth.uid() is null then return hochu_workspace_private.api(p_action, p_data - 'client_key'); end if;
  v_key := (p_data->>'client_key')::uuid;
  v := gimmi_once.find('workspace:' || p_action, v_key);
  if v is not null then return v->'r'; end if;
  v := hochu_workspace_private.api(p_action, p_data - 'client_key');
  perform gimmi_once.keep('workspace:' || p_action, v_key, v);
  return v;
end $function$;

create or replace function public.hochu_service_v30(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare v_key uuid; v jsonb;
begin
  if not hochu_deletion_private.allowed() then raise exception 'Аккаунт удаляется или удалён' using errcode='42501'; end if;
  -- без номера отправки (уже выложенный сайт) — как раньше; гостю номер не нужен
  if p_data is null or jsonb_typeof(p_data) <> 'object' or not p_data ? 'client_key' then return hochu_service_private.api(p_action, p_data); end if;
  if auth.uid() is null then return hochu_service_private.api(p_action, p_data - 'client_key'); end if;
  v_key := (p_data->>'client_key')::uuid;
  v := gimmi_once.find('service:' || p_action, v_key);
  if v is not null then return v->'r'; end if;
  v := hochu_service_private.api(p_action, p_data - 'client_key');
  perform gimmi_once.keep('service:' || p_action, v_key, v);
  return v;
end $function$;

create or replace function public.hochu_growth_v26(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare v_key uuid; v jsonb;
begin
  -- без номера отправки (уже выложенный сайт) — как раньше; гостю номер не нужен
  if p_data is null or jsonb_typeof(p_data) <> 'object' or not p_data ? 'client_key' then return hochu_growth_private.api(p_action, p_data); end if;
  if auth.uid() is null then return hochu_growth_private.api(p_action, p_data - 'client_key'); end if;
  v_key := (p_data->>'client_key')::uuid;
  v := gimmi_once.find('growth:' || p_action, v_key);
  if v is not null then return v->'r'; end if;
  v := hochu_growth_private.api(p_action, p_data - 'client_key');
  perform gimmi_once.keep('growth:' || p_action, v_key, v);
  return v;
end $function$;

create or replace function public.hochu_guidance_v32(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare v_key uuid; v jsonb;
begin
  -- без номера отправки (уже выложенный сайт) — как раньше; гостю номер не нужен
  if p_data is null or jsonb_typeof(p_data) <> 'object' or not p_data ? 'client_key' then return hochu_guidance_private.api(p_action, p_data); end if;
  if auth.uid() is null then return hochu_guidance_private.api(p_action, p_data - 'client_key'); end if;
  v_key := (p_data->>'client_key')::uuid;
  v := gimmi_once.find('guidance:' || p_action, v_key);
  if v is not null then return v->'r'; end if;
  v := hochu_guidance_private.api(p_action, p_data - 'client_key');
  perform gimmi_once.keep('guidance:' || p_action, v_key, v);
  return v;
end $function$;

-- «Скачать мои данные»: таблица номеров отправки — служебная (копии ответов на двое суток), в выгрузку не идёт.
-- Полное тело функции — с актуального стенда (после 20270121050250_gimmi_access_export), добавлена одна строка в skip_tables.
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
    'gimmi_v156_private.nps','gimmi_v156_private.user_sources','gimmi_v156_private.choice_reasons',
    -- Новый аудит, п. 525: номера отправки форм — служебные копии ответов сервера на двое суток; в ответе может стоять
    -- номер второго человека (сделка, встреча), поэтому в «Скачать мои данные» они не идут.
    'gimmi_once.sent'])),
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
