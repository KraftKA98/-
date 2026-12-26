-- ГИММИ, новый аудит, п. 520: желание «Беру постоянно» — после выбора продавца такое же желание публикуется снова.
-- Правила сделки не меняются: на желание по-прежнему одна сделка, после выбора оно закрывается. Отметка «Беру постоянно»
-- хранится отдельно; сайт после выбора продавца вызывает gimmi_standing('renew'), и автор получает такое же открытое
-- желание (название, описание, категория, город, бюджет, количество — как у готового «Повторить желание», без фото).
-- Ограничения: магазин с проверкой или человек с подтверждённым телефоном; не больше трёх открытых таких желаний;
-- не для телефонов и ювелирных изделий (риск скупки краденого); раз в 30 дней автор подтверждает «Ещё беру».
-- Продлил само желание — это тоже «Ещё беру». Не подтвердил 30 дней — раз в сутки задача gimmi-standing-remind спрашивает
-- «Ещё берёшь?» (один раз на каждый срок); пока переключатель выключен, задача не запускается.
-- Новое желание публикуется от имени автора: пределы публикаций и проверки текста действуют как обычно.
-- Переключатель standing_wishes выключен: правила постоянной скупки владелец сначала показывает юристу (карточка п. 520).
-- Пока он выключен, отметок на карточках нет, включить «Беру постоянно» нельзя, желания не повторяются.
-- Прежняя страница сайта об отметке не знает: для неё ничего не меняется.

insert into gimmi_v156_private.flags (key, enabled, needs_edition, description) values
  ('standing_wishes', false, false, 'п. 520: желание «Беру постоянно» — после выбора продавца такое же желание публикуется снова. Данные никуда не передаются; перед включением показать юристу правила постоянной скупки')
on conflict (key) do nothing;

create schema if not exists gimmi_standing;
revoke all on schema gimmi_standing from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_standing', 'market', 'cascade', 'Желания «Беру постоянно»: отметка и повтор после покупки')
on conflict (schema_name) do nothing;

create table if not exists gimmi_standing.wishes (
  request_id uuid primary key references public.requests(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  root_id uuid not null,
  confirmed_at timestamptz not null default clock_timestamp(),
  asked_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
comment on table gimmi_standing.wishes is 'Желания «Беру постоянно» (п. 520): root_id — первое желание цепочки, confirmed_at — когда автор сказал «Ещё беру»';
create index if not exists wishes_buyer_idx on gimmi_standing.wishes (buyer_id);
create index if not exists wishes_root_idx on gimmi_standing.wishes (root_id, created_at);
alter table gimmi_standing.wishes enable row level security;
drop policy if exists deny_clients on gimmi_standing.wishes;
create policy deny_clients on gimmi_standing.wishes to anon, authenticated using (false) with check (false);
revoke all on gimmi_standing.wishes from public, anon, authenticated;

-- Когда автор в последний раз сказал «Ещё беру»: кнопкой или продлив желание. Дата самой публикации не считается:
-- иначе каждый повтор подтверждал бы сам себя.
create or replace function gimmi_standing.fresh_at(p_confirmed timestamptz, p_created timestamptz, p_renewed timestamptz) returns timestamptz
language sql immutable set search_path = '' as $fn$
  select case when p_renewed > p_created + interval '1 minute' and p_renewed > p_confirmed then p_renewed else p_confirmed end
$fn$;
revoke all on function gimmi_standing.fresh_at(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;

-- Сколько покупок в цепочке: завершённые сделки по всем желаниям с тем же началом.
create or replace function gimmi_standing.bought(p_root uuid) returns integer
language sql stable security definer set search_path = '' as $fn$
  select count(*)::integer from gimmi_standing.wishes w join public.deals d on d.request_id = w.request_id
   where w.root_id = p_root and d.status = 'completed'
$fn$;
revoke all on function gimmi_standing.bought(uuid) from public, anon, authenticated;

-- Почему человеку нельзя включить «Беру постоянно» (null — можно).
create or replace function gimmi_standing.why_not(p_user uuid, p_request public.requests) returns text
language sql stable security definer set search_path = '' as $fn$
  select case
    when p_request.category in ('Телефоны и аксессуары', 'Ювелирные изделия')
      or p_request.title ~* '(золот|ювелир|драгоцен|серебр|айфон|iphone|смартфон)'
      then 'Для телефонов и ювелирных изделий «Беру постоянно» недоступно'
    when not exists (select 1 from auth.users u where u.id = p_user and u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '')
      and not exists (select 1 from public.hochu_business_verifications_v181 b where b.seller_id = p_user and b.status = 'verified')
      then '«Беру постоянно» — для проверенных магазинов и людей с подтверждённым телефоном. Подтверди телефон в профиле'
    when (select count(*) from gimmi_standing.wishes w join public.requests r on r.id = w.request_id
           where w.buyer_id = p_user and r.status = 'open' and w.request_id <> p_request.id) >= 3
      then 'Не больше трёх желаний «Беру постоянно» сразу'
  end
$fn$;
revoke all on function gimmi_standing.why_not(uuid, public.requests) from public, anon, authenticated;

create or replace function public.gimmi_standing(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $fn$
declare
  a uuid := auth.uid();
  r public.requests%rowtype;
  w gimmi_standing.wishes%rowtype;
  v_why text;
  v_new uuid;
  v_made jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
  v_fresh boolean;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в активный аккаунт' using errcode = '42501';
  end if;

  if p_action in ('state', 'set', 'confirm') then
    if p_action = 'state' then
      select * into r from public.requests where id = (p_data->>'request_id')::uuid;
    else
      select * into r from public.requests where id = (p_data->>'request_id')::uuid for update;
    end if;
    if r.id is null or r.buyer_id <> a then raise exception '«Беру постоянно» настраивает только автор желания' using errcode = '42501'; end if;
    select * into w from gimmi_standing.wishes where request_id = r.id;
  end if;

  if not gimmi_v156_private.flag('standing_wishes') then
    -- Выключено владельцем: ничего не показываем и не повторяем; выключить свою отметку и посмотреть состояние можно.
    if p_action = 'state' then return jsonb_build_object('off', true, 'on', false); end if;
    if p_action = 'renew' then return jsonb_build_object('made', '[]'::jsonb, 'skipped', '[]'::jsonb); end if;
    if p_action = 'confirm' or (p_action = 'set' and coalesce((p_data->>'on')::boolean, true)) then
      raise exception '«Беру постоянно» пока выключено' using errcode = '55000';
    end if;
  end if;

  if p_action = 'state' then
    return jsonb_build_object('on', w.request_id is not null, 'open', r.status = 'open',
      'bought', case when w.request_id is not null then gimmi_standing.bought(w.root_id) else 0 end,
      'confirmed_at', gimmi_standing.fresh_at(w.confirmed_at, r.created_at, r.last_confirmed_at),
      'stale', w.request_id is not null and gimmi_standing.fresh_at(w.confirmed_at, r.created_at, r.last_confirmed_at) < clock_timestamp() - interval '30 days',
      'why', case when w.request_id is null then gimmi_standing.why_not(a, r) end,
      'next', (select x.request_id from gimmi_standing.wishes x where x.root_id = w.root_id and x.created_at > w.created_at order by x.created_at limit 1));

  elsif p_action = 'set' then
    if coalesce((p_data->>'on')::boolean, true) then
      if r.status <> 'open' or r.is_hidden then raise exception '«Беру постоянно» включается у открытого желания' using errcode = '55000'; end if;
      v_why := gimmi_standing.why_not(a, r);
      if v_why is not null then raise exception '%', v_why using errcode = '42501'; end if;
      insert into gimmi_standing.wishes (request_id, buyer_id, root_id) values (r.id, a, r.id)
      on conflict (request_id) do update set confirmed_at = clock_timestamp(), asked_at = null;
    else
      delete from gimmi_standing.wishes where request_id = r.id;
    end if;
    return jsonb_build_object('on', coalesce((p_data->>'on')::boolean, true));

  elsif p_action = 'confirm' then
    if w.request_id is null then raise exception 'У этого желания «Беру постоянно» выключено' using errcode = '55000'; end if;
    update gimmi_standing.wishes set confirmed_at = clock_timestamp(), asked_at = null where root_id = w.root_id and buyer_id = a;
    return jsonb_build_object('confirmed_at', clock_timestamp());

  elsif p_action = 'renew' then
    -- Все мои закрытые покупкой желания «Беру постоянно», у которых ещё нет продолжения. Сначала замок на желание.
    for w in
      select x.* from gimmi_standing.wishes x join public.requests q on q.id = x.request_id
       where x.buyer_id = a and q.status = 'closed'
         and exists (select 1 from public.deals d where d.request_id = x.request_id and d.status <> 'cancelled')
         and not exists (select 1 from gimmi_standing.wishes y where y.root_id = x.root_id and y.created_at > x.created_at)
       order by x.created_at
    loop
      select * into r from public.requests where id = w.request_id for update;
      w.confirmed_at := gimmi_standing.fresh_at(w.confirmed_at, r.created_at, r.last_confirmed_at);
      v_fresh := w.confirmed_at >= clock_timestamp() - interval '30 days';
      v_why := case when not v_fresh then 'Подтверди, что ещё берёшь' else gimmi_standing.why_not(a, r) end;
      if v_why is null then
        begin
          insert into public.requests (buyer_id, title, description, category, city, budget, quantity)
          values (a, r.title, r.description, r.category, r.city, r.budget, r.quantity) returning id into v_new;
          insert into gimmi_standing.wishes (request_id, buyer_id, root_id, confirmed_at) values (v_new, a, w.root_id, w.confirmed_at);
          insert into public.notifications (recipient_id, request_id, title, body)
          values (a, v_new, 'Желание снова в каталоге', 'Ты берёшь постоянно: «' || left(r.title, 80) || '» опубликовано снова. Выключить можно на странице желания.');
          v_made := v_made || jsonb_build_object('from', w.request_id, 'id', v_new, 'title', r.title);
        exception when others then
          -- Предел публикаций, проверка текста и т. п.: желание не повторено, причина возвращается автору словами.
          v_why := sqlerrm;
        end;
      end if;
      if v_why is not null then
        v_skipped := v_skipped || jsonb_build_object('id', w.request_id, 'title', r.title, 'why', v_why);
        if not v_fresh and (w.asked_at is null or w.asked_at < w.confirmed_at) then
          update gimmi_standing.wishes set asked_at = clock_timestamp() where request_id = w.request_id;
          insert into public.notifications (recipient_id, request_id, title, body)
          values (a, w.request_id, 'Ещё берёшь?', '«' || left(r.title, 80) || '»: подтверди на странице желания, что ещё берёшь, — и оно появится в каталоге снова.');
        end if;
      end if;
    end loop;
    return jsonb_build_object('made', v_made, 'skipped', v_skipped);
  end if;
  raise exception 'Неизвестное действие';
end
$fn$;
revoke all on function public.gimmi_standing(text, jsonb) from public, anon;
grant execute on function public.gimmi_standing(text, jsonb) to authenticated;
comment on function public.gimmi_standing(text, jsonb) is 'Желание «Беру постоянно» (п. 520): state, set, confirm, renew';

-- Метки для карточек: открытые желания «Беру постоянно» с подтверждением не старше 30 дней → число покупок в цепочке.
-- Видно всем (и гостю): только номер желания, которое и так открыто в каталоге, и число.
create or replace function public.gimmi_standing_marks(p_ids uuid[] default null) returns jsonb
language sql stable security definer set search_path = '' as $fn$
  select coalesce(jsonb_object_agg(x.request_id, x.n), '{}'::jsonb) from (
    select w.request_id, gimmi_standing.bought(w.root_id) n
      from gimmi_standing.wishes w join public.requests r on r.id = w.request_id
     where gimmi_v156_private.flag('standing_wishes')
       and r.status = 'open' and not r.is_hidden and (r.expires_at is null or r.expires_at > clock_timestamp())
       and gimmi_standing.fresh_at(w.confirmed_at, r.created_at, r.last_confirmed_at) >= clock_timestamp() - interval '30 days'
       and (p_ids is null or w.request_id = any (p_ids))
     order by w.created_at desc limit 500) x
$fn$;
revoke all on function public.gimmi_standing_marks(uuid[]) from public;
grant execute on function public.gimmi_standing_marks(uuid[]) to anon, authenticated;
comment on function public.gimmi_standing_marks(uuid[]) is 'Метки «Берёт постоянно» для карточек желаний (п. 520): номер открытого желания → число покупок';

-- Открытое желание, 30 дней без «Ещё беру»: спросить автора один раз. Сначала замок на желание, потом отметка.
create or replace function gimmi_standing.remind() returns integer
language plpgsql security definer set search_path = '' as $fn$
declare x record; n integer := 0;
begin
  if not gimmi_v156_private.flag('standing_wishes') then return 0; end if;
  for x in
    select r.id, r.buyer_id, r.title from public.requests r join gimmi_standing.wishes w on w.request_id = r.id
     where r.status = 'open' and not r.is_hidden and (r.expires_at is null or r.expires_at > clock_timestamp())
       and gimmi_standing.fresh_at(w.confirmed_at, r.created_at, r.last_confirmed_at) < clock_timestamp() - interval '30 days'
       and (w.asked_at is null or w.asked_at < gimmi_standing.fresh_at(w.confirmed_at, r.created_at, r.last_confirmed_at))
       and not exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
     order by w.confirmed_at limit 200 for update of r skip locked
  loop
    update gimmi_standing.wishes set asked_at = clock_timestamp() where request_id = x.id;
    insert into public.notifications (recipient_id, request_id, title, body)
    values (x.buyer_id, x.id, 'Ещё берёшь?', '«' || left(x.title, 80) || '»: подтверди на странице желания, что ещё берёшь. Пока не подтвердишь, метки «Берёт постоянно» на карточке нет.');
    n := n + 1;
  end loop;
  return n;
end
$fn$;
revoke all on function gimmi_standing.remind() from public, anon, authenticated;
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-standing-remind', 'gimmi_standing.remind()', interval '1 day', 86, true, '2026-01-01 08:47:00+00',
        'gimmi_v156_private.flag(''standing_wishes'')', 'новый аудит, п. 520: раз в 30 дней спросить автора «Беру постоянно» — ещё берёшь?')
on conflict (name) do nothing;
