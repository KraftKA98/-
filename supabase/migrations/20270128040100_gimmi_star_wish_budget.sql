-- ГИММИ, аудит 116, п. 656: бюджет желания — всегда за всё количество.
-- Желание, созданное при вступлении в группу «Вместе дешевле» на несколько штук, записывало цену ОДНОЙ штуки как общий бюджет:
-- продавец видел «5 000 ₽ за 4 шт.», хотя покупатель указал 5 000 ₽ за штуку. Теперь хранится 20 000 ₽ за 4 штуки, без пометки
-- «Бюджет указан за штуку»; сама группа, как и раньше, считает за штуку (feat делит общий бюджет на количество).
-- Меняются только новые желания: прежние не пересчитываем — автору сайт показывает вопрос «за штуку или за всё?».
-- Тело функции — действующее, отличаются три места (предел суммы, пометка, запись бюджета). Права прежние.
set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION public.gimmi_stars_v151(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := auth.uid();
  v_id uuid; v_req uuid; v_offer_id uuid; v_bid uuid; v_deal uuid;
  s gimmi_v151_stars.stars; c public.hochu_crowd_campaigns_v200; o gimmi_v151_stars.offers;
  f gimmi_v151_stars.feat; prof gimmi_v151_stars.feat; r public.requests; v_status text; v_mstatus text; n integer; v_units bigint;
  v_base numeric; v_min integer; v_max integer; v_stock integer; v_days integer; v_until timestamptz;
  v_tiers jsonb; t record; v_prev numeric; v_count integer; v_first integer; v_last integer; v_auto boolean;
  v_budget numeric; v_qty integer; v_city text; v_desc text; v_ids uuid[];
  k numeric := gimmi_v151_stars.setting('budget_spread', 0.6);
  v_old uuid;
begin
  if a is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('for_requests', 'mine', 'detail', 'join', 'leave', 'demand', 'offer', 'withdraw', 'open_deal', 'auto_open', 'my_offers') then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  begin
    v_id := nullif(p_data->>'id', '')::uuid;
    v_req := nullif(p_data->>'request_id', '')::uuid;
    v_offer_id := nullif(p_data->>'offer_id', '')::uuid;
  exception when others then raise exception 'Группа не найдена' using errcode = 'P0002'; end;

  if p_action = 'for_requests' then
    v_ids := array(select x::uuid from jsonb_array_elements_text(case when jsonb_typeof(p_data->'ids') = 'array' then p_data->'ids' else '[]'::jsonb end) x
                    where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' limit 100);
    return coalesce((
      select jsonb_object_agg(q.request_id, q.info) from (
        select distinct on (z.request_id) z.request_id, jsonb_build_object('star_id', st.id, 'title', st.title, 'role', z.role,
               'status', gimmi_v151_stars.status_of(st.id), 'stats', gimmi_v151_stars.stats(st.id),
               'best_price', (select min((gimmi_v151_stars.offer_json(o2, a))->>'current_price')::numeric from gimmi_v151_stars.offers o2 where o2.star_id = st.id and o2.status = 'active'),
               'offers', (select count(*) from gimmi_v151_stars.offers o2 where o2.star_id = st.id and o2.status = 'active')) as info
          from (select m.request_id, m.star_id, case m.status when 'active' then 'member' else 'pending' end as role, 0 as pri
                  from gimmi_v151_stars.members m where m.buyer_id = a and m.request_id = any (v_ids)
                union all
                select x.request_id, x.star_id, 'candidate', 1 from gimmi_v151_stars.candidates x
                 where x.buyer_id = a and x.request_id = any (v_ids)
                   and not exists (select 1 from gimmi_v151_stars.members m where m.star_id = x.star_id and m.buyer_id = a)) z
          join gimmi_v151_stars.stars st on st.id = z.star_id
          join public.requests rq on rq.id = z.request_id and rq.buyer_id = a
         where st.status = 'open'
         order by z.request_id, z.pri) q), '{}'::jsonb);

  elsif p_action = 'mine' then
    return coalesce((
      select jsonb_agg(gimmi_v151_stars.star_json(st) || jsonb_build_object('stats', gimmi_v151_stars.stats(st.id),
               'role', z.role, 'request_id', z.request_id,
               'best_price', (select min((gimmi_v151_stars.offer_json(o2, a))->>'current_price')::numeric from gimmi_v151_stars.offers o2 where o2.star_id = st.id and o2.status = 'active'),
               'offers', (select count(*) from gimmi_v151_stars.offers o2 where o2.star_id = st.id and o2.status = 'active'))
             order by z.pri, st.created_at desc)
      from (select distinct on (u.star_id) u.* from (
              select m.star_id, m.request_id, case m.status when 'active' then 'member' else 'pending' end as role, 0 as pri
                from gimmi_v151_stars.members m where m.buyer_id = a
              union all
              select x.star_id, x.request_id, 'candidate', 1 from gimmi_v151_stars.candidates x where x.buyer_id = a) u
            order by u.star_id, u.pri) z
      join gimmi_v151_stars.stars st on st.id = z.star_id
     where st.status = 'open' or st.updated_at > now() - interval '30 days'), '[]'::jsonb);

  elsif p_action = 'detail' then
    perform gimi_launch_private.consume(a, 'star_read_v151', 60, 120);
    return gimmi_v151_stars.detail(v_id, a);

  elsif p_action = 'demand' then
    perform gimi_launch_private.consume(a, 'star_read_v151', 60, 120);
    v_city := gimi_v117_private.norm(p_data->>'city');
    return coalesce((
      select jsonb_agg(q.j order by (q.j->'stats'->>'participants')::integer desc, (q.j->>'created_at') desc)
      from (select gimmi_v151_stars.star_json(st) || jsonb_build_object('stats', gimmi_v151_stars.stats(st.id),
                     'my_offer', (select gimmi_v151_stars.offer_json(o2, a) from gimmi_v151_stars.offers o2
                                   where o2.star_id = st.id and o2.seller_id = a and o2.status = 'active')) as j
              from gimmi_v151_stars.stars st join public.hochu_crowd_campaigns_v200 cc on cc.id = st.campaign_id
             where st.status = 'open' and cc.status = 'open' and cc.ends_at > now() and cc.creator_id <> a
               and not exists (select 1 from gimmi_v151_stars.members m where m.star_id = st.id and m.buyer_id = a)
               and not exists (select 1 from gimmi_v151_stars.candidates x where x.star_id = st.id and x.buyer_id = a)
               and (nullif(p_data->>'category', '') is null or st.category = p_data->>'category')
               and (v_city is null or gimi_v117_private.norm(st.city) = v_city or gimi_v117_private.norm(st.region) = v_city)
             order by st.created_at desc limit 60) q), '[]'::jsonb);

  elsif p_action = 'my_offers' then
    return coalesce((
      select jsonb_agg(gimmi_v151_stars.star_json(st) || jsonb_build_object('stats', gimmi_v151_stars.stats(st.id),
               'offer', gimmi_v151_stars.offer_json(o2, a),
               'deal', (select case when (d->>'has_deal')::boolean then d - 'seller_id' else null end
                          from (select public.hochu_crowd_deal_status_v213(st.campaign_id) as d) dd))
             order by (o2.status = 'active') desc, o2.created_at desc)
      from gimmi_v151_stars.offers o2 join gimmi_v151_stars.stars st on st.id = o2.star_id
     where o2.seller_id = a and (o2.status = 'active' or o2.updated_at > now() - interval '30 days')), '[]'::jsonb);
  end if;

  -- Дальше — изменения. Созвездие блокируется, чтобы параллельные вступления и предложения шли по очереди.
  select * into s from gimmi_v151_stars.stars where id = v_id for update;
  if not found and v_offer_id is not null then
    select st.* into s from gimmi_v151_stars.stars st join gimmi_v151_stars.offers o2 on o2.star_id = st.id where o2.id = v_offer_id for update of st;
  end if;
  if s.id is null then raise exception 'Группа не найдена' using errcode = 'P0002'; end if;
  select * into c from public.hochu_crowd_campaigns_v200 where id = s.campaign_id;
  v_status := gimmi_v151_stars.status_of(s.id);

  if p_action = 'join' then
    perform gimi_launch_private.consume(a, 'star_join_v151', 3600, gimmi_v151_stars.setting('join_per_hour', 6)::integer);
    if exists (select 1 from gimmi_v151_stars.members m where m.star_id = s.id and m.buyer_id = a) then return gimmi_v151_stars.detail(s.id, a); end if;
    if v_status not in ('collecting', 'offer', 'threshold') then raise exception 'Группа уже не принимает участников' using errcode = 'P0001'; end if;
    if a = c.creator_id then raise exception 'Служебная запись не может участвовать' using errcode = '42501'; end if;
    if exists (select 1 from gimmi_v151_stars.offers o2 where o2.star_id = s.id and o2.seller_id = a and o2.status = 'active') then
      raise exception 'Ты сделал групповое предложение в этой группе — участвовать как покупатель нельзя' using errcode = '42501';
    end if;
    if v_req is null and jsonb_typeof(p_data->'new_wish') = 'object' then
      -- Создать своё желание прямо при присоединении: те же лимиты и проверки, что и у обычной публикации.
      begin
        v_budget := round((p_data->'new_wish'->>'budget')::numeric, 2);
        v_qty := coalesce(nullif(p_data->'new_wish'->>'quantity', '')::integer, 1);
      exception when others then raise exception 'Проверь бюджет и количество' using errcode = '22023'; end;
      v_city := coalesce(nullif(btrim(p_data->'new_wish'->>'city'), ''), s.city);
      if v_budget is null or v_budget < 1 or v_budget > 1000000000 or v_qty not between 1 and 100 or v_budget * v_qty > 1000000000 or char_length(v_city) not between 2 and 100 then
        raise exception 'Проверь бюджет (от 1 ₽) и количество (1–100)' using errcode = '22023';
      end if;
      if not public.hochu_can_post_v10('request') then raise exception 'Слишком много желаний за сутки. Попробуй завтра.' using errcode = 'P0001'; end if;
      v_desc := concat_ws(E'\n', 'Бренд / марка: ' || (s.profile).brand, 'Модель: ' || (s.profile).model,
                  case s.condition when 'new' then 'Состояние: Новое' when 'used' then 'Состояние: Б/у' end,
                  case when v_qty = 1 then 'Бюджет указан за штуку' end) || E'\n\nЖелание создано при вступлении в группу «Вместе дешевле» на ГИММИ.';
      r.id := gen_random_uuid(); r.buyer_id := a; r.title := s.title; r.description := v_desc; r.category := s.category;
      r.city := v_city; r.budget := v_budget * v_qty; r.quantity := v_qty; -- в желании всегда бюджет за всё количество
      r.created_at := now();
      f := gimmi_v151_stars.feat(r);
      if not gimmi_v151_stars.fits(s.profile, f, s.budget_lo, s.budget_hi) then
        raise exception 'Такое желание не подойдёт группе: участники рассчитывают примерно на % – % ₽ за штуку в месте «%»',
          ceil(s.budget_lo), floor(s.budget_hi / k), case when s.scope = 'region' then coalesce(s.region, s.city) else s.city end using errcode = 'P0001';
      end if;
      perform set_config('gimmi_v151.skip_detect', 'on', true);
      insert into public.requests (id, buyer_id, title, description, category, city, budget, quantity)
      values (r.id, a, r.title, r.description, r.category, r.city, r.budget, r.quantity);
      perform set_config('gimmi_v151.skip_detect', '', true);
      v_req := r.id;
    end if;
    if v_req is null then
      select x.request_id into v_req from gimmi_v151_stars.candidates x where x.star_id = s.id and x.buyer_id = a order by x.created_at limit 1;
    end if;
    if v_req is null then
      raise exception 'Нужно своё открытое желание, подходящее группе. Его можно создать здесь же — укажи свой бюджет.' using errcode = 'P0001';
    end if;
    select * into f from gimmi_v151_stars.eligible(null, v_req);
    if f.id is null or f.buyer_id <> a then raise exception 'Твоё открытое желание не найдено' using errcode = 'P0002'; end if;
    if exists (select 1 from gimmi_v151_stars.members m where m.request_id = v_req) then
      raise exception 'Это желание уже участвует в другой группе' using errcode = 'P0001';
    end if;
    if not exists (select 1 from gimmi_v151_stars.candidates x where x.star_id = s.id and x.request_id = v_req)
       and not gimmi_v151_stars.fits(s.profile, f, s.budget_lo, s.budget_hi) then
      raise exception 'Это желание не подходит группе: другой товар, состояние, город или бюджет' using errcode = 'P0001';
    end if;
    -- Новый аккаунт учитывается в счётчике, но не двигает ступень цены, пока не пройдёт new_account_hours.
    v_mstatus := case when (select u.created_at from auth.users u where u.id = a)
                         > now() - make_interval(hours => gimmi_v151_stars.setting('new_account_hours', 48)::integer)
                      then 'pending' else 'active' end;
    insert into gimmi_v151_stars.members (star_id, buyer_id, request_id, status, activated_at)
    values (s.id, a, v_req, v_mstatus, case when v_mstatus = 'active' then now() end);
    insert into gimmi_v151_stars.candidates (star_id, request_id, buyer_id, notified_at) values (s.id, v_req, a, now()) on conflict do nothing;
    prof := gimmi_v151_stars.absorb(s.profile, f);
    update gimmi_v151_stars.stars set budget_lo = greatest(budget_lo, round(k * f.unit_budget, 2)), budget_hi = least(budget_hi, f.unit_budget),
           profile = prof, condition = prof.cond, scope = case when prof.city_key is null then 'region' else 'city' end, updated_at = now()
     where id = s.id;
    if v_mstatus = 'active' then
      begin
        perform public.hochu_crowd_membership_v200(s.campaign_id, true);  -- прежние проверки «Толпой»
      exception when others then
        raise exception '%', case sqlerrm when 'Group full' then 'Группа заполнена' when 'Group closed' then 'Группа закрыта'
          when 'Account suspended' then 'Аккаунт недоступен' when 'Seller who bid cannot join as buyer' then 'Продавец с предложением не может участвовать'
          else sqlerrm end using errcode = 'P0001';
      end;
    end if;
    return gimmi_v151_stars.detail(s.id, a);

  elsif p_action = 'leave' then
    if not exists (select 1 from gimmi_v151_stars.members m where m.star_id = s.id and m.buyer_id = a) then
      raise exception 'Ты не участвуешь в этой группе' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.hochu_crowd_deals_v210 d join public.hochu_crowd_deal_buyers_v214 b on b.deal_id = d.id
                where d.campaign_id = s.campaign_id and d.status = 'confirming' and b.buyer_id = a) then
      raise exception 'Идёт подтверждение сделки: чтобы выйти, нажми «Отказаться» в подтверждении' using errcode = 'P0001';
    end if;
    delete from gimmi_v151_stars.members where star_id = s.id and buyer_id = a;  -- триггер снимает и участие в «Толпой»
    return gimmi_v151_stars.detail(s.id, a);

  elsif p_action = 'offer' then
    perform gimi_launch_private.consume(a, 'star_offer_v151', 3600, 20);
    if v_status not in ('collecting', 'offer', 'threshold') then raise exception 'Группа сейчас не принимает предложения' using errcode = 'P0001'; end if;
    if a = c.creator_id then raise exception 'Служебная запись не может делать предложения' using errcode = '42501'; end if;
    if exists (select 1 from gimmi_v151_stars.members m where m.star_id = s.id and m.buyer_id = a)
       or exists (select 1 from gimmi_v151_stars.candidates x where x.star_id = s.id and x.buyer_id = a) then
      raise exception 'У тебя есть желание в этой группе — групповое предложение сделать нельзя' using errcode = '42501';
    end if;
    begin
      v_base := round((p_data->>'base_price')::numeric, 2);
      v_tiers := coalesce((select jsonb_agg(jsonb_build_object('min', (e->>'min')::integer, 'price', round((e->>'price')::numeric, 2)) order by (e->>'min')::integer)
                             from jsonb_array_elements(case when jsonb_typeof(p_data->'tiers') = 'array' then p_data->'tiers' else '[]'::jsonb end) e), '[]'::jsonb);
      v_min := nullif(p_data->>'min_buyers', '')::integer;
      v_max := coalesce(nullif(p_data->>'max_buyers', '')::integer, 100);
      v_stock := nullif(p_data->>'stock', '')::integer;
      v_days := nullif(p_data->>'days', '')::integer;
      v_auto := coalesce((p_data->>'auto_open')::boolean, false);
    exception when others then raise exception 'Проверь цены и количества: только числа' using errcode = '22023'; end;
    v_count := jsonb_array_length(v_tiers);
    if v_base is null or v_base < 1 or v_base > 1000000000 then raise exception 'Укажи цену при одном покупателе' using errcode = '22023'; end if;
    if v_count not between 1 and 6 then raise exception 'Добавь от 1 до 6 ступеней цены' using errcode = '22023'; end if;
    v_prev := v_base; v_last := 1;
    for t in select (e->>'min')::integer as mn, (e->>'price')::numeric as pr from jsonb_array_elements(v_tiers) e loop
      if t.mn is null or t.mn not between 2 and 100 or t.mn <= v_last then raise exception 'Пороги ступеней — от 2 до 100 участников, по возрастанию, без повторов' using errcode = '22023'; end if;
      if t.pr is null or t.pr < 1 or t.pr >= v_prev then raise exception 'Цена каждой следующей ступени должна быть ниже предыдущей и ниже цены при одном покупателе' using errcode = '22023'; end if;
      v_prev := t.pr; v_last := t.mn;
    end loop;
    v_first := (v_tiers->0->>'min')::integer;
    v_min := coalesce(v_min, v_first);
    if v_min not between 2 and v_first then raise exception 'Минимум участников — от 2 до порога первой ступени' using errcode = '22023'; end if;
    if v_min < v_first then  -- ниже первой ступени продавец готов продать по цене при одном покупателе
      v_tiers := jsonb_build_array(jsonb_build_object('min', v_min, 'price', v_base)) || v_tiers;
    end if;
    if v_max not between v_last and 100 then raise exception 'Максимум участников — от порога последней ступени до 100' using errcode = '22023'; end if;
    v_stock := coalesce(v_stock, v_max);
    if v_stock not between v_min and 100000 then raise exception 'Количество товара — не меньше минимума участников' using errcode = '22023'; end if;
    v_until := least(c.ends_at, now() + make_interval(days => coalesce(v_days, 30)));
    if v_days is not null and v_days not between 1 and 30 then raise exception 'Срок предложения — от 1 до 30 дней' using errcode = '22023'; end if;
    if v_until <= now() + interval '1 hour' then raise exception 'Группа скоро закроется — предложение не успеет сработать' using errcode = 'P0001'; end if;
    if char_length(coalesce(p_data->>'details', '')) > 500 or char_length(coalesce(p_data->>'rules', '')) > 600 then
      raise exception 'Слишком длинное описание или правила' using errcode = '22023';
    end if;
    -- Обновление = прежнее предложение отзывается, новое публикуется (уведомления о цене — прежним механизмом).
    select o2.id into v_old from gimmi_v151_stars.offers o2 where o2.star_id = s.id and o2.seller_id = a and o2.status = 'active';
    if v_old is not null then
      if v_status = 'confirming' then raise exception 'Идёт подтверждение — изменить предложение нельзя' using errcode = 'P0001'; end if;
      perform gimmi_v151_stars.retire_offer(v_old, 'withdrawn');
    end if;
    insert into gimmi_v151_stars.offers (star_id, seller_id, base_price, min_buyers, max_buyers, stock, valid_until, details, rules)
    values (s.id, a, v_base, v_min, v_max, v_stock, v_until, btrim(coalesce(p_data->>'details', '')),
            coalesce(nullif(btrim(p_data->>'rules'), ''), gimmi_v151_stars.default_rules()))
    returning * into o;
    perform set_config('gimmi_v151.offer', o.id::text, true);
    -- Сверху вниз: сначала дальние ступени, чтобы участники получили одно уведомление о лучшей доступной цене.
    for t in select (e->>'min')::integer as mn, (e->>'price')::numeric as pr from jsonb_array_elements(v_tiers) e order by 1 desc loop
      begin
        v_bid := public.hochu_crowd_bid_v200(s.campaign_id, t.mn, t.pr, left(o.details, 500));
      exception when unique_violation then
        raise exception 'Ступень на % участников уже использовалась в прошлой сделке — выбери другой порог', t.mn using errcode = 'P0001';
      end;
      insert into gimmi_v151_stars.offer_tiers (offer_id, min_buyers, unit_price, bid_id) values (o.id, t.mn, t.pr, v_bid);
    end loop;
    perform set_config('gimmi_v151.offer', '', true);
    if v_auto then
      for v_bid in select bid_id from gimmi_v151_stars.offer_tiers where offer_id = o.id and bid_id is not null loop
        perform public.hochu_crowd_set_auto_open_v212(v_bid, true);
      end loop;
    end if;
    for t in select distinct on (z.buyer_id) z.buyer_id, z.request_id from (
               select m.buyer_id, m.request_id, 0 as pri from gimmi_v151_stars.members m where m.star_id = s.id
               union all select x.buyer_id, x.request_id, 1 from gimmi_v151_stars.candidates x where x.star_id = s.id) z
               where not hochu_workspace_private.blocked(z.buyer_id, a) order by z.buyer_id, z.pri loop
      perform gimmi_v151_stars.notify(t.buyer_id, case when v_old is null then '✨ Вместе дешевле · Групповое предложение' else '✨ Вместе дешевле · Предложение обновлено' end,
        'Продавец предлагает «' || s.title || '»: ' || to_char(v_base, 'FM999G999G999G990') || ' ₽ при одном покупателе и до '
        || to_char(v_prev, 'FM999G999G999G990') || ' ₽ при ' || v_last || ' участниках. Это не оплата и не обязательство.', t.request_id);
    end loop;
    return gimmi_v151_stars.detail(s.id, a);

  elsif p_action in ('withdraw', 'open_deal', 'auto_open') then
    select * into o from gimmi_v151_stars.offers o2 where o2.id = v_offer_id and o2.seller_id = a and o2.status = 'active';
    if not found then raise exception 'Предложение не найдено' using errcode = 'P0002'; end if;
    if p_action = 'withdraw' then
      if v_status = 'confirming' and exists (select 1 from public.hochu_crowd_deals_v210 d join gimmi_v151_stars.offer_tiers t2 on t2.bid_id = d.bid_id
                                             where t2.offer_id = o.id and d.status = 'confirming') then
        raise exception 'Идёт подтверждение по этому предложению — отозвать нельзя' using errcode = 'P0001';
      end if;
      perform gimmi_v151_stars.retire_offer(o.id, 'withdrawn');
      for t in select m.buyer_id, m.request_id from gimmi_v151_stars.members m where m.star_id = s.id
                 and not hochu_workspace_private.blocked(m.buyer_id, a) loop
        perform gimmi_v151_stars.notify(t.buyer_id, '✨ Вместе дешевле · Предложение отозвано',
          'Продавец отозвал групповое предложение «' || s.title || '». Группа продолжает сбор.', t.request_id);
      end loop;
    elsif p_action = 'auto_open' then
      for v_bid in select bid_id from gimmi_v151_stars.offer_tiers where offer_id = o.id and active and bid_id is not null loop
        perform public.hochu_crowd_set_auto_open_v212(v_bid, coalesce((p_data->>'enabled')::boolean, false));
      end loop;
    else
      if v_status <> 'threshold' then raise exception 'Порог ещё не достигнут или подтверждение уже идёт' using errcode = 'P0001'; end if;
      select count(*) into n from public.hochu_crowd_members_v200 where campaign_id = s.campaign_id;
      select coalesce(sum(greatest(rq.quantity, 1)), 0) into v_units from gimmi_v151_stars.members m join public.requests rq on rq.id = m.request_id
       where m.star_id = s.id and m.status = 'active';
      if n > o.max_buyers then raise exception 'Участников (%) больше твоего максимума (%). Обнови предложение.', n, o.max_buyers using errcode = 'P0001'; end if;
      if v_units > o.stock then raise exception 'Нужно % шт., а в предложении % шт. Обнови количество.', v_units, o.stock using errcode = 'P0001'; end if;
      select t2.bid_id into v_bid from gimmi_v151_stars.offer_tiers t2
       where t2.offer_id = o.id and t2.active and t2.bid_id is not null and t2.min_buyers <= n
         and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.bid_id = t2.bid_id)
       order by t2.unit_price, t2.min_buyers limit 1;
      if v_bid is null then raise exception 'Для текущего числа участников нет свободной ступени' using errcode = 'P0001'; end if;
      v_deal := public.hochu_crowd_open_deal_v211(v_bid);
      if v_deal is null then raise exception 'Не удалось открыть подтверждение: проверь срок и лимиты предложения' using errcode = 'P0001'; end if;
    end if;
    return gimmi_v151_stars.detail(s.id, a);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;

revoke all on function public.gimmi_stars_v151(text, jsonb) from public, anon;
