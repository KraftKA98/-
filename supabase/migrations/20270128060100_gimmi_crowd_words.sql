-- ГИММИ: аудит 116, пп. 678 и 681 (цены) — одно название раздела и одна запись суммы в уведомлениях.
-- Было: «👥 ТОЛПОЙ · Новая доступная цена — В закупке „…“ доступна цена 1900.00 ₽…», отказы «Закупка закрыта»;
-- в «Вместе дешевле» сумму собирали сами функции («6,490 ₽»).
-- Стало: «Совместная покупка: новая цена — Наушники для школы — 1 900 ₽ за штуку от 2 человек». Вид уведомления (notice_kind) и тема
-- для телефона (topic) узнают новый заголовок. Сумма — общей функцией gimmi_market.rub.
-- Прежние уведомления не переписываются: у них вид записан в строке, а кнопку «Открыть группу» сайт показывает и по старому заголовку.

set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION public.hochu_crowd_price_change_v203(p_campaign_id uuid, p_previous_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
  v_bid record;
  v_event_id bigint;
  v_title text;
BEGIN
  SELECT c.title
    INTO v_title
  FROM public.hochu_crowd_campaigns_v200 c
  WHERE c.id = p_campaign_id
    AND c.status = 'open'
    AND c.ends_at > now();

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = p_campaign_id;

  SELECT b.id, b.unit_price, b.min_buyers
    INTO v_bid
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers <= v_count
    AND (SELECT gimmi_crowd.bid_state(b, c) FROM public.hochu_crowd_campaigns_v200 c WHERE c.id = p_campaign_id) = 'ok'
  ORDER BY
    b.unit_price,
    b.min_buyers,
    b.created_at,
    b.id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Only notify for a newly available
  -- or strictly lower price.
  IF p_previous_price IS NOT NULL
     AND v_bid.unit_price >= p_previous_price THEN
    RETURN;
  END IF;

  INSERT INTO public.hochu_crowd_price_events_v203 (
    campaign_id,
    bid_id,
    unit_price,
    min_buyers,
    member_count
  )
  VALUES (
    p_campaign_id,
    v_bid.id,
    v_bid.unit_price,
    v_bid.min_buyers,
    v_count
  )
  ON CONFLICT (campaign_id, bid_id)
  DO NOTHING
  RETURNING id INTO v_event_id;

  -- Duplicate event: no repeated notifications
  IF v_event_id IS NULL THEN
    RETURN;
  END IF;

  WITH sent AS (
  INSERT INTO public.notifications (
    recipient_id,
    kind,
    ref,
    title,
    body
  )
  SELECT
    m.buyer_id,
    'crowd',
    p_campaign_id,
    'Совместная покупка: новая цена',
    left(v_title, 120) || ' — ' || gimmi_market.rub(v_bid.unit_price) || ' за штуку от ' || gimmi_crowd.people(v_bid.min_buyers)
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id))
  RETURNING id)
  INSERT INTO gimmi_crowd.notice_links (notification_id, campaign_id, stage) SELECT id, p_campaign_id, 'price' FROM sent;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_open_deal_v211(p_bid_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_bid public.hochu_crowd_bids_v200%rowtype;
  v_campaign public.hochu_crowd_campaigns_v200%rowtype;
  v_state text; v_members integer; v_deal_id uuid;
begin
  if not public.hochu_account_active_v10() then raise exception 'Account suspended' using errcode = '42501'; end if;
  if v_uid is null then raise exception 'Требуется авторизация'; end if;

  select * into v_bid from public.hochu_crowd_bids_v200 where id = p_bid_id;
  if not found then raise exception 'Предложение не найдено'; end if;

  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id = v_bid.campaign_id for update;
  if not found or v_campaign.status <> 'open' or v_campaign.ends_at <= now() then raise exception 'Набор в группу закрыт'; end if;

  -- цену могли исправить, пока ждали замок группы
  select * into v_bid from public.hochu_crowd_bids_v200 where id = p_bid_id;
  v_state := gimmi_crowd.bid_state(v_bid, v_campaign);

  if v_bid.seller_id <> v_uid and not (v_campaign.creator_id = v_uid and v_state = 'low') then
    raise exception 'Нет прав продавца';
  end if;
  if v_state = 'closed' then raise exception 'Организатор закрыл это предложение' using errcode = '42501'; end if;
  if v_state = 'blocked' then raise exception 'Взаимодействие с этим пользователем ограничено' using errcode = '42501'; end if;
  if v_state = 'gone' then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if v_state = 'low' and v_campaign.creator_id <> v_uid then
    raise exception 'Цена намного ниже желаемой: подтверждение по ней открывает организатор группы' using errcode = '42501';
  end if;

  if exists (select 1 from public.hochu_crowd_deals_v210
              where campaign_id = v_bid.campaign_id and status in ('confirming', 'completed')) then
    raise exception 'По этой группе подтверждение уже идёт или покупка состоялась';
  end if;
  if gimmi_crowd.failed(v_bid.campaign_id, v_bid.seller_id) >= 2 then
    raise exception 'Два подтверждения по ценам этого продавца в группе уже не состоялись — третье открыть нельзя' using errcode = 'P0001';
  end if;

  select count(*)::integer into v_members from public.hochu_crowd_members_v200 where campaign_id = v_bid.campaign_id;
  if v_members < v_bid.min_buyers then raise exception 'Недостаточно участников'; end if;

  insert into public.hochu_crowd_deals_v210 (campaign_id, bid_id, seller_id, locked_price, min_buyers, status, confirmation_deadline)
  values (v_bid.campaign_id, v_bid.id, v_bid.seller_id, v_bid.unit_price, v_bid.min_buyers, 'confirming', now() + interval '48 hours')
  returning id into v_deal_id;
  perform gimmi_crowd.opened(v_deal_id, v_uid);
  return v_deal_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_price_v202(p_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_campaign record;
  v_count integer;
  v_best record;
  v_next record;
BEGIN

  IF p_campaign_id IS NULL THEN
    RAISE EXCEPTION 'Не указана совместная покупка';
  END IF;

  SELECT
    c.id,
    c.target_size,
    c.status,
    c.ends_at
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200 c
  WHERE c.id = p_campaign_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Совместная покупка не найдена';
  END IF;

  SELECT count(*)::integer
  INTO v_count
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id;

  -- Best price from non-suspended sellers
  SELECT
    b.unit_price,
    b.min_buyers
  INTO v_best
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers <= v_count
    AND NOT EXISTS (
      SELECT 1
      FROM public.hochu_suspensions s
      WHERE s.user_id = b.seller_id
    )
  ORDER BY
    b.unit_price ASC,
    b.min_buyers ASC,
    b.created_at ASC,
    b.id ASC
  LIMIT 1;

  -- Next better price threshold
  SELECT
    b.unit_price,
    b.min_buyers
  INTO v_next
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.min_buyers > v_count
    AND b.min_buyers <= v_campaign.target_size
    AND NOT EXISTS (
      SELECT 1
      FROM public.hochu_suspensions s
      WHERE s.user_id = b.seller_id
    )
    AND (
      v_best.unit_price IS NULL
      OR b.unit_price < v_best.unit_price
    )
  ORDER BY
    b.min_buyers ASC,
    b.unit_price ASC,
    b.created_at ASC,
    b.id ASC
  LIMIT 1;

  RETURN jsonb_build_object(
    'campaign_id', p_campaign_id,
    'status', v_campaign.status,
    'is_open',
      v_campaign.status = 'open'
      AND v_campaign.ends_at > now(),
    'members', v_count,
    'target_size', v_campaign.target_size,
    'best_price', v_best.unit_price,
    'best_min_buyers', v_best.min_buyers,
    'next_price', v_next.unit_price,
    'next_min_buyers', v_next.min_buyers,
    'people_needed',
      CASE
        WHEN v_next.min_buyers IS NULL
        THEN NULL
        ELSE greatest(
          v_next.min_buyers - v_count,
          0
        )
      END,
    'potential_saving',
      CASE
        WHEN v_best.unit_price IS NULL
          OR v_next.unit_price IS NULL
        THEN NULL
        ELSE
          v_best.unit_price
          - v_next.unit_price
      END
  );

END;
$function$;

CREATE OR REPLACE FUNCTION gimmi_outbox.notice_kind(p_title text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when p_title ~ '^(⭐ PRO подключён|Деньги за PRO возвращены|⭐ Срок PRO завершился|⏳ PRO скоро закончится)' then 'pro'
    when p_title ~ '^(Пора повторить покупку|Предложение к регулярной покупке)' then 'repeat'
    when p_title ~ '^Скоро удалим старые желания' then 'oldwish'
    when p_title ~ '^Скоро удалим старую переписку' then 'oldchat'
    when p_title ~ '^(Имя изменено, проверяем|Имя в профиле изменено|Имя «)' then 'name'
    when p_title ~ '^Обмен с ' then 'biz'
    when p_title ~ '^Приглашение в ХОЧУ Network' then 'network'
    when p_title ~ '^Поддержка · новое обращение' then 'tickets'
    when p_title ~ '^Споры без движения' then 'cases'
    when p_title ~ '^(Новая заявка продавца на проверку|Проверенный продавец сменил имя)' then 'verify'
    when p_title ~ '^Отзыв согласия на обработку данных' then 'consent'
    when p_title ~ '^Совместная покупка: ' then 'crowd'
    else null
  end
$function$;

CREATE OR REPLACE FUNCTION gimmi_push.topic(p_title text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when t is null then null
    when t ~ '([Сс]пор|[Пп]ретензи|[Жж]алоб|[Мм]ошеннич|[Мм]одератор|[Сс]крыт|[Пп]роверк|[Оо]бжаловани|[Сс]нова вид|[Аа]ккаунт|[Оо]граничен|[Зз]аблокирован|[Оо]плат|[Пп]лат[её]ж|[Аа]ванс|[Вв]озврат|[Вв]озвращен|[Дд]еньг|[Вв]ознаграждени|PRO подключ|PRO заверш|PRO законч|[Сс]рок PRO|[Кк] PRO|[Сс]огласи|[Уу]далим|[Бб]езопасност|[Пп]ароль|[Зз]вон|[Пп]оддержк|[Оо]бращени)' then null
    when t ~ '(^Новое сообщение|[Нн]аписала? тебе)' then 'chat'
    when t ~ '([Вв]стреч|[Ии]дём вместе|[Сс]овместн|[Уу]частник|[Оо]свободилось место|[Тт]очк[аи] получения|[Мм]есто получения|[Уу]словия доставки|[Вв]месте дешевле|[Нн]абор в группу|[Нн]овый сбор|[Нн]овое предложение условий)' then 'meet'
    when t ~ '([Пп]одходящ|[Нн]еделя в твоих разделах|[Сс]овпадени|[Мм]ониторинг|[Кк]орпоративный заказ|[Жж]дёт предложений|[Пп]о твоей табличке|[Ии]деи для|[Сс]водк|[Кк]омпания ищет|[Нн]овый запрос|[Вв]сё ещё ищешь|[Пп]ора повторить)' then 'news'
    when t ~ '([Пп]редложени|[Сс]делк|[Жж]елани|[Тт]орг|[Пп]еребили|[Пп]орог|[Оо]тзыв|[Зз]аказ|[Вв]опрос|[Сс]кидк|[Оо]тклик|[Гг]аранти|[Вв]ыбран|[Сс]рок|[Цц]ен[аыуе]|[Пп]окупател|[Пп]родав|[Зз]аявк|[Рр]екомендовал|[Дд]окумент|[Рр]абота выполнена|[Пп]ередач)' then 'deals'
    else null
  end
  from (select regexp_replace(p_title, '«[^»]*(»|$)', '', 'g') as t) x
$function$;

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
        perform public.hochu_crowd_membership_v200(s.campaign_id, true);  -- прежние проверки совместной покупки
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
    delete from gimmi_v151_stars.members where star_id = s.id and buyer_id = a;  -- триггер снимает и участие в совместной покупке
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
        'Продавец предлагает «' || s.title || '»: ' || gimmi_market.rub(v_base) || ' при одном покупателе и до '
        || gimmi_market.rub(v_prev) || ' при ' || v_last || ' участниках. Это не оплата и не обязательство.', t.request_id);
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
end
$function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.deal_opened()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gimmi_v151_stars.stars; b record; n integer;
begin
  select * into s from gimmi_v151_stars.stars where campaign_id = new.campaign_id;
  if not found then return new; end if;
  select count(*) into n from public.hochu_crowd_deal_buyers_v214 where deal_id = new.id;
  for b in select x.buyer_id, m.request_id from public.hochu_crowd_deal_buyers_v214 x
             left join gimmi_v151_stars.members m on m.star_id = s.id and m.buyer_id = x.buyer_id
            where x.deal_id = new.id loop
    perform gimmi_v151_stars.notify(b.buyer_id, '✨ Вместе дешевле · Подтверди покупку',
      'Набралось ' || gimmi_v151_stars.word_buyers(n) || ': цена ' || gimmi_market.rub(new.locked_price) || ' за штуку в «' || s.title
      || '». Подтверди или откажись до ' || to_char(new.confirmation_deadline at time zone 'Europe/Moscow', 'DD.MM HH24:MI') || ' (МСК) на странице группы «Вместе дешевле». ГИММИ деньги не списывает.', b.request_id);
  end loop;
  perform gimmi_v151_stars.notify(new.seller_id, '✨ Вместе дешевле · Открыто подтверждение',
    'По твоему групповому предложению «' || s.title || '» открыто подтверждение: ' || gimmi_v151_stars.word_buyers(n) || ', 48 часов на ответ.', null);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimi_buyer_private.count_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare owner_id uuid;item uuid;kind_name text;state jsonb;begin
 if tg_table_schema='public' and tg_table_name='hochu_crowd_campaigns_v200' and exists(select 1 from gimmi_v151_stars.stars s where s.campaign_id=new.id) then return new;end if;
 if tg_table_schema='public' and tg_table_name='requests' then owner_id:=new.buyer_id;item:=new.id;kind_name:='wish';elsif tg_table_schema='public' then owner_id:=new.creator_id;item:=new.id;kind_name:='crowd';else owner_id:=new.author_id;item:=new.id;kind_name:='kindness';end if;
 if auth.uid() is not null and auth.uid()<>owner_id then raise exception 'Публикация доступна только автору' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text||':publication-v58',0));
 if exists(select 1 from gimi_buyer_private.publications p where p.kind=kind_name and p.item_id=item) then raise exception 'Идентификатор публикации уже использован';end if;
 state:=gimi_buyer_private.quota(owner_id);if (state->>'remaining')::bigint<=0 then raise exception 'Лимит публикаций исчерпан. Открой «Подписка покупателя» в профиле. Желания, совместные покупки и помощь считаются вместе.' using errcode='P0001';end if;
 insert into gimi_buyer_private.publications(user_id,kind,item_id,paid_order_id) values(owner_id,kind_name,item,(state->>'order_id')::uuid);return new;
end$function$;

CREATE OR REPLACE FUNCTION gimi_buyer_private.api(p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare a uuid:=auth.uid();state jsonb;pending uuid;begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action='quota' then return gimi_buyer_private.quota(a)||jsonb_build_object('price_minor',19900,'plan_enabled',(select enabled from hochu_guidance_private.tariff_catalog where code='buyer_month'));end if;
 if p_action='order' then
 perform pg_advisory_xact_lock(hashtextextended(a::text||':publication-v58',0));state:=gimi_buyer_private.quota(a);if state->>'plan'='paid' and (state->>'remaining')::bigint>0 then raise exception 'Подписка уже активна. Используй оставшиеся публикации.';end if;
 if not coalesce((select enabled from hochu_guidance_private.tariff_catalog where code='buyer_month'),false) then raise exception 'Подписка временно недоступна';end if;
 select id into pending from hochu_guidance_private.tariff_orders where user_id=a and items='{"buyer_month":1}'::jsonb and status in('requested','approved','payment_pending','paid') order by created_at desc limit 1;if found then return jsonb_build_object('id',pending);end if;
 return public.hochu_tariff_v35('submit',jsonb_build_object('id',gen_random_uuid())||'{"items":{"buyer_month":1},"note":"Подписка покупателя: 199 ₽, 25 новых публикаций на 30 дней с подключения, без автопродления. Общая для желаний, совместных покупок и бесплатной помощи."}'::jsonb);
 end if;raise exception 'Неизвестное действие';end$function$;
