-- Гими 117 — четыре функции:
--   1) «Готов рассмотреть альтернативу» в желании и отметка альтернативы в предложении продавца;
--   2) способ получения и общая точка в совместных покупках, условия доставки продавца, подтверждения;
--   3) подбор подходящих групп и похожих желаний, группа на основе желания, приглашения;
--   4) причина самостоятельного закрытия желания, история закрытий, сводка для владельца площадки.
-- Существующие таблицы получают только новые столбцы со значениями по умолчанию; старые записи не меняются.
-- Квоты публикаций, тарифы и ограничения частоты не затрагиваются.
-- Откат: supabase/rollback/20261214120000_gimi_features_v117_rollback.sql
-- На рабочем сервере применена четырьмя частями по разделам этого файла, без изменений в тексте:
--   gimi_features_v117_alternatives, gimi_features_v117_close_outcomes,
--   gimi_features_v117_crowd_delivery, gimi_features_v117_wish_match.

create schema if not exists gimi_v117_private;
revoke all on schema gimi_v117_private from public, anon, authenticated;

-- ───────────────────────── Общие помощники ─────────────────────────

create or replace function gimi_v117_private.norm(p_text text)
returns text language sql stable set search_path = '' as $$
  select nullif(btrim(regexp_replace(replace(lower(coalesce(p_text, '')), 'ё', 'е'), '\s+', ' ', 'g')), '')
$$;

-- Строка характеристики из описания («Модель: …», «Бренд / марка: …»), как её записывает форма желания.
create or replace function gimi_v117_private.attr(p_description text, p_label text)
returns text language sql stable set search_path = '' as $$
  select nullif(btrim(substring(coalesce(p_description, '') from '(?:^|\n)[ \t]*' || p_label || '[ \t]*:[ \t]*([^\n\r]*)')), '')
$$;

-- Значимые слова названия без служебных слов; у русских слов срезается окончание.
create or replace function gimi_v117_private.tokens(p_text text)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct s.t), '{}'::text[]) from (
    select case when w ~ '^[а-я]{5,}$'
      then regexp_replace(w, '(ами|ями|ого|его|ому|ему|ыми|ими|ах|ях|ов|ев|ей|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ом|ем|ам|ям|а|я|ы|и|у|ю|е|о|ь)$', '')
      else w end as t
    from regexp_split_to_table(replace(lower(coalesce(p_text, '')), 'ё', 'е'), '[^a-zа-я0-9]+') as w
    where (char_length(w) >= 3 or w ~ '^[0-9]{2,}$')
      and w <> all (array['для','или','при','под','над','без','это','как','что','все','нужен','нужна','нужно','нужны','хочу','куплю','купить','ищу','новый','новая','новое','новые','срочно','недорого','недорогой','хороший','хорошая','хорошее','штук'])
  ) s where s.t <> ''
$$;

-- Телефон или ссылка в тексте, который увидят другие люди.
create or replace function gimi_v117_private.has_contact(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_text, '') ~* '(https?://|www\.|t\.me/|wa\.me/|vk\.com/)'
      or regexp_replace(coalesce(p_text, ''), '[\s\-\(\)\+\.]', '', 'g') ~ '[0-9]{10,}'
$$;

-- Уведомление без риска сорвать основное действие.
create or replace function gimi_v117_private.notify(p_recipient uuid, p_title text, p_body text, p_request uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null then return; end if;
  begin
    insert into public.notifications (recipient_id, title, body, request_id)
    values (p_recipient, left(p_title, 120), left(p_body, 500), p_request);
  exception when others then
    raise warning 'gimi v117: уведомление пропущено: %', sqlerrm;
  end;
end $$;

-- ───────────────────────── 1. Альтернативы ─────────────────────────

alter table public.requests
  add column if not exists alt_options text[] not null default '{}'::text[],
  add column if not exists alt_note text not null default '';
alter table public.requests
  add constraint requests_alt_options_v117 check (
    alt_options <@ array['color','model','brand','used','custom']::text[]
    and cardinality(alt_options) <= 5 and array_position(alt_options, null) is null),
  add constraint requests_alt_note_v117 check (char_length(alt_note) <= 200);

create or replace function gimi_v117_private.request_alt_guard()
returns trigger language plpgsql set search_path = '' as $$
declare v_all constant text[] := array['color','model','brand','used','custom'];
begin
  new.alt_options := coalesce(new.alt_options, '{}'::text[]);
  if array_position(new.alt_options, null) is not null or not (new.alt_options <@ v_all) then
    raise exception 'Недопустимый вариант альтернативы' using errcode = '22023';
  end if;
  -- Единый порядок и без повторов.
  new.alt_options := array(select o from unnest(v_all) as o where o = any(new.alt_options));
  new.alt_note := btrim(regexp_replace(coalesce(new.alt_note, ''), '\s+', ' ', 'g'));
  if 'custom' = any(new.alt_options) then
    if char_length(new.alt_note) not between 3 and 200 then
      raise exception 'Опишите свой вариант альтернативы: от 3 до 200 символов' using errcode = '22023';
    end if;
  else
    new.alt_note := '';
  end if;
  return new;
end $$;

drop trigger if exists a_alt_guard_v117 on public.requests;
create trigger a_alt_guard_v117 before insert or update of alt_options, alt_note on public.requests
  for each row execute function gimi_v117_private.request_alt_guard();

-- Изменение альтернатив у уже опубликованного желания: только автор, только открытое желание без выбранного продавца.
create or replace function public.gimi_request_alternatives_v117(p_request_id uuid, p_options text[], p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_all constant text[] := array['color','model','brand','used','custom'];
  r public.requests%rowtype;
  v_opts text[] := coalesce(p_options, '{}'::text[]);
  v_note text;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Аккаунт недоступен' using errcode = '42501';
  end if;
  if array_position(v_opts, null) is not null or not (v_opts <@ v_all) then
    raise exception 'Недопустимый вариант альтернативы' using errcode = '22023';
  end if;
  v_opts := array(select o from unnest(v_all) as o where o = any(v_opts));
  v_note := case when 'custom' = any(v_opts) then btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')) else '' end;
  if 'custom' = any(v_opts) and char_length(v_note) not between 3 and 200 then
    raise exception 'Опишите свой вариант альтернативы: от 3 до 200 символов' using errcode = '22023';
  end if;
  select * into r from public.requests where id = p_request_id for update;
  if not found or r.buyer_id <> v_uid then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  if r.alt_options = v_opts and r.alt_note = v_note then
    return jsonb_build_object('changed', false, 'alt_options', to_jsonb(r.alt_options), 'alt_note', r.alt_note);
  end if;
  if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals d where d.request_id = r.id) then
    raise exception 'Нельзя менять закрытое желание или желание с выбранным продавцом' using errcode = 'P0001';
  end if;
  perform gimi_launch_private.consume(v_uid, 'alt_v117', 3600, 40);
  update public.requests set alt_options = v_opts, alt_note = v_note where id = r.id;
  return jsonb_build_object('changed', true, 'alt_options', to_jsonb(v_opts), 'alt_note', v_note);
end $$;
revoke all on function public.gimi_request_alternatives_v117(uuid, text[], text) from public, anon;
grant execute on function public.gimi_request_alternatives_v117(uuid, text[], text) to authenticated;

alter table public.offers
  add column if not exists is_alternative boolean not null default false,
  add column if not exists alternative_diff text;
alter table public.offers
  add constraint offers_alternative_v117 check (
    (not is_alternative and alternative_diff is null)
    or (is_alternative and alternative_diff is not null and char_length(alternative_diff) between 5 and 500));

create or replace function gimi_v117_private.offer_alt_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_user in ('anon', 'authenticated')
     and row(new.is_alternative, new.alternative_diff) is distinct from row(old.is_alternative, old.alternative_diff) then
    raise exception 'Отметку альтернативы нельзя менять после отправки предложения' using errcode = '42501';
  end if;
  new.is_alternative := coalesce(new.is_alternative, false);
  if new.is_alternative then
    new.alternative_diff := btrim(regexp_replace(coalesce(new.alternative_diff, ''), '[ \t]+', ' ', 'g'));
    if char_length(new.alternative_diff) not between 5 and 500 then
      raise exception 'Опишите, чем предложение отличается от желания: от 5 до 500 символов' using errcode = '22023';
    end if;
  else
    new.alternative_diff := null;
  end if;
  return new;
end $$;

drop trigger if exists a_alt_guard_v117 on public.offers;
create trigger a_alt_guard_v117 before insert or update of is_alternative, alternative_diff on public.offers
  for each row execute function gimi_v117_private.offer_alt_guard();

-- ───────────────────────── 4. Итоги закрытого желания ─────────────────────────

create table gimi_v117_private.closures (
  id uuid primary key default gen_random_uuid(),
  -- Без внешнего ключа: запись об итоге переживает удаление желания (комментарий при этом стирается).
  request_id uuid not null,
  buyer_id uuid references auth.users(id) on delete set null,
  -- Как закрылось желание: сам автор, истёк срок, выбран продавец, удаление, действие системы или администрации.
  kind text not null check (kind in ('self','expired','deal','deleted','system')),
  -- Причина хранится отдельно от статуса и только для самостоятельного закрытия.
  reason text check (reason in ('bought_here','found_elsewhere','changed_mind','offers_unfit','other')),
  comment text check (comment is null or char_length(comment) between 1 and 300),
  closed_at timestamptz not null default now(),
  reason_at timestamptz,
  reopened_at timestamptz,
  constraint closures_reason_self_v117 check (reason is null or kind = 'self'),
  constraint closures_comment_other_v117 check (comment is null or reason = 'other')
);
create index closures_request_v117 on gimi_v117_private.closures (request_id, closed_at desc);
create index closures_closed_at_v117 on gimi_v117_private.closures (closed_at);
create index closures_buyer_v117 on gimi_v117_private.closures (buyer_id);
alter table gimi_v117_private.closures enable row level security;

create or replace function gimi_v117_private.request_status_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_kind text;
begin
  begin
    if new.status = 'closed' and old.status = 'open' then
      v_kind := case
        when new.expired_at is not null and old.expired_at is null then 'expired'
        when exists (select 1 from public.deals d where d.request_id = new.id) then 'deal'
        when auth.uid() is not null and auth.uid() = new.buyer_id then 'self'
        else 'system' end;
      insert into gimi_v117_private.closures (request_id, buyer_id, kind) values (new.id, new.buyer_id, v_kind);
    elsif new.status = 'open' and old.status = 'closed' then
      update gimi_v117_private.closures set reopened_at = now() where request_id = new.id and reopened_at is null;
    end if;
  exception when others then
    raise warning 'gimi v117: итог закрытия не записан: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists zz_close_outcome_v117 on public.requests;
create trigger zz_close_outcome_v117 after update of status on public.requests
  for each row when (old.status is distinct from new.status)
  execute function gimi_v117_private.request_status_event();

create or replace function gimi_v117_private.request_delete_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    -- Комментарий автора не хранится дольше самого желания.
    update gimi_v117_private.closures set comment = null where request_id = old.id and comment is not null;
    if old.status = 'open' then
      insert into gimi_v117_private.closures (request_id, buyer_id, kind) values (old.id, null, 'deleted');
    end if;
  exception when others then
    raise warning 'gimi v117: удаление желания не отмечено: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists zz_delete_outcome_v117 on public.requests;
create trigger zz_delete_outcome_v117 after delete on public.requests
  for each row execute function gimi_v117_private.request_delete_event();

-- Закрыть своё желание и (необязательно) назвать причину. Повтор запроса не создаёт второй записи.
-- Причина ничего не делает со сделкой, отзывами и рейтингом.
create or replace function public.gimi_request_close_v117(p_request_id uuid, p_reason text default null, p_comment text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  r public.requests%rowtype;
  c gimi_v117_private.closures%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_comment text := nullif(btrim(regexp_replace(coalesce(p_comment, ''), '\s+', ' ', 'g')), '');
  v_deal uuid;
  v_closed_now boolean := false;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if v_reason is not null and v_reason not in ('bought_here','found_elsewhere','changed_mind','offers_unfit','other') then
    raise exception 'Неизвестная причина закрытия' using errcode = '22023';
  end if;
  if v_reason is distinct from 'other' then v_comment := null; end if;
  if char_length(v_comment) > 300 then raise exception 'Комментарий — не длиннее 300 символов' using errcode = '22023'; end if;

  select * into r from public.requests where id = p_request_id for update;
  if not found or r.buyer_id <> v_uid then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  select d.id into v_deal from public.deals d where d.request_id = r.id order by d.selected_at desc limit 1;

  if r.status = 'open' then
    perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30);
    -- Прежняя проверенная функция: владелец, активный аккаунт, нет сделки.
    perform public.hochu_request_set_status_v220(p_request_id, 'closed');
    v_closed_now := true;
  end if;

  select * into c from gimi_v117_private.closures
   where request_id = r.id and reopened_at is null and kind <> 'deleted'
   order by closed_at desc, id desc limit 1 for update;

  if c.id is null or c.kind <> 'self' then
    -- Закрыто до появления учёта, по сроку, сделкой или системой: причину автора сюда не приписываем.
    return jsonb_build_object('closed', true, 'closed_now', v_closed_now, 'kind', c.kind,
      'reason', null, 'reason_saved', false, 'deal_id', v_deal);
  end if;

  if v_reason is not null and (c.reason is distinct from v_reason or c.comment is distinct from v_comment) then
    if not v_closed_now then perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30); end if;
    update gimi_v117_private.closures set reason = v_reason, comment = v_comment, reason_at = now() where id = c.id;
    c.reason := v_reason; c.comment := v_comment;
  end if;

  return jsonb_build_object('closed', true, 'closed_now', v_closed_now, 'kind', 'self',
    'reason', c.reason, 'reason_saved', c.reason is not null, 'deal_id', v_deal);
end $$;
revoke all on function public.gimi_request_close_v117(uuid, text, text) from public, anon;
grant execute on function public.gimi_request_close_v117(uuid, text, text) to authenticated;

-- История закрытий одного желания: автору (и уполномоченной администрации).
create or replace function public.gimi_request_outcomes_v117(p_request_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_staff boolean;
begin
  if v_uid is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  v_staff := public.hochu_is_admin() or public.hochu_is_owner_v11();
  if not v_staff and not exists (select 1 from public.requests r where r.id = p_request_id and r.buyer_id = v_uid) then
    raise exception 'Желание не найдено' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'reason', c.reason, 'comment', c.comment,
        'closed_at', c.closed_at, 'reopened_at', c.reopened_at) order by c.closed_at desc, c.id desc)
      from gimi_v117_private.closures c where c.request_id = p_request_id), '[]'::jsonb),
    'deal_id', (select d.id from public.deals d where d.request_id = p_request_id order by d.selected_at desc limit 1));
end $$;
revoke all on function public.gimi_request_outcomes_v117(uuid) from public, anon;
grant execute on function public.gimi_request_outcomes_v117(uuid) to authenticated;

-- Сводка причин закрытия за период — только владельцу площадки. Без имён, желаний и комментариев.
create or replace function public.gimi_owner_close_stats_v117(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Yekaterinburg')::date;
  v_from date := coalesce(p_from, v_today - 29);
  v_to date := coalesce(p_to, v_today);
  v_start timestamptz; v_end timestamptz; res jsonb;
begin
  if auth.uid() is null or not public.hochu_is_owner_v11() then
    raise exception 'Доступно только владельцу площадки' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 731 then raise exception 'Проверьте период: не более двух лет' using errcode = '22023'; end if;
  v_start := v_from::timestamp at time zone 'Asia/Yekaterinburg';
  v_end := (v_to + 1)::timestamp at time zone 'Asia/Yekaterinburg';
  select jsonb_build_object(
    'from', v_from, 'to', v_to, 'timezone', 'Asia/Yekaterinburg',
    'total', count(*),
    'self_total', count(*) filter (where kind = 'self'),
    'reasons', jsonb_build_object(
      'bought_here', count(*) filter (where kind = 'self' and reason = 'bought_here'),
      'found_elsewhere', count(*) filter (where kind = 'self' and reason = 'found_elsewhere'),
      'changed_mind', count(*) filter (where kind = 'self' and reason = 'changed_mind'),
      'offers_unfit', count(*) filter (where kind = 'self' and reason = 'offers_unfit'),
      'other', count(*) filter (where kind = 'self' and reason = 'other'),
      'none', count(*) filter (where kind = 'self' and reason is null)),
    'kinds', jsonb_build_object(
      'self', count(*) filter (where kind = 'self'),
      'expired', count(*) filter (where kind = 'expired'),
      'deal', count(*) filter (where kind = 'deal'),
      'deleted', count(*) filter (where kind = 'deleted'),
      'system', count(*) filter (where kind = 'system')),
    'reopened', count(*) filter (where reopened_at is not null))
  into res from gimi_v117_private.closures where closed_at >= v_start and closed_at < v_end;
  return res;
end $$;
revoke all on function public.gimi_owner_close_stats_v117(date, date) from public, anon;
grant execute on function public.gimi_owner_close_stats_v117(date, date) to authenticated;

-- Комментарии к причине «Другое» за период — владельцу и уполномоченной администрации. Без имён авторов.
create or replace function public.gimi_close_comments_v117(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Yekaterinburg')::date;
  v_from date := coalesce(p_from, v_today - 29);
  v_to date := coalesce(p_to, v_today);
begin
  if auth.uid() is null or not (public.hochu_is_owner_v11() or public.hochu_is_admin()) then
    raise exception 'Доступно только администрации площадки' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 731 then raise exception 'Проверьте период: не более двух лет' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('closed_at', x.closed_at, 'comment', x.comment) order by x.closed_at desc)
    from (select c.closed_at, c.comment from gimi_v117_private.closures c
           where c.comment is not null and c.buyer_id is not null
             and c.closed_at >= v_from::timestamp at time zone 'Asia/Yekaterinburg'
             and c.closed_at < (v_to + 1)::timestamp at time zone 'Asia/Yekaterinburg'
           order by c.closed_at desc limit 50) x), '[]'::jsonb);
end $$;
revoke all on function public.gimi_close_comments_v117(date, date) from public, anon;
grant execute on function public.gimi_close_comments_v117(date, date) to authenticated;

-- ───────────────────────── 2. Доставка в совместных покупках ─────────────────────────

-- Общая точка, которую предлагает организатор. area видят все, кто видит группу; place — только те, кому оно нужно.
create table gimi_v117_private.delivery_points (
  campaign_id uuid primary key references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  area text not null check (char_length(area) between 3 and 120),
  place text not null check (char_length(place) between 3 and 300),
  active boolean not null default true,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Добровольный выбор участника. Для общей точки запоминается её версия: изменилось место — выбор нужно подтвердить заново.
create table gimi_v117_private.delivery_choices (
  campaign_id uuid not null references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  method text not null check (method in ('individual','pickup','undecided')),
  point_version integer,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, buyer_id),
  constraint delivery_choice_point_v117 check ((method = 'pickup') = (point_version is not null))
);
create index delivery_choices_buyer_v117 on gimi_v117_private.delivery_choices (buyer_id);

-- Условия доставки продавца для группы. Пустая стоимость — «не указана», а не ноль.
create table gimi_v117_private.delivery_terms (
  campaign_id uuid not null references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  individual_cost numeric(12,2) check (individual_cost is null or individual_cost between 0 and 1000000),
  group_cost numeric(12,2) check (group_cost is null or group_cost between 0 and 10000000),
  group_point_version integer,
  split_rule text not null default 'equal' check (split_rule in ('equal','custom')),
  split_note text not null default '' check (char_length(split_note) <= 300),
  receive_terms text not null default '' check (char_length(receive_terms) <= 500),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, seller_id),
  constraint delivery_terms_group_v117 check ((group_cost is null) = (group_point_version is null)),
  constraint delivery_terms_split_v117 check (split_rule <> 'custom' or char_length(split_note) >= 5)
);
create index delivery_terms_seller_v117 on gimi_v117_private.delivery_terms (seller_id);

-- Подтверждение участником условий конкретного продавца. Действует, пока отпечаток условий не изменился.
create table gimi_v117_private.delivery_confirmations (
  campaign_id uuid not null,
  seller_id uuid not null,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  method text not null check (method in ('individual','pickup')),
  fingerprint text not null,
  recipients integer,
  amount numeric(12,2),
  confirmed_at timestamptz not null default now(),
  primary key (campaign_id, seller_id, buyer_id),
  foreign key (campaign_id, seller_id) references gimi_v117_private.delivery_terms(campaign_id, seller_id) on delete cascade
);
create index delivery_confirmations_buyer_v117 on gimi_v117_private.delivery_confirmations (buyer_id);

alter table gimi_v117_private.delivery_points enable row level security;
alter table gimi_v117_private.delivery_choices enable row level security;
alter table gimi_v117_private.delivery_terms enable row level security;
alter table gimi_v117_private.delivery_confirmations enable row level security;

-- Понятное число получателей: нынешние участники группы, выбравшие действующую общую точку.
create or replace function gimi_v117_private.delivery_recipients(p_campaign uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from gimi_v117_private.delivery_choices ch
  join public.hochu_crowd_members_v200 m
    on m.campaign_id = ch.campaign_id and m.buyer_id = ch.buyer_id and ch.updated_at >= m.joined_at
  join gimi_v117_private.delivery_points p
    on p.campaign_id = ch.campaign_id and p.active and p.version = ch.point_version
  where ch.campaign_id = p_campaign and ch.method = 'pickup'
$$;

-- Текущее положение участника относительно условий продавца: способ, сумма, число получателей и отпечаток условий.
-- Отпечаток пуст, если подтверждать нечего (стоимость не указана, точка изменилась, способ не выбран).
create or replace function gimi_v117_private.delivery_state(p_campaign uuid, p_seller uuid, p_buyer uuid)
returns table (method text, fingerprint text, recipients integer, amount numeric, point_stale boolean)
language sql stable security definer set search_path = '' as $$
  with pt as (select * from gimi_v117_private.delivery_points where campaign_id = p_campaign and active),
  me as (
    select ch.* from gimi_v117_private.delivery_choices ch
    join public.hochu_crowd_members_v200 m
      on m.campaign_id = ch.campaign_id and m.buyer_id = ch.buyer_id and ch.updated_at >= m.joined_at
    where ch.campaign_id = p_campaign and ch.buyer_id = p_buyer),
  n as (select gimi_v117_private.delivery_recipients(p_campaign) as n),
  t as (select * from gimi_v117_private.delivery_terms where campaign_id = p_campaign and seller_id = p_seller)
  select
    coalesce(me.method, 'undecided'),
    case
      when me.method = 'individual' and t.individual_cost is not null
        then md5('i|' || t.individual_cost::text || '|' || t.receive_terms)
      when me.method = 'pickup' and pt.version = me.point_version and t.group_cost is not null and t.group_point_version = pt.version
        then md5('p|' || t.group_cost::text || '|' || t.split_rule || '|' || t.split_note || '|' || t.receive_terms || '|'
                 || pt.version::text || '|' || case when t.split_rule = 'equal' then n.n::text else '-' end)
    end,
    case when me.method = 'pickup' then n.n end,
    case
      when me.method = 'individual' then t.individual_cost
      when me.method = 'pickup' and pt.version = me.point_version and t.group_cost is not null and t.group_point_version = pt.version
           and t.split_rule = 'equal' and n.n > 0
        then ceil(t.group_cost * 100 / n.n) / 100
    end,
    coalesce(me.method = 'pickup' and (pt.version is null or pt.version <> me.point_version), false)
  from n left join me on true left join pt on true left join t on true
$$;

create or replace function public.gimi_crowd_delivery_v117(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a uuid := auth.uid();
  cid uuid;
  sid uuid;
  c public.hochu_crowd_campaigns_v200;
  pt gimi_v117_private.delivery_points;
  t gimi_v117_private.delivery_terms;
  ch gimi_v117_private.delivery_choices;
  st record;
  x record;
  v_creator boolean; v_member boolean; v_seller boolean; v_editable boolean; v_seller_deal boolean; v_see_place boolean;
  v_method text; v_area text; v_place text; v_raw text; v_ind numeric; v_grp numeric;
  v_rule text; v_note text; v_terms text; v_n integer; v_members integer; v_individual integer;
  v_changed boolean := false;
begin
  if p_action is null or p_action not in ('get','choose','point_set','point_clear','terms_set','confirm','unconfirm') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  begin
    cid := nullif(p_data->>'campaign_id', '')::uuid;
    sid := nullif(p_data->>'seller_id', '')::uuid;
  exception when others then raise exception 'Группа не найдена' using errcode = 'P0002'; end;
  if cid is null then raise exception 'Группа не найдена' using errcode = 'P0002'; end if;
  if a is not null and (not public.hochu_account_active_v10() or not hochu_deletion_private.allowed()) then
    raise exception 'Аккаунт недоступен' using errcode = '42501';
  end if;
  if p_action <> 'get' then
    if a is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
    perform gimi_launch_private.consume(a, 'delivery_v117', 3600, 120);
    -- Все изменения доставки одной группы идут по очереди.
    perform pg_advisory_xact_lock(hashtextextended(cid::text, 117));
  end if;

  select * into c from public.hochu_crowd_campaigns_v200 where id = cid;
  if not hochu_crowd_media_private.visible(c) then raise exception 'Группа недоступна' using errcode = '42501'; end if;

  v_creator := a is not null and c.creator_id = a;
  v_member := a is not null and exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = cid and m.buyer_id = a);
  v_seller := a is not null and exists (select 1 from public.hochu_crowd_bids_v200 b where b.campaign_id = cid and b.seller_id = a);
  v_editable := (c.status = 'open' and c.ends_at > clock_timestamp())
    or exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = cid and d.status = 'confirming');
  if p_action <> 'get' and not v_editable then
    raise exception 'Сбор завершён — условия получения больше не меняются' using errcode = 'P0001';
  end if;
  select * into pt from gimi_v117_private.delivery_points where campaign_id = cid;

  if p_action = 'point_set' then
    if not v_creator then raise exception 'Общую точку предлагает организатор группы' using errcode = '42501'; end if;
    v_area := btrim(regexp_replace(coalesce(p_data->>'area', ''), '\s+', ' ', 'g'));
    v_place := btrim(regexp_replace(coalesce(p_data->>'place', ''), '\s+', ' ', 'g'));
    if char_length(v_area) not between 3 and 120 then raise exception 'Район или ориентир: от 3 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_place) not between 3 and 300 then raise exception 'Точное место: от 3 до 300 символов' using errcode = '22023'; end if;
    if gimi_v117_private.has_contact(v_area) or gimi_v117_private.has_contact(v_place) then
      raise exception 'Не указывайте телефоны и ссылки: для связи есть чат' using errcode = '22023';
    end if;
    if v_area ~* '(кв\.|квартир|подъезд|домофон|этаж)' then
      raise exception 'В открытом описании укажите только район или общественное место, без домашнего адреса' using errcode = '22023';
    end if;
    if pt.campaign_id is null then
      insert into gimi_v117_private.delivery_points (campaign_id, area, place, updated_at)
      values (cid, v_area, v_place, clock_timestamp());
      v_changed := true;
    elsif not pt.active or pt.area <> v_area or pt.place <> v_place then
      update gimi_v117_private.delivery_points
         set area = v_area, place = v_place, active = true, version = pt.version + 1, updated_at = clock_timestamp()
       where campaign_id = cid;
      v_changed := true;
      -- Организатор сам назвал новое место: его собственный выбор точки остаётся действующим.
      update gimi_v117_private.delivery_choices set point_version = pt.version + 1, updated_at = clock_timestamp()
       where campaign_id = cid and buyer_id = a and method = 'pickup';
      if pt.active then
        for x in select ch2.buyer_id from gimi_v117_private.delivery_choices ch2
                  join public.hochu_crowd_members_v200 m on m.campaign_id = ch2.campaign_id and m.buyer_id = ch2.buyer_id
                 where ch2.campaign_id = cid and ch2.method = 'pickup' and ch2.buyer_id <> a loop
          perform gimi_v117_private.notify(x.buyer_id, 'Изменилось место получения',
            'В группе «' || c.title || '» организатор изменил общую точку. Откройте группу и подтвердите выбор заново. Это не заказ и не оплата.');
        end loop;
        for x in select t2.seller_id from gimi_v117_private.delivery_terms t2 where t2.campaign_id = cid and t2.group_cost is not null loop
          perform gimi_v117_private.notify(x.seller_id, 'Изменилась общая точка получения',
            'В группе «' || c.title || '» организатор изменил общую точку. Стоимость доставки в точку нужно указать заново.');
        end loop;
      end if;
    end if;

  elsif p_action = 'point_clear' then
    if not v_creator then raise exception 'Общую точку меняет организатор группы' using errcode = '42501'; end if;
    if pt.campaign_id is not null and pt.active then
      for x in select ch2.buyer_id from gimi_v117_private.delivery_choices ch2
                join public.hochu_crowd_members_v200 m on m.campaign_id = ch2.campaign_id and m.buyer_id = ch2.buyer_id
               where ch2.campaign_id = cid and ch2.method = 'pickup' and ch2.buyer_id <> a loop
        perform gimi_v117_private.notify(x.buyer_id, 'Общая точка получения отменена',
          'В группе «' || c.title || '» организатор убрал общую точку. Выберите способ получения заново.');
      end loop;
      update gimi_v117_private.delivery_points set active = false, version = pt.version + 1, updated_at = clock_timestamp() where campaign_id = cid;
      update gimi_v117_private.delivery_choices set method = 'undecided', point_version = null, updated_at = clock_timestamp()
       where campaign_id = cid and method = 'pickup';
      v_changed := true;
    end if;

  elsif p_action = 'choose' then
    if not v_member then raise exception 'Способ получения выбирают участники группы' using errcode = '42501'; end if;
    v_method := p_data->>'method';
    if v_method is null or v_method not in ('individual','pickup','undecided') then
      raise exception 'Выберите способ получения' using errcode = '22023';
    end if;
    if v_method = 'pickup' and (pt.campaign_id is null or not pt.active) then
      raise exception 'Организатор ещё не предложил общую точку' using errcode = 'P0001';
    end if;
    insert into gimi_v117_private.delivery_choices (campaign_id, buyer_id, method, point_version, updated_at)
    values (cid, a, v_method, case when v_method = 'pickup' then pt.version end, clock_timestamp())
    on conflict (campaign_id, buyer_id) do update
      set method = excluded.method, point_version = excluded.point_version, updated_at = excluded.updated_at;
    -- Записи тех, кто вышел из группы, больше не нужны.
    delete from gimi_v117_private.delivery_choices d
     where d.campaign_id = cid and not exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = cid and m.buyer_id = d.buyer_id);
    delete from gimi_v117_private.delivery_confirmations d
     where d.campaign_id = cid and not exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = cid and m.buyer_id = d.buyer_id);
    v_changed := true;

  elsif p_action = 'terms_set' then
    if not v_seller then raise exception 'Условия доставки указывает продавец, сделавший предложение группе' using errcode = '42501'; end if;
    v_raw := nullif(btrim(coalesce(p_data->>'individual_cost', '')), '');
    if v_raw is not null and (v_raw !~ '^[0-9]+(\.[0-9]{1,2})?$' or char_length(v_raw) > 10) then
      raise exception 'Стоимость — рубли и не более двух знаков копеек' using errcode = '22023';
    end if;
    v_ind := v_raw::numeric;
    if v_ind > 1000000 then raise exception 'Стоимость индивидуальной доставки — не выше 1 000 000 ₽' using errcode = '22023'; end if;
    v_raw := nullif(btrim(coalesce(p_data->>'group_cost', '')), '');
    if v_raw is not null and (v_raw !~ '^[0-9]+(\.[0-9]{1,2})?$' or char_length(v_raw) > 11) then
      raise exception 'Стоимость — рубли и не более двух знаков копеек' using errcode = '22023';
    end if;
    v_grp := v_raw::numeric;
    if v_grp > 10000000 then raise exception 'Стоимость доставки в точку — не выше 10 000 000 ₽' using errcode = '22023'; end if;
    if v_grp is not null and (pt.campaign_id is null or not pt.active) then
      raise exception 'Организатор ещё не предложил общую точку — стоимость доставки в точку пока указать нельзя' using errcode = 'P0001';
    end if;
    v_rule := coalesce(nullif(p_data->>'split_rule', ''), 'equal');
    if v_rule not in ('equal','custom') then raise exception 'Выберите, как делится общая стоимость' using errcode = '22023'; end if;
    v_note := btrim(regexp_replace(coalesce(p_data->>'split_note', ''), '\s+', ' ', 'g'));
    v_terms := btrim(regexp_replace(coalesce(p_data->>'receive_terms', ''), '[ \t]+', ' ', 'g'));
    if v_rule = 'equal' then v_note := ''; end if;
    if v_rule = 'custom' and char_length(v_note) not between 5 and 300 then
      raise exception 'Опишите, как делится общая стоимость: от 5 до 300 символов' using errcode = '22023';
    end if;
    if char_length(v_terms) > 500 then raise exception 'Срок и условия получения — до 500 символов' using errcode = '22023'; end if;
    if gimi_v117_private.has_contact(v_note) or gimi_v117_private.has_contact(v_terms) then
      raise exception 'Не указывайте телефоны и ссылки: для связи есть чат' using errcode = '22023';
    end if;
    select * into t from gimi_v117_private.delivery_terms where campaign_id = cid and seller_id = a;
    if t.campaign_id is null then
      insert into gimi_v117_private.delivery_terms (campaign_id, seller_id, individual_cost, group_cost, group_point_version, split_rule, split_note, receive_terms, updated_at)
      values (cid, a, v_ind, v_grp, case when v_grp is not null then pt.version end, v_rule, v_note, v_terms, clock_timestamp());
      v_changed := true;
    elsif t.individual_cost is distinct from v_ind or t.group_cost is distinct from v_grp
       or t.group_point_version is distinct from (case when v_grp is not null then pt.version end)
       or t.split_rule <> v_rule or t.split_note <> v_note or t.receive_terms <> v_terms then
      update gimi_v117_private.delivery_terms
         set individual_cost = v_ind, group_cost = v_grp, group_point_version = case when v_grp is not null then pt.version end,
             split_rule = v_rule, split_note = v_note, receive_terms = v_terms, version = t.version + 1, updated_at = clock_timestamp()
       where campaign_id = cid and seller_id = a;
      v_changed := true;
      -- Те, чьё подтверждение перестало совпадать с условиями, узнают об этом.
      for x in select cf.buyer_id from gimi_v117_private.delivery_confirmations cf
                join public.hochu_crowd_members_v200 m on m.campaign_id = cf.campaign_id and m.buyer_id = cf.buyer_id
                cross join lateral gimi_v117_private.delivery_state(cid, a, cf.buyer_id) s
               where cf.campaign_id = cid and cf.seller_id = a
                 and (s.fingerprint is null or s.fingerprint <> cf.fingerprint or s.method <> cf.method) loop
        perform gimi_v117_private.notify(x.buyer_id, 'Продавец изменил условия доставки',
          'В группе «' || c.title || '» изменились стоимость или условия доставки. Прежнее подтверждение не действует — проверьте условия и подтвердите заново. Это не заказ и не оплата.');
      end loop;
    end if;

  elsif p_action = 'confirm' then
    if not v_member then raise exception 'Подтверждать условия доставки могут участники группы' using errcode = '42501'; end if;
    if sid is null or not exists (select 1 from gimi_v117_private.delivery_terms t2 where t2.campaign_id = cid and t2.seller_id = sid) then
      raise exception 'Продавец ещё не указал условия доставки' using errcode = 'P0002';
    end if;
    select * into st from gimi_v117_private.delivery_state(cid, sid, a);
    if st.method = 'undecided' then raise exception 'Сначала выберите способ получения' using errcode = 'P0001'; end if;
    if st.point_stale then raise exception 'Место получения изменилось — сначала подтвердите выбор точки заново' using errcode = 'P0001'; end if;
    if st.fingerprint is null then
      raise exception '%', case when st.method = 'individual' then 'Продавец ещё не указал стоимость индивидуальной доставки'
        else 'Продавец ещё не указал стоимость доставки в текущую общую точку' end using errcode = 'P0001';
    end if;
    if st.fingerprint is distinct from (p_data->>'fingerprint') then
      raise exception 'Условия изменились. Проверьте их и подтвердите заново' using errcode = '40001';
    end if;
    insert into gimi_v117_private.delivery_confirmations (campaign_id, seller_id, buyer_id, method, fingerprint, recipients, amount, confirmed_at)
    values (cid, sid, a, st.method, st.fingerprint, st.recipients, st.amount, clock_timestamp())
    on conflict (campaign_id, seller_id, buyer_id) do update
      set method = excluded.method, fingerprint = excluded.fingerprint, recipients = excluded.recipients,
          amount = excluded.amount, confirmed_at = excluded.confirmed_at
      where gimi_v117_private.delivery_confirmations.fingerprint <> excluded.fingerprint
         or gimi_v117_private.delivery_confirmations.method <> excluded.method;
    v_changed := true;

  elsif p_action = 'unconfirm' then
    delete from gimi_v117_private.delivery_confirmations where campaign_id = cid and seller_id = sid and buyer_id = a;
    v_changed := found;
  end if;

  -- Ответ один для всех действий: текущее состояние доставки глазами вызывающего.
  select * into pt from gimi_v117_private.delivery_points where campaign_id = cid and active;
  select ch2.* into ch from gimi_v117_private.delivery_choices ch2
    join public.hochu_crowd_members_v200 m on m.campaign_id = ch2.campaign_id and m.buyer_id = ch2.buyer_id and ch2.updated_at >= m.joined_at
   where ch2.campaign_id = cid and ch2.buyer_id = a;
  v_seller_deal := a is not null and exists (select 1 from public.hochu_crowd_deals_v210 d
    where d.campaign_id = cid and d.seller_id = a and d.status in ('confirming','completed'));
  v_see_place := pt.campaign_id is not null and (v_creator or coalesce(v_member and ch.method = 'pickup', false) or v_seller_deal);
  v_n := gimi_v117_private.delivery_recipients(cid);
  select count(*) into v_members from public.hochu_crowd_members_v200 m where m.campaign_id = cid;
  select count(*) into v_individual from gimi_v117_private.delivery_choices ch2
    join public.hochu_crowd_members_v200 m on m.campaign_id = ch2.campaign_id and m.buyer_id = ch2.buyer_id and ch2.updated_at >= m.joined_at
   where ch2.campaign_id = cid and ch2.method = 'individual';

  return jsonb_build_object(
    'campaign_id', cid, 'changed', v_changed, 'editable', v_editable,
    'role', case when v_creator then 'creator' when v_member then 'member' when v_seller then 'seller' when a is null then 'guest' else 'viewer' end,
    'is_creator', v_creator, 'is_member', v_member, 'is_seller', v_seller,
    'members', v_members,
    'counts', jsonb_build_object('pickup', v_n, 'individual', v_individual, 'undecided', greatest(v_members - v_n - v_individual, 0)),
    'point', case when pt.campaign_id is not null then jsonb_build_object(
        'area', pt.area, 'version', pt.version, 'updated_at', pt.updated_at,
        'place_visible', v_see_place, 'place', case when v_see_place then pt.place end) end,
    'my', case when v_member then jsonb_build_object(
        'method', coalesce(ch.method, 'undecided'),
        'point_stale', coalesce(ch.method = 'pickup' and (pt.campaign_id is null or ch.point_version <> pt.version), false)) end,
    'terms', coalesce((
      select jsonb_agg(jsonb_build_object(
          'seller_id', t2.seller_id, 'mine', coalesce(t2.seller_id = a, false),
          'individual_cost', t2.individual_cost,
          'group_cost', t2.group_cost,
          'group_quote_stale', t2.group_cost is not null and (pt.campaign_id is null or t2.group_point_version <> pt.version),
          'split_rule', t2.split_rule, 'split_note', t2.split_note, 'receive_terms', t2.receive_terms,
          'version', t2.version, 'updated_at', t2.updated_at,
          'recipients', v_n,
          'per_recipient', case when t2.group_cost is not null and pt.campaign_id is not null and t2.group_point_version = pt.version
                                 and t2.split_rule = 'equal' and v_n > 0 then ceil(t2.group_cost * 100 / v_n) / 100 end,
          'my_state', case when v_member then (
              select jsonb_build_object('method', s.method, 'fingerprint', s.fingerprint, 'recipients', s.recipients, 'amount', s.amount,
                'point_stale', s.point_stale,
                'confirmed', cf.buyer_id is not null and s.fingerprint is not null and cf.fingerprint = s.fingerprint and cf.method = s.method,
                'stale', cf.buyer_id is not null and (s.fingerprint is null or cf.fingerprint <> s.fingerprint or cf.method <> s.method),
                'confirmed_amount', cf.amount, 'confirmed_recipients', cf.recipients, 'confirmed_method', cf.method, 'confirmed_at', cf.confirmed_at)
              from gimi_v117_private.delivery_state(cid, t2.seller_id, a) s
              left join gimi_v117_private.delivery_confirmations cf
                on cf.campaign_id = cid and cf.seller_id = t2.seller_id and cf.buyer_id = a) end,
          'confirmed_count', case when v_creator or t2.seller_id = a then (
              select count(*) from gimi_v117_private.delivery_confirmations cf
                join public.hochu_crowd_members_v200 m on m.campaign_id = cf.campaign_id and m.buyer_id = cf.buyer_id
                cross join lateral gimi_v117_private.delivery_state(cid, t2.seller_id, cf.buyer_id) s
               where cf.campaign_id = cid and cf.seller_id = t2.seller_id
                 and s.fingerprint is not null and s.fingerprint = cf.fingerprint and s.method = cf.method) end
        ) order by t2.updated_at desc)
      from gimi_v117_private.delivery_terms t2
      where t2.campaign_id = cid
        and exists (select 1 from public.hochu_crowd_bids_v200 b where b.campaign_id = cid and b.seller_id = t2.seller_id)
        and not exists (select 1 from public.hochu_suspensions s where s.user_id = t2.seller_id)
        and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = t2.seller_id)), '[]'::jsonb),
    'notice', 'Выбор способа получения и подтверждение условий — это договорённость о доставке. Заказ и оплата так не оформляются.');
end $$;
revoke all on function public.gimi_crowd_delivery_v117(text, jsonb) from public;
grant execute on function public.gimi_crowd_delivery_v117(text, jsonb) to anon, authenticated;

-- ───────────────────────── 3. Объединение похожих желаний ─────────────────────────

-- Ключ создания группы, закреплённый за желанием: повтор запроса и повторное открытие формы не создают вторую группу.
create table gimi_v117_private.wish_groups (
  request_id uuid primary key references public.requests(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);
create index wish_groups_buyer_v117 on gimi_v117_private.wish_groups (buyer_id);

-- Приглашение автора похожего желания в группу. Вступление — только его собственным ответом.
create table gimi_v117_private.invites (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.hochu_crowd_campaigns_v200(id) on delete cascade,
  request_id uuid not null references public.requests(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (campaign_id, invitee_id)
);
create index invites_invitee_v117 on gimi_v117_private.invites (invitee_id, status);
create index invites_request_v117 on gimi_v117_private.invites (request_id);
create index invites_inviter_v117 on gimi_v117_private.invites (inviter_id);

alter table gimi_v117_private.wish_groups enable row level security;
alter table gimi_v117_private.invites enable row level security;

-- Подбор без внешних сервисов: категория, бренд, модель, характеристики, слова названия, город или доставка, разрешённые альтернативы.
-- Возвращает только открытые и видимые вызывающему записи; ничего не меняет.
create or replace function gimi_v117_private.match(p_uid uuid, p_title text, p_category text, p_city text, p_description text, p_alt text[], p_self uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tok text[] := gimi_v117_private.tokens(p_title);
  v_cat text := gimi_v117_private.norm(p_category);
  v_city text := gimi_v117_private.norm(p_city);
  v_brand text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Бренд / марка'));
  v_model text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Модель'));
  v_cond text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Состояние'));
  v_recv text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Получение'));
  v_mem text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Встроенная память'));
  v_size text := gimi_v117_private.norm(gimi_v117_private.attr(p_description, 'Размер'));
  v_alt text[] := coalesce(p_alt, '{}'::text[]);
  v_type text[];
  x record;
  v_tok2 text[]; v_common text[]; v_b2 text; v_m2 text; v_k2 text; v_mem2 text; v_size2 text; v_city2 text;
  v_ok boolean; v_score integer; v_reasons text[]; v_diff boolean; v_need integer;
  v_groups jsonb := '[]'::jsonb; v_wishes jsonb := '[]'::jsonb;
begin
  if p_uid is null or v_cat is null or cardinality(v_tok) = 0 then
    return jsonb_build_object('groups', v_groups, 'wishes', v_wishes);
  end if;
  -- Слова названия, которые описывают сам товар, а не бренд и модель.
  v_type := array(select w from unnest(v_tok) as w
    where w <> all (gimi_v117_private.tokens(coalesce(v_brand, '') || ' ' || coalesce(v_model, ''))));

  for x in
    select q.* from (
      select 'group'::text as kind, g.id, g.title, g.category, g.city, g.description, null::numeric as budget, g.created_at,
             g.target_size, g.ends_at, g.wanted_price, g.creator_id as owner_id
        from public.hochu_crowd_campaigns_v200 g
       where g.status = 'open' and g.ends_at > clock_timestamp() and hochu_crowd_media_private.visible(g)
         and not exists (select 1 from public.hochu_crowd_bids_v200 b where b.campaign_id = g.id and b.seller_id = p_uid)
      union all
      select 'wish', r.id, r.title, r.category, r.city, r.description, r.budget, r.created_at,
             null::integer, null::timestamptz, null::numeric, r.buyer_id
        from public.requests r
       where r.status = 'open' and not r.is_hidden and r.expired_at is null
         and (r.expires_at is null or r.expires_at > clock_timestamp())
         and r.buyer_id <> p_uid and (p_self is null or r.id <> p_self)
         and not hochu_workspace_private.blocked(p_uid, r.buyer_id)
         and not exists (select 1 from public.deals d where d.request_id = r.id)
         and not exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
         and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = r.buyer_id)
         and not exists (select 1 from hochu_workspace_private.hidden h where h.user_id = p_uid and h.request_id = r.id)
    ) q
    where gimi_v117_private.norm(q.category) = v_cat
    order by q.created_at desc limit 400
  loop
    v_ok := true; v_score := 1; v_diff := false; v_reasons := array['та же категория'];
    v_tok2 := gimi_v117_private.tokens(x.title);
    v_common := array(select w from unnest(v_tok) as w where w = any(v_tok2));
    v_b2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Бренд / марка'));
    v_m2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Модель'));
    v_k2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Состояние'));
    v_mem2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Встроенная память'));
    v_size2 := gimi_v117_private.norm(gimi_v117_private.attr(x.description, 'Размер'));
    v_city2 := gimi_v117_private.norm(x.city);

    if v_brand is not null and v_b2 is not null then
      if v_brand = v_b2 then v_score := v_score + 3; v_reasons := array_append(v_reasons, ('тот же бренд')::text);
      elsif 'brand' = any(v_alt) then v_diff := true; v_reasons := array_append(v_reasons, ('другой бренд — вы отметили, что готовы его рассмотреть')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_model is not null and v_m2 is not null then
      if v_model = v_m2 then v_score := v_score + 3; v_reasons := array_append(v_reasons, ('та же модель')::text);
      elsif 'model' = any(v_alt) then v_diff := true; v_reasons := array_append(v_reasons, ('другая модель — вы отметили, что готовы её рассмотреть')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_mem is not null and v_mem2 is not null then
      if v_mem = v_mem2 then v_score := v_score + 1; v_reasons := array_append(v_reasons, ('тот же объём памяти')::text);
      elsif 'model' = any(v_alt) then v_diff := true; v_reasons := array_append(v_reasons, ('другой объём памяти')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_size is not null and v_size2 is not null then
      if v_size = v_size2 then v_score := v_score + 1; v_reasons := array_append(v_reasons, ('тот же размер')::text);
      else v_ok := false; end if;
    end if;
    if v_ok and v_cond = 'новое' and v_k2 = 'б/у' then
      if 'used' = any(v_alt) then v_reasons := array_append(v_reasons, ('б/у вместо нового — вы отметили, что готовы рассмотреть')::text);
      else v_ok := false; end if;
    end if;
    if v_ok then
      if v_diff then
        -- Другой бренд или модель допустимы, но сам товар должен быть тем же.
        if cardinality(v_type) > 0 and not (v_type && v_tok2) then v_ok := false; end if;
      else
        v_need := least(2, cardinality(v_tok), greatest(cardinality(v_tok2), 1));
        if cardinality(v_common) < v_need
           and not (v_model is not null and v_model = v_m2 and (v_brand is null or v_b2 is null or v_brand = v_b2)) then
          v_ok := false;
        end if;
      end if;
    end if;
    if v_ok and cardinality(v_common) > 0 then
      v_score := v_score + 2 * cardinality(v_common);
      v_reasons := array_append(v_reasons, ('похожее название')::text);
    end if;
    if v_ok then
      if v_city is not null and v_city = v_city2 then
        v_score := v_score + 2; v_reasons := array_append(v_reasons, (('тот же город — ' || btrim(x.city)))::text);
      elsif v_recv in ('доставка', 'любой вариант') then
        v_reasons := array_append(v_reasons, (('другой город (' || btrim(x.city) || ') — вы указали, что подойдёт доставка'))::text);
      else v_ok := false; end if;
    end if;
    continue when not v_ok;

    if x.kind = 'group' then
      v_groups := v_groups || jsonb_build_object('id', x.id, 'title', x.title, 'city', x.city, 'category', x.category,
        'target_size', x.target_size, 'ends_at', x.ends_at, 'wanted_price', x.wanted_price,
        'members', (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = x.id),
        'joined', exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = x.id and m.buyer_id = p_uid),
        'creator', x.owner_id = p_uid,
        'score', v_score, 'reasons', to_jsonb(v_reasons), 'created_at', x.created_at);
    else
      v_wishes := v_wishes || jsonb_build_object('id', x.id, 'title', x.title, 'city', x.city, 'category', x.category,
        'budget', x.budget, 'score', v_score, 'reasons', to_jsonb(v_reasons), 'created_at', x.created_at);
    end if;
  end loop;

  return jsonb_build_object(
    'groups', coalesce((select jsonb_agg(e order by (e->>'score')::integer desc, e->>'created_at' desc)
      from (select e from jsonb_array_elements(v_groups) e order by (e->>'score')::integer desc, e->>'created_at' desc limit 4) s), '[]'::jsonb),
    'wishes', coalesce((select jsonb_agg(e order by (e->>'score')::integer desc, e->>'created_at' desc)
      from (select e from jsonb_array_elements(v_wishes) e order by (e->>'score')::integer desc, e->>'created_at' desc limit 4) s), '[]'::jsonb));
end $$;

create or replace function public.gimi_wish_match_v117(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a uuid := auth.uid();
  rid uuid; cid uuid; iid uuid;
  r public.requests%rowtype;
  c public.hochu_crowd_campaigns_v200;
  wg gimi_v117_private.wish_groups;
  inv gimi_v117_private.invites;
  res jsonb; v_group jsonb; v_alt text[]; v_accept boolean; v_count integer; v_active boolean;
begin
  if a is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Аккаунт недоступен' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('suggest','group_token','invite','invites','respond') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  begin
    rid := nullif(p_data->>'request_id', '')::uuid;
    cid := nullif(p_data->>'campaign_id', '')::uuid;
    iid := nullif(p_data->>'invite_id', '')::uuid;
  exception when others then raise exception 'Запись не найдена' using errcode = 'P0002'; end;

  if p_action = 'suggest' then
    -- Только чтение: публикации и квота не расходуются.
    perform gimi_launch_private.consume(a, 'match_v117', 60, 40);
    if rid is null then
      if char_length(coalesce(p_data->>'title', '')) > 200 or char_length(coalesce(p_data->>'category', '')) > 120
         or char_length(coalesce(p_data->>'city', '')) > 120 or char_length(coalesce(p_data->>'description', '')) > 2000 then
        raise exception 'Слишком длинные данные для подбора' using errcode = '22023';
      end if;
      v_alt := array(select v from jsonb_array_elements_text(case when jsonb_typeof(p_data->'alt_options') = 'array' then p_data->'alt_options' else '[]'::jsonb end) v
                      where v in ('color','model','brand','used','custom'));
      return gimi_v117_private.match(a, p_data->>'title', p_data->>'category', p_data->>'city', p_data->>'description', v_alt, null)
        || jsonb_build_object('active', true, 'my_group', null, 'invites', '[]'::jsonb);
    end if;
    select * into r from public.requests where id = rid;
    if not found or r.buyer_id <> a then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    v_active := r.status = 'open' and not r.is_hidden and r.expired_at is null
      and (r.expires_at is null or r.expires_at > clock_timestamp())
      and not exists (select 1 from public.deals d where d.request_id = r.id);
    -- Группа, созданная на основе этого желания.
    select jsonb_build_object('id', g.id, 'title', g.title, 'target_size', g.target_size, 'ends_at', g.ends_at,
             'open', g.status = 'open' and g.ends_at > clock_timestamp(),
             'members', (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = g.id))
      into v_group
      from gimi_v117_private.wish_groups w
      join hochu_crowd_media_private.creations cr on cr.owner_id = w.buyer_id and cr.token = w.token
      join public.hochu_crowd_campaigns_v200 g on g.id = cr.campaign_id
     where w.request_id = rid and w.buyer_id = a;
    res := case when v_active then gimi_v117_private.match(a, r.title, r.category, r.city, r.description, r.alt_options, r.id)
                else jsonb_build_object('groups', '[]'::jsonb, 'wishes', '[]'::jsonb) end;
    -- Кого из авторов похожих желаний я уже пригласил в свою группу.
    if v_group is not null then
      res := jsonb_set(res, '{wishes}', coalesce((
        select jsonb_agg(e || jsonb_build_object('invited', exists (
            select 1 from gimi_v117_private.invites i
             where i.campaign_id = (v_group->>'id')::uuid and i.request_id = (e->>'id')::uuid)))
        from jsonb_array_elements(res->'wishes') e), '[]'::jsonb));
    end if;
    return res || jsonb_build_object('active', v_active, 'my_group', v_group,
      'invites', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'created_at', i.created_at,
          'group', jsonb_build_object('id', g.id, 'title', g.title, 'city', g.city, 'category', g.category,
            'target_size', g.target_size, 'ends_at', g.ends_at, 'wanted_price', g.wanted_price,
            'members', (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = g.id))) order by i.created_at desc)
        from gimi_v117_private.invites i join public.hochu_crowd_campaigns_v200 g on g.id = i.campaign_id
        where i.invitee_id = a and i.request_id = rid and i.status = 'pending'
          and g.status = 'open' and g.ends_at > clock_timestamp() and hochu_crowd_media_private.visible(g)), '[]'::jsonb));

  elsif p_action = 'group_token' then
    -- Подготовка к созданию группы из желания. Сама группа создаётся прежней функцией с этим ключом:
    -- те же проверки и та же квота, а повтор с тем же ключом возвращает уже созданную группу.
    perform gimi_launch_private.consume(a, 'match_token_v117', 3600, 30);
    select * into r from public.requests where id = rid for update;
    if not found or r.buyer_id <> a then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals d where d.request_id = r.id) then
      raise exception 'Группу можно создать только на основе открытого желания без выбранного продавца' using errcode = 'P0001';
    end if;
    select * into wg from gimi_v117_private.wish_groups where request_id = rid;
    if not found then
      insert into gimi_v117_private.wish_groups (request_id, buyer_id) values (rid, a) returning * into wg;
    end if;
    select cr.campaign_id into cid from hochu_crowd_media_private.creations cr where cr.owner_id = a and cr.token = wg.token;
    if cid is not null then
      select * into c from public.hochu_crowd_campaigns_v200 where id = cid;
      if c.id is not null and c.status = 'open' and c.ends_at > clock_timestamp() then
        return jsonb_build_object('existing', true, 'campaign_id', c.id, 'title', c.title);
      end if;
      -- Прежняя группа завершена или удалена: для новой нужен новый ключ.
      update gimi_v117_private.wish_groups set token = gen_random_uuid(), rotated_at = now() where request_id = rid returning * into wg;
    end if;
    return jsonb_build_object('existing', false, 'token', wg.token,
      'prefill', jsonb_build_object('title', r.title, 'category', r.category, 'city', r.city, 'description', r.description, 'budget', r.budget));

  elsif p_action = 'invite' then
    perform gimi_launch_private.consume(a, 'invite_v117', 86400, 20);
    select * into c from public.hochu_crowd_campaigns_v200 where id = cid;
    if not hochu_crowd_media_private.visible(c) or c.creator_id <> a then
      raise exception 'Приглашать может только организатор группы' using errcode = '42501';
    end if;
    if c.status <> 'open' or c.ends_at <= clock_timestamp() then raise exception 'Набор в группу завершён' using errcode = 'P0001'; end if;
    select count(*) into v_count from public.hochu_crowd_members_v200 m where m.campaign_id = cid;
    if v_count >= c.target_size then raise exception 'Группа уже набрана' using errcode = 'P0001'; end if;
    select * into r from public.requests where id = rid;
    if not found or r.buyer_id = a or r.status <> 'open' or r.is_hidden or r.expired_at is not null
       or (r.expires_at is not null and r.expires_at <= clock_timestamp())
       or hochu_workspace_private.blocked(a, r.buyer_id)
       or exists (select 1 from public.deals d where d.request_id = r.id)
       or exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
       or exists (select 1 from hochu_deletion_private.markers k where k.user_id = r.buyer_id) then
      raise exception 'Желание недоступно для приглашения' using errcode = 'P0002';
    end if;
    if gimi_v117_private.norm(r.category) is distinct from gimi_v117_private.norm(c.category) then
      raise exception 'Пригласить можно автора желания из той же категории' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.hochu_crowd_members_v200 m where m.campaign_id = cid and m.buyer_id = r.buyer_id) then
      return jsonb_build_object('status', 'member', 'already', true);
    end if;
    if exists (select 1 from public.hochu_crowd_bids_v200 b where b.campaign_id = cid and b.seller_id = r.buyer_id) then
      raise exception 'Этот пользователь участвует в группе как продавец' using errcode = 'P0001';
    end if;
    insert into gimi_v117_private.invites (campaign_id, request_id, inviter_id, invitee_id)
    values (cid, rid, a, r.buyer_id)
    on conflict (campaign_id, invitee_id) do nothing returning * into inv;
    if inv.id is null then
      select * into inv from gimi_v117_private.invites where campaign_id = cid and invitee_id = r.buyer_id;
      return jsonb_build_object('status', inv.status, 'already', true);
    end if;
    perform gimi_v117_private.notify(r.buyer_id, 'Приглашение в совместную покупку',
      'Организатор группы «' || c.title || '» приглашает присоединиться. Решение за вами: желание останется вашим и не изменится.', r.id);
    return jsonb_build_object('status', 'pending', 'already', false);

  elsif p_action = 'invites' then
    return jsonb_build_object('items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'request_id', i.request_id, 'created_at', i.created_at,
        'group', jsonb_build_object('id', g.id, 'title', g.title, 'city', g.city, 'category', g.category,
          'target_size', g.target_size, 'ends_at', g.ends_at, 'wanted_price', g.wanted_price,
          'members', (select count(*) from public.hochu_crowd_members_v200 m where m.campaign_id = g.id))) order by i.created_at desc)
      from gimi_v117_private.invites i join public.hochu_crowd_campaigns_v200 g on g.id = i.campaign_id
      where i.invitee_id = a and i.status = 'pending' and (rid is null or i.request_id = rid)
        and g.status = 'open' and g.ends_at > clock_timestamp() and hochu_crowd_media_private.visible(g)), '[]'::jsonb));

  elsif p_action = 'respond' then
    if jsonb_typeof(p_data->'accept') is distinct from 'boolean' then raise exception 'Выберите ответ' using errcode = '22023'; end if;
    v_accept := (p_data->>'accept')::boolean;
    select * into inv from gimi_v117_private.invites where id = iid for update;
    if not found or inv.invitee_id <> a then raise exception 'Приглашение не найдено' using errcode = 'P0002'; end if;
    if inv.status <> 'pending' then
      if (inv.status = 'accepted') = v_accept then
        return jsonb_build_object('status', inv.status, 'already', true, 'campaign_id', inv.campaign_id);
      end if;
      raise exception 'Вы уже ответили на это приглашение' using errcode = 'P0001';
    end if;
    if v_accept then
      -- Вступление — прежней функцией и от имени самого приглашённого: те же проверки, что и при обычном вступлении.
      perform public.hochu_crowd_membership_v200(inv.campaign_id, true);
      update gimi_v117_private.invites set status = 'accepted', responded_at = now() where id = inv.id;
      return jsonb_build_object('status', 'accepted', 'already', false, 'campaign_id', inv.campaign_id);
    end if;
    update gimi_v117_private.invites set status = 'declined', responded_at = now() where id = inv.id;
    return jsonb_build_object('status', 'declined', 'already', false, 'campaign_id', inv.campaign_id);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;
revoke all on function public.gimi_wish_match_v117(text, jsonb) from public, anon;
grant execute on function public.gimi_wish_match_v117(text, jsonb) to authenticated;

-- ───────────────────────── Закрыть служебную схему ─────────────────────────
revoke all on all tables in schema gimi_v117_private from public, anon, authenticated, service_role;
revoke all on all functions in schema gimi_v117_private from public, anon, authenticated;
