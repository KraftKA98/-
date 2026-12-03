-- Гими 106 — «Идём вместе»: подтверждение 18+ и принятие правил перед записью, формат «Книжный клуб».
-- Отметка 18+ — заявление самого участника, а не проверка возраста. Дата рождения и документы не запрашиваются.
-- Запрет для подтверждённо несовершеннолетних ставит модератор отдельной записью (в профиле поля возраста нет).

insert into gimi_meet_private.config (key, value) values ('rules_version', '2026-12-03') on conflict (key) do nothing;

-- Что и когда принял участник: версия правил и время. Одна строка на каждую запись, резерв или начало оплаты.
create table gimi_meet_private.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  meet_id uuid references gimi_meet_private.meets(id) on delete set null,
  action text not null,
  rules_version text not null,
  adult_confirmed boolean not null check (adult_confirmed),
  accepted_at timestamptz not null default now()
);
create index consents_user_v106 on gimi_meet_private.consents (user_id, accepted_at desc);
alter table gimi_meet_private.consents enable row level security;

-- Аккаунты, по которым подтверждено, что человеку меньше 18. Заполняет только модератор через базу.
create table gimi_meet_private.age_blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table gimi_meet_private.age_blocks enable row level security;
revoke all on all tables in schema gimi_meet_private from public, anon, authenticated, service_role;

-- Новый формат. «Картинг» остаётся допустимым значением: старые встречи не трогаем.
alter table gimi_meet_private.meets drop constraint if exists meets_format_check;
alter table gimi_meet_private.meets add constraint meets_format_check
  check (format in ('football', 'sport', 'karting', 'book', 'cinema', 'boardgames', 'hike', 'other'));

do $$
declare v_def text; missing constant text := 'Фрагмент для правки не найден: ';
begin
  -- Карточка: действующая версия правил и признак запрета по возрасту (виден только самому человеку).
  select pg_get_functiondef('gimi_meet_private.card(uuid, uuid, boolean)'::regprocedure) into v_def;
  if position('''rules_version''' in v_def) = 0 then
    if position('''pay_mode'', gimi_meet_private.setting(''pay_mode''),' in v_def) = 0 or position('''state'', v_state,' in v_def) = 0 then raise exception '%', missing || 'card'; end if;
    v_def := replace(v_def, '''pay_mode'', gimi_meet_private.setting(''pay_mode''),',
      '''pay_mode'', gimi_meet_private.setting(''pay_mode''), ''rules_version'', gimi_meet_private.setting(''rules_version''),');
    v_def := replace(v_def, '''state'', v_state,',
      '''state'', v_state, ''minor'', exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = p_viewer),');
    execute v_def;
  end if;

  -- Запись, резерв и начало оплаты: оба подтверждения проверяет сервер и сохраняет версию правил и время.
  select pg_get_functiondef('public.gimi_meet_v101(text, jsonb)'::regprocedure) into v_def;
  if position('gimi_meet_private.consents' in v_def) = 0 then
    if position('    v_dep := gimi_meet_private.deposit(pr.price_per_person);' in v_def) = 0 then raise exception '%', missing || 'consent'; end if;
    execute replace(v_def, '    v_dep := gimi_meet_private.deposit(pr.price_per_person);',
      '    if exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = v_uid) then
      raise exception ''Участие во встречах доступно только с 18 лет'' using errcode = ''42501'';
    end if;
    if coalesce((p_data->>''adult'')::boolean, false) is not true then raise exception ''Подтвердите, что вам исполнилось 18 лет'' using errcode = ''22023''; end if;
    if coalesce((p_data->>''rules'')::boolean, false) is not true then raise exception ''Примите правила участия'' using errcode = ''22023''; end if;
    if coalesce(p_data->>''rules_version'', '''') is distinct from gimi_meet_private.setting(''rules_version'') then
      raise exception ''Правила участия обновились — прочитайте и примите новую редакцию'' using errcode = ''22023'';
    end if;
    insert into gimi_meet_private.consents (user_id, meet_id, action, rules_version, adult_confirmed)
    values (v_uid, m.id, p_action, gimi_meet_private.setting(''rules_version''), true);
    v_dep := gimi_meet_private.deposit(pr.price_per_person);');
  end if;
end $$;
