-- Гими 101 — раздел «Кто со мной?»: коллективные желания собраться на занятие.
-- Интерес («Я бы сыграл») и подтверждение участия — разные вещи: интерес ни к чему не обязывает,
-- подтверждение даётся на конкретные условия (время, адрес, цена) и сбрасывается при их изменении.
-- Все таблицы закрыты от клиентов; чтение и запись идут только через функции ниже.
-- Миграция ничего не меняет в существующих таблицах и функциях.

create schema if not exists gimi_meet_private;
revoke all on schema gimi_meet_private from public, anon, authenticated;

create table gimi_meet_private.meets (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 4 and 120),
  format text not null check (format in ('football', 'sport', 'karting', 'cinema', 'boardgames', 'hike', 'other')),
  city text not null check (char_length(city) between 2 and 100),
  time_hint text not null default '' check (char_length(time_hint) <= 120),
  budget_per_person numeric(12,2) check (budget_per_person is null or budget_per_person between 0 and 1000000),
  needed integer not null check (needed between 2 and 200),
  description text not null default '' check (char_length(description) <= 1500),
  status text not null default 'gathering'
    check (status in ('gathering', 'terms_set', 'group_ready', 'booked', 'done', 'cancelled', 'expired')),
  chosen_proposal_id uuid,
  terms_version integer not null default 0,
  expires_at timestamptz not null default (now() + interval '21 days'),
  closed_reason text not null default '' check (char_length(closed_reason) <= 300),
  repeat_of uuid references gimi_meet_private.meets(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table gimi_meet_private.interests (
  meet_id uuid not null references gimi_meet_private.meets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (meet_id, user_id)
);

create table gimi_meet_private.proposals (
  id uuid primary key default gen_random_uuid(),
  meet_id uuid not null references gimi_meet_private.meets(id) on delete cascade,
  proposer_id uuid not null references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  address text not null check (char_length(address) between 4 and 300),
  price_per_person numeric(12,2) not null check (price_per_person between 0 and 1000000),
  confirm_deadline timestamptz not null,
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'offered' check (status in ('offered', 'accepted', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (confirm_deadline <= starts_at)
);
-- Один действующий вариант условий от одного человека на одно желание.
create unique index proposals_one_active_v101 on gimi_meet_private.proposals (meet_id, proposer_id) where status in ('offered', 'accepted');
alter table gimi_meet_private.meets add constraint meets_chosen_proposal_fkey
  foreign key (chosen_proposal_id) references gimi_meet_private.proposals(id) on delete set null;

-- Первичный ключ исключает повторное участие. Строка с устаревшей версией условий означает
-- «нужно подтвердить заново» и в счётчики не входит.
create table gimi_meet_private.confirmations (
  meet_id uuid not null references gimi_meet_private.meets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version integer not null,
  state text not null check (state in ('confirmed', 'reserve')),
  created_at timestamptz not null default now(),
  primary key (meet_id, user_id)
);

create index meets_feed_v101 on gimi_meet_private.meets (status, created_at desc);
create index meets_author_v101 on gimi_meet_private.meets (author_id);
create index interests_user_v101 on gimi_meet_private.interests (user_id);
create index proposals_meet_v101 on gimi_meet_private.proposals (meet_id, status);
create index proposals_proposer_v101 on gimi_meet_private.proposals (proposer_id);
create index confirmations_queue_v101 on gimi_meet_private.confirmations (meet_id, terms_version, state, created_at);
create index confirmations_user_v101 on gimi_meet_private.confirmations (user_id);

alter table gimi_meet_private.meets enable row level security;
alter table gimi_meet_private.interests enable row level security;
alter table gimi_meet_private.proposals enable row level security;
alter table gimi_meet_private.confirmations enable row level security;
revoke all on all tables in schema gimi_meet_private from public, anon, authenticated, service_role;

-- ---------- Служебные функции ----------

create or replace function gimi_meet_private.say(p_user uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  begin
    insert into public.notifications (recipient_id, title, body) values (p_user, left(p_title, 120), left(p_body, 500));
  exception when others then
    null; -- уведомление не должно срывать основное действие
  end;
end $$;

-- Уведомляет участников желания. audience: 'interested' — все заинтересованные и автор,
-- 'confirmed' — подтвердившие текущие условия и автор.
create or replace function gimi_meet_private.tell(p_meet uuid, p_except uuid, p_audience text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; m gimi_meet_private.meets;
begin
  select * into m from gimi_meet_private.meets where id = p_meet;
  if not found then return; end if;
  for r in
    select distinct u.user_id from (
      select m.author_id as user_id
      union all select i.user_id from gimi_meet_private.interests i where i.meet_id = p_meet and p_audience = 'interested'
      union all select c.user_id from gimi_meet_private.confirmations c where c.meet_id = p_meet and (p_audience = 'interested' or (c.terms_version = m.terms_version and c.state = 'confirmed'))
    ) u where u.user_id is distinct from p_except
  loop
    perform gimi_meet_private.say(r.user_id, p_title, p_body);
  end loop;
end $$;

-- Закрывает просроченные желания и отмечает прошедшие встречи. Вызывается перед чтением и изменением.
create or replace function gimi_meet_private.close_due()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select m.id, m.title from gimi_meet_private.meets m
    where m.status = 'gathering' and m.expires_at < now()
    for update skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'Срок сбора истёк, условия не были выбраны', updated_at = now() where id = r.id;
    perform gimi_meet_private.tell(r.id, null, 'interested', 'Срок сбора истёк', 'Желание «' || r.title || '» закрыто: условия не были выбраны вовремя.');
  end loop;
  for r in
    select m.id, m.title from gimi_meet_private.meets m join gimi_meet_private.proposals p on p.id = m.chosen_proposal_id
    where m.status = 'terms_set' and p.confirm_deadline < now()
    for update of m skip locked
  loop
    update gimi_meet_private.meets set status = 'expired', closed_reason = 'К сроку не набралось нужное число подтверждений', updated_at = now() where id = r.id;
    perform gimi_meet_private.tell(r.id, null, 'interested', 'Группа не собралась', 'По желанию «' || r.title || '» не хватило подтверждений к сроку. Встреча не состоится.');
  end loop;
  update gimi_meet_private.meets m set status = 'done', updated_at = now()
  from gimi_meet_private.proposals p
  where p.id = m.chosen_proposal_id and m.status in ('group_ready', 'booked') and p.starts_at < now() - interval '6 hours';
end $$;

create or replace function gimi_meet_private.person(p_user uuid)
returns text language sql security definer set search_path = '' stable as $$
  select coalesce(nullif(btrim((select pr.display_name from public.profiles pr where pr.id = p_user)), ''), 'Участник');
$$;

-- Карточка желания глазами конкретного зрителя (null — гость). Контакты участников не возвращаются никогда.
create or replace function gimi_meet_private.card(p_meet uuid, p_viewer uuid, p_full boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m gimi_meet_private.meets; t gimi_meet_private.proposals; mine gimi_meet_private.confirmations;
  n_interested integer; n_confirmed integer; n_reserve integer; rank integer; free integer;
  result jsonb; is_author boolean; is_organizer boolean;
begin
  select * into m from gimi_meet_private.meets where id = p_meet;
  if not found then return null; end if;
  select count(*) into n_interested from gimi_meet_private.interests where meet_id = m.id;
  select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve') into n_confirmed, n_reserve
  from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
  if m.chosen_proposal_id is not null then select * into t from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;
  is_author := p_viewer is not null and p_viewer = m.author_id;
  is_organizer := p_viewer is not null and t.id is not null and p_viewer = t.proposer_id;
  free := greatest(m.needed - n_confirmed, 0);
  if p_viewer is not null then
    select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = p_viewer;
    if mine.user_id is not null and mine.state = 'reserve' and mine.terms_version = m.terms_version then
      select count(*) + 1 into rank from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and (c.created_at, c.user_id) < (mine.created_at, mine.user_id);
    end if;
  end if;
  result := jsonb_build_object(
    'id', m.id, 'title', m.title, 'format', m.format, 'city', m.city, 'time_hint', m.time_hint,
    'budget', m.budget_per_person, 'needed', m.needed, 'status', m.status, 'closed_reason', m.closed_reason,
    'created_at', m.created_at, 'expires_at', m.expires_at, 'repeat_of', m.repeat_of,
    'author_name', gimi_meet_private.person(m.author_id),
    'interested', n_interested, 'confirmed', n_confirmed, 'reserve', n_reserve, 'free', free,
    'is_author', is_author, 'is_organizer', is_organizer,
    'terms', case when t.id is null then null else jsonb_build_object(
      'proposal_id', t.id, 'starts_at', t.starts_at, 'address', t.address, 'price', t.price_per_person,
      'confirm_deadline', t.confirm_deadline, 'note', t.note, 'version', m.terms_version,
      'organizer_name', gimi_meet_private.person(t.proposer_id), 'by_author', t.proposer_id = m.author_id) end,
    'me', case when p_viewer is null then null else jsonb_build_object(
      'interested', exists (select 1 from gimi_meet_private.interests i where i.meet_id = m.id and i.user_id = p_viewer),
      'state', case when mine.user_id is null then null when mine.terms_version <> m.terms_version then 'stale' else mine.state end,
      'reserve_rank', rank,
      'spot_open', coalesce(rank, 0) > 0 and rank <= free) end);
  if not p_full then return result; end if;
  result := result || jsonb_build_object(
    'description', m.description,
    'proposals', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'starts_at', p.starts_at, 'address', p.address, 'price', p.price_per_person,
        'confirm_deadline', p.confirm_deadline, 'note', p.note, 'status', p.status,
        'by_name', gimi_meet_private.person(p.proposer_id), 'by_author', p.proposer_id = m.author_id,
        'is_mine', p_viewer is not null and p.proposer_id = p_viewer,
        -- Идентификатор для личного чата Гими получает только автор; это не контакт.
        'chat_user', case when is_author and p.proposer_id <> m.author_id then p.proposer_id end)) order by (p.status = 'accepted') desc, p.created_at)
      from gimi_meet_private.proposals p where p.meet_id = m.id and p.status in ('offered', 'accepted')), '[]'::jsonb));
  -- Тот, кто предложил условия, может написать автору в личный чат Гими.
  if p_viewer is not null and not is_author and exists (select 1 from gimi_meet_private.proposals p
      where p.meet_id = m.id and p.proposer_id = p_viewer and p.status in ('offered', 'accepted')) then
    result := result || jsonb_build_object('author_chat_user', m.author_id);
  end if;
  -- Список имён видят только автор и организатор; гостям и участникам — только числа.
  if is_author or is_organizer then
    result := result || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object(
        'name', gimi_meet_private.person(c.user_id), 'state', c.state) order by c.state, c.created_at)
      from gimi_meet_private.confirmations c where c.meet_id = m.id and c.terms_version = m.terms_version), '[]'::jsonb));
  end if;
  return result;
end $$;

-- ---------- Публичное чтение ----------

create or replace function public.gimi_meet_feed_v101(p_city text default null, p_format text default null, p_scope text default 'active', p_limit integer default 40)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 80); v_city text := nullif(btrim(coalesce(p_city, '')), '');
begin
  perform gimi_meet_private.close_due();
  if p_scope = 'mine' and v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(gimi_meet_private.card(x.id, v_uid, false) order by x.ord, x.created_at desc) from (
    select m.id, m.created_at, case when m.status in ('gathering', 'terms_set') then 0 when m.status in ('group_ready', 'booked') then 1 else 2 end as ord
    from gimi_meet_private.meets m
    where (v_city is null or lower(m.city) = lower(v_city))
      and (p_format is null or p_format = '' or m.format = p_format)
      and case when p_scope = 'mine' then (m.author_id = v_uid
            or exists (select 1 from gimi_meet_private.interests i where i.meet_id = m.id and i.user_id = v_uid)
            or exists (select 1 from gimi_meet_private.proposals p where p.meet_id = m.id and p.proposer_id = v_uid and p.status <> 'withdrawn'))
          else (m.status in ('gathering', 'terms_set', 'group_ready', 'booked')
            or (m.status in ('done', 'cancelled', 'expired') and m.updated_at > now() - interval '3 days')) end
    order by ord, m.created_at desc limit v_limit) x), '[]'::jsonb);
end $$;

create or replace function public.gimi_meet_get_v101(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform gimi_meet_private.close_due();
  result := gimi_meet_private.card(p_id, auth.uid(), true);
  if result is null then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  return result;
end $$;

-- Города, в которых есть активные желания, — для фильтра ленты.
create or replace function public.gimi_meet_cities_v101()
returns jsonb language sql security definer set search_path = '' stable as $$
  select coalesce(jsonb_agg(c.city order by c.n desc, c.city), '[]'::jsonb) from (
    select m.city, count(*) as n from gimi_meet_private.meets m
    where m.status in ('gathering', 'terms_set', 'group_ready', 'booked') group by m.city order by n desc limit 30) c;
$$;

-- ---------- Действия ----------

create or replace function public.gimi_meet_v101(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid; m gimi_meet_private.meets; pr gimi_meet_private.proposals; mine gimi_meet_private.confirmations; src gimi_meet_private.meets;
  n_confirmed integer; n_reserve integer; free integer; rank integer; v_first uuid;
  v_title text; v_city text; v_format text; v_needed integer; v_budget numeric; v_starts timestamptz; v_deadline timestamptz;
  v_address text; v_price numeric; v_note text; v_changed boolean; v_was text; v_reason text; v_on boolean;
begin
  if v_uid is null then raise exception 'Войдите, чтобы продолжить' using errcode = '42501'; end if;
  if not coalesce(public.hochu_account_active_v10(), false) then raise exception 'Аккаунт ограничен' using errcode = '42501'; end if;
  perform gimi_meet_private.close_due();

  if p_action = 'create' then
    v_title := btrim(coalesce(p_data->>'title', '')); v_city := btrim(coalesce(p_data->>'city', '')); v_format := coalesce(nullif(p_data->>'format', ''), 'other');
    v_needed := (p_data->>'needed')::integer; v_budget := nullif(p_data->>'budget', '')::numeric;
    if char_length(v_title) < 4 or char_length(v_title) > 120 then raise exception 'Название: от 4 до 120 символов' using errcode = '22023'; end if;
    if char_length(v_city) < 2 then raise exception 'Укажите город' using errcode = '22023'; end if;
    if v_needed is null or v_needed < 2 or v_needed > 200 then raise exception 'Число участников: от 2 до 200' using errcode = '22023'; end if;
    if v_budget is not null and (v_budget < 0 or v_budget > 1000000) then raise exception 'Проверьте бюджет на человека' using errcode = '22023'; end if;
    if (select count(*) from gimi_meet_private.meets where author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked')) >= 5 then
      raise exception 'Одновременно можно вести до 5 желаний' using errcode = '54000';
    end if;
    insert into gimi_meet_private.meets (author_id, title, format, city, time_hint, budget_per_person, needed, description)
    values (v_uid, v_title, v_format, v_city, left(btrim(coalesce(p_data->>'time_hint', '')), 120), v_budget, v_needed, left(btrim(coalesce(p_data->>'description', '')), 1500))
    returning id into v_id;
    insert into gimi_meet_private.interests (meet_id, user_id) values (v_id, v_uid);
    return gimi_meet_private.card(v_id, v_uid, true);
  end if;

  v_id := (p_data->>'id')::uuid;
  if v_id is null then raise exception 'Не указано желание' using errcode = '22023'; end if;
  -- Блокировка строки желания выстраивает все изменения по нему в очередь: два одновременных
  -- подтверждения последнего места выполняются строго по одному.
  select * into m from gimi_meet_private.meets where id = v_id for update;
  if not found then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  if m.chosen_proposal_id is not null then select * into pr from gimi_meet_private.proposals where id = m.chosen_proposal_id; end if;

  if p_action = 'interest' then
    v_on := coalesce((p_data->>'on')::boolean, true);
    if v_on then
      if m.status not in ('gathering', 'terms_set', 'group_ready') then raise exception 'Сбор участников уже закрыт' using errcode = '55000'; end if;
      insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    else
      if m.author_id = v_uid then raise exception 'Автор не может выйти из своего желания — его можно отменить' using errcode = '55000'; end if;
      if exists (select 1 from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid and terms_version = m.terms_version) then
        raise exception 'Сначала откажитесь от подтверждённого участия' using errcode = '55000';
      end if;
      delete from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
      delete from gimi_meet_private.interests where meet_id = m.id and user_id = v_uid;
    end if;

  elsif p_action = 'propose' then
    if m.status not in ('gathering', 'terms_set') then raise exception 'Условия уже выбраны или сбор закрыт' using errcode = '55000'; end if;
    v_starts := (p_data->>'starts_at')::timestamptz; v_deadline := (p_data->>'confirm_deadline')::timestamptz;
    v_address := btrim(coalesce(p_data->>'address', '')); v_price := (p_data->>'price')::numeric; v_note := left(btrim(coalesce(p_data->>'note', '')), 500);
    if v_starts is null or v_starts <= now() then raise exception 'Дата и время встречи должны быть в будущем' using errcode = '22023'; end if;
    if v_deadline is null or v_deadline <= now() or v_deadline > v_starts then raise exception 'Срок подтверждения — в будущем и не позже начала встречи' using errcode = '22023'; end if;
    if char_length(v_address) < 4 then raise exception 'Укажите адрес' using errcode = '22023'; end if;
    if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'Проверьте цену с человека' using errcode = '22023'; end if;
    if exists (select 1 from gimi_meet_private.proposals where meet_id = m.id and proposer_id = v_uid and status in ('offered', 'accepted')) then
      raise exception 'У вас уже есть предложение по этому желанию — измените его или отзовите' using errcode = '23505';
    end if;
    if (select count(*) from gimi_meet_private.proposals where meet_id = m.id and status in ('offered', 'accepted')) >= 10 then
      raise exception 'По этому желанию уже достаточно предложений' using errcode = '54000';
    end if;
    insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, note)
    values (m.id, v_uid, v_starts, v_address, v_price, v_deadline, v_note) returning * into pr;
    if v_uid = m.author_id then
      -- Автор организует сам: его условия принимаются сразу.
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — подтвердите участие', '«' || m.title || '»: автор назначил время, место и цену. Откройте желание и подтвердите участие.');
    else
      perform gimi_meet_private.say(m.author_id, 'Новое предложение условий', 'По желанию «' || m.title || '» предложили время, место и цену. Выберите подходящий вариант.');
    end if;

  elsif p_action = 'accept' then
    if m.author_id <> v_uid then raise exception 'Выбрать условия может только автор' using errcode = '42501'; end if;
    if m.status not in ('gathering', 'terms_set', 'group_ready') then raise exception 'Сейчас условия выбрать нельзя' using errcode = '55000'; end if;
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок подтверждения в этом предложении уже прошёл' using errcode = '55000'; end if;
    if m.chosen_proposal_id is distinct from pr.id then
      update gimi_meet_private.proposals set status = 'offered', updated_at = now() where meet_id = m.id and status = 'accepted';
      update gimi_meet_private.proposals set status = 'accepted', updated_at = now() where id = pr.id;
      update gimi_meet_private.meets set chosen_proposal_id = pr.id, terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия выбраны — подтвердите участие', '«' || m.title || '»: выбраны время, место и цена. Откройте желание и подтвердите участие.');
    end if;

  elsif p_action = 'change_terms' then
    if pr.id is null or pr.proposer_id <> v_uid then raise exception 'Изменить условия может только организатор' using errcode = '42501'; end if;
    if m.status not in ('terms_set', 'group_ready', 'booked') then raise exception 'Сейчас условия изменить нельзя' using errcode = '55000'; end if;
    v_starts := coalesce((p_data->>'starts_at')::timestamptz, pr.starts_at); v_deadline := coalesce((p_data->>'confirm_deadline')::timestamptz, pr.confirm_deadline);
    v_address := coalesce(nullif(btrim(p_data->>'address'), ''), pr.address); v_price := coalesce((p_data->>'price')::numeric, pr.price_per_person);
    v_note := case when p_data ? 'note' then left(btrim(coalesce(p_data->>'note', '')), 500) else pr.note end;
    if v_starts <= now() then raise exception 'Дата и время встречи должны быть в будущем' using errcode = '22023'; end if;
    if v_deadline <= now() or v_deadline > v_starts then raise exception 'Срок подтверждения — в будущем и не позже начала встречи' using errcode = '22023'; end if;
    if char_length(v_address) < 4 or v_price < 0 or v_price > 1000000 then raise exception 'Проверьте адрес и цену' using errcode = '22023'; end if;
    v_changed := v_starts <> pr.starts_at or v_address <> pr.address or v_price <> pr.price_per_person;
    update gimi_meet_private.proposals set starts_at = v_starts, address = v_address, price_per_person = v_price, confirm_deadline = v_deadline, note = v_note, updated_at = now() where id = pr.id;
    if v_changed then
      -- Время, адрес или цена изменились: прежние подтверждения устаревают, группа собирается заново.
      update gimi_meet_private.meets set terms_version = terms_version + 1, status = 'terms_set', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия изменились — подтвердите заново', '«' || m.title || '»: организатор изменил время, адрес или цену. Прежние подтверждения сброшены.');
    end if;

  elsif p_action = 'withdraw' then
    select * into pr from gimi_meet_private.proposals where id = (p_data->>'proposal_id')::uuid and meet_id = m.id and proposer_id = v_uid;
    if not found or pr.status not in ('offered', 'accepted') then raise exception 'Предложение недоступно' using errcode = 'P0002'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    update gimi_meet_private.proposals set status = 'withdrawn', updated_at = now() where id = pr.id;
    if m.chosen_proposal_id = pr.id then
      update gimi_meet_private.meets set chosen_proposal_id = null, terms_version = terms_version + 1, status = 'gathering', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Условия отозваны', '«' || m.title || '»: организатор отозвал условия. Подтверждения сброшены, автор выберет другой вариант.');
    end if;

  elsif p_action = 'confirm' then
    if m.status not in ('terms_set', 'group_ready', 'booked') or pr.id is null then raise exception 'Условия ещё не выбраны' using errcode = '55000'; end if;
    if pr.confirm_deadline <= now() then raise exception 'Срок подтверждения истёк' using errcode = '55000'; end if;
    select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'confirmed' then
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');
    end if;
    select count(*) filter (where state = 'confirmed'), count(*) filter (where state = 'reserve') into n_confirmed, n_reserve
    from gimi_meet_private.confirmations where meet_id = m.id and terms_version = m.terms_version;
    free := m.needed - n_confirmed;
    if mine.user_id is not null and mine.terms_version = m.terms_version and mine.state = 'reserve' then
      -- Человек из резерва занимает место, только если до него дошла очередь.
      select count(*) + 1 into rank from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' and (c.created_at, c.user_id) < (mine.created_at, mine.user_id);
      if free < rank then return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve'); end if;
      update gimi_meet_private.confirmations set state = 'confirmed', created_at = now() where meet_id = m.id and user_id = v_uid;
    elsif free > n_reserve then
      insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'confirmed')
      on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'confirmed', created_at = now();
    elsif coalesce((p_data->>'reserve')::boolean, false) then
      insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) values (m.id, v_uid, m.terms_version, 'reserve')
      on conflict (meet_id, user_id) do update set terms_version = excluded.terms_version, state = 'reserve', created_at = now();
      insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'reserve');
    else
      -- Мест нет: ничего не записываем, интерфейс предложит резерв.
      return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'full');
    end if;
    insert into gimi_meet_private.interests (meet_id, user_id) values (m.id, v_uid) on conflict do nothing;
    if n_confirmed + 1 >= m.needed and m.status = 'terms_set' then
      update gimi_meet_private.meets set status = 'group_ready', updated_at = now() where id = m.id;
      perform gimi_meet_private.tell(m.id, null, 'confirmed', 'Группа собрана', '«' || m.title || '»: нужное число участников подтвердило участие. Бронь организатор отметит отдельно.');
    end if;
    return gimi_meet_private.card(m.id, v_uid, true) || jsonb_build_object('result', 'confirmed');

  elsif p_action = 'decline' then
    select * into mine from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
    if mine.user_id is null then raise exception 'Вы не подтверждали участие' using errcode = 'P0002'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    delete from gimi_meet_private.confirmations where meet_id = m.id and user_id = v_uid;
    if mine.terms_version = m.terms_version and mine.state = 'confirmed' then
      if m.status = 'group_ready' then update gimi_meet_private.meets set status = 'terms_set', updated_at = now() where id = m.id; end if;
      perform gimi_meet_private.say(m.author_id, 'Участник отказался', '«' || m.title || '»: освободилось одно место.');
      if pr.id is not null and pr.proposer_id <> m.author_id then
        perform gimi_meet_private.say(pr.proposer_id, 'Участник отказался', '«' || m.title || '»: освободилось одно место.');
      end if;
      select c.user_id into v_first from gimi_meet_private.confirmations c
      where c.meet_id = m.id and c.terms_version = m.terms_version and c.state = 'reserve' order by c.created_at, c.user_id limit 1;
      perform gimi_meet_private.say(v_first, 'Освободилось место', '«' || m.title || '»: вы первый в резерве. Откройте желание и подтвердите участие.');
    end if;

  elsif p_action = 'mark_booked' then
    if not (v_uid = m.author_id or (pr.id is not null and v_uid = pr.proposer_id)) then raise exception 'Отметить бронь может автор или организатор' using errcode = '42501'; end if;
    if m.status <> 'group_ready' then raise exception 'Бронь отмечается, когда группа собрана' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'booked', updated_at = now() where id = m.id;
    perform gimi_meet_private.tell(m.id, v_uid, 'confirmed', 'Забронировано', '«' || m.title || '»: организатор подтвердил бронь. До встречи!');

  elsif p_action = 'mark_done' then
    if m.author_id <> v_uid then raise exception 'Отметить встречу может только автор' using errcode = '42501'; end if;
    if m.status not in ('group_ready', 'booked') or pr.id is null or pr.starts_at > now() then raise exception 'Отметить можно после начала встречи' using errcode = '55000'; end if;
    update gimi_meet_private.meets set status = 'done', updated_at = now() where id = m.id;

  elsif p_action = 'cancel' then
    if m.author_id <> v_uid then raise exception 'Отменить желание может только автор' using errcode = '42501'; end if;
    if m.status in ('done', 'cancelled', 'expired') then raise exception 'Желание уже закрыто' using errcode = '55000'; end if;
    v_reason := left(btrim(coalesce(p_data->>'reason', '')), 300);
    update gimi_meet_private.meets set status = 'cancelled', closed_reason = case when v_reason = '' then 'Автор отменил встречу' else v_reason end, updated_at = now() where id = m.id;
    perform gimi_meet_private.tell(m.id, v_uid, 'interested', 'Встреча отменена', '«' || m.title || '»: автор отменил встречу.' || case when v_reason = '' then '' else ' Причина: ' || v_reason end);

  elsif p_action = 'repeat' then
    if m.author_id <> v_uid then raise exception 'Собраться снова может автор' using errcode = '42501'; end if;
    if m.status <> 'done' then raise exception 'Собраться снова можно после состоявшейся встречи' using errcode = '55000'; end if;
    if (select count(*) from gimi_meet_private.meets where author_id = v_uid and status in ('gathering', 'terms_set', 'group_ready', 'booked')) >= 5 then
      raise exception 'Одновременно можно вести до 5 желаний' using errcode = '54000';
    end if;
    -- Новое желание: интерес и подтверждения прежней встречи не переносятся.
    insert into gimi_meet_private.meets (author_id, title, format, city, time_hint, budget_per_person, needed, description, repeat_of)
    values (v_uid, m.title, m.format, m.city, m.time_hint, m.budget_per_person, m.needed, m.description, m.id) returning id into v_id;
    insert into gimi_meet_private.interests (meet_id, user_id) values (v_id, v_uid);
    perform gimi_meet_private.tell(m.id, v_uid, 'confirmed', 'Собираемся снова', '«' || m.title || '»: автор зовёт собраться ещё раз. Откройте раздел «Кто со мной?» и отметьте интерес.');
    return gimi_meet_private.card(v_id, v_uid, true);

  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;

  return gimi_meet_private.card(m.id, v_uid, true);
end $$;

revoke all on all functions in schema gimi_meet_private from public, anon, authenticated;
revoke all on function public.gimi_meet_v101(text, jsonb) from public, anon;
grant execute on function public.gimi_meet_v101(text, jsonb) to authenticated;
revoke all on function public.gimi_meet_feed_v101(text, text, text, integer) from public;
grant execute on function public.gimi_meet_feed_v101(text, text, text, integer) to anon, authenticated;
revoke all on function public.gimi_meet_get_v101(uuid) from public;
grant execute on function public.gimi_meet_get_v101(uuid) to anon, authenticated;
revoke all on function public.gimi_meet_cities_v101() from public;
grant execute on function public.gimi_meet_cities_v101() to anon, authenticated;
