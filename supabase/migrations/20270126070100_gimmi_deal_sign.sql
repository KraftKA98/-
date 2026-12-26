-- ГИММИ, новый аудит, п. 436: «Бирка» — две половины одного знака при встрече покупателя и продавца.
-- За два часа до согласованной встречи каждая сторона может отметить «Мы на месте». Отметились обе — база выдаёт обеим
-- один и тот же рисунок (seed) и слово; они считаются из секрета сделки и номера текущих 30 секунд, поэтому меняются
-- у обоих одновременно, а пересланный снимок через полминуты уже не сходится. Вместе с текущим отдаётся следующий рисунок,
-- чтобы смена не зависела от связи. spare — постоянное слово сделки: показывается, только когда связи нет.
-- Ничего в сделке не меняет: этап, дата, деньги и уведомления не затрагиваются. Прежний сайт функцию не вызывает.

create table gimmi_market.meets (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  meet_at timestamptz not null,          -- на какую встречу отметки: дату перенесли — отметки начинаются заново
  buyer_at timestamptz,
  seller_at timestamptz,
  secret bytea not null default extensions.gen_random_bytes(32)
);
comment on table gimmi_market.meets is 'Новый аудит, п. 436: кто отметился на месте встречи и секрет знака сделки. Читает и меняет только gimmi_deal_sign.';
alter table gimmi_market.meets enable row level security;
create policy deny_clients on gimmi_market.meets as restrictive for all to anon, authenticated using (false) with check (false);
revoke all on gimmi_market.meets from public, anon, authenticated;

-- Слово знака: 64 коротких слова, которые трудно спутать на слух.
create function gimmi_market.sign_word(p bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select (array['маяк','янтарь','клевер','ладья','компас','рябина','парус','орех','берёза','якорь','ромашка','фонарь','гитара','тополь','облако','мельница',
                'родник','малина','корабль','сосна','радуга','камень','яблоко','ветер','мостик','ландыш','зонтик','комета','каштан','дельфин','самовар','василёк',
                'пещера','лимон','журавль','осина','барабан','звезда','тыква','водопад','кедр','чайка','вишня','глобус','колодец','ирис','ракета','груша',
                'туман','черника','сундук','лебедь','клён','картина','бабочка','остров','подсолнух','лестница','ёлка','арбуз','виноград','телескоп','снегирь','полянка'])
         [get_byte(p, 0) % 64 + 1]
$$;
revoke all on function gimmi_market.sign_word(bytea) from public, anon, authenticated;

-- p_here: true — «Мы на месте», false — снять свою отметку, null — только посмотреть.
create function public.gimmi_deal_sign(p_deal uuid, p_here boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid := (select auth.uid());
  d public.deals;
  m gimmi_market.meets;
  v_meet timestamptz;
  v_open boolean;
  v_mine boolean;
  v_other boolean;
  v_now timestamptz := clock_timestamp();
  v_slot bigint := floor(extract(epoch from v_now) / 30);
  v_sign jsonb;
begin
  if v is null or not public.hochu_account_active_v10() then
    raise exception 'Нужен вход в аккаунт' using errcode = '42501';
  end if;
  select * into d from public.deals where deals.id = p_deal and v in (deals.buyer_id, deals.seller_id);
  if d.id is null or hochu_workspace_private.blocked(d.buyer_id, d.seller_id) then
    raise exception 'Сделка недоступна' using errcode = '42501';
  end if;
  select s.agreed_at into v_meet from hochu_guidance_private.schedule s where s.deal_id = p_deal;
  v_open := d.status = 'selected' and v_meet is not null and v_now between v_meet - interval '2 hours' and v_meet + interval '4 hours';
  if not v_open then
    if p_here then raise exception 'Отметиться можно за два часа до встречи и пока сделка идёт' using errcode = 'P0001'; end if;
    return jsonb_build_object('open', false, 'meet_at', v_meet);
  end if;

  insert into gimmi_market.meets as x (deal_id, meet_at) values (p_deal, v_meet)
  on conflict (deal_id) do update set meet_at = excluded.meet_at, buyer_at = null, seller_at = null, secret = extensions.gen_random_bytes(32)
    where x.meet_at is distinct from excluded.meet_at;
  if p_here is not null then
    update gimmi_market.meets x set
      buyer_at = case when v = d.buyer_id then case when p_here then coalesce(x.buyer_at, v_now) end else x.buyer_at end,
      seller_at = case when v = d.seller_id then case when p_here then coalesce(x.seller_at, v_now) end else x.seller_at end
    where x.deal_id = p_deal;
  end if;
  select * into m from gimmi_market.meets x where x.deal_id = p_deal;
  v_mine := case when v = d.buyer_id then m.buyer_at else m.seller_at end is not null;
  v_other := case when v = d.buyer_id then m.seller_at else m.buyer_at end is not null;
  -- Рисунок получают только обе отметившиеся стороны: один человек на месте ещё ничего не подтверждает.
  if v_mine and v_other then
    select jsonb_agg(jsonb_build_object('seed', encode(substring(h.mac from 1 for 12), 'hex'), 'word', gimmi_market.sign_word(substring(h.mac from 13 for 1))) order by h.i)
      into v_sign
      from (select i, extensions.hmac(convert_to(p_deal::text || ':' || (v_slot + i), 'UTF8'), m.secret, 'sha256') as mac from generate_series(0, 1) i) h;
  end if;
  return jsonb_build_object('open', true, 'meet_at', v_meet, 'here', v_mine, 'other_here', v_other,
    'spare', gimmi_market.sign_word(extensions.hmac(convert_to(p_deal::text || ':spare', 'UTF8'), m.secret, 'sha256')),
    'signs', v_sign, 'left_ms', ceil(((v_slot + 1) * 30 - extract(epoch from v_now)) * 1000)::integer);
end;
$$;
comment on function public.gimmi_deal_sign(uuid, boolean) is 'Новый аудит, п. 436: отметка «Мы на месте» и общий знак двух сторон сделки. Только участникам, за 2 часа до встречи.';
revoke all on function public.gimmi_deal_sign(uuid, boolean) from public, anon;
grant execute on function public.gimmi_deal_sign(uuid, boolean) to authenticated, service_role;
