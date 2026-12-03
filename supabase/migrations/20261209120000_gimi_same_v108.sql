-- Гими 108 — «Хочу такое же» для обычных желаний покупателей.
-- Хранится только связь «новое желание ← исходная карточка». Текст, фото и данные автора не копируются.
-- Само желание создаётся прежним путём (те же проверки, модерация и лимиты); здесь — только связь и счётчик.
-- Откат: supabase/rollback/20261209120000_gimi_same_v108_rollback.sql

create schema if not exists gimi_same_private;
revoke all on schema gimi_same_private from public, anon, authenticated;

create table gimi_same_private.links (
  request_id uuid primary key references public.requests(id) on delete cascade,
  -- Без внешнего ключа: если исходное желание закрыли или удалили, отдельные запросы и их группа продолжают жить.
  source_request_id uuid not null,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index links_source_v108 on gimi_same_private.links (source_request_id);
alter table gimi_same_private.links enable row level security;
revoke all on all tables in schema gimi_same_private from public, anon, authenticated, service_role;

-- Связать только что опубликованное своё желание с карточкой, с которой нажали «Хочу такое же».
create or replace function public.gimi_same_link_v108(p_request uuid, p_source uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r record; s record; v_root uuid;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  select id, buyer_id, created_at into r from public.requests where id = p_request;
  if not found or r.buyer_id <> v_uid then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  if r.created_at < now() - interval '15 minutes' then return jsonb_build_object('linked', false); end if;
  select id, buyer_id into s from public.requests where id = p_source;
  if not found or s.buyer_id = v_uid or p_source = p_request then return jsonb_build_object('linked', false); end if;
  -- «Такое же» с уже производной карточки попадает в ту же группу, что и исходная.
  select coalesce((select l.source_request_id from gimi_same_private.links l where l.request_id = p_source), p_source) into v_root;
  if v_root = p_request then return jsonb_build_object('linked', false); end if;
  insert into gimi_same_private.links (request_id, source_request_id, buyer_id) values (p_request, v_root, v_uid)
  on conflict (request_id) do nothing;
  return jsonb_build_object('linked', true);
end $$;
revoke all on function public.gimi_same_link_v108(uuid, uuid) from public, anon;
grant execute on function public.gimi_same_link_v108(uuid, uuid) to authenticated;

-- Счётчик для карточек: сколько разных покупателей держат активные публичные запросы,
-- созданные кнопкой с той же исходной карточки, в городе этой карточки. Только число, без имён и ссылок.
create or replace function public.gimi_same_counts_v108(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('n', x.n, 'derived', x.derived)) filter (where x.n > 0), '{}'::jsonb)
  from (
    select r.id, lk.request_id is not null as derived,
      (select count(distinct r2.buyer_id) from gimi_same_private.links l2
         join public.requests r2 on r2.id = l2.request_id
        where l2.source_request_id = coalesce(lk.source_request_id, r.id)
          and r2.status = 'open' and not r2.is_hidden and r2.expired_at is null
          and (r2.expires_at is null or r2.expires_at > now())
          and lower(btrim(r2.city)) = lower(btrim(r.city))) as n
    from unnest(p_ids[1:60]) as ids(id)
    join public.requests r on r.id = ids.id and r.status = 'open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at > now())
    left join gimi_same_private.links lk on lk.request_id = r.id
  ) x
$$;
revoke all on function public.gimi_same_counts_v108(uuid[]) from public;
grant execute on function public.gimi_same_counts_v108(uuid[]) to anon, authenticated;
