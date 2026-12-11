-- Гими 122 (часть B) — понятная единица цены и сводка перед подтверждением.
--
-- ЕДИНИЦА ЦЕНЫ. Предложение хранит единицу там же, где остальные условия, — структурированными строками в начале
-- public.offers.description (блок «Условия предложения:»):
--     Единица цены: за штуку | за комплект | за час | за всю работу
--     Цена за единицу, ₽: 1500.50            (для штуки, комплекта и часа — ставка)
--     Количество единиц: 3                   (штуки — равно количеству в желании; комплекты — сколько комплектов)
--     Согласовано часов: 2.5                 (только «за час»; строки нет — часы не согласованы)
--     Состав комплекта: …                    (обязателен для «за комплект»)
--     Дополнительные услуги: …               (необязательно)
--     Стоимость дополнительных услуг, ₽: 300 (строки нет — стоимость уточняется)
-- Поэтому единица автоматически попадает в снимок условий сделки (public.deals.offer_description), в историю условий
-- (hochu_comfort_private.offer_history) и в перечень значимых условий «Предложение обновлено» (ключ description).
-- public.offers.price, как и раньше, — базовая стоимость ЗА ВСЁ (без доставки и дополнительных услуг):
--     за штуку/комплект: цена за единицу × количество единиц; за час с согласованными часами: ставка × часы
--     (предполагаемая сумма); за час без часов: сама ставка (итог не определён); за всю работу: вся сумма.
-- Сервер проверяет это равенство в целых копейках — умножение на количество выполняется один раз, при записи.
-- Желание: единица бюджета — строка-пометка в первом блоке public.requests.description («Бюджет указан за штуку» и т. д.),
-- рядом с уже существующими пометками «Бюджет указан за месяц / за сутки». public.requests.budget, как и раньше, —
-- бюджет за всё количество (для «за час» — ставка за час).
-- Старые записи не меняются и не дополняются догадками: строк нет — единица считается неуказанной.
--
-- СВОДКА ПЕРЕД ПОДТВЕРЖДЕНИЕМ.
--   public.gimi_selection_v122('terms' | 'select')  — версия условий предложения для сводки и выбор продавца с её сверкой;
--   public.gimi_deal_terms_v122('get' | 'propose' | 'accept' | 'decline' | 'withdraw' | 'agree') — условия сделки,
--     предложение продавца изменить их и принятие покупателем («было → стало»), подтверждение согласованных условий.
-- Выбор продавца по-прежнему выполняет gimi_buyer_private.select_offer → hochu_select_offer_v8 со всеми прежними проверками
-- (срок цены, отказ, торги, актуальность желания, блокировки). Этапы сделки ведёт прежняя hochu_workspace_v25.
-- Изменение условий сделки меняет только снимок сделки (deals.offer_price / offer_description и чек сделки
-- hochu_growth_private.receipts) и только после явного принятия покупателем. Само предложение не меняется.
-- Сотрудник магазина (v120) условия видит, но предлагать, принимать и подтверждать их не может — как и раньше.
-- Существующие функции и политики не изменяются. Новые таблицы — в закрытой схеме, доступ только через функции.
-- Откат: supabase/rollback/20261219130000_gimi_price_unit_v122_rollback.sql
--
-- Подпись для сверки стенда и рабочего проекта (один запрос, результат — «число объектов:md5»; из прав учитываются только
-- гость, вошедший пользователь и public — служебные роли площадки на подпись не влияют):
--   select count(*) || ':' || md5(string_agg(x.def, E'\n' order by x.def)) from (
--     select 'fn ' || p.oid::regprocedure || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || coalesce(array_to_string(p.proconfig, ','), '') || ' '
--            || coalesce((select string_agg(a.grantee::regrole::text || '=' || a.privilege_type, ',' order by 1) from aclexplode(p.proacl) a
--                          where a.grantee = 0 or a.grantee in ('anon'::regrole, 'authenticated'::regrole)), '') as def
--       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--      where n.nspname = 'gimi_v122_private' or (n.nspname = 'public' and p.proname in ('gimi_selection_v122', 'gimi_deal_terms_v122'))
--     union all
--     select 'col ' || c.table_name || '.' || c.column_name || ' ' || c.data_type || ' ' || c.is_nullable || ' ' || coalesce(c.column_default, '')
--       from information_schema.columns c where c.table_schema = 'gimi_v122_private'
--     union all
--     select 'con ' || conrelid::regclass || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'gimi_v122_private'::regnamespace
--     union all
--     select 'idx ' || indexdef from pg_indexes where schemaname = 'gimi_v122_private'
--     union all
--     select 'rls ' || c.relname || ' ' || c.relrowsecurity || ' ' || coalesce((select string_agg(a.grantee::regrole::text || '=' || a.privilege_type, ',' order by 1) from aclexplode(c.relacl) a
--                          where a.grantee = 0 or a.grantee in ('anon'::regrole, 'authenticated'::regrole)), '')
--       from pg_class c where c.relnamespace = 'gimi_v122_private'::regnamespace and c.relkind = 'r'
--     union all
--     select 'trg ' || t.tgrelid::regclass || ' ' || pg_get_triggerdef(t.oid) from pg_trigger t
--      where not t.tgisinternal and t.tgname = 'b_price_unit_v122'
--   ) x;

create schema if not exists gimi_v122_private;
revoke all on schema gimi_v122_private from public, anon, authenticated;

-- ───────────────────────── Таблицы ─────────────────────────

-- Номер версии условий сделки. Строки нет — версия 1 (условия, с которыми выбран продавец).
create table if not exists gimi_v122_private.deal_terms (
  deal_id uuid primary key references public.deals(id) on delete cascade,
  revision integer not null default 1 check (revision >= 1),
  changed_at timestamptz not null default clock_timestamp()
);
alter table gimi_v122_private.deal_terms enable row level security;
revoke all on gimi_v122_private.deal_terms from public, anon, authenticated;

-- Предложения изменить условия сделки. Одновременно по сделке ждёт ответа не больше одного.
create table if not exists gimi_v122_private.term_changes (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  base_revision integer not null check (base_revision >= 1),
  proposed_by uuid references auth.users(id) on delete set null,
  old_price numeric(12,2) not null,
  old_description text not null,
  new_price numeric(12,2) not null check (new_price > 0 and new_price <= 1000000000),
  new_description text not null check (char_length(new_description) between 4 and 2000),
  comment text not null default '' check (char_length(comment) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  client_key uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null
);
create unique index if not exists term_changes_pending_v122 on gimi_v122_private.term_changes (deal_id) where status = 'pending';
create unique index if not exists term_changes_key_v122 on gimi_v122_private.term_changes (deal_id, client_key);
create index if not exists term_changes_deal_v122 on gimi_v122_private.term_changes (deal_id, created_at desc);
alter table gimi_v122_private.term_changes enable row level security;
revoke all on gimi_v122_private.term_changes from public, anon, authenticated;

-- ───────────────────────── Разбор условий ─────────────────────────

create or replace function gimi_v122_private.as_uuid(p_text text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return null; end if;
  return p_text::uuid;
end $$;

-- Сумма «1500», «1500.5», «1500.50» → целые копейки. Иначе null.
create or replace function gimi_v122_private.kop(p_text text)
returns bigint language sql immutable set search_path = '' as $$
  select case when p_text ~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then round(p_text::numeric * 100)::bigint end
$$;

-- Копейки → «1500» или «1500.50» (вид, в котором сумма хранится в строке условий).
create or replace function gimi_v122_private.money_text(p_kop bigint)
returns text language sql immutable set search_path = '' as $$
  select (p_kop / 100)::text || case when p_kop % 100 <> 0 then '.' || lpad((p_kop % 100)::text, 2, '0') else '' end
$$;

-- Строки блока «Условия предложения:» (первый блок описания). Нет блока — пустой список.
create or replace function gimi_v122_private.block(p_description text)
returns text[] language sql immutable set search_path = '' as $$
  select case when d like E'Условия предложения:\n%' then string_to_array(split_part(d, E'\n\n', 1), E'\n') else '{}'::text[] end
    from (select replace(coalesce(p_description, ''), E'\r\n', E'\n') as d) s
$$;

-- Значение строки «Подпись: значение» в блоке условий (null — строки нет).
create or replace function gimi_v122_private.line(p_lines text[], p_label text)
returns text language sql immutable set search_path = '' as $$
  select btrim(substr(x, char_length(p_label) + 2)) from unnest(p_lines) with ordinality t(x, i)
   where left(x, char_length(p_label) + 1) = p_label || ':' order by i limit 1
$$;

-- Единица цены и состав цены по строкам условий. p_quantity — количество в желании (для «за штуку»), null — не сверять.
-- declared=false: строк единицы нет (старая запись) — единица не определена. error — что не так с условиями.
create or replace function gimi_v122_private.unit(p_price numeric, p_description text, p_quantity integer default null)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  l text[] := gimi_v122_private.block(p_description);
  v_unit text := gimi_v122_private.line(l, 'Единица цены');
  v_rate text := gimi_v122_private.line(l, 'Цена за единицу, ₽');
  v_count text := gimi_v122_private.line(l, 'Количество единиц');
  v_hours text := gimi_v122_private.line(l, 'Согласовано часов');
  v_kit text := gimi_v122_private.line(l, 'Состав комплекта');
  v_extra text := gimi_v122_private.line(l, 'Дополнительные услуги');
  v_extra_cost text := gimi_v122_private.line(l, 'Стоимость дополнительных услуг, ₽');
  k_price bigint := round(coalesce(p_price, 0) * 100)::bigint;
  k_rate bigint; k_extra bigint; k_base bigint;
  n_count integer; n_hours numeric;
  v_code text; v_err text; v_label text;
begin
  foreach v_label in array array['Единица цены', 'Цена за единицу, ₽', 'Количество единиц', 'Согласовано часов', 'Состав комплекта', 'Дополнительные услуги', 'Стоимость дополнительных услуг, ₽'] loop
    if (select count(*) from unnest(l) x where left(x, char_length(v_label) + 1) = v_label || ':') > 1 then
      v_err := 'Условие «' || v_label || '» указано дважды';
    end if;
  end loop;
  if v_err is null and v_extra_cost is not null then
    k_extra := gimi_v122_private.kop(v_extra_cost);
    if v_extra is null then v_err := 'Опишите дополнительные услуги, для которых указана стоимость';
    elsif k_extra is null or k_extra > 100000000000 then v_err := 'Стоимость дополнительных услуг — от 0 до 1 000 000 000 ₽, копейки — не больше двух знаков';
    end if;
  end if;
  if v_err is null and v_extra is not null and char_length(v_extra) not between 3 and 200 then
    v_err := 'Дополнительные услуги — от 3 до 200 символов';
  end if;
  if v_unit is null then
    if v_err is null and coalesce(v_rate, v_count, v_hours, v_kit) is not null then v_err := 'Укажите единицу цены: за штуку, за комплект, за час или за всю работу'; end if;
    return jsonb_strip_nulls(jsonb_build_object('declared', false, 'price_kop', k_price, 'base_kop', k_price,
      'extras', v_extra, 'extras_kop', k_extra, 'error', v_err));
  end if;
  v_code := case v_unit when 'за штуку' then 'piece' when 'за комплект' then 'kit' when 'за час' then 'hour' when 'за всю работу' then 'job' end;
  if v_err is null and v_code is null then v_err := 'Единица цены — за штуку, за комплект, за час или за всю работу'; end if;
  if v_err is null and v_code in ('piece', 'kit', 'hour') then
    k_rate := gimi_v122_private.kop(v_rate);
    if v_rate is null or v_rate = '' then v_err := 'Укажите цену за единицу';
    elsif k_rate is null then v_err := 'Цена за единицу — число, копейки — не больше двух знаков';
    elsif k_rate < 1 then v_err := 'Цена за единицу должна быть больше нуля';
    elsif k_rate > 100000000000 then v_err := 'Цена за единицу — не больше 1 000 000 000 ₽';
    end if;
  end if;
  if v_err is null and v_code in ('piece', 'kit') then
    if v_hours is not null then v_err := 'Часы указываются только для цены за час';
    elsif v_count is null or v_count !~ '^[0-9]{1,5}$' or v_count::integer not between 1 and 10000 then v_err := 'Количество единиц — целое число от 1 до 10 000';
    else
      n_count := v_count::integer;
      if v_code = 'piece' and v_kit is not null then v_err := 'Состав комплекта указывается только для цены за комплект';
      elsif v_code = 'piece' and p_quantity is not null and n_count <> p_quantity then v_err := 'Количество штук должно совпадать с количеством в желании: ' || p_quantity;
      elsif v_code = 'kit' and (v_kit is null or char_length(v_kit) not between 3 and 300) then v_err := 'Опишите состав комплекта — от 3 до 300 символов';
      else
        k_base := k_rate * n_count;
        if k_base <> k_price then v_err := 'Стоимость не сходится: ' || gimi_v122_private.money_text(k_rate) || ' ₽ × ' || n_count || ' = ' || gimi_v122_private.money_text(k_base) || ' ₽, а указано ' || gimi_v122_private.money_text(k_price) || ' ₽'; end if;
      end if;
    end if;
  elsif v_err is null and v_code = 'hour' then
    if v_count is not null or v_kit is not null then v_err := 'Для цены за час укажите только ставку и, если они согласованы, часы';
    elsif v_hours is null then
      -- Часы не согласованы: сумма предложения — сама ставка, итог не определён.
      if k_rate <> k_price then v_err := 'Пока часы не согласованы, сумма предложения равна ставке за час'; end if;
    elsif v_hours !~ '^[0-9]{1,5}(\.[05])?$' or v_hours::numeric < 0.5 or v_hours::numeric > 10000 then
      v_err := 'Часы — от 0,5 до 10 000 с шагом 0,5';
    else
      n_hours := v_hours::numeric;
      if (k_rate * (n_hours * 2)::bigint) % 2 <> 0 then v_err := 'Ставка × часы должна давать сумму в целых копейках';
      else
        k_base := k_rate * (n_hours * 2)::bigint / 2;
        if k_base <> k_price then v_err := 'Стоимость не сходится: ' || gimi_v122_private.money_text(k_rate) || ' ₽ × ' || v_hours || ' ч = ' || gimi_v122_private.money_text(k_base) || ' ₽, а указано ' || gimi_v122_private.money_text(k_price) || ' ₽'; end if;
      end if;
    end if;
  elsif v_err is null and v_code = 'job' then
    if coalesce(v_rate, v_count, v_hours, v_kit) is not null then v_err := 'Для цены за всю работу указывается только общая сумма';
    else k_base := k_price; end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'declared', true, 'unit', v_code, 'label', v_unit, 'price_kop', k_price,
    'rate_kop', k_rate, 'count', n_count, 'hours', n_hours, 'kit', v_kit,
    'base_kop', case when v_code = 'hour' and n_hours is null then null else coalesce(k_base, k_price) end,
    'estimated', case when v_code = 'hour' and n_hours is not null then true end,
    'open', case when v_code = 'hour' and n_hours is null then true end,   -- итог не определён: часы не согласованы
    'extras', v_extra, 'extras_kop', k_extra, 'error', v_err));
end $$;

-- Заменить или убрать строки условий и собрать описание заново. p_set: {"Подпись": "значение" | null}.
-- Свободный текст после блока условий не меняется. Порядок прежних строк сохраняется, новые дописываются в конец блока.
create or replace function gimi_v122_private.set_lines(p_description text, p_set jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare
  d text := replace(coalesce(p_description, ''), E'\r\n', E'\n');
  has_block boolean := d like E'Условия предложения:\n%';
  v_head text := case when has_block then split_part(d, E'\n\n', 1) else '' end;
  v_body text := case when has_block then btrim(substr(d, char_length(v_head) + 1), E'\n') else d end;
  v_lines text[] := '{}';
  x text; k text; v_seen text[] := '{}'; v_hit boolean;
begin
  if has_block then
    foreach x in array (string_to_array(v_head, E'\n'))[2:] loop
      v_hit := false;
      for k in select jsonb_object_keys(p_set) loop
        if left(x, char_length(k) + 1) = k || ':' then
          v_hit := true;
          if not (k = any(v_seen)) and jsonb_typeof(p_set -> k) = 'string' then v_lines := v_lines || (k || ': ' || (p_set ->> k)); end if;
          v_seen := v_seen || k;
        end if;
      end loop;
      if not v_hit then v_lines := v_lines || x; end if;
    end loop;
  end if;
  -- Новые строки — в привычном порядке условий, а не в порядке ключей jsonb.
  for k in select key from jsonb_object_keys(p_set) as e(key)
           order by coalesce(array_position(array['Единица цены', 'Цена за единицу, ₽', 'Количество единиц', 'Согласовано часов', 'Состав комплекта',
             'Дополнительные услуги', 'Стоимость дополнительных услуг, ₽', 'Получение товара', 'Оплата доставки', 'Стоимость доставки, ₽'], key), 99), key loop
    if not (k = any(v_seen)) and jsonb_typeof(p_set -> k) = 'string' then v_lines := v_lines || (k || ': ' || (p_set ->> k)); end if;
  end loop;
  return case when cardinality(v_lines) > 0 then E'Условия предложения:\n' || array_to_string(v_lines, E'\n') || case when v_body <> '' then E'\n\n' || v_body else '' end else v_body end;
end $$;

revoke all on function gimi_v122_private.as_uuid(text) from public, anon, authenticated;
revoke all on function gimi_v122_private.kop(text) from public, anon, authenticated;
revoke all on function gimi_v122_private.money_text(bigint) from public, anon, authenticated;
revoke all on function gimi_v122_private.block(text) from public, anon, authenticated;
revoke all on function gimi_v122_private.line(text[], text) from public, anon, authenticated;
revoke all on function gimi_v122_private.unit(numeric, text, integer) from public, anon, authenticated;
revoke all on function gimi_v122_private.set_lines(text, jsonb) from public, anon, authenticated;

-- ───────────────────────── Проверка при записи ─────────────────────────

-- Предложение: единица и состав цены должны сходиться с суммой. Срабатывает после прежних проверок (торги, сроки, блокировки).
-- Ставка в торгах меняет только сумму: цена за единицу пересчитывается из новой суммы, чтобы условия не разошлись.
create or replace function gimi_v122_private.offer_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  u jsonb;
  v_quantity integer;
  k bigint;
  v_parts bigint;
begin
  if tg_op = 'UPDATE' and new.price is not distinct from old.price and new.description is not distinct from old.description then return new; end if;
  select quantity into v_quantity from public.requests where id = new.request_id;
  if tg_op = 'UPDATE' and new.description is not distinct from old.description then
    u := gimi_v122_private.unit(old.price, old.description, null);
    if coalesce((u ->> 'declared')::boolean, false) and (u ->> 'error') is null and (u ->> 'unit') <> 'job' then
      k := round(new.price * 100)::bigint;
      -- Делим в половинах часа: 2,5 ч = 5 частей по полчаса.
      v_parts := case when (u ->> 'unit') = 'hour' then coalesce(((u ->> 'hours')::numeric * 2)::bigint, 2) else (u ->> 'count')::bigint * 2 end;
      if (k * 2) % v_parts <> 0 then
        raise exception 'Сумма % ₽ не делится без остатка на количество (%). Укажите сумму, кратную количеству, — например % ₽',
          gimi_v122_private.money_text(k), case when (u ->> 'unit') = 'hour' then (u ->> 'hours') || ' ч' else (u ->> 'count') end,
          gimi_v122_private.money_text(((k * 2) / v_parts) * v_parts / 2) using errcode = '22023';
      end if;
      new.description := gimi_v122_private.set_lines(new.description, jsonb_build_object('Цена за единицу, ₽', gimi_v122_private.money_text((k * 2) / v_parts)));
    end if;
    return new;
  end if;
  u := gimi_v122_private.unit(new.price, new.description, v_quantity);
  if (u ->> 'error') is not null then raise exception '%', u ->> 'error' using errcode = '22023'; end if;
  return new;
end $$;
revoke all on function gimi_v122_private.offer_guard() from public, anon, authenticated;

drop trigger if exists b_price_unit_v122 on public.offers;
create trigger b_price_unit_v122 before insert or update on public.offers
  for each row execute function gimi_v122_private.offer_guard();

-- Желание: одна пометка единицы бюджета; для бюджета за час количество не задаётся.
create or replace function gimi_v122_private.request_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  l text[];
  n integer;
begin
  if tg_op = 'UPDATE' and new.description is not distinct from old.description and new.quantity is not distinct from old.quantity then return new; end if;
  l := string_to_array(split_part(replace(coalesce(new.description, ''), E'\r\n', E'\n'), E'\n\n', 1), E'\n');
  select count(*) into n from unnest(l) x
   where x = any(array['Бюджет указан за штуку', 'Бюджет указан за комплект', 'Бюджет указан за час', 'Бюджет указан за всю работу',
                       'Бюджет указан за месяц', 'Бюджет указан за сутки', 'Зарплата указана за месяц']);
  if n > 1 then raise exception 'Укажите одну единицу бюджета' using errcode = '22023'; end if;
  if 'Бюджет указан за час' = any(l) and coalesce(new.quantity, 1) > 1 then
    raise exception 'Для бюджета за час количество не указывается: оставьте 1' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function gimi_v122_private.request_guard() from public, anon, authenticated;

drop trigger if exists b_price_unit_v122 on public.requests;
create trigger b_price_unit_v122 before insert or update of description, quantity on public.requests
  for each row execute function gimi_v122_private.request_guard();

-- ───────────────────────── Выбор продавца: версия условий ─────────────────────────

-- Версия условий предложения: всё, от чего зависит решение покупателя. Сравнивается целиком.
create or replace function gimi_v122_private.offer_version(p_offer uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
  a record;
begin
  select jsonb_build_object(
      'price', o.price::text,
      'description', o.description,
      'quantity', r.quantity,
      'valid_until', to_char(coalesce(ren.valid_until, o.valid_until) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    into v
    from public.offers o join public.requests r on r.id = o.request_id
    left join hochu_trade_private.renewals ren on ren.offer_id = o.id
   where o.id = p_offer;
  if v is null then return null; end if;
  -- Наличие и срок поступления (v119), если раздел установлен.
  if to_regclass('gimi_v119_private.availability') is not null then
    execute 'select status, expected_from, expected_to, term_revision from gimi_v119_private.availability where offer_id = $1' into a using p_offer;
    if a.status is not null then
      v := v || jsonb_build_object('availability', jsonb_build_object('status', a.status, 'from', a.expected_from, 'to', a.expected_to, 'revision', a.term_revision));
    end if;
  end if;
  return v;
end $$;
revoke all on function gimi_v122_private.offer_version(uuid) from public, anon, authenticated;

-- Что мешает выбрать продавца прямо сейчас (те же условия, что проверяют прежние триггеры выбора).
create or replace function gimi_v122_private.blockers(p_offer uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o public.offers%rowtype;
  r public.requests%rowtype;
  v_out jsonb := '[]'::jsonb;
  v_until timestamptz;
  v_ends timestamptz;
begin
  select * into o from public.offers where id = p_offer;
  select * into r from public.requests where id = o.request_id;
  if exists (select 1 from public.deals where request_id = r.id) then
    return jsonb_build_array(jsonb_build_object('code', 'selected', 'text', 'Продавец по этому желанию уже выбран.', 'next', 'deal'));
  end if;
  if r.status <> 'open' or r.is_hidden then
    v_out := v_out || jsonb_build_object('code', 'closed', 'text', 'Желание закрыто или скрыто — выбрать продавца нельзя.', 'next', 'wish');
  elsif r.expires_at is not null and r.expires_at <= clock_timestamp() then
    v_out := v_out || jsonb_build_object('code', 'stale_wish', 'text', 'Срок актуальности желания истёк. Сначала подтвердите, что покупка ещё нужна.', 'next', 'wish');
  end if;
  select coalesce((select valid_until from hochu_trade_private.renewals where offer_id = o.id), o.valid_until) into v_until;
  if v_until is not null and v_until <= clock_timestamp() then
    v_out := v_out || jsonb_build_object('code', 'expired', 'text', 'Срок действия цены истёк. Попросите продавца подтвердить цену.', 'next', 'chat');
  end if;
  if exists (select 1 from hochu_trade_private.feedback where offer_id = o.id and active) then
    v_out := v_out || jsonb_build_object('code', 'declined', 'text', 'Вы отклонили это предложение. Сначала верните его на рассмотрение.', 'next', 'offer');
  end if;
  select ends_at into v_ends from hochu_auction_private.auctions where request_id = r.id;
  if v_ends is not null and clock_timestamp() < v_ends then
    v_out := v_out || jsonb_build_object('code', 'auction', 'text', 'Идут торги: выбрать продавца можно после их окончания.', 'next', 'wish');
  end if;
  if exists (select 1 from public.hochu_suspensions s where s.user_id = o.seller_id) then
    v_out := v_out || jsonb_build_object('code', 'seller', 'text', 'Продавец сейчас недоступен для сделок.', 'next', 'wish');
  end if;
  if hochu_workspace_private.blocked(r.buyer_id, o.seller_id) then
    v_out := v_out || jsonb_build_object('code', 'blocked', 'text', 'Взаимодействие с этим пользователем ограничено.', 'next', 'wish');
  end if;
  return v_out;
end $$;
revoke all on function gimi_v122_private.blockers(uuid) from public, anon, authenticated;

-- 'terms'  {offer_id}            — версия условий для сводки (покупатель желания или автор предложения);
-- 'select' {offer_id, expected}  — выбрать продавца, если условия не изменились с момента показа сводки.
-- Повторный вызов после уже состоявшегося выбора того же предложения возвращает ту же сделку (repeated), второй не создаёт.
create or replace function public.gimi_selection_v122(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_offer uuid := gimi_v122_private.as_uuid(p_data ->> 'offer_id');
  o public.offers%rowtype;
  r public.requests%rowtype;
  d public.deals%rowtype;
  v_now jsonb;
  v_state jsonb;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  if p_action not in ('terms', 'select') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  select * into o from public.offers where id = v_offer;
  if not found then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if p_action = 'select' then
    select * into r from public.requests where id = o.request_id for update;   -- общий замок выбора, ставок и правок желания
  else
    select * into r from public.requests where id = o.request_id;
  end if;
  if not found or v_uid not in (r.buyer_id, o.seller_id) then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if p_action = 'select' and v_uid <> r.buyer_id then raise exception 'Выбрать предложение может только покупатель' using errcode = '42501'; end if;

  select * into d from public.deals where request_id = r.id;
  if p_action = 'select' and d.id is not null then
    if d.offer_id = o.id and d.buyer_id = v_uid then
      return jsonb_build_object('ok', true, 'repeated', true, 'deal_id', d.id);
    end if;
    raise exception 'Продавец уже выбран' using errcode = '23505';
  end if;
  if p_action = 'select' then select * into o from public.offers where id = v_offer for update; end if;

  v_now := gimi_v122_private.offer_version(o.id);
  v_state := jsonb_build_object(
    'offer_id', o.id, 'request_id', r.id, 'version', v_now,
    'unit', gimi_v122_private.unit(o.price, o.description, null),
    'title', r.title, 'category', r.category, 'is_buyer', v_uid = r.buyer_id,
    'seller_name', coalesce((select p.display_name from public.profiles p where p.id = o.seller_id), 'Продавец'),
    'deal_id', d.id,
    'blockers', gimi_v122_private.blockers(o.id));
  if p_action = 'terms' then return v_state; end if;

  if jsonb_typeof(p_data -> 'expected') is distinct from 'object' or (p_data -> 'expected') <> v_now then
    return v_state || jsonb_build_object('ok', false, 'changed', true);
  end if;
  perform gimi_buyer_private.select_offer(o.id, o.price, o.description);
  select * into d from public.deals where request_id = r.id;
  return jsonb_build_object('ok', true, 'repeated', false, 'deal_id', d.id);
end $$;
revoke all on function public.gimi_selection_v122(text, jsonb) from public, anon;
grant execute on function public.gimi_selection_v122(text, jsonb) to authenticated;

-- ───────────────────────── Условия сделки и их изменение ─────────────────────────

-- Роль в сделке: buyer / seller / staff (действующий назначенный сотрудник магазина, v120) / null.
create or replace function gimi_v122_private.deal_role(p_deal uuid, p_uid uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  d public.deals%rowtype;
  v_staff boolean := false;
begin
  if p_uid is null then return null; end if;
  select * into d from public.deals where id = p_deal;
  if not found then return null; end if;
  if p_uid = d.buyer_id then return 'buyer'; end if;
  if p_uid = d.seller_id then return 'seller'; end if;
  if to_regprocedure('gimi_v120_private.assigned(uuid,uuid)') is not null then
    execute 'select (gimi_v120_private.assigned($1, $2)).id is not null' into v_staff using p_deal, p_uid;
  end if;
  return case when v_staff then 'staff' end;
end $$;
revoke all on function gimi_v122_private.deal_role(uuid, uuid) from public, anon, authenticated;

create or replace function gimi_v122_private.note(p_recipient uuid, p_deal uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d record;
begin
  if p_recipient is null then return; end if;
  begin
    select offer_id, request_id into d from public.deals where id = p_deal;
    if not found then return; end if;
    insert into public.notifications (recipient_id, title, body, offer_id, request_id)
    values (p_recipient, left(p_title, 120), left(p_body, 500), d.offer_id, d.request_id);
  exception when others then
    raise warning 'gimi v122: уведомление пропущено: %', sqlerrm;
  end;
end $$;
revoke all on function gimi_v122_private.note(uuid, uuid, text, text) from public, anon, authenticated;

-- Состояние условий сделки для участника.
create or replace function gimi_v122_private.deal_state(p_deal uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.deals%rowtype;
  f hochu_workspace_private.flow%rowtype;
  r public.requests%rowtype;
  c gimi_v122_private.term_changes%rowtype;
  v_role text := gimi_v122_private.deal_role(p_deal, p_uid);
  v_rev integer;
  v_open boolean;
  v_price numeric;
  v_text text;
begin
  select * into d from public.deals where id = p_deal;
  select * into f from hochu_workspace_private.flow where deal_id = p_deal;
  select * into r from public.requests where id = d.request_id;
  select revision into v_rev from gimi_v122_private.deal_terms where deal_id = p_deal;
  select * into c from gimi_v122_private.term_changes where deal_id = p_deal and status = 'pending';
  v_open := d.status = 'selected' and coalesce(f.stage, 'selected') in ('selected', 'agreed', 'ready', 'shipped', 'started', 'work_done');
  v_price := coalesce(d.offer_price, (select o.price from public.offers o where o.id = d.offer_id));
  v_text := coalesce(d.offer_description, (select o.description from public.offers o where o.id = d.offer_id), '');
  return jsonb_build_object(
    'deal_id', d.id, 'offer_id', d.offer_id, 'request_id', d.request_id, 'role', v_role,
    'title', r.title, 'category', r.category, 'city', r.city,
    'seller_name', coalesce((select p.display_name from public.profiles p where p.id = d.seller_id), 'Продавец'),
    'revision', coalesce(v_rev, 1), 'price', v_price::text, 'description', v_text, 'quantity', d.quantity,
    'unit', gimi_v122_private.unit(v_price, v_text, null),
    'stage', coalesce(f.stage, 'selected'), 'flow_revision', coalesce(f.revision, 0),
    'buyer_agreed', coalesce(f.buyer_agreed, false), 'seller_agreed', coalesce(f.seller_agreed, false),
    'open', v_open,
    'can_propose', v_open and v_role = 'seller' and c.id is null,
    'can_decide', v_open and v_role = 'buyer' and c.id is not null,
    'pending', case when c.id is null then null else jsonb_build_object(
      'id', c.id, 'base_revision', c.base_revision, 'mine', c.proposed_by = p_uid, 'comment', c.comment, 'created_at', c.created_at,
      'old_price', c.old_price::text, 'old_description', c.old_description, 'old_unit', gimi_v122_private.unit(c.old_price, c.old_description, null),
      'new_price', c.new_price::text, 'new_description', c.new_description, 'new_unit', gimi_v122_private.unit(c.new_price, c.new_description, null)) end,
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'id', h.id, 'status', h.status, 'created_at', h.created_at, 'decided_at', h.decided_at, 'comment', h.comment,
        'old_price', h.old_price::text, 'new_price', h.new_price::text,
        'old_description', h.old_description, 'new_description', h.new_description) order by h.created_at desc)
      from (select * from gimi_v122_private.term_changes x where x.deal_id = p_deal and x.status <> 'pending' order by x.created_at desc limit 10) h), '[]'::jsonb));
end $$;
revoke all on function gimi_v122_private.deal_state(uuid, uuid) from public, anon, authenticated;

-- Условия сделки:
--   'get'      {deal_id}                                   — участники сделки и назначенный сотрудник магазина (только просмотр);
--   'propose'  {deal_id, revision, key, terms, comment}    — продавец предлагает новые условия (сумму считает сервер);
--   'accept'   {deal_id, change_id, revision}              — покупатель принимает; 'decline' — отклоняет;
--   'withdraw' {deal_id, change_id}                        — продавец отзывает своё предложение;
--   'agree'    {deal_id, revision, flow_revision}          — «Подтвердить согласованные условия» со сверкой версии условий.
-- terms: {unit, unit_price, count, hours, kit, total, extras, extras_cost, delivery, shipping, shipping_cost} — ключи, которых нет,
-- остаются прежними; null убирает условие. Повтор того же запроса (тот же key / уже принятое изменение) дубликатов не создаёт.
create or replace function public.gimi_deal_terms_v122(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_deal uuid := gimi_v122_private.as_uuid(p_data ->> 'deal_id');
  v_change uuid := gimi_v122_private.as_uuid(p_data ->> 'change_id');
  v_key uuid := gimi_v122_private.as_uuid(p_data ->> 'key');
  v_role text;
  d public.deals%rowtype;
  f hochu_workspace_private.flow%rowtype;
  c gimi_v122_private.term_changes%rowtype;
  v_rev integer;
  v_open boolean;
  t jsonb := coalesce(p_data -> 'terms', '{}'::jsonb);
  v_set jsonb := '{}'::jsonb;
  v_old jsonb; v_new jsonb;
  v_price numeric; v_text text; v_new_text text; v_new_price numeric;
  v_unit text; v_label text; k_rate bigint; n_count integer; n_hours numeric; k_total bigint;
  v_comment text := btrim(coalesce(p_data ->> 'comment', ''));
  v_delivery text; v_shipping text;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if p_action not in ('get', 'propose', 'accept', 'decline', 'withdraw', 'agree') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if p_action <> 'get' and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  if p_action = 'get' then select * into d from public.deals where id = v_deal;
  else select * into d from public.deals where id = v_deal for update; end if;
  v_role := case when d.id is null then null else gimi_v122_private.deal_role(v_deal, v_uid) end;
  if v_role is null then raise exception 'Сделка недоступна' using errcode = '42501'; end if;
  if p_action = 'get' then return gimi_v122_private.deal_state(v_deal, v_uid); end if;
  if v_role = 'staff' then raise exception 'Условия сделки согласуют покупатель и продавец' using errcode = '42501'; end if;

  select * into f from hochu_workspace_private.flow where deal_id = v_deal;
  select revision into v_rev from gimi_v122_private.deal_terms where deal_id = v_deal;
  v_rev := coalesce(v_rev, 1);
  v_open := d.status = 'selected' and coalesce(f.stage, 'selected') in ('selected', 'agreed', 'ready', 'shipped', 'started', 'work_done');
  v_price := coalesce(d.offer_price, (select o.price from public.offers o where o.id = d.offer_id));
  v_text := coalesce(d.offer_description, (select o.description from public.offers o where o.id = d.offer_id), '');

  -- ── Подтверждение согласованных условий (прежний шаг сделки) со сверкой версии условий ──
  if p_action = 'agree' then
    if (v_role = 'buyer' and coalesce(f.buyer_agreed, false)) or (v_role = 'seller' and coalesce(f.seller_agreed, false)) then
      return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true);   -- повтор после потерянного ответа
    end if;
    if exists (select 1 from gimi_v122_private.term_changes where deal_id = v_deal and status = 'pending') then
      raise exception 'Сначала ответьте на предложенное изменение условий' using errcode = '40001';
    end if;
    if (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev then
      raise exception 'Условия сделки изменились. Проверьте их заново.' using errcode = '40001';
    end if;
    perform public.hochu_workspace_v25('deal_step', jsonb_build_object('deal_id', v_deal, 'step', 'agree', 'revision', p_data -> 'flow_revision'));
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  -- ── Предложение новых условий ──
  if p_action = 'propose' then
    if v_role <> 'seller' then raise exception 'Изменить условия предлагает продавец' using errcode = '42501'; end if;
    if v_key is null then raise exception 'Нет ключа запроса' using errcode = '22023'; end if;
    select * into c from gimi_v122_private.term_changes where deal_id = v_deal and client_key = v_key;
    if found then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true, 'change_id', c.id); end if;
    if not v_open then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
    if hochu_workspace_private.blocked(d.buyer_id, d.seller_id) then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501'; end if;
    if (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev then
      raise exception 'Условия сделки уже изменились. Откройте их заново.' using errcode = '40001';
    end if;
    if exists (select 1 from gimi_v122_private.term_changes where deal_id = v_deal and status = 'pending') then
      raise exception 'Покупатель ещё не ответил на прежнее предложение. Отзовите его, чтобы отправить новое.' using errcode = '23505';
    end if;
    if (select count(*) from gimi_v122_private.term_changes where proposed_by = v_uid and created_at > clock_timestamp() - interval '1 hour') >= 20 then
      raise exception 'Слишком много изменений условий за час. Попробуйте позже' using errcode = '42501';
    end if;
    if jsonb_typeof(t) <> 'object' then raise exception 'Проверьте условия' using errcode = '22023'; end if;
    if char_length(v_comment) > 300 or v_comment ~ E'[\r\n]' then raise exception 'Комментарий — одна строка до 300 символов' using errcode = '22023'; end if;

    v_old := gimi_v122_private.unit(v_price, v_text, null);
    v_new_price := v_price;
    -- Единица и состав цены: сумму считает сервер.
    if t ? 'unit' then
      v_unit := t ->> 'unit';
      v_label := case v_unit when 'piece' then 'за штуку' when 'kit' then 'за комплект' when 'hour' then 'за час' when 'job' then 'за всю работу' end;
      if v_label is null then raise exception 'Единица цены — за штуку, за комплект, за час или за всю работу' using errcode = '22023'; end if;
      v_set := jsonb_build_object('Единица цены', v_label, 'Цена за единицу, ₽', null, 'Количество единиц', null, 'Согласовано часов', null, 'Состав комплекта', null);
      if v_unit = 'job' then
        k_total := gimi_v122_private.kop(t ->> 'total');
        if k_total is null or k_total < 1 or k_total > 100000000000 then raise exception 'Сумма за всю работу — больше нуля и не больше 1 000 000 000 ₽, копейки — не больше двух знаков' using errcode = '22023'; end if;
      else
        k_rate := gimi_v122_private.kop(t ->> 'unit_price');
        if k_rate is null then raise exception 'Цена за единицу — число, копейки — не больше двух знаков' using errcode = '22023'; end if;
        if k_rate < 1 then raise exception 'Цена за единицу должна быть больше нуля' using errcode = '22023'; end if;
        if k_rate > 100000000000 then raise exception 'Цена за единицу — не больше 1 000 000 000 ₽' using errcode = '22023'; end if;
        v_set := v_set || jsonb_build_object('Цена за единицу, ₽', gimi_v122_private.money_text(k_rate));
        if v_unit = 'piece' then
          n_count := d.quantity;                                            -- количество штук берётся из сделки, а не от клиента
          v_set := v_set || jsonb_build_object('Количество единиц', n_count::text);
          k_total := k_rate * n_count;
        elsif v_unit = 'kit' then
          if coalesce(t ->> 'count', '') !~ '^[0-9]{1,5}$' or (t ->> 'count')::integer not between 1 and 10000 then raise exception 'Количество комплектов — целое число от 1 до 10 000' using errcode = '22023'; end if;
          n_count := (t ->> 'count')::integer;
          if char_length(btrim(coalesce(t ->> 'kit', ''))) not between 3 and 300 or (t ->> 'kit') ~ E'[\r\n]' then raise exception 'Опишите состав комплекта — одна строка от 3 до 300 символов' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Количество единиц', n_count::text, 'Состав комплекта', btrim(t ->> 'kit'));
          k_total := k_rate * n_count;
        else
          if t ->> 'hours' is null or t ->> 'hours' = '' then k_total := k_rate;                 -- часы не согласованы: сумма = ставка
          elsif (t ->> 'hours') !~ '^[0-9]{1,5}(\.[05])?$' or (t ->> 'hours')::numeric < 0.5 or (t ->> 'hours')::numeric > 10000 then
            raise exception 'Часы — от 0,5 до 10 000 с шагом 0,5' using errcode = '22023';
          else
            n_hours := (t ->> 'hours')::numeric;
            if (k_rate * (n_hours * 2)::bigint) % 2 <> 0 then raise exception 'Ставка × часы должна давать сумму в целых копейках' using errcode = '22023'; end if;
            k_total := k_rate * (n_hours * 2)::bigint / 2;
            v_set := v_set || jsonb_build_object('Согласовано часов', trim(trailing '.' from trim(trailing '0' from to_char(n_hours, 'FM99990.0'))));
          end if;
        end if;
      end if;
      if k_total > 100000000000 then raise exception 'Итоговая сумма — не больше 1 000 000 000 ₽' using errcode = '22023'; end if;
      v_new_price := k_total / 100.0;
    end if;
    -- Дополнительные услуги.
    if t ? 'extras' then
      if jsonb_typeof(t -> 'extras') = 'null' or btrim(coalesce(t ->> 'extras', '')) = '' then
        v_set := v_set || jsonb_build_object('Дополнительные услуги', null, 'Стоимость дополнительных услуг, ₽', null);
      else
        if char_length(btrim(t ->> 'extras')) not between 3 and 200 or (t ->> 'extras') ~ E'[\r\n]' then raise exception 'Дополнительные услуги — одна строка от 3 до 200 символов' using errcode = '22023'; end if;
        v_set := v_set || jsonb_build_object('Дополнительные услуги', btrim(t ->> 'extras'), 'Стоимость дополнительных услуг, ₽', null);
        if coalesce(t ->> 'extras_cost', '') <> '' then
          if gimi_v122_private.kop(t ->> 'extras_cost') is null or gimi_v122_private.kop(t ->> 'extras_cost') > 100000000000 then raise exception 'Стоимость дополнительных услуг — от 0 до 1 000 000 000 ₽, копейки — не больше двух знаков' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Стоимость дополнительных услуг, ₽', gimi_v122_private.money_text(gimi_v122_private.kop(t ->> 'extras_cost')));
        end if;
      end if;
    end if;
    -- Получение и доставка: те же значения, что в форме предложения.
    if t ? 'delivery' then
      v_delivery := t ->> 'delivery';
      if v_delivery not in ('Самовывоз', 'Доставка', 'Самовывоз и доставка') then raise exception 'Проверьте способ получения' using errcode = '22023'; end if;
      v_set := v_set || jsonb_build_object('Получение товара', v_delivery, 'Оплата доставки', null, 'Стоимость доставки, ₽', null);
      if v_delivery <> 'Самовывоз' then
        v_shipping := coalesce(t ->> 'shipping', 'unknown');
        if v_shipping = 'free' then v_set := v_set || jsonb_build_object('Оплата доставки', 'Бесплатно');
        elsif v_shipping = 'fixed' then
          if coalesce(t ->> 'shipping_cost', '') !~ '^[0-9]{1,10}$' or (t ->> 'shipping_cost')::bigint > 1000000000 then raise exception 'Стоимость доставки — целое число рублей от 0 до 1 000 000 000' using errcode = '22023'; end if;
          v_set := v_set || jsonb_build_object('Оплата доставки', 'Фиксированная стоимость', 'Стоимость доставки, ₽', ((t ->> 'shipping_cost')::bigint)::text);
        elsif v_shipping = 'unknown' then v_set := v_set || jsonb_build_object('Оплата доставки', 'По договорённости');
        else raise exception 'Проверьте оплату доставки' using errcode = '22023';
        end if;
      end if;
    end if;

    v_new_text := gimi_v122_private.set_lines(v_text, v_set);
    if char_length(v_new_text) > 2000 then raise exception 'Условия получились слишком длинными: вместе с описанием допускается 2000 символов' using errcode = '22023'; end if;
    v_new := gimi_v122_private.unit(v_new_price, v_new_text, case when coalesce(v_unit, v_old ->> 'unit') = 'piece' then d.quantity end);
    if (v_new ->> 'error') is not null then raise exception '%', v_new ->> 'error' using errcode = '22023'; end if;
    if v_new_price = v_price and v_new_text = v_text then raise exception 'Новые условия совпадают с действующими' using errcode = '22023'; end if;

    insert into gimi_v122_private.term_changes (deal_id, base_revision, proposed_by, old_price, old_description, new_price, new_description, comment, client_key)
    values (v_deal, v_rev, v_uid, v_price, v_text, v_new_price, v_new_text, v_comment, v_key) returning * into c;
    perform gimi_v122_private.note(d.buyer_id, v_deal, 'Продавец предложил изменить условия сделки', 'Проверьте новые условия: они начнут действовать только после вашего согласия.');
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false, 'change_id', c.id);
  end if;

  -- ── Ответ на предложение ──
  select * into c from gimi_v122_private.term_changes where id = v_change and deal_id = v_deal for update;
  if not found then raise exception 'Предложение об изменении условий не найдено' using errcode = '42501'; end if;

  if p_action = 'withdraw' then
    if v_role <> 'seller' then raise exception 'Отозвать предложение может продавец' using errcode = '42501'; end if;
    if c.status = 'withdrawn' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
    if c.status <> 'pending' then raise exception 'Покупатель уже ответил на это предложение' using errcode = '40001'; end if;
    update gimi_v122_private.term_changes set status = 'withdrawn', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  if v_role <> 'buyer' then raise exception 'Ответить на изменение условий может покупатель' using errcode = '42501'; end if;
  if p_action = 'decline' then
    if c.status = 'declined' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
    if c.status <> 'pending' then raise exception 'Это предложение уже неактуально. Обновите условия сделки.' using errcode = '40001'; end if;
    update gimi_v122_private.term_changes set status = 'declined', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
    perform gimi_v122_private.note(d.seller_id, v_deal, 'Покупатель отклонил изменение условий', 'Действуют прежние условия сделки.');
    return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
  end if;

  -- accept
  if c.status = 'accepted' then return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', true); end if;
  if c.status <> 'pending' then raise exception 'Это предложение уже неактуально. Обновите условия сделки.' using errcode = '40001'; end if;
  if not v_open then raise exception 'На этом этапе условия уже не меняются' using errcode = '42501'; end if;
  if c.base_revision <> v_rev or (p_data ->> 'revision') is null or (p_data ->> 'revision') !~ '^[0-9]{1,9}$' or (p_data ->> 'revision')::integer <> v_rev
     or c.old_price is distinct from v_price or c.old_description is distinct from v_text then
    raise exception 'Условия сделки изменились. Проверьте их заново.' using errcode = '40001';
  end if;
  update public.deals set offer_price = c.new_price, offer_description = c.new_description where id = v_deal;
  -- Чек сделки («согласованная сумма») показывает действующие условия.
  if to_regclass('hochu_growth_private.receipts') is not null then
    execute 'update hochu_growth_private.receipts set price = $1, offer_description = $2 where deal_id = $3' using c.new_price, c.new_description, v_deal;
  end if;
  insert into gimi_v122_private.deal_terms (deal_id, revision) values (v_deal, v_rev + 1)
  on conflict (deal_id) do update set revision = excluded.revision, changed_at = clock_timestamp();
  update gimi_v122_private.term_changes set status = 'accepted', decided_at = clock_timestamp(), decided_by = v_uid where id = c.id;
  perform gimi_v122_private.note(d.seller_id, v_deal, 'Покупатель принял новые условия', 'Условия сделки обновлены.');
  return gimi_v122_private.deal_state(v_deal, v_uid) || jsonb_build_object('ok', true, 'repeated', false);
end $$;
revoke all on function public.gimi_deal_terms_v122(text, jsonb) from public, anon;
grant execute on function public.gimi_deal_terms_v122(text, jsonb) to authenticated;
