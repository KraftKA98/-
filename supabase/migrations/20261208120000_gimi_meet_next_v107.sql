-- Гими 107 — «Идём вместе»: «Позовите на следующую».
-- Бесплатное разовое уведомление о первой новой встрече того же формата в том же городе.
-- Не бронирует место, не меняет счётчик интереса, не связано с оплатой.
-- Откат: supabase/rollback/20261208120000_gimi_meet_next_v107_rollback.sql

create table gimi_meet_private.next_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  city text not null,
  city_key text not null,
  format text not null,
  source_meet_id uuid references gimi_meet_private.meets(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'sent', 'cancelled')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  sent_meet_id uuid references gimi_meet_private.meets(id) on delete set null,
  notification_id uuid
);
-- Одна активная подписка на сочетание «город + формат» у одного человека: повторные нажатия не создают дублей.
create unique index next_subs_one_active_v107 on gimi_meet_private.next_subs (user_id, city_key, format) where status = 'active';
create index next_subs_match_v107 on gimi_meet_private.next_subs (city_key, format) where status = 'active';
create index next_subs_notice_v107 on gimi_meet_private.next_subs (notification_id) where notification_id is not null;
alter table gimi_meet_private.next_subs enable row level security;
revoke all on all tables in schema gimi_meet_private from public, anon, authenticated, service_role;

create or replace function gimi_meet_private.format_label(p_format text)
returns text language sql immutable set search_path = '' as $$
  select case p_format when 'football' then 'футбол' when 'sport' then 'спорт' when 'karting' then 'картинг' when 'book' then 'книжный клуб'
    when 'cinema' then 'кино' when 'boardgames' then 'настолки' when 'hike' then 'поход' else 'встреча' end
$$;

-- Новая встреча, открытая для сбора: каждому подписчику — одно уведомление, подписка сразу завершается.
-- Срабатывает только на создание записи: правки, отмены и старые встречи уведомлений не дают.
create or replace function gimi_meet_private.next_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s record; v_notice uuid;
begin
  if new.status <> 'gathering' then return new; end if;
  begin
    for s in select id, user_id from gimi_meet_private.next_subs
             where status = 'active' and city_key = lower(btrim(new.city)) and format = new.format and user_id <> new.author_id
             for update loop
      insert into public.notifications (recipient_id, title, body)
      values (s.user_id, 'Идём вместе: новый сбор',
              left('Появился новый сбор — ' || gimi_meet_private.format_label(new.format) || ', ' || new.city || ': «' || new.title || '». Вы просили позвать на следующую встречу. Место не занято — откройте карточку и решите сами.', 500))
      returning id into v_notice;
      update gimi_meet_private.next_subs set status = 'sent', closed_at = now(), sent_meet_id = new.id, notification_id = v_notice where id = s.id;
    end loop;
  exception when others then
    null; -- уведомление не должно срывать создание встречи; несработавшие подписки остаются активными
  end;
  return new;
end $$;
revoke all on function gimi_meet_private.next_notify() from public, anon, authenticated;
create trigger meets_next_notify_v107 after insert on gimi_meet_private.meets
  for each row execute function gimi_meet_private.next_notify();

-- Подписка, отмена и переход из уведомления в карточку новой встречи.
create or replace function public.gimi_meet_next_v107(p_action text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); m gimi_meet_private.meets%rowtype; v_key text; v_meet uuid;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if p_id is null then raise exception 'Не указана встреча' using errcode = '22023'; end if;
  if p_action = 'target' then
    select sent_meet_id into v_meet from gimi_meet_private.next_subs where notification_id = p_id and user_id = v_uid;
    return jsonb_build_object('meet_id', v_meet);
  end if;
  select * into m from gimi_meet_private.meets where id = p_id;
  if not found then raise exception 'Встреча не найдена' using errcode = 'P0002'; end if;
  v_key := lower(btrim(m.city));
  if p_action = 'on' then
    if (select count(*) from gimi_meet_private.next_subs where user_id = v_uid and status = 'active') >= 30
       and not exists (select 1 from gimi_meet_private.next_subs where user_id = v_uid and status = 'active' and city_key = v_key and format = m.format) then
      raise exception 'Слишком много ожидающих уведомлений. Отмените лишние' using errcode = '54000';
    end if;
    insert into gimi_meet_private.next_subs (user_id, city, city_key, format, source_meet_id)
    values (v_uid, m.city, v_key, m.format, m.id)
    on conflict (user_id, city_key, format) where status = 'active' do nothing;
  elsif p_action = 'off' then
    update gimi_meet_private.next_subs set status = 'cancelled', closed_at = now()
    where user_id = v_uid and status = 'active' and city_key = v_key and format = m.format;
  else
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  return gimi_meet_private.card(m.id, v_uid, true);
end $$;
revoke all on function public.gimi_meet_next_v107(text, uuid) from public, anon;
grant execute on function public.gimi_meet_next_v107(text, uuid) to authenticated;

-- Карточка: признак «жду следующую» (виден только самому человеку).
do $$
declare v_def text;
begin
  select pg_get_functiondef('gimi_meet_private.card(uuid, uuid, boolean)'::regprocedure) into v_def;
  if position('''next'', exists' in v_def) = 0 then
    if position('''minor'', exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = p_viewer),' in v_def) = 0 then raise exception 'Фрагмент для правки не найден: card'; end if;
    execute replace(v_def, '''minor'', exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = p_viewer),',
      '''minor'', exists (select 1 from gimi_meet_private.age_blocks b where b.user_id = p_viewer), ''next'', exists (select 1 from gimi_meet_private.next_subs ns where ns.user_id = p_viewer and ns.status = ''active'' and ns.city_key = lower(btrim(m.city)) and ns.format = m.format),');
  end if;
end $$;
