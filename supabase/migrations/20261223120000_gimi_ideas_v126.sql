-- Гими 126 — раздел «Идеи для Гими»: предложения пользователей по развитию площадки.
-- Вошедший пользователь предлагает улучшение (название и описание), голосует за идеи и снимает свой голос,
-- видит статус («Новое» → «Рассматриваем» → «В работе» → «Готово») и официальный ответ администрации.
-- Опубликованные идеи читают все посетители, в том числе без входа; автор показан только отображаемым именем.
-- Статус, официальный ответ и скрытие меняет только администрация (public.hochu_admins).
-- Данные лежат в закрытой схеме; доступ — через одну функцию public.gimi_ideas_v126(действие, параметры).
-- Существующие таблицы, политики доступа, квоты желаний и тарифы не меняются: идеи и голоса квоту желаний не расходуют.
-- Используются существующие механизмы: ограничение частоты gimi_launch_private.consume, правило «телефоны и ссылки»
-- gimi_v117_private.has_contact, уведомления public.notifications, признак действующего аккаунта hochu_account_active_v10.
-- Удаление аккаунта: идеи, голоса и жалобы удаляемого пользователя удаляются вместе с учётной записью (как остальные
-- его публикации); пока удаление выполняется, его идеи уже не показываются.
-- Откат: supabase/rollback/20261223120000_gimi_ideas_v126_rollback.sql

create schema if not exists gimi_v126_private;
revoke all on schema gimi_v126_private from public, anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

create table if not exists gimi_v126_private.ideas (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  author_id uuid not null references auth.users(id) on delete cascade,
  client_token uuid not null,                -- метка отправки: повтор того же запроса не создаёт вторую идею
  title text not null,
  description text not null,
  title_key text not null,                   -- название без регистра и знаков: поиск точных повторов
  search_text text not null,                 -- название и описание в нижнем регистре: поиск
  tokens text[] not null default '{}'::text[], -- значимые слова названия: подбор похожих идей
  status text not null default 'new',
  admin_reply text,
  release_note text,                         -- для «Готово»: версия сайта или пояснение о выпущенном изменении
  replied_at timestamptz,
  replied_by uuid references auth.users(id) on delete set null,
  status_changed_at timestamptz,
  votes_count integer not null default 0,    -- ведётся триггером по таблице голосов
  revision integer not null default 1,
  edited_at timestamptz,
  hidden_at timestamptz,
  hidden_by uuid references auth.users(id) on delete set null,
  hidden_reason text,
  created_at timestamptz not null default clock_timestamp(),
  constraint ideas_number_v126 unique (number),
  constraint ideas_token_v126 unique (author_id, client_token),
  constraint ideas_title_v126 check (char_length(title) between 5 and 120),
  constraint ideas_description_v126 check (char_length(description) between 20 and 2000),
  constraint ideas_status_v126 check (status in ('new', 'reviewing', 'in_progress', 'done')),
  constraint ideas_reply_v126 check (admin_reply is null or char_length(admin_reply) between 1 and 2000),
  constraint ideas_release_v126 check (release_note is null or (status = 'done' and char_length(release_note) between 1 and 300)),
  constraint ideas_votes_v126 check (votes_count >= 0),
  constraint ideas_hidden_v126 check ((hidden_at is null) = (hidden_reason is null))
);
create index if not exists ideas_new_v126 on gimi_v126_private.ideas (created_at desc, id desc);
create index if not exists ideas_votes_idx_v126 on gimi_v126_private.ideas (votes_count desc, created_at desc, id desc);
create index if not exists ideas_author_v126 on gimi_v126_private.ideas (author_id, created_at desc);
create index if not exists ideas_title_key_v126 on gimi_v126_private.ideas (title_key);
create index if not exists ideas_tokens_v126 on gimi_v126_private.ideas using gin (tokens);
create index if not exists ideas_hidden_idx_v126 on gimi_v126_private.ideas (hidden_at) where hidden_at is not null;

-- Голоса: один аккаунт — один голос за идею.
create table if not exists gimi_v126_private.votes (
  idea_id uuid not null references gimi_v126_private.ideas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (idea_id, user_id)
);
create index if not exists votes_user_v126 on gimi_v126_private.votes (user_id);

-- Жалобы: одна жалоба от аккаунта на идею.
create table if not exists gimi_v126_private.reports (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references gimi_v126_private.ideas(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  details text not null default '',
  status text not null default 'new',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  constraint reports_once_v126 unique (idea_id, reporter_id),
  constraint reports_reason_v126 check (reason in ('spam', 'personal', 'abuse', 'other')),
  constraint reports_details_v126 check (char_length(details) <= 500),
  constraint reports_status_v126 check (status in ('new', 'hidden', 'dismissed'))
);
create index if not exists reports_queue_v126 on gimi_v126_private.reports (status, created_at);
create index if not exists reports_reporter_v126 on gimi_v126_private.reports (reporter_id);

-- Журнал изменений идеи: виден только администрации.
create table if not exists gimi_v126_private.events (
  id bigint generated always as identity primary key,
  idea_id uuid not null references gimi_v126_private.ideas(id) on delete cascade,
  kind text not null,
  actor_id uuid references auth.users(id) on delete set null,
  by_admin boolean not null default false,
  from_status text,
  to_status text,
  note text,
  created_at timestamptz not null default clock_timestamp(),
  constraint events_kind_v126 check (kind in ('created', 'edited', 'status', 'reply', 'hidden', 'unhidden', 'reports_dismissed'))
);
create index if not exists events_idea_v126 on gimi_v126_private.events (idea_id, id);

-- Связь уведомления с идеей: по ней уведомление открывает нужную идею.
create table if not exists gimi_v126_private.notices (
  notification_id uuid primary key references public.notifications(id) on delete cascade,
  idea_id uuid not null references gimi_v126_private.ideas(id) on delete cascade
);
create index if not exists notices_idea_v126 on gimi_v126_private.notices (idea_id);

alter table gimi_v126_private.ideas enable row level security;
alter table gimi_v126_private.votes enable row level security;
alter table gimi_v126_private.reports enable row level security;
alter table gimi_v126_private.events enable row level security;
alter table gimi_v126_private.notices enable row level security;
revoke all on all tables in schema gimi_v126_private from public, anon, authenticated;

-- ───────────────────────── Вспомогательные функции ─────────────────────────

create or replace function gimi_v126_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

create or replace function gimi_v126_private.as_int(p_text text, p_default integer)
returns integer language sql immutable set search_path = '' as $$
  select case when p_text ~ '^[0-9]{1,6}$' then p_text::integer else p_default end
$$;

-- Невидимые и управляющие символы убираются: ими обходят проверку телефонов и ссылок.
create or replace function gimi_v126_private.plain(p_text text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(replace(replace(coalesce(p_text, ''), E'\r\n', E'\n'), E'\r', E'\n'),
    '[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]', '', 'g')
$$;

-- Одна строка: название, причина, пояснение.
create or replace function gimi_v126_private.clean_line(p_text text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(gimi_v126_private.plain(p_text), '\s+', ' ', 'g'))
$$;

-- Многострочный текст: описание, официальный ответ.
create or replace function gimi_v126_private.clean_text(p_text text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(gimi_v126_private.plain(p_text), '[ \t\u00A0]+', ' ', 'g'), ' ?\n ?', E'\n', 'g'), '\n{3,}', E'\n\n', 'g'), E' \n')
$$;

create or replace function gimi_v126_private.norm(p_text text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(replace(lower(coalesce(p_text, '')), 'ё', 'е'), '\s+', ' ', 'g'))
$$;

-- Название для поиска точных повторов: без регистра, «ё» и знаков препинания.
create or replace function gimi_v126_private.title_key(p_title text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(gimi_v126_private.norm(p_title), '[^a-zа-я0-9]+', ' ', 'g'))
$$;

-- Основа слова: у русских слов срезается окончание, чтобы «тёмную тему» находило «тёмная тема».
create or replace function gimi_v126_private.stem(p_word text)
returns text language sql immutable set search_path = '' as $$
  select case when p_word ~ '^[а-я]{4,}$' then (
      select case when char_length(s.r) >= 3 then s.r else p_word end
        from (select regexp_replace(p_word, '(иями|ями|ами|ого|его|ому|ему|ыми|ими|ией|ием|ах|ях|ых|их|ов|ев|ей|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ью|ом|ем|ам|ям|ия|ию|ии|а|я|ы|и|у|ю|е|о|ь)$', '') as r) s)
    else p_word end
$$;

-- Значимые слова названия без служебных слов — для подбора похожих идей.
create or replace function gimi_v126_private.tokens(p_text text)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct gimi_v126_private.stem(w)), '{}'::text[])
    from regexp_split_to_table(gimi_v126_private.norm(p_text), '[^a-zа-я0-9]+') as w
   where char_length(w) >= 3
     and w <> all (array['для','или','при','под','над','без','это','этот','эта','эти','как','что','чтобы','чтоб','все','всех','его','она','они','оно','нам','вам','вас','нас',
       'мне','меня','было','была','были','быть','есть','еще','уже','очень','тоже','также','если','когда','где','там','тут','про','или','либо','ведь','вот','так','такой','такая','такое','такие',
       'можно','нужно','нужна','нужен','нужны','надо','хочу','хочется','хотелось','хотим','прошу','пожалуйста','сделать','сделайте','добавить','добавьте','добавление','дайте','сделаем',
       'возможность','возможности','функция','функцию','функции','гими','gimi','сайт','сайта','сайте','сайту','площадка','площадке','площадки','новый','новая','новое','новые','the','and','for'])
$$;

-- Слова поискового запроса (не больше шести): каждое должно встретиться в названии или описании.
create or replace function gimi_v126_private.terms(p_query text)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(t.s), '{}'::text[]) from (
    select distinct gimi_v126_private.stem(w) as s
      from regexp_split_to_table(gimi_v126_private.norm(left(coalesce(p_query, ''), 100)), '[^a-zа-я0-9]+') as w
     where char_length(w) >= 2
     limit 6) t
$$;

-- Личные данные и контакты в тексте, который увидят все. Возвращает вид находки или null.
-- Телефоны и ссылки — по действующему правилу площадки (gimi_v117_private.has_contact); дополнительно почта и ник в мессенджере.
create or replace function gimi_v126_private.personal(p_text text)
returns text language plpgsql stable set search_path = '' as $$
declare
  v_text text := gimi_v126_private.plain(p_text);
begin
  if v_text ~* '[a-z0-9._%+-]+\s*(@|\(at\)|\[at\])\s*[a-zа-я0-9-]+\s*\.\s*[a-zа-я]{2,}' then return 'email'; end if;
  if v_text ~* '(https?://|www\.|t\.me/|wa\.me/|vk\.com/)' then return 'link'; end if;
  if regexp_replace(v_text, '[\s\-\(\)\+\.]', '', 'g') ~ '[0-9]{10,}' then return 'phone'; end if;
  if v_text ~* '(^|[^a-zа-я0-9._%+-])@[a-z0-9_]{4,}' then return 'handle'; end if;
  if gimi_v117_private.has_contact(v_text) then return 'contact'; end if;
  return null;
end $$;

create or replace function gimi_v126_private.personal_message(p_kind text, p_where text)
returns text language sql immutable set search_path = '' as $$
  select case p_kind
    when 'email' then 'Уберите адрес электронной почты из ' || p_where || ': идею увидят все посетители.'
    when 'phone' then 'Уберите номер телефона из ' || p_where || ': идею увидят все посетители.'
    when 'link' then 'Уберите ссылку из ' || p_where || ': ссылки в идеях не публикуются.'
    when 'handle' then 'Уберите ник в мессенджере или соцсети из ' || p_where || ': идею увидят все посетители.'
    else 'Уберите телефоны, ссылки и другие контакты из ' || p_where || ': идею увидят все посетители.' end
$$;

-- Признаки спама и пустого текста. Возвращает понятное объяснение или null.
create or replace function gimi_v126_private.spam(p_title text, p_description text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_letters text := regexp_replace(p_title, '[^A-Za-zА-Яа-яЁё]', '', 'g');
  v_words integer;
begin
  if char_length(v_letters) < 3 then return 'Напишите название словами: по нему идею будут искать.'; end if;
  if p_title ~ '(.)\1{5,}' or p_description ~ '([^\s\-=_.*])\1{7,}' then return 'Уберите повторяющиеся подряд символы и опишите идею словами.'; end if;
  if char_length(v_letters) >= 10 and char_length(regexp_replace(v_letters, '[^A-ZА-ЯЁ]', '', 'g')) > char_length(v_letters) * 0.7 then
    return 'Не пишите название заглавными буквами.';
  end if;
  select count(distinct w) into v_words from regexp_split_to_table(gimi_v126_private.norm(p_description), '[^a-zа-я0-9]+') w where char_length(w) >= 2;
  if v_words < 3 or gimi_v126_private.title_key(p_description) = gimi_v126_private.title_key(p_title) then
    return 'Опишите идею подробнее: что изменить и чем это поможет.';
  end if;
  return null;
end $$;

-- Имя автора для показа: только отображаемое имя профиля. Имя, похожее на контакт, и имя по умолчанию не показываются.
create or replace function gimi_v126_private.author_name(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when btrim(p.display_name) = '' or lower(btrim(p.display_name)) = 'пользователь'
                  or gimi_v126_private.personal(p.display_name) is not null then null
                else left(btrim(p.display_name), 80) end
      from public.profiles p where p.id = p_user), 'Пользователь Гими')
$$;

create or replace function gimi_v126_private.status_name(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case p_status when 'new' then 'Новое' when 'reviewing' then 'Рассматриваем' when 'in_progress' then 'В работе' when 'done' then 'Готово' else p_status end
$$;

-- Идея опубликована для всех: не скрыта, и аккаунт автора не удаляется.
create or replace function gimi_v126_private.published(i gimi_v126_private.ideas)
returns boolean language sql stable security definer set search_path = '' as $$
  select i.hidden_at is null and not exists (select 1 from hochu_deletion_private.markers m where m.user_id = i.author_id)
$$;

-- Карточка идеи для показа. Служебные сведения (автор, жалобы) получает только администрация.
create or replace function gimi_v126_private.card(i gimi_v126_private.ideas, p_uid uuid, p_admin boolean, p_full boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id, 'number', i.number, 'title', i.title,
    'description', case when p_full or char_length(i.description) <= 280 then i.description else rtrim(left(i.description, 277)) || '…' end,
    'long', not p_full and char_length(i.description) > 280,
    'status', i.status, 'votes', i.votes_count,
    'created_at', i.created_at, 'edited_at', i.edited_at, 'status_changed_at', i.status_changed_at,
    'reply', i.admin_reply, 'replied_at', i.replied_at, 'release_note', i.release_note,
    'author', gimi_v126_private.author_name(i.author_id),
    'mine', p_uid is not null and i.author_id = p_uid,
    'voted', p_uid is not null and exists (select 1 from gimi_v126_private.votes v where v.idea_id = i.id and v.user_id = p_uid),
    'reported', p_uid is not null and exists (select 1 from gimi_v126_private.reports r where r.idea_id = i.id and r.reporter_id = p_uid),
    'can_edit', p_uid is not null and i.author_id = p_uid and i.status = 'new' and i.admin_reply is null and i.hidden_at is null,
    'can_delete', p_uid is not null and i.author_id = p_uid and i.status = 'new' and i.admin_reply is null,
    'revision', i.revision)
  || case when p_admin or (p_uid is not null and i.author_id = p_uid)
       then jsonb_build_object('hidden', i.hidden_at is not null, 'hidden_reason', i.hidden_reason) else jsonb_build_object('hidden', false) end
  || case when p_admin
       then jsonb_build_object('author_id', i.author_id, 'hidden_at', i.hidden_at,
              'reports_new', (select count(*) from gimi_v126_private.reports r where r.idea_id = i.id and r.status = 'new'))
       else '{}'::jsonb end
$$;

-- Ограничение частоты существующим механизмом площадки, но с понятным текстом и сроком.
create or replace function gimi_v126_private.limit_rate(p_uid uuid, p_kind text, p_seconds integer, p_cap integer, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_left integer;
begin
  begin
    perform gimi_launch_private.consume(p_uid, p_kind, p_seconds, p_cap);
  exception when sqlstate 'P0001' then
    v_left := greatest(1, ceil(p_seconds - (extract(epoch from clock_timestamp())::numeric % p_seconds))::integer);
    raise exception '%', p_message || ' Повторите ' || case
        when v_left >= 5400 then 'примерно через ' || round(v_left / 3600.0) || ' ч.'
        when v_left >= 90 then 'примерно через ' || ceil(v_left / 60.0) || ' мин.'
        else 'через минуту.' end
      using errcode = 'P0001';
  end;
end $$;

-- Уведомление на сайте со ссылкой на идею. Сбой уведомления не отменяет основное действие.
-- Пока прежнее уведомление об этой идее не прочитано, оно обновляется, а не множится.
create or replace function gimi_v126_private.note(p_recipient uuid, p_idea uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_recipient is null then return; end if;
  begin
    select n.id into v_id from gimi_v126_private.notices x join public.notifications n on n.id = x.notification_id
     where x.idea_id = p_idea and n.recipient_id = p_recipient and n.read_at is null
     order by n.created_at desc limit 1;
    if v_id is not null then
      update public.notifications set title = left(p_title, 120), body = left(p_body, 500), created_at = now() where id = v_id;
      return;
    end if;
    insert into public.notifications (recipient_id, title, body) values (p_recipient, left(p_title, 120), left(p_body, 500)) returning id into v_id;
    insert into gimi_v126_private.notices (notification_id, idea_id) values (v_id, p_idea);
  exception when others then
    raise warning 'gimi v126: уведомление пропущено: %', sqlerrm;
  end;
end $$;

-- Число голосов идеи всегда равно числу строк в таблице голосов: меняется в той же транзакции, что и голос.
create or replace function gimi_v126_private.votes_count()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update gimi_v126_private.ideas set votes_count = votes_count + 1 where id = new.idea_id;
    return null;
  end if;
  update gimi_v126_private.ideas set votes_count = votes_count - 1 where id = old.idea_id;
  return null;
end $$;
drop trigger if exists votes_count_v126 on gimi_v126_private.votes;
create trigger votes_count_v126 after insert or delete on gimi_v126_private.votes
  for each row execute function gimi_v126_private.votes_count();

revoke all on all functions in schema gimi_v126_private from public, anon, authenticated;

-- ───────────────────────── Функция раздела ─────────────────────────
-- Чтение (list, get, similar) доступно всем посетителям. Остальное — вошедшим с действующим аккаунтом;
-- действия admin_* — только администрации.

create or replace function public.gimi_ideas_v126(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_admin boolean := false;
  v_active boolean := false;
  i gimi_v126_private.ideas%rowtype;
  o gimi_v126_private.ideas%rowtype;
  v_id uuid;
  v_token uuid;
  v_scope text;
  v_status text;
  v_sort text;
  v_limit integer;
  v_offset integer;
  v_query text;
  v_terms text[];
  v_tokens text[];
  v_need integer;
  v_total bigint;
  v_items jsonb;
  v_title text;
  v_description text;
  v_key text;
  v_found text;
  v_reply text;
  v_release text;
  v_reason text;
  v_details text;
  v_on boolean;
  v_n integer;
  v_status_changed boolean;
  v_reply_changed boolean;
  v_release_changed boolean;
  v_extra jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(v_data) <> 'object' then raise exception 'Некорректные параметры' using errcode = '22023'; end if;
  if p_action is null or p_action not in ('list', 'get', 'similar', 'create', 'update', 'delete', 'vote', 'report', 'notice_target',
                                          'admin_set', 'admin_hide', 'admin_dismiss') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  if v_uid is not null then
    v_active := public.hochu_account_active_v10();
    v_admin := v_active and exists (select 1 from public.hochu_admins a where a.user_id = v_uid);
  end if;
  if p_action not in ('list', 'get', 'similar') then
    if v_uid is null then raise exception 'Войдите в аккаунт, чтобы продолжить' using errcode = '42501'; end if;
    if not v_active then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;
  end if;
  if p_action like 'admin\_%' and not v_admin then
    raise exception 'Это действие доступно только администрации' using errcode = '42501';
  end if;
  v_id := gimi_v126_private.as_uuid(v_data->>'id');

  -- ── Список: поиск, сортировка, фильтр статуса, страницы ──
  if p_action = 'list' then
    v_scope := coalesce(nullif(v_data->>'scope', ''), 'all');
    if v_scope not in ('all', 'mine', 'hidden', 'reported') then raise exception 'Неизвестный список' using errcode = '22023'; end if;
    if v_scope = 'mine' and v_uid is null then raise exception 'Войдите в аккаунт, чтобы увидеть свои идеи' using errcode = '42501'; end if;
    if v_scope in ('hidden', 'reported') and not v_admin then raise exception 'Этот список доступен только администрации' using errcode = '42501'; end if;
    v_status := nullif(v_data->>'status', '');
    if v_status is not null and v_status not in ('new', 'reviewing', 'in_progress', 'done') then raise exception 'Неизвестный статус' using errcode = '22023'; end if;
    v_sort := coalesce(nullif(v_data->>'sort', ''), 'new');
    if v_sort not in ('new', 'votes') then raise exception 'Неизвестная сортировка' using errcode = '22023'; end if;
    v_limit := least(greatest(gimi_v126_private.as_int(v_data->>'limit', 10), 1), 30);
    v_offset := greatest(gimi_v126_private.as_int(v_data->>'offset', 0), 0);
    v_query := gimi_v126_private.clean_line(left(coalesce(v_data->>'q', ''), 100));
    v_terms := gimi_v126_private.terms(v_query);
    if v_query <> '' and cardinality(v_terms) = 0 then
      v_total := 0; v_items := '[]'::jsonb; v_extra := jsonb_build_object('short_query', true);
    else
      select coalesce(max(f.total), 0),
             coalesce(jsonb_agg(gimi_v126_private.card(f.i, v_uid, v_admin, false) order by f.rn) filter (where f.rn > v_offset and f.rn <= v_offset + v_limit), '[]'::jsonb)
        into v_total, v_items
        from (
          select x as i, count(*) over () as total,
                 row_number() over (order by case when v_sort = 'votes' then x.votes_count end desc nulls last, x.created_at desc, x.id desc) as rn
            from gimi_v126_private.ideas x
           where case v_scope
                   when 'mine' then x.author_id = v_uid
                   when 'hidden' then x.hidden_at is not null
                   when 'reported' then exists (select 1 from gimi_v126_private.reports r where r.idea_id = x.id and r.status = 'new')
                   else x.hidden_at is null and not exists (select 1 from hochu_deletion_private.markers m where m.user_id = x.author_id) end
             and (v_status is null or x.status = v_status)
             and not exists (select 1 from unnest(v_terms) t where position(t in x.search_text) = 0)) f;
    end if;
    return jsonb_build_object('items', v_items, 'total', v_total, 'offset', v_offset, 'limit', v_limit,
        'signed_in', v_uid is not null, 'can_post', v_active, 'admin', v_admin,
        'mine_total', case when v_uid is not null then (select count(*) from gimi_v126_private.ideas x where x.author_id = v_uid) end,
        'rules', jsonb_build_object('ideas_per_day', 3, 'edits_per_hour', 10, 'votes_per_hour', 60, 'reports_per_day', 5,
                                    'title_min', 5, 'title_max', 120, 'description_min', 20, 'description_max', 2000))
      || case when v_admin then jsonb_build_object(
           'reports_new', (select count(distinct r.idea_id) from gimi_v126_private.reports r where r.status = 'new'),
           'hidden_total', (select count(*) from gimi_v126_private.ideas x where x.hidden_at is not null)) else '{}'::jsonb end
      || v_extra;

  -- ── Одна идея ──
  elsif p_action = 'get' then
    select * into i from gimi_v126_private.ideas where id = v_id;
    if not found or not (v_admin or (v_uid is not null and i.author_id = v_uid) or gimi_v126_private.published(i)) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if v_admin then
      v_extra := jsonb_build_object(
        'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at) order by r.created_at desc)
                               from gimi_v126_private.reports r where r.idea_id = i.id), '[]'::jsonb),
        'events', coalesce((select jsonb_agg(e.item order by e.id desc) from (
                               select ev.id, jsonb_build_object('kind', ev.kind, 'by_admin', ev.by_admin, 'from', ev.from_status, 'to', ev.to_status, 'note', ev.note, 'at', ev.created_at) as item
                                 from gimi_v126_private.events ev where ev.idea_id = i.id order by ev.id desc limit 30) e), '[]'::jsonb));
    end if;
    return jsonb_build_object('idea', gimi_v126_private.card(i, v_uid, v_admin, true), 'signed_in', v_uid is not null, 'can_post', v_active, 'admin', v_admin) || v_extra;

  -- ── Похожие идеи: показываются перед созданием ──
  elsif p_action = 'similar' then
    v_tokens := gimi_v126_private.tokens(left(coalesce(v_data->>'title', ''), 200));
    if cardinality(v_tokens) = 0 then return jsonb_build_object('items', '[]'::jsonb); end if;
    v_need := case when cardinality(v_tokens) >= 3 then 2 else 1 end;
    select coalesce(jsonb_agg(gimi_v126_private.card(s.i, v_uid, v_admin, false) order by s.rn), '[]'::jsonb) into v_items from (
      select m.i, row_number() over (order by m.shared desc, (m.i).votes_count desc, (m.i).created_at desc) as rn from (
        select x as i, (select count(*) from unnest(x.tokens) t where t = any (v_tokens)) as shared
          from gimi_v126_private.ideas x
         where x.tokens && v_tokens and x.hidden_at is null
           and not exists (select 1 from hochu_deletion_private.markers d where d.user_id = x.author_id)
           and (v_id is null or x.id <> v_id)) m
       where m.shared >= v_need
       order by rn limit 5) s;
    return jsonb_build_object('items', v_items);

  -- ── Новая идея ──
  elsif p_action = 'create' then
    v_token := gimi_v126_private.as_uuid(v_data->>'token');
    if v_token is null then raise exception 'Не хватает метки отправки. Обновите страницу и повторите' using errcode = '22023'; end if;
    -- Запросы одного автора идут по очереди: двойное нажатие и повтор не создают вторую идею.
    perform pg_advisory_xact_lock(hashtextextended('gimi_idea_author:' || v_uid::text, 126));
    select * into i from gimi_v126_private.ideas where author_id = v_uid and client_token = v_token;
    if found then
      return jsonb_build_object('created', true, 'repeated', true, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
    end if;
    v_title := gimi_v126_private.clean_line(v_data->>'title');
    v_description := gimi_v126_private.clean_text(v_data->>'description');
    if char_length(v_title) not between 5 and 120 then raise exception 'Название — от 5 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_description) not between 20 and 2000 then raise exception 'Описание — от 20 до 2000 символов' using errcode = '22023'; end if;
    v_found := gimi_v126_private.personal(v_title);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'названия') using errcode = '22023'; end if;
    v_found := gimi_v126_private.personal(v_description);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'описания') using errcode = '22023'; end if;
    v_found := gimi_v126_private.spam(v_title, v_description);
    if v_found is not null then raise exception '%', v_found using errcode = '22023'; end if;
    v_key := gimi_v126_private.title_key(v_title);
    -- Одинаковые названия от разных авторов тоже идут по очереди: опубликована будет одна идея.
    perform pg_advisory_xact_lock(hashtextextended('gimi_idea_title:' || v_key, 126));
    select x.* into o from gimi_v126_private.ideas x where x.title_key = v_key and (x.author_id = v_uid or gimi_v126_private.published(x))
     order by (x.author_id = v_uid) desc, x.created_at limit 1;
    if found then
      return jsonb_build_object('created', false, 'reason', 'duplicate', 'existing', gimi_v126_private.card(o, v_uid, v_admin, false));
    end if;
    perform gimi_v126_private.limit_rate(v_uid, 'idea_create_v126', 86400, 3, 'Можно предложить не больше 3 идей за сутки.');
    insert into gimi_v126_private.ideas (author_id, client_token, title, description, title_key, search_text, tokens)
    values (v_uid, v_token, v_title, v_description, v_key, gimi_v126_private.norm(v_title || ' ' || v_description), gimi_v126_private.tokens(v_title))
    returning * into i;
    insert into gimi_v126_private.events (idea_id, kind, actor_id, to_status) values (i.id, 'created', v_uid, 'new');
    return jsonb_build_object('created', true, 'repeated', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));

  -- ── Правка автором: пока статус «Новое», нет официального ответа и идея не скрыта ──
  elsif p_action = 'update' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found or (i.author_id <> v_uid and not gimi_v126_private.published(i)) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if i.author_id <> v_uid then raise exception 'Изменить идею может только её автор' using errcode = '42501'; end if;
    if i.hidden_at is not null then raise exception 'Идея скрыта модератором: изменить её нельзя' using errcode = 'P0001'; end if;
    if i.status <> 'new' or i.admin_reply is not null then
      raise exception 'Администрация уже рассматривает идею или ответила на неё: текст больше не меняется' using errcode = 'P0001';
    end if;
    if v_data ? 'revision' and gimi_v126_private.as_int(v_data->>'revision', -1) <> i.revision then
      raise exception 'Идея изменилась. Откройте её заново' using errcode = '40001';
    end if;
    v_title := gimi_v126_private.clean_line(v_data->>'title');
    v_description := gimi_v126_private.clean_text(v_data->>'description');
    if char_length(v_title) not between 5 and 120 then raise exception 'Название — от 5 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_description) not between 20 and 2000 then raise exception 'Описание — от 20 до 2000 символов' using errcode = '22023'; end if;
    if v_title = i.title and v_description = i.description then
      return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
    end if;
    v_found := gimi_v126_private.personal(v_title);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'названия') using errcode = '22023'; end if;
    v_found := gimi_v126_private.personal(v_description);
    if v_found is not null then raise exception '%', gimi_v126_private.personal_message(v_found, 'описания') using errcode = '22023'; end if;
    v_found := gimi_v126_private.spam(v_title, v_description);
    if v_found is not null then raise exception '%', v_found using errcode = '22023'; end if;
    v_key := gimi_v126_private.title_key(v_title);
    if v_key <> i.title_key then
      perform pg_advisory_xact_lock(hashtextextended('gimi_idea_title:' || v_key, 126));
      select x.* into o from gimi_v126_private.ideas x where x.title_key = v_key and x.id <> i.id and (x.author_id = v_uid or gimi_v126_private.published(x))
       order by x.created_at limit 1;
      if found then
        return jsonb_build_object('changed', false, 'reason', 'duplicate', 'existing', gimi_v126_private.card(o, v_uid, v_admin, false));
      end if;
    end if;
    perform gimi_v126_private.limit_rate(v_uid, 'idea_edit_v126', 3600, 10, 'Слишком много правок идей за час.');
    update gimi_v126_private.ideas
       set title = v_title, description = v_description, title_key = v_key,
           search_text = gimi_v126_private.norm(v_title || ' ' || v_description), tokens = gimi_v126_private.tokens(v_title),
           edited_at = clock_timestamp(), revision = revision + 1
     where id = i.id returning * into i;
    insert into gimi_v126_private.events (idea_id, kind, actor_id) values (i.id, 'edited', v_uid);
    return jsonb_build_object('changed', true, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));

  -- ── Автор убирает свою идею: пока статус «Новое» и нет официального ответа ──
  elsif p_action = 'delete' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then return jsonb_build_object('deleted', true, 'repeated', true); end if;
    if i.author_id <> v_uid then
      if gimi_v126_private.published(i) then raise exception 'Убрать идею может только её автор' using errcode = '42501'; end if;
      return jsonb_build_object('deleted', true, 'repeated', true);
    end if;
    if i.status <> 'new' or i.admin_reply is not null then
      raise exception 'Администрация уже рассматривает идею или ответила на неё: убрать её нельзя. Напишите в поддержку' using errcode = 'P0001';
    end if;
    delete from gimi_v126_private.ideas where id = i.id;
    return jsonb_build_object('deleted', true, 'repeated', false);

  -- ── Голос: клиент передаёт желаемое состояние, повтор ничего не меняет ──
  elsif p_action = 'vote' then
    if jsonb_typeof(v_data->'on') is distinct from 'boolean' then raise exception 'Не указано, поставить или снять голос' using errcode = '22023'; end if;
    v_on := (v_data->>'on')::boolean;
    select * into i from gimi_v126_private.ideas where id = v_id;
    if not found or not gimi_v126_private.published(i) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if v_on then
      insert into gimi_v126_private.votes (idea_id, user_id) values (i.id, v_uid) on conflict do nothing;
      get diagnostics v_n = row_count;
      if v_n = 1 then
        perform gimi_v126_private.limit_rate(v_uid, 'idea_vote_v126', 3600, 60, 'Слишком много голосов за час.');
      end if;
    else
      delete from gimi_v126_private.votes where idea_id = i.id and user_id = v_uid;
      get diagnostics v_n = row_count;
    end if;
    return jsonb_build_object('id', i.id, 'changed', v_n = 1,
      'voted', exists (select 1 from gimi_v126_private.votes v where v.idea_id = i.id and v.user_id = v_uid),
      'votes', (select x.votes_count from gimi_v126_private.ideas x where x.id = i.id));

  -- ── Жалоба ──
  elsif p_action = 'report' then
    v_reason := v_data->>'reason';
    v_details := gimi_v126_private.clean_text(v_data->>'details');
    if v_reason is null or v_reason not in ('spam', 'personal', 'abuse', 'other') then raise exception 'Выберите причину жалобы' using errcode = '22023'; end if;
    if char_length(v_details) > 500 then raise exception 'Пояснение — до 500 символов' using errcode = '22023'; end if;
    if v_reason = 'other' and char_length(v_details) < 5 then raise exception 'Для причины «Другое» коротко опишите, что не так' using errcode = '22023'; end if;
    select * into i from gimi_v126_private.ideas where id = v_id;
    if not found or not gimi_v126_private.published(i) then
      raise exception 'Идея недоступна: её скрыли или удалили' using errcode = 'P0001';
    end if;
    if i.author_id = v_uid then raise exception 'На свою идею пожаловаться нельзя' using errcode = '22023'; end if;
    insert into gimi_v126_private.reports (idea_id, reporter_id, reason, details) values (i.id, v_uid, v_reason, v_details)
    on conflict (idea_id, reporter_id) do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      perform gimi_v126_private.limit_rate(v_uid, 'idea_report_v126', 86400, 5, 'Можно отправить не больше 5 жалоб на идеи за сутки.');
    end if;
    return jsonb_build_object('reported', true, 'repeated', v_n = 0);

  -- ── Куда ведёт уведомление ──
  elsif p_action = 'notice_target' then
    select x.idea_id into v_id from gimi_v126_private.notices x join public.notifications n on n.id = x.notification_id
     where x.notification_id = v_id and n.recipient_id = v_uid;
    return jsonb_build_object('idea_id', v_id);

  -- ── Администрация: статус, официальный ответ, версия или пояснение для «Готово» ──
  elsif p_action = 'admin_set' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then raise exception 'Идея не найдена' using errcode = 'P0001'; end if;
    v_status := v_data->>'status';
    if v_status is null or v_status not in ('new', 'reviewing', 'in_progress', 'done') then raise exception 'Выберите статус' using errcode = '22023'; end if;
    v_reply := nullif(gimi_v126_private.clean_text(v_data->>'reply'), '');
    v_release := nullif(gimi_v126_private.clean_line(v_data->>'release_note'), '');
    if char_length(v_reply) > 2000 then raise exception 'Официальный ответ — до 2000 символов' using errcode = '22023'; end if;
    if char_length(v_release) > 300 then raise exception 'Версия сайта или пояснение — до 300 символов' using errcode = '22023'; end if;
    if v_release is not null and v_status <> 'done' then
      raise exception 'Версию сайта или пояснение о выпуске можно указать только для статуса «Готово»' using errcode = '22023';
    end if;
    v_status_changed := i.status is distinct from v_status;
    v_reply_changed := i.admin_reply is distinct from v_reply;
    v_release_changed := i.release_note is distinct from v_release;
    if not (v_status_changed or v_reply_changed or v_release_changed) then
      return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
    end if;
    if v_data ? 'revision' and gimi_v126_private.as_int(v_data->>'revision', -1) <> i.revision then
      raise exception 'Идея изменилась. Обновите карточку и повторите' using errcode = '40001';
    end if;
    update gimi_v126_private.ideas
       set status = v_status, admin_reply = v_reply, release_note = v_release,
           replied_at = case when v_reply_changed then case when v_reply is null then null else clock_timestamp() end else replied_at end,
           replied_by = case when v_reply_changed then case when v_reply is null then null else v_uid end else replied_by end,
           status_changed_at = case when v_status_changed then clock_timestamp() else status_changed_at end,
           revision = revision + 1
     where id = i.id returning * into o;
    if v_status_changed then
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, from_status, to_status, note) values (i.id, 'status', v_uid, true, i.status, v_status, v_release);
    end if;
    if v_reply_changed or (v_release_changed and not v_status_changed) then
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, note) values (i.id, 'reply', v_uid, true, left(coalesce(v_reply, v_release, ''), 200));
    end if;
    if o.author_id <> v_uid and (v_status_changed or (v_reply_changed and v_reply is not null) or (v_release_changed and v_release is not null)) then
      perform gimi_v126_private.note(o.author_id, o.id,
        case when v_status_changed then 'Идеи для Гими · статус изменён' else 'Идеи для Гими · ответ администрации' end,
        'Идея «' || left(o.title, 80) || '»: статус «' || gimi_v126_private.status_name(o.status) || '».'
          || case when o.release_note is not null then ' Выпущено: ' || left(o.release_note, 120) || '.' else '' end
          || case when o.admin_reply is not null then ' Есть ответ администрации.' else '' end);
    end if;
    return jsonb_build_object('changed', true, 'idea', gimi_v126_private.card(o, v_uid, v_admin, true));

  -- ── Администрация: скрыть идею или вернуть её в список ──
  elsif p_action = 'admin_hide' then
    if jsonb_typeof(v_data->'hidden') is distinct from 'boolean' then raise exception 'Не указано, скрыть или вернуть идею' using errcode = '22023'; end if;
    v_on := (v_data->>'hidden')::boolean;
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then raise exception 'Идея не найдена' using errcode = 'P0001'; end if;
    if v_on then
      v_reason := gimi_v126_private.clean_line(v_data->>'reason');
      if char_length(v_reason) not between 4 and 300 then raise exception 'Укажите причину скрытия: от 4 до 300 символов. Её увидит автор' using errcode = '22023'; end if;
      if i.hidden_at is not null then
        return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
      end if;
      update gimi_v126_private.ideas set hidden_at = clock_timestamp(), hidden_by = v_uid, hidden_reason = v_reason, revision = revision + 1
       where id = i.id returning * into o;
      update gimi_v126_private.reports set status = 'hidden', reviewed_by = v_uid, reviewed_at = clock_timestamp() where idea_id = i.id and status = 'new';
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, note) values (i.id, 'hidden', v_uid, true, v_reason);
      if o.author_id <> v_uid then
        perform gimi_v126_private.note(o.author_id, o.id, 'Идеи для Гими · идея скрыта',
          'Идея «' || left(o.title, 80) || '» скрыта модератором. Причина: ' || v_reason);
      end if;
    else
      if i.hidden_at is null then
        return jsonb_build_object('changed', false, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
      end if;
      update gimi_v126_private.ideas set hidden_at = null, hidden_by = null, hidden_reason = null, revision = revision + 1
       where id = i.id returning * into o;
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin) values (i.id, 'unhidden', v_uid, true);
      if o.author_id <> v_uid then
        perform gimi_v126_private.note(o.author_id, o.id, 'Идеи для Гими · идея снова опубликована',
          'Идея «' || left(o.title, 80) || '» снова видна всем посетителям.');
      end if;
    end if;
    return jsonb_build_object('changed', true, 'idea', gimi_v126_private.card(o, v_uid, v_admin, true));

  -- ── Администрация: отклонить новые жалобы на идею ──
  elsif p_action = 'admin_dismiss' then
    select * into i from gimi_v126_private.ideas where id = v_id for update;
    if not found then raise exception 'Идея не найдена' using errcode = 'P0001'; end if;
    update gimi_v126_private.reports set status = 'dismissed', reviewed_by = v_uid, reviewed_at = clock_timestamp() where idea_id = i.id and status = 'new';
    get diagnostics v_n = row_count;
    if v_n > 0 then
      insert into gimi_v126_private.events (idea_id, kind, actor_id, by_admin, note) values (i.id, 'reports_dismissed', v_uid, true, v_n::text);
    end if;
    return jsonb_build_object('dismissed', v_n, 'idea', gimi_v126_private.card(i, v_uid, v_admin, true));
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;

revoke all on function public.gimi_ideas_v126(text, jsonb) from public;
grant execute on function public.gimi_ideas_v126(text, jsonb) to anon, authenticated;
