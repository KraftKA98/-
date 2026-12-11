-- Гими 124 — версия значимых условий предложения и отметка «Предложение обновлено».
-- Покупатель видит, какие предложения продавцы изменили после того, как он открывал их в последний раз,
-- и может раскрыть «Было → Стало». Сервер сам ведёт номер версии: он растёт только при изменении значимых условий
-- (цена, описание с характеристиками/комплектностью/доставкой/сроком/гарантией, срок действия цены, отличия
-- альтернативы, наличие и ожидаемая дата поступления, число фото). Служебные обновления версию не меняют.
-- Просмотренная версия хранится отдельно для покупателя и предложения. Получение отметок просмотром не считается.
-- Существующие таблицы не меняются: данные лежат в закрытой схеме, доступ — только через функцию ниже.
-- Снимок условий сделки (deals.offer_price / offer_description / quantity, gimi_v119_private.deal_terms) не затрагивается.
-- Старые предложения получают версию 1 и считаются просмотренными: ложных массовых отметок нет.
-- Откат: supabase/rollback/20261221120000_gimi_offer_revision_v124_rollback.sql
--
-- Как добавить новое значимое условие (например, «единицу цены»):
--   1) одна строка в gimi_v124_private.terms() — ключ и значение (см. пометку «ПЕРЕЧЕНЬ ЗНАЧИМЫХ УСЛОВИЙ»);
--   2) если значение лежит не в public.offers, а в другой таблице — один триггер на неё:
--        create trigger zz_offer_revision_v124 after insert or update or delete on <таблица>
--          for each row execute function gimi_v124_private.on_related();        -- в таблице должен быть столбец offer_id
--   3) если у уже существующих предложений новое поле сразу непустое — в той же миграции выполнить
--        select gimi_v124_private.rebase(array['<ключ>']);
--      (вписывает текущее значение поля во все сохранённые снимки, не поднимая версию и не создавая отметок).
--   Пустые значения (null) в снимок не попадают, поэтому само добавление строки версий не меняет.
--
-- Подпись для сверки стенда и рабочего проекта (один запрос, результат — «число объектов:md5»):
--   select count(*) || ':' || md5(string_agg(x.def, E'\n' order by x.def)) from (
--     select 'fn ' || p.oid::regprocedure || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' '
--            || coalesce((select string_agg(a.grantee::regrole::text || '=' || a.privilege_type, ',' order by 1) from aclexplode(p.proacl) a), '') as def
--       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--      where n.nspname = 'gimi_v124_private' or (n.nspname = 'public' and p.proname = 'gimi_offer_updates_v124')
--     union all
--     select 'col ' || c.table_name || '.' || c.column_name || ' ' || c.data_type || ' ' || c.is_nullable || ' ' || coalesce(c.column_default, '')
--       from information_schema.columns c where c.table_schema = 'gimi_v124_private'
--     union all
--     select 'con ' || conrelid::regclass || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'gimi_v124_private'::regnamespace
--     union all
--     select 'idx ' || indexdef from pg_indexes where schemaname = 'gimi_v124_private'
--     union all
--     select 'rls ' || c.relname || ' ' || c.relrowsecurity || ' ' || coalesce((select string_agg(a.grantee::regrole::text || '=' || a.privilege_type, ',' order by 1) from aclexplode(c.relacl) a), '')
--       from pg_class c where c.relnamespace = 'gimi_v124_private'::regnamespace and c.relkind = 'r'
--     union all
--     select 'trg ' || t.tgrelid::regclass || ' ' || pg_get_triggerdef(t.oid) from pg_trigger t
--      where not t.tgisinternal and t.tgname = 'zz_offer_revision_v124'
--   ) x;

create schema if not exists gimi_v124_private;
revoke all on schema gimi_v124_private from public, anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

-- Текущая версия предложения и снимок его значимых условий.
create table if not exists gimi_v124_private.revisions (
  offer_id uuid primary key references public.offers(id) on delete cascade,
  revision integer not null default 1 check (revision >= 1),
  terms jsonb not null,
  created_at timestamptz not null default now(),
  created_txid bigint not null default txid_current(),
  changed_at timestamptz not null default now()
);
alter table gimi_v124_private.revisions enable row level security;
revoke all on gimi_v124_private.revisions from public, anon, authenticated;

-- Журнал: снимок условий на каждую версию. По нему строится достоверное «Было → Стало»
-- относительно той версии, которую покупатель действительно открывал.
create table if not exists gimi_v124_private.history (
  offer_id uuid not null references public.offers(id) on delete cascade,
  revision integer not null check (revision >= 1),
  terms jsonb not null,
  created_at timestamptz not null default now(),
  primary key (offer_id, revision)
);
alter table gimi_v124_private.history enable row level security;
revoke all on gimi_v124_private.history from public, anon, authenticated;

-- Просмотренная версия: отдельно для покупателя и предложения.
create table if not exists gimi_v124_private.views (
  buyer_id uuid not null references auth.users(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  seen_revision integer not null check (seen_revision >= 1),
  seen_at timestamptz not null default now(),
  primary key (buyer_id, offer_id)
);
create index if not exists views_offer_v124 on gimi_v124_private.views (offer_id);
alter table gimi_v124_private.views enable row level security;
revoke all on gimi_v124_private.views from public, anon, authenticated;

-- ───────────────────────── Помощники ─────────────────────────

create or replace function gimi_v124_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;
revoke all on function gimi_v124_private.as_uuid(text) from public, anon, authenticated;

-- Снимок значимых условий предложения. Единственное место, где перечислены условия, от которых зависит выбор.
-- Значения приведены к виду, не зависящему от настроек соединения (время — в UTC), пустые не записываются.
create or replace function gimi_v124_private.terms(p_offer uuid)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    -- ↓↓↓ ПЕРЕЧЕНЬ ЗНАЧИМЫХ УСЛОВИЙ: новое условие — одна строка «ключ, значение» ↓↓↓
    'price',             o.price,                                                     -- цена продавца (в торгах — текущая ставка)
    'description',       nullif(btrim(replace(o.description, E'\r\n', E'\n'), E' \t\r\n'), ''),  -- характеристики, комплектность, доставка, срок передачи, гарантия
    'valid_until',       to_char(coalesce(ren.valid_until, o.valid_until) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),  -- срок действия цены с учётом продления
    'alternative',       case when o.is_alternative then coalesce(nullif(btrim(o.alternative_diff), ''), 'да') end,  -- отличия альтернативы от желания
    'availability',      a.status,                                                    -- наличие: in_stock / to_order / expected
    'expected_from',     a.expected_from,                                             -- ожидаемая дата поступления
    'expected_to',       a.expected_to,
    'availability_note', a.note,                                                      -- комментарий продавца о наличии
    'photos',            nullif((select count(*) from public.offer_images i where i.offer_id = o.id), 0)  -- число фото предложения
    -- ↑↑↑ конец перечня ↑↑↑
  ))
  from public.offers o
  left join hochu_trade_private.renewals ren on ren.offer_id = o.id
  left join gimi_v119_private.availability a on a.offer_id = o.id
  where o.id = p_offer
$$;
revoke all on function gimi_v124_private.terms(uuid) from public, anon, authenticated;

-- Пересчёт версии после любого изменения предложения или связанных с ним данных.
-- Версия растёт только если снимок значимых условий действительно изменился. Одновременные правки одного
-- предложения выполняются по очереди (блокировка строки версии), поэтому каждая значимая правка получает свой номер.
-- p_fold: правка считается частью уже существующей версии (фото, догружаемые сразу после отправки предложения).
create or replace function gimi_v124_private.touch(p_offer uuid, p_fold boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  h gimi_v124_private.revisions%rowtype;
  v_terms jsonb;
  v_rows integer;
begin
  if p_offer is null then return null; end if;
  v_terms := gimi_v124_private.terms(p_offer);
  if v_terms is null then return null; end if;                    -- предложение уже удалено
  insert into gimi_v124_private.revisions (offer_id, terms) values (p_offer, v_terms) on conflict (offer_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 1 then
    insert into gimi_v124_private.history (offer_id, revision, terms) values (p_offer, 1, v_terms) on conflict (offer_id, revision) do nothing;
    return 1;
  end if;
  select * into h from gimi_v124_private.revisions where offer_id = p_offer for update;
  if not found then return null; end if;
  v_terms := gimi_v124_private.terms(p_offer);                    -- после блокировки: учитывает всё уже зафиксированное
  if v_terms is null then return null; end if;
  if h.terms = v_terms then return h.revision; end if;            -- служебное обновление: условия те же
  if p_fold or (h.created_txid = txid_current() and h.created_at = now()) then
    -- Та же операция, что создала версию (предложение и наличие отправлены вместе), либо догрузка фото:
    -- уточняем снимок текущей версии, номер не меняем.
    update gimi_v124_private.revisions set terms = v_terms where offer_id = p_offer;
    update gimi_v124_private.history set terms = v_terms where offer_id = p_offer and revision = h.revision;
    return h.revision;
  end if;
  update gimi_v124_private.revisions set revision = h.revision + 1, terms = v_terms, changed_at = clock_timestamp() where offer_id = p_offer;
  insert into gimi_v124_private.history (offer_id, revision, terms) values (p_offer, h.revision + 1, v_terms)
  on conflict (offer_id, revision) do update set terms = excluded.terms, created_at = now();
  -- Журнал не растёт бесконечно: храним последние версии и те, которые кто-то отметил просмотренными.
  delete from gimi_v124_private.history x
   where x.offer_id = p_offer and x.revision < h.revision - 30
     and not exists (select 1 from gimi_v124_private.views v where v.offer_id = p_offer and v.seen_revision = x.revision);
  return h.revision + 1;
end $$;
revoke all on function gimi_v124_private.touch(uuid, boolean) from public, anon, authenticated;

-- Новое значимое поле: вписать его текущее значение во все сохранённые снимки, не поднимая версию.
create or replace function gimi_v124_private.rebase(p_keys text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_terms jsonb;
  v_add jsonb;
  v_count integer := 0;
begin
  if p_keys is null or cardinality(p_keys) = 0 then return 0; end if;
  for r in select offer_id from gimi_v124_private.revisions order by offer_id for update loop
    v_terms := gimi_v124_private.terms(r.offer_id);
    if v_terms is null then continue; end if;
    select coalesce(jsonb_object_agg(k, v_terms -> k), '{}'::jsonb) into v_add from unnest(p_keys) k where v_terms ? k;
    update gimi_v124_private.revisions set terms = (terms - p_keys) || v_add where offer_id = r.offer_id;
    update gimi_v124_private.history set terms = (terms - p_keys) || v_add where offer_id = r.offer_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function gimi_v124_private.rebase(text[]) from public, anon, authenticated;

-- ───────────────────────── Триггеры ─────────────────────────
-- Ошибка учёта версий не должна мешать отправке предложения, ставке или правке наличия: она только записывается в журнал.

create or replace function gimi_v124_private.on_offer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform gimi_v124_private.touch(new.id);
  exception when others then
    raise warning 'gimi v124: версия предложения не пересчитана: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function gimi_v124_private.on_offer() from public, anon, authenticated;

-- Для таблиц со столбцом offer_id. Аргумент 'fold_recent': правка в первые 10 минут после отправки предложения
-- считается частью исходной версии (фото загружаются отдельными запросами сразу после отправки).
create or replace function gimi_v124_private.on_related()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_offer uuid;
  v_fold boolean := false;
begin
  begin
    if tg_op = 'DELETE' then v_offer := old.offer_id; else v_offer := new.offer_id; end if;
    if tg_nargs > 0 and tg_argv[0] = 'fold_recent' and tg_op = 'INSERT' then
      v_fold := coalesce((select f.created_at > now() - interval '10 minutes' from public.offers f where f.id = v_offer), false);
    end if;
    perform gimi_v124_private.touch(v_offer, v_fold);
    if tg_op = 'UPDATE' and old.offer_id is distinct from new.offer_id then perform gimi_v124_private.touch(old.offer_id); end if;
  exception when others then
    raise warning 'gimi v124: версия предложения не пересчитана: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function gimi_v124_private.on_related() from public, anon, authenticated;

drop trigger if exists zz_offer_revision_v124 on public.offers;
create trigger zz_offer_revision_v124 after insert or update on public.offers
  for each row execute function gimi_v124_private.on_offer();

drop trigger if exists zz_offer_revision_v124 on public.offer_images;
create trigger zz_offer_revision_v124 after insert or update or delete on public.offer_images
  for each row execute function gimi_v124_private.on_related('fold_recent');

drop trigger if exists zz_offer_revision_v124 on hochu_trade_private.renewals;
create trigger zz_offer_revision_v124 after insert or update or delete on hochu_trade_private.renewals
  for each row execute function gimi_v124_private.on_related();

drop trigger if exists zz_offer_revision_v124 on gimi_v119_private.availability;
create trigger zz_offer_revision_v124 after insert or update or delete on gimi_v119_private.availability
  for each row execute function gimi_v124_private.on_related();

-- ───────────────────────── Старые записи ─────────────────────────
-- Все существующие предложения получают версию 1 с текущими условиями и считаются просмотренными покупателем:
-- отметка появится только после следующей значимой правки.

insert into gimi_v124_private.revisions (offer_id, terms, created_at, changed_at, created_txid)
select o.id, gimi_v124_private.terms(o.id), o.created_at, o.created_at, 0
  from public.offers o
on conflict (offer_id) do nothing;

insert into gimi_v124_private.history (offer_id, revision, terms)
select h.offer_id, h.revision, h.terms from gimi_v124_private.revisions h
on conflict (offer_id, revision) do nothing;

insert into gimi_v124_private.views (buyer_id, offer_id, seen_revision)
select r.buyer_id, h.offer_id, h.revision
  from gimi_v124_private.revisions h
  join public.offers o on o.id = h.offer_id
  join public.requests r on r.id = o.request_id
on conflict (buyer_id, offer_id) do nothing;

-- ───────────────────────── Функция для сайта ─────────────────────────
-- marks — отметки по всем своим желаниям (только изменённые после просмотра предложения); просмотром не считается.
-- state — версии и условия всех предложений одного своего желания (для показа и сверки); просмотром не считается.
-- seen  — «я открыл и увидел версию N»: клиент передаёт именно ту версию, которую показал. Более новая версия
--         остаётся непросмотренной. Только покупатель желания; чужие и несуществующие предложения — отказ.

create or replace function public.gimi_offer_updates_v124(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_request uuid;
  v_items jsonb;
  v_item jsonb;
  v_offer uuid;
  v_revision integer;
  v_current integer;
  v_buyer uuid;
  v_rows integer;
  v_changed boolean := false;
  v_ids uuid[] := '{}'::uuid[];
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not hochu_deletion_private.allowed() then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;

  if p_action = 'marks' then
    return jsonb_build_object('items', coalesce((
      select jsonb_agg(x.item order by x.changed_at desc, x.offer_id) from (
        select f.id as offer_id, h.changed_at,
               jsonb_build_object('offer_id', f.id, 'request_id', f.request_id, 'revision', h.revision, 'seen_revision', v.seen_revision,
                 'updated', true, 'changed_at', h.changed_at, 'was', w.terms, 'now', h.terms) as item
          from public.requests r
          join public.offers f on f.request_id = r.id
          join gimi_v124_private.revisions h on h.offer_id = f.id
          join gimi_v124_private.views v on v.offer_id = f.id and v.buyer_id = v_uid
          left join gimi_v124_private.history w on w.offer_id = f.id and w.revision = v.seen_revision
         where r.buyer_id = v_uid and h.revision > v.seen_revision and (w.terms is null or w.terms <> h.terms)
         order by h.changed_at desc, f.id limit 200) x), '[]'::jsonb));
  end if;

  if p_action = 'state' then
    select r.id into v_request from public.requests r
     where r.id = gimi_v124_private.as_uuid(v_data->>'request_id') and r.buyer_id = v_uid;
    if not found then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    -- Предложение без записи о версии (создано, пока учёт был выключен) получает версию 1.
    perform gimi_v124_private.touch(f.id) from public.offers f
      where f.request_id = v_request and not exists (select 1 from gimi_v124_private.revisions h where h.offer_id = f.id);
    return jsonb_build_object('request_id', v_request, 'items', coalesce((
      select jsonb_agg(jsonb_build_object('offer_id', f.id, 'request_id', f.request_id, 'revision', h.revision, 'seen_revision', v.seen_revision,
               'updated', coalesce(h.revision > v.seen_revision and (w.terms is null or w.terms <> h.terms), false),
               'changed_at', h.changed_at,
               'was', case when h.revision > v.seen_revision then w.terms end, 'now', h.terms) order by f.created_at, f.id)
        from public.offers f
        join gimi_v124_private.revisions h on h.offer_id = f.id
        left join gimi_v124_private.views v on v.offer_id = f.id and v.buyer_id = v_uid
        left join gimi_v124_private.history w on w.offer_id = f.id and w.revision = v.seen_revision
       where f.request_id = v_request), '[]'::jsonb));
  end if;

  if p_action <> 'seen' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;

  v_items := case when jsonb_typeof(v_data->'items') = 'array' then v_data->'items'
                  when v_data ? 'offer_id' then jsonb_build_array(v_data) else '[]'::jsonb end;
  if jsonb_array_length(v_items) = 0 then raise exception 'Укажите предложение' using errcode = '22023'; end if;
  if jsonb_array_length(v_items) > 50 then raise exception 'За один раз — не больше 50 предложений' using errcode = '22023'; end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_offer := case when jsonb_typeof(v_item) = 'object' then gimi_v124_private.as_uuid(v_item->>'offer_id') end;
    select r.buyer_id into v_buyer from public.offers f join public.requests r on r.id = f.request_id where f.id = v_offer;
    -- Чужое и несуществующее предложение неотличимы: посторонний не узнаёт, есть ли такое предложение.
    if not found or v_buyer is distinct from v_uid then raise exception 'Предложение не найдено' using errcode = 'P0002'; end if;
    v_revision := case when (v_item->>'revision') ~ '^[0-9]{1,9}$' then (v_item->>'revision')::integer end;
    if v_revision is null or v_revision < 1 then raise exception 'Укажите версию предложения' using errcode = '22023'; end if;
    select h.revision into v_current from gimi_v124_private.revisions h where h.offer_id = v_offer;
    if not found then v_current := gimi_v124_private.touch(v_offer); end if;
    if v_current is null or v_revision > v_current then
      raise exception 'Такой версии предложения ещё нет. Обновите данные' using errcode = '22023';
    end if;
    insert into gimi_v124_private.views as v (buyer_id, offer_id, seen_revision)
    values (v_uid, v_offer, v_revision)
    on conflict (buyer_id, offer_id) do update set seen_revision = excluded.seen_revision, seen_at = now()
      where v.seen_revision < excluded.seen_revision;
    get diagnostics v_rows = row_count;
    v_changed := v_changed or v_rows > 0;
    v_ids := v_ids || v_offer;
  end loop;
  if v_changed then perform gimi_launch_private.consume(v_uid, 'offer_seen_v124', 3600, 1200); end if;

  return jsonb_build_object('changed', v_changed, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('offer_id', h.offer_id, 'revision', h.revision, 'seen_revision', v.seen_revision,
             'updated', coalesce(h.revision > v.seen_revision and (w.terms is null or w.terms <> h.terms), false)) order by h.offer_id)
      from gimi_v124_private.revisions h
      left join gimi_v124_private.views v on v.offer_id = h.offer_id and v.buyer_id = v_uid
      left join gimi_v124_private.history w on w.offer_id = h.offer_id and w.revision = v.seen_revision
     where h.offer_id = any (v_ids)), '[]'::jsonb));
end $$;
revoke all on function public.gimi_offer_updates_v124(text, jsonb) from public, anon;
grant execute on function public.gimi_offer_updates_v124(text, jsonb) to authenticated;
