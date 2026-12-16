-- ГИММИ 156 (AUD-079): единые переключатели функций и общая основа разделов 156.
--   * схема gimmi_v156_private — данные всех разделов 156; клиентам (anon/authenticated) закрыта, доступ только через функции;
--   * flags — переключатели (ключ, включено, описание, кто и когда изменил) и flag_log — журнал изменений;
--   * public.gimmi_flags_v156() — клиент при старте получает ТОЛЬКО список ключей включённых функций;
--   * public.gimmi_flags_admin_v156(action, data) — экран CONTROL: смотреть — администратор или владелец, менять — владелец.
-- Прежние разрозненные настройки (проверка фото v116/v147, «Похожее в магазинах» v148, интеграции CL-069, программы CL-075,
-- задачи диспетчера, правила безопасности) НЕ переносятся: у них свои таблицы и своя логика, второй источник правды
-- изменил бы поведение. Экран показывает их текущее состояние только для просмотра (legacy_switches).

create schema if not exists gimmi_v156_private;
revoke all on schema gimmi_v156_private from public, anon, authenticated;
comment on schema gimmi_v156_private is 'ГИММИ 156: данные новых функций и CONTROL. Клиентам закрыта, доступ только через функции public.gimmi_*_v156';

create table if not exists gimmi_v156_private.flags (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,59}$'),
  enabled boolean not null default false,
  description text not null check (char_length(description) between 3 and 300),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
comment on table gimmi_v156_private.flags is 'Переключатели функций. Клиент получает только ключи включённых (gimmi_flags_v156).';

create table if not exists gimmi_v156_private.flag_log (
  id bigint generated always as identity primary key,
  key text not null,
  enabled boolean not null,
  actor uuid references auth.users (id) on delete set null,
  note text check (note is null or char_length(note) <= 200),
  at timestamptz not null default now()
);
create index if not exists flag_log_key_at_v156 on gimmi_v156_private.flag_log (key, at desc);
create index if not exists flag_log_at_v156 on gimmi_v156_private.flag_log (at desc);

alter table gimmi_v156_private.flags enable row level security;
alter table gimmi_v156_private.flag_log enable row level security;
revoke all on all tables in schema gimmi_v156_private from public, anon, authenticated;
revoke all on all sequences in schema gimmi_v156_private from public, anon, authenticated;

-- Новые функции релиза 156 включены сразу (одобрены владельцем); выключить можно на экране CONTROL.
insert into gimmi_v156_private.flags (key, enabled, description) values
  ('seller_response_time', true, 'AUD-056: «Обычно отвечает за ~N ч» в карточке продавца и предложения'),
  ('no_offer_nudge', true, 'AUD-060: уведомление автору, если за 24 часа нет предложений, и кнопка «Позвать продавцов»'),
  ('nps_after_deal', true, 'AUD-063: вопрос «Порекомендуете ГИММИ другу?» после завершённой сделки'),
  ('photo_dhash', true, 'AUD-064: проверка фото предложений на заимствование (пометка для модерации)'),
  ('choice_reason', true, 'AUD-066: причина выбора предложения, обезличенный итог для остальных продавцов'),
  ('buyer_badges', true, 'AUD-067: положительные признаки покупателя в карточке желания'),
  ('utm_sources', true, 'AUD-080: учёт источников трафика (метки UTM и сайт-источник)')
on conflict (key) do nothing;

-- ---------- Общие проверки ----------
-- Уровень доступа к CONTROL: 'owner' | 'admin'; иначе — отказ 42501.
create or replace function gimmi_v156_private.admin_level()
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.hochu_account_active_v10() then
    raise exception 'Войдите в доступный аккаунт' using errcode = '42501';
  end if;
  if public.hochu_is_owner_v11() then return 'owner'; end if;
  if public.hochu_is_admin() then return 'admin'; end if;
  raise exception 'Раздел доступен только администраторам' using errcode = '42501';
end $$;

-- Включена ли функция. Нет записи — включена (запись удалена по ошибке не должна молча выключать функцию).
create or replace function gimmi_v156_private.flag(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select f.enabled from gimmi_v156_private.flags f where f.key = p_key), true)
$$;

-- Прежние переключатели — только чтение, из их собственных таблиц (если таблица есть).
create or replace function gimmi_v156_private.legacy_switches()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; b boolean; n int; t int; j jsonb;
begin
  if to_regclass('gimi_private.image_check_config_v116') is not null then
    execute 'select bool_or(required) from gimi_private.image_check_config_v116' into b;
    v := v || jsonb_build_object('key', 'image_check_required', 'title', 'Обязательная проверка фото на сервере (v116)',
      'enabled', coalesce(b, false), 'where', 'Настраивается в базе (gimi_private.image_check_config_v116)');
  end if;
  if to_regclass('gimi_v147_private.settings') is not null then
    execute 'select bool_or(layer2) from gimi_v147_private.settings' into b;
    v := v || jsonb_build_object('key', 'photo_auth_layer2', 'title', 'Поиск фото продавцов в интернете (v147)',
      'enabled', coalesce(b, false), 'where', 'Админка → вкладка «Фото»');
  end if;
  if to_regclass('gimi_v148_private.settings') is not null then
    execute 'select bool_or(enabled) from gimi_v148_private.settings' into b;
    v := v || jsonb_build_object('key', 'shops_similar', 'title', '«Похожее в магазинах» (v148)',
      'enabled', coalesce(b, false), 'where', 'Админка → вкладка «Магазины»');
  end if;
  if to_regclass('gimmi_v151_biz.providers') is not null then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''title'', title, ''enabled'', enabled) order by sort), ''[]'') from gimmi_v151_biz.providers' into j;
    v := v || jsonb_build_object('key', 'biz_integrations', 'title', 'Интеграции продавца (CL-069)', 'items', j,
      'where', 'Админка → «Магазины» → партнёры и сервисы (владелец)');
  end if;
  if to_regclass('gimmi_v151_biz.programs') is not null then
    execute 'select count(*) filter (where enabled), count(*) from gimmi_v151_biz.programs' into n, t;
    v := v || jsonb_build_object('key', 'biz_programs', 'title', 'Партнёрские программы (CL-075)', 'on', n, 'total', t,
      'where', 'Админка → «Магазины» → партнёры');
  end if;
  if to_regclass('gimmi_ops_v151.tasks') is not null then
    execute 'select count(*) filter (where enabled), count(*) from gimmi_ops_v151.tasks' into n, t;
    v := v || jsonb_build_object('key', 'ops_tasks', 'title', 'Фоновые задачи диспетчера', 'on', n, 'total', t,
      'where', 'Админка → «Фоновые задачи»');
  end if;
  if to_regclass('gimmi_v151_safety.rules') is not null then
    execute 'select count(*) filter (where enabled), count(*) from gimmi_v151_safety.rules' into n, t;
    v := v || jsonb_build_object('key', 'safety_rules', 'title', 'Правила безопасности чатов и объявлений', 'on', n, 'total', t,
      'where', 'Админка → «Безопасность»');
  end if;
  return v;
end $$;

-- ---------- Клиент: список включённых функций ----------
create or replace function public.gimmi_flags_v156()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(f.key order by f.key), '{}'::text[]) from gimmi_v156_private.flags f where f.enabled
$$;
comment on function public.gimmi_flags_v156() is 'ГИММИ 156: ключи включённых функций (без описаний и авторов изменений)';

-- ---------- CONTROL: переключатели ----------
create or replace function public.gimmi_flags_admin_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_level text := gimmi_v156_private.admin_level(); v_uid uuid := auth.uid();
  v_key text := p_data ->> 'key'; v_on boolean; v_note text; f gimmi_v156_private.flags;
begin
  if p_action = 'list' then
    return jsonb_build_object(
      'can_manage', v_level = 'owner',
      'flags', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'enabled', x.enabled, 'description', x.description,
          'updated_at', x.updated_at, 'updated_by', x.updated_by, 'updated_by_name', p.display_name) order by x.key)
        from gimmi_v156_private.flags x left join public.profiles p on p.id = x.updated_by), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object('key', l.key, 'enabled', l.enabled, 'at', l.at, 'note', l.note,
          'actor', l.actor, 'actor_name', p.display_name) order by l.at desc)
        from (select * from gimmi_v156_private.flag_log order by at desc limit 50) l left join public.profiles p on p.id = l.actor), '[]'::jsonb),
      'legacy', gimmi_v156_private.legacy_switches());
  end if;
  if p_action <> 'set' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if v_level <> 'owner' then raise exception 'Менять переключатели может только владелец площадки' using errcode = '42501'; end if;
  v_on := (p_data ->> 'enabled')::boolean;
  if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
  v_note := nullif(left(btrim(coalesce(p_data ->> 'note', '')), 200), '');
  select * into f from gimmi_v156_private.flags where key = v_key for update;
  if not found then raise exception 'Переключатель не найден' using errcode = 'P0002'; end if;
  if f.enabled = v_on then return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', false); end if;
  update gimmi_v156_private.flags set enabled = v_on, updated_by = v_uid, updated_at = now() where key = v_key;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values (v_key, v_on, v_uid, v_note);
  return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', true);
end $$;

-- ---------- Права ----------
revoke all on all functions in schema gimmi_v156_private from public, anon, authenticated;
revoke all on function public.gimmi_flags_v156() from public;
grant execute on function public.gimmi_flags_v156() to anon, authenticated;
revoke all on function public.gimmi_flags_admin_v156(text, jsonb) from public, anon;
grant execute on function public.gimmi_flags_admin_v156(text, jsonb) to authenticated;
