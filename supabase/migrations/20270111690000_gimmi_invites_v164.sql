-- ГИММИ 164.3.79 (аудит, п. 256): «Позвать продавца» — у приглашения своя ссылка, покупатель видит, открыли ли её и ответили ли.
-- Хранится только код ссылки, желание и отметки времени: ни пользователя, ни адреса, ни устройства того, кто открыл.
create schema if not exists gimmi_invites;
revoke all on schema gimmi_invites from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_invites', 'market', 'cascade', 'Приглашения продавцов к желанию: код ссылки, открыта ли, есть ли ответ')
on conflict (schema_name) do nothing;

create table if not exists gimmi_invites.links (
  code text primary key check (code ~ '^[a-z0-9]{12}$'),
  request_id uuid not null references public.requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  answered_at timestamptz
);
create index if not exists links_request on gimmi_invites.links (request_id);
alter table gimmi_invites.links enable row level security;
revoke all on gimmi_invites.links from public, anon, authenticated;

-- Автор желания: create — записать код отправленной ссылки, drop — человек закрыл окно «Поделиться», ничего не отправив.
create or replace function public.gimmi_invite(p_action text, p_request uuid, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not exists (select 1 from public.requests r where r.id = p_request and r.buyer_id = v_uid) then
    raise exception 'Звать продавцов может только автор желания' using errcode = '42501'; end if;
  if coalesce(p_code, '') !~ '^[a-z0-9]{12}$' then raise exception 'Неверный код приглашения' using errcode = '22023'; end if;
  if p_action = 'create' then
    if (select count(*) from gimmi_invites.links l where l.request_id = p_request) >= 50 then
      raise exception 'Приглашений к этому желанию уже 50 — больше отметить нельзя' using errcode = '54000'; end if;
    insert into gimmi_invites.links (code, request_id) values (p_code, p_request) on conflict (code) do nothing;
  elsif p_action = 'drop' then
    delete from gimmi_invites.links l where l.code = p_code and l.request_id = p_request and l.opened_at is null;
  else raise exception 'Неизвестное действие' using errcode = '22023'; end if;
end $$;
revoke all on function public.gimmi_invite(text, uuid, text) from public, anon;
grant execute on function public.gimmi_invite(text, uuid, text) to authenticated;

-- Тот, кто пришёл по ссылке (в том числе гость): отметка «открыта», а если он уже отправил предложение — «ответил».
-- Ничего не возвращает: по коду нельзя узнать ни желание, ни автора. Неизвестный код молча пропускается.
create or replace function public.gimmi_invite_open(p_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_request uuid;
begin
  if coalesce(p_code, '') !~ '^[a-z0-9]{12}$' then return; end if;
  select l.request_id into v_request from gimmi_invites.links l where l.code = p_code;
  if v_request is null or exists (select 1 from public.requests r where r.id = v_request and r.buyer_id = v_uid) then return; end if;
  update gimmi_invites.links l set
      opened_at = coalesce(l.opened_at, now()),
      answered_at = coalesce(l.answered_at, case when v_uid is not null
        and exists (select 1 from public.offers o where o.request_id = v_request and o.seller_id = v_uid) then now() end)
   where l.code = p_code and (l.opened_at is null or (l.answered_at is null and v_uid is not null));
end $$;
revoke all on function public.gimmi_invite_open(text) from public;
grant execute on function public.gimmi_invite_open(text) to anon, authenticated;

-- Автору — вместе с числом просмотров, без отдельного запроса: ключ invites появляется, только если приглашения были.
create or replace function public.gimi_wish_views_v143(p_ids uuid[])
returns jsonb language sql stable security definer set search_path to '' as $$
  with mine as (
    select q.id from public.requests q where q.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:100]) and q.buyer_id = auth.uid()
  ), sent as (
    select l.request_id, count(*) as sent, count(l.opened_at) as opened, count(l.answered_at) as answered
      from gimmi_invites.links l where l.request_id in (select m.id from mine m) group by l.request_id
  )
  select coalesce((select pg_catalog.jsonb_object_agg(m.id::text, (select count(*) from gimi_v143_private.wish_views w where w.request_id = m.id)) from mine m), '{}'::jsonb)
    || coalesce((select pg_catalog.jsonb_build_object('invites', pg_catalog.jsonb_object_agg(s.request_id::text,
         pg_catalog.jsonb_build_object('sent', s.sent, 'opened', s.opened, 'answered', s.answered))) from sent s having count(*) > 0), '{}'::jsonb)
$$;

-- CONTROL → «Рост»: у скольких новых желаний звали продавцов и что из этого вышло.
do $do$
declare def text;
  a constant text := $s$    -- Расходы видит только владелец, как и раздел «Доход и затраты».$s$;
  b constant text := $s$    'invites', (select jsonb_build_object('wishes', count(*), 'invited', count(*) filter (where i.sent > 0), 'sent', coalesce(sum(i.sent), 0),
          'opened', coalesce(sum(i.opened), 0), 'answered', coalesce(sum(i.answered), 0))
        from public.requests r cross join lateral (select count(*) as sent, count(l.opened_at) as opened, count(l.answered_at) as answered
          from gimmi_invites.links l where l.request_id = r.id) i where r.created_at >= v_from),
$s$;
begin
  select pg_get_functiondef('public.gimmi_growth(text,jsonb)'::regprocedure) into def;
  if position('''invites''' in def) > 0 then return; end if;
  if position(a in def) = 0 then raise exception 'gimmi_growth: ожидаемый фрагмент не найден'; end if;
  execute replace(def, a, b || a);
end $do$;
