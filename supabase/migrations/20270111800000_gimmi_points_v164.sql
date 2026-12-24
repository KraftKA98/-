-- ГИММИ 164.3.86 (аудит, п. 258): табличка с кодом у кассы магазина. Покупатель не нашёл нужное, открыл ссылку с таблички,
-- опубликовал желание — магазин узнаёт о нём сразу. Желание остаётся обычным: его видят и другие продавцы.
-- Хранится код таблички магазина и отметка «это желание написали по табличке»; кто открывал ссылку — не хранится.
-- П. 278: два шага в счётчике — «показали уточняющие вопросы» (ask) и «ответили хотя бы на один» (asked).
create schema if not exists gimmi_points;
revoke all on schema gimmi_points from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_points', 'market', 'cascade', 'Таблички магазинов: код ссылки и желания, написанные по ней')
on conflict (schema_name) do nothing;

create table if not exists gimmi_points.signs (
  code text primary key check (code ~ '^[0-9a-f]{12}$'),
  shop_id uuid not null unique references hochu_growth_private.shops(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists gimmi_points.wishes (
  request_id uuid primary key references public.requests(id) on delete cascade,
  code text not null references gimmi_points.signs(code) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists wishes_code on gimmi_points.wishes (code, created_at desc);
alter table gimmi_points.signs enable row level security;
alter table gimmi_points.wishes enable row level security;
revoke all on gimmi_points.signs, gimmi_points.wishes from public, anon, authenticated;

-- list — мои магазины, код и число желаний; create — завести код магазину; wish — автор отмечает своё новое желание кодом.
create or replace function public.gimmi_point(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_shop uuid; v_owner uuid; v_code text; v_wish public.requests;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_action = 'list' then
    return (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('shop_id', s.id, 'name', s.name, 'code', g.code,
        'wishes', (select count(*) from gimmi_points.wishes w where w.code = g.code),
        'month', (select count(*) from gimmi_points.wishes w where w.code = g.code and w.created_at > now() - interval '30 days')) order by s.created_at), '[]'::jsonb)
      from hochu_growth_private.shops s left join gimmi_points.signs g on g.shop_id = s.id
      where s.owner_id = v_uid and s.active);
  elsif p_action = 'create' then
    select s.id into v_shop from hochu_growth_private.shops s
     where s.id = (p_data ->> 'shop_id')::uuid and s.owner_id = v_uid and s.active;
    if v_shop is null then raise exception 'Табличку может сделать только владелец магазина' using errcode = '42501'; end if;
    insert into gimmi_points.signs (code, shop_id)
    values (pg_catalog.right(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 12), v_shop) on conflict (shop_id) do nothing;
    return (select pg_catalog.jsonb_build_object('code', g.code) from gimmi_points.signs g where g.shop_id = v_shop);
  elsif p_action = 'wish' then
    v_code := p_data ->> 'code';
    if coalesce(v_code, '') !~ '^[0-9a-f]{12}$' then raise exception 'Неверный код таблички' using errcode = '22023'; end if;
    select * into v_wish from public.requests r
     where r.id = (p_data ->> 'request_id')::uuid and r.buyer_id = v_uid and r.created_at > now() - interval '1 day';
    if v_wish.id is null then raise exception 'Отметить можно только своё новое желание' using errcode = '42501'; end if;
    select s.owner_id into v_owner from gimmi_points.signs g join hochu_growth_private.shops s on s.id = g.shop_id where g.code = v_code and s.active;
    if v_owner is null or v_owner = v_uid or hochu_workspace_private.blocked(v_owner, v_uid) then return '{"noted":false}'::jsonb; end if;
    insert into gimmi_points.wishes (request_id, code) values (v_wish.id, v_code) on conflict (request_id) do nothing;
    if not found then return '{"noted":false}'::jsonb; end if;
    -- Желание на проверке у модератора продавцы не видят, поэтому и магазину о нём не пишем.
    if v_wish.status = 'open' and not coalesce(v_wish.is_hidden, false) then
      perform gimi_v117_private.notify(v_owner, 'Желание по твоей табличке',
        'Покупатель не нашёл нужное и написал: «' || pg_catalog.left(v_wish.title, 200) || '». Предложи свой вариант.', v_wish.id);
    end if;
    return '{"noted":true}'::jsonb;
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;
revoke all on function public.gimmi_point(text, jsonb) from public, anon;
grant execute on function public.gimmi_point(text, jsonb) to authenticated;

-- Тот, кто открыл ссылку с таблички (в том числе гость), видит название магазина — и больше ничего.
create or replace function public.gimmi_point_name(p_code text)
returns text language sql stable security definer set search_path = '' as $$
  select s.name from gimmi_points.signs g join hochu_growth_private.shops s on s.id = g.shop_id where g.code = p_code and s.active
$$;
revoke all on function public.gimmi_point_name(text) from public;
grant execute on function public.gimmi_point_name(text) to anon, authenticated;

alter table gimmi_growth.steps drop constraint if exists steps_step_check;
alter table gimmi_growth.steps add constraint steps_step_check
  check (step in ('open', 'look', 'form', 'ask', 'asked', 'publish', 'chat', 'offer', 'choose'));

do $do$
declare def text;
  a constant text := $s$('open', 'look', 'form', 'publish', 'chat', 'offer', 'choose')$s$;
  b constant text := $s$('open', 'look', 'form', 'ask', 'asked', 'publish', 'chat', 'offer', 'choose')$s$;
  c constant text := $s$    -- Расходы видит только владелец, как и раздел «Доход и затраты».$s$;
  d constant text := $s$    'points', (select jsonb_build_object('signs', (select count(*) from gimmi_points.signs), 'active', count(distinct w.code), 'wishes', count(*),
          'offered', count(*) filter (where exists (select 1 from public.offers o where o.request_id = w.request_id)))
        from gimmi_points.wishes w where w.created_at >= v_from),
$s$;
begin
  select pg_get_functiondef('public.gimmi_step(text[],text,text,text,text,text)'::regprocedure) into def;
  if position(b in def) = 0 then
    if position(a in def) = 0 then raise exception 'gimmi_step: ожидаемый фрагмент не найден'; end if;
    execute replace(def, a, b);
  end if;
  select pg_get_functiondef('public.gimmi_growth(text,jsonb)'::regprocedure) into def;
  if position('''points''' in def) = 0 then
    if position(c in def) = 0 then raise exception 'gimmi_growth: ожидаемый фрагмент не найден'; end if;
    execute replace(def, c, d || c);
  end if;
end $do$;
