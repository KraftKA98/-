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
