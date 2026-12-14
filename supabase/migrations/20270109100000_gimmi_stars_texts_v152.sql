-- ГИММИ 152.4 · Тексты групповых покупок: «созвездие» → «Вместе дешевле» / «группа».
-- Меняются только строки, которые видит человек (уведомления, сообщения об ошибках, описание группы).
-- Логика, права, таблицы и данные не меняются; функции пересоздаются целиком из действующих определений
-- (на рабочей базе совпадают с миграцией 20270107126000 по md5). Уже отправленные уведомления не трогаем.
CREATE OR REPLACE FUNCTION gimmi_v151_stars.close_star(p_star uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gimmi_v151_stars.stars; o uuid; m record;
begin
  update gimmi_v151_stars.stars set status = 'closed', closed_reason = p_reason, updated_at = now()
   where id = p_star and status = 'open' returning * into s;
  if not found then return; end if;
  update public.hochu_crowd_campaigns_v200 set status = 'closed' where id = s.campaign_id and status = 'open';
  for o in select id from gimmi_v151_stars.offers where star_id = p_star and status = 'active' loop
    perform gimmi_v151_stars.retire_offer(o, 'expired');
  end loop;
  if p_reason = 'expired' then
    for m in select buyer_id, request_id from gimmi_v151_stars.members where star_id = p_star loop
      perform gimmi_v151_stars.notify(m.buyer_id, '✨ Вместе дешевле · Группа закрыта',
        'Срок сбора «' || s.title || '» истёк без подтверждённой сделки. Твоё желание остаётся активным — продавцы могут прислать обычные предложения.', m.request_id);
    end loop;
  end if;
end $function$;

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
      'Набралось ' || gimmi_v151_stars.word_buyers(n) || ': цена ' || to_char(new.locked_price, 'FM999G999G999G990D00') || ' ₽ за штуку в «' || s.title
      || '». Подтверди или откажись до ' || to_char(new.confirmation_deadline at time zone 'Europe/Moscow', 'DD.MM HH24:MI') || ' (МСК) на странице группы «Вместе дешевле». ГИММИ деньги не списывает.', b.request_id);
  end loop;
  perform gimmi_v151_stars.notify(new.seller_id, '✨ Вместе дешевле · Открыто подтверждение',
    'По твоему групповому предложению «' || s.title || '» открыто подтверждение: ' || gimmi_v151_stars.word_buyers(n) || ', 48 часов на ответ.', null);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.detail(p_star uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s gimmi_v151_stars.stars; c public.hochu_crowd_campaigns_v200; m gimmi_v151_stars.members;
  v_cand uuid; v_offer gimmi_v151_stars.offers; v_fit jsonb; v_status text; v_role text; v_show boolean;
  v_admin boolean := coalesce(public.hochu_is_admin(), false); v_deal jsonb := null; v_new boolean;
  k numeric := gimmi_v151_stars.setting('budget_spread', 0.6);
begin
  select * into s from gimmi_v151_stars.stars where id = p_star;
  if not found then raise exception 'Группа не найдена' using errcode = 'P0002'; end if;
  select * into c from public.hochu_crowd_campaigns_v200 where id = s.campaign_id;
  select * into m from gimmi_v151_stars.members where star_id = s.id and buyer_id = p_user;
  select x.request_id into v_cand from gimmi_v151_stars.candidates x where x.star_id = s.id and x.buyer_id = p_user order by x.created_at limit 1;
  select * into v_offer from gimmi_v151_stars.offers o where o.star_id = s.id and o.seller_id = p_user and o.status = 'active';
  v_status := gimmi_v151_stars.status_of(s.id);
  v_fit := case when m.star_id is null and v_offer.id is null then gimmi_v151_stars.fit_wishes(s, p_user) else '[]'::jsonb end;
  v_role := case when m.status = 'active' then 'member' when m.status = 'pending' then 'pending'
                 when v_offer.id is not null then 'seller' when v_cand is not null or jsonb_array_length(v_fit) > 0 then 'candidate' else 'none' end;
  -- Ступени и цены видят только те, у кого есть подходящее желание (и сам продавец — своё предложение).
  v_show := v_role in ('member', 'pending', 'candidate') or v_admin;
  v_new := (select u.created_at > now() - make_interval(hours => gimmi_v151_stars.setting('new_account_hours', 48)::integer) from auth.users u where u.id = p_user);
  if m.star_id is not null or v_offer.id is not null then
    begin v_deal := public.hochu_crowd_deal_status_v213(s.campaign_id); exception when others then v_deal := null; end;
  end if;
  return gimmi_v151_stars.star_json(s) || jsonb_build_object(
    'stats', gimmi_v151_stars.stats(s.id),
    'rules', gimmi_v151_stars.default_rules(),
    'me', jsonb_build_object('role', v_role, 'request_id', coalesce(m.request_id, v_cand),
      'fit', v_fit, 'new_account', coalesce(v_new, false),
      'can_join', m.star_id is null and v_offer.id is null and p_user <> c.creator_id and v_status in ('collecting', 'offer', 'threshold'),
      'can_offer', m.star_id is null and v_cand is null and jsonb_array_length(v_fit) = 0 and p_user <> c.creator_id
                   and v_status in ('collecting', 'offer', 'threshold'),
      'suggest_budget', jsonb_build_object('min', ceil(s.budget_lo), 'max', floor(s.budget_hi)),
      'new_account_hours', gimmi_v151_stars.setting('new_account_hours', 48)),
    'offers_visible', v_show,
    'offers', case when v_show then coalesce((select jsonb_agg(gimmi_v151_stars.offer_json(o, p_user) order by o.created_at)
                                              from gimmi_v151_stars.offers o where o.star_id = s.id and o.status = 'active'), '[]'::jsonb)
                   when v_offer.id is not null then jsonb_build_array(gimmi_v151_stars.offer_json(v_offer, p_user))
                   else '[]'::jsonb end,
    'offers_count', (select count(*) from gimmi_v151_stars.offers o where o.star_id = s.id and o.status = 'active'),
    'deal', case when coalesce((v_deal->>'has_deal')::boolean, false) then v_deal - 'seller_id' - 'bid_id' else null end);
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.detect(p_cat text DEFAULT NULL::text, p_light boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_min integer := gimmi_v151_stars.setting('min_buyers', 3)::integer;
  k numeric := gimmi_v151_stars.setting('budget_spread', 0.6);
  v_owner uuid;
  v_cat text;
  w gimmi_v151_stars.feat;
  seed gimmi_v151_stars.feat;
  prof gimmi_v151_stars.feat;
  s gimmi_v151_stars.stars;
  c public.hochu_crowd_campaigns_v200;
  v_all gimmi_v151_stars.feat[];
  v_taken uuid[];
  v_cluster gimmi_v151_stars.feat[];
  v_buyers uuid[];
  lo numeric; hi numeric;
  v_attached integer := 0; v_created integer := 0;
  v_sid uuid; v_cid uuid; v_title text; v_scope text; v_ends timestamptz; v_deadline date; v_desc text;
begin
  if p_light then
    if not pg_try_advisory_xact_lock(hashtextextended('gimmi_v151_stars.detect', 151)) then return jsonb_build_object('skipped', true); end if;
  else
    perform pg_advisory_xact_lock(hashtextextended('gimmi_v151_stars.detect', 151));
  end if;
  -- Кампанию создаёт служебная запись площадки (первый владелец), а не покупатель: не тратится лимит публикаций
  -- покупателя, никто из участников не становится «организатором», личность автора нигде не раскрывается.
  v_owner := (select o.user_id from public.hochu_owners o join auth.users u on u.id = o.user_id
               where not exists (select 1 from public.hochu_suspensions x where x.user_id = o.user_id)
               order by o.created_at, o.user_id limit 1);

  for v_cat in select distinct gimi_v117_private.norm(r.category) from public.requests r
                where r.status = 'open' and not r.is_hidden
                  and (p_cat is null or gimi_v117_private.norm(r.category) = gimi_v117_private.norm(p_cat)) loop
    v_all := array(select f from gimmi_v151_stars.eligible(v_cat) f);
    continue when coalesce(cardinality(v_all), 0) = 0;
    v_taken := array(
      select x.request_id from gimmi_v151_stars.candidates x join gimmi_v151_stars.stars t on t.id = x.star_id
       where t.status = 'open' or (coalesce(t.closed_reason, '') <> 'completed'
             and t.updated_at > now() - make_interval(days => gimmi_v151_stars.setting('cooldown_days', 7)::integer))
      union
      select m.request_id from gimmi_v151_stars.members m join gimmi_v151_stars.stars t on t.id = m.star_id where t.status = 'open');

    -- 1. Новые совместимые желания — к уже открытым созвездиям.
    for s in select * from gimmi_v151_stars.stars t where t.status = 'open' and (t.profile).cat = v_cat order by t.created_at loop
      select * into c from public.hochu_crowd_campaigns_v200 where id = s.campaign_id;
      continue when not found or c.status <> 'open' or c.ends_at <= now();
      lo := s.budget_lo; hi := s.budget_hi; prof := s.profile;
      foreach w in array v_all loop
        continue when w.id = any (v_taken) or w.buyer_id = c.creator_id;
        continue when exists (select 1 from gimmi_v151_stars.candidates x where x.star_id = s.id and x.buyer_id = w.buyer_id)
                   or exists (select 1 from gimmi_v151_stars.members x where x.star_id = s.id and x.buyer_id = w.buyer_id)
                   or exists (select 1 from gimmi_v151_stars.offers x where x.star_id = s.id and x.seller_id = w.buyer_id and x.status = 'active');
        continue when not gimmi_v151_stars.fits(prof, w, lo, hi);
        insert into gimmi_v151_stars.candidates (star_id, request_id, buyer_id, notified_at) values (s.id, w.id, w.buyer_id, now())
          on conflict do nothing;
        lo := greatest(lo, k * w.unit_budget); hi := least(hi, w.unit_budget);
        prof := gimmi_v151_stars.absorb(prof, w);
        v_taken := v_taken || w.id; v_attached := v_attached + 1;
        perform gimmi_v151_stars.notify(w.buyer_id, '✨ Вместе дешевле · Можно купить вместе',
          'Другие покупатели ищут то же: «' || s.title || '». Объединитесь добровольно — продавцы смогут сделать групповое предложение со ступенями цены. Открой своё желание, чтобы присоединиться.', w.id);
      end loop;
      update gimmi_v151_stars.stars t set budget_lo = lo, budget_hi = hi, profile = prof, condition = prof.cond,
             scope = case when prof.city_key is null then 'region' else 'city' end, updated_at = now()
       where t.id = s.id and t.profile is distinct from prof;
    end loop;

    -- 2. Новые кластеры из свободных желаний: от старых к новым, ближайшие бюджеты — первыми.
    continue when v_owner is null;
    for seed in select * from unnest(v_all) x order by x.created_at, x.id loop
      continue when seed.id = any (v_taken) or seed.buyer_id = v_owner;
      prof := seed; lo := k * seed.unit_budget; hi := seed.unit_budget;
      v_cluster := array[seed]; v_buyers := array[seed.buyer_id];
      for w in select * from unnest(v_all) x where x.id <> seed.id
                order by abs(x.unit_budget - seed.unit_budget), x.created_at, x.id loop
        continue when w.id = any (v_taken) or w.buyer_id = any (v_buyers) or w.buyer_id = v_owner;
        continue when not gimmi_v151_stars.fits(prof, w, lo, hi);
        v_cluster := v_cluster || w; v_buyers := v_buyers || w.buyer_id;
        lo := greatest(lo, k * w.unit_budget); hi := least(hi, w.unit_budget);
        prof := gimmi_v151_stars.absorb(prof, w);
      end loop;
      continue when cardinality(v_buyers) < v_min;

      v_sid := gen_random_uuid(); v_cid := gen_random_uuid();
      v_title := gimmi_v151_stars.star_title(prof);
      v_scope := case when prof.city_key is null then 'region' else 'city' end;
      v_deadline := (select min((x).deadline) from unnest(v_cluster) x);
      v_ends := greatest(least(now() + make_interval(days => gimmi_v151_stars.setting('star_days', 14)::integer),
                               coalesce(v_deadline::timestamptz, 'infinity'::timestamptz)), now() + interval '3 days');
      v_desc := left('ГИММИ · Вместе дешевле: покупатели с похожими желаниями объединяются добровольно, чтобы продавцы сделали групповое предложение.'
        || coalesce(E'\nБренд / марка: ' || prof.brand, '') || coalesce(E'\nМодель: ' || prof.model, '')
        || case prof.cond when 'new' then E'\nСостояние: Новое' when 'used' then E'\nСостояние: Б/у' else '' end, 1000);
      insert into gimmi_v151_stars.stars (id, campaign_id, signature, profile, title, category, city, region, scope, condition, budget_lo, budget_hi)
      values (v_sid, v_cid,
        concat_ws('|', prof.cat, coalesce(prof.brand_key, ''), coalesce(prof.model_key, array_to_string(array(select t from unnest(prof.tokens) t order by t), ' ')),
                  prof.cond, case when v_scope = 'region' then 'r:' || coalesce(prof.region, '') else 'c:' || coalesce(prof.city_key, '') end),
        prof, v_title, seed.category, seed.city, seed.region, v_scope, prof.cond, round(lo, 2), round(hi, 2));
      insert into public.hochu_crowd_campaigns_v200 (id, creator_id, title, category, city, description, target_size, ends_at)
      values (v_cid, v_owner, v_title, seed.category, seed.city, v_desc, 100, v_ends);
      foreach w in array v_cluster loop
        insert into gimmi_v151_stars.candidates (star_id, request_id, buyer_id, notified_at) values (v_sid, w.id, w.buyer_id, now());
        perform gimmi_v151_stars.notify(w.buyer_id, '✨ Вместе дешевле · Можно купить вместе',
          'Ещё ' || gimmi_v151_stars.word_buyers(cardinality(v_buyers) - 1) || ' ищут то же: «' || v_title
          || '». Объединитесь добровольно — продавцы смогут сделать групповое предложение со ступенями цены. Открой своё желание, чтобы присоединиться.', w.id);
        v_taken := v_taken || w.id;
      end loop;
      v_created := v_created + 1;
    end loop;
  end loop;
  return jsonb_build_object('created', v_created, 'attached', v_attached, 'owner', v_owner is not null);
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.guard_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from gimmi_v151_stars.stars s where s.campaign_id = new.campaign_id)
     and not exists (select 1 from gimmi_v151_stars.offers o join gimmi_v151_stars.stars s on s.id = o.star_id
                      where o.id::text = coalesce(current_setting('gimmi_v151.offer', true), '')
                        and s.campaign_id = new.campaign_id and o.seller_id = new.seller_id and o.status = 'active') then
    raise exception 'Цены для группы «Вместе дешевле» задаются групповым предложением со ступенями' using errcode = '42501';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.guard_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from gimmi_v151_stars.stars s where s.campaign_id = new.campaign_id)
     and not exists (select 1 from gimmi_v151_stars.members m join gimmi_v151_stars.stars s on s.id = m.star_id
                      where s.campaign_id = new.campaign_id and m.buyer_id = new.buyer_id and m.status = 'active') then
    raise exception 'Присоединиться к группе «Вместе дешевле» можно со страницы группы — со своим подходящим желанием' using errcode = '42501';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.maintain()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_hours numeric := gimmi_v151_stars.setting('new_account_hours', 48);
  v_deal text;
  n_closed integer := 0; n_left integer := 0; n_promoted integer := 0; n_offers integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_v151_stars.detect', 151));
  -- 1. Предложения с истёкшим сроком.
  for r in select o.id from gimmi_v151_stars.offers o where o.status = 'active' and o.valid_until <= now() loop
    perform gimmi_v151_stars.retire_offer(r.id, 'expired'); n_offers := n_offers + 1;
  end loop;
  -- 2. Созвездия: завершено сделкой или истекло. Идущее подтверждение не прерываем.
  for r in select s.id, c.status as cstatus, c.ends_at from gimmi_v151_stars.stars s
             join public.hochu_crowd_campaigns_v200 c on c.id = s.campaign_id where s.status = 'open' loop
    select d.status into v_deal from public.hochu_crowd_deals_v210 d
     join gimmi_v151_stars.stars s on s.campaign_id = d.campaign_id
     where s.id = r.id order by d.created_at desc, d.id desc limit 1;
    if v_deal = 'completed' then perform gimmi_v151_stars.close_star(r.id, 'completed'); n_closed := n_closed + 1;
    elsif v_deal = 'confirming' then continue;
    elsif r.cstatus <> 'open' or r.ends_at <= now() then perform gimmi_v151_stars.close_star(r.id, 'expired'); n_closed := n_closed + 1;
    end if;
  end loop;
  -- 3. Участник без активного желания (закрыто, куплено, скрыто, автор заблокирован) выходит, если не идёт подтверждение.
  for r in select m.star_id, m.buyer_id, m.request_id, s.title, s.campaign_id from gimmi_v151_stars.members m
             join gimmi_v151_stars.stars s on s.id = m.star_id
            where s.status = 'open' and not exists (select 1 from gimmi_v151_stars.eligible(null, m.request_id)) loop
    continue when exists (select 1 from public.hochu_crowd_deals_v210 d join public.hochu_crowd_deal_buyers_v214 b on b.deal_id = d.id
                           where d.campaign_id = r.campaign_id and d.status = 'confirming' and b.buyer_id = r.buyer_id);
    delete from gimmi_v151_stars.members where star_id = r.star_id and buyer_id = r.buyer_id;
    n_left := n_left + 1;
    if not exists (select 1 from public.hochu_suspensions x where x.user_id = r.buyer_id) then
      perform gimmi_v151_stars.notify(r.buyer_id, '✨ Вместе дешевле · Ты вышел из группы',
        'Желание для «' || r.title || '» закрыто или больше не активно, поэтому участие завершено. Если желание снова актуально — открой его и присоединись заново.', null);
    end if;
  end loop;
  delete from gimmi_v151_stars.candidates c using gimmi_v151_stars.stars s
   where s.id = c.star_id and s.status = 'open' and not exists (select 1 from gimmi_v151_stars.eligible(null, c.request_id));
  -- 4. Новые аккаунты: после new_account_hours участие начинает двигать ступень цены.
  for r in select m.star_id, m.buyer_id, m.request_id, s.campaign_id, s.title from gimmi_v151_stars.members m
             join gimmi_v151_stars.stars s on s.id = m.star_id
             join auth.users u on u.id = m.buyer_id
            where m.status = 'pending' and s.status = 'open' and u.created_at <= now() - make_interval(hours => v_hours::integer)
              and not exists (select 1 from public.hochu_suspensions x where x.user_id = m.buyer_id) loop
    begin
      update gimmi_v151_stars.members set status = 'active', activated_at = now() where star_id = r.star_id and buyer_id = r.buyer_id;
      insert into public.hochu_crowd_members_v200 (campaign_id, buyer_id) values (r.campaign_id, r.buyer_id) on conflict do nothing;
      perform gimmi_v151_stars.notify(r.buyer_id, '✨ Вместе дешевле · Участие подтверждено',
        'Теперь ты учитываешься в ступенях цены «' || r.title || '».', r.request_id);
      n_promoted := n_promoted + 1;
    exception when others then null; -- например, группа заполнена: участник остаётся в ожидании
    end;
  end loop;
  return jsonb_build_object('closed', n_closed, 'left', n_left, 'promoted', n_promoted, 'offers_expired', n_offers);
end $function$;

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
      if v_budget is null or v_budget < 1 or v_budget > 1000000000 or v_qty not between 1 and 100 or char_length(v_city) not between 2 and 100 then
        raise exception 'Проверь бюджет (от 1 ₽) и количество (1–100)' using errcode = '22023';
      end if;
      if not public.hochu_can_post_v10('request') then raise exception 'Слишком много желаний за сутки. Попробуй завтра.' using errcode = 'P0001'; end if;
      v_desc := concat_ws(E'\n', 'Бренд / марка: ' || (s.profile).brand, 'Модель: ' || (s.profile).model,
                  case s.condition when 'new' then 'Состояние: Новое' when 'used' then 'Состояние: Б/у' end,
                  'Бюджет указан за штуку') || E'\n\nЖелание создано при вступлении в группу «Вместе дешевле» на ГИММИ.';
      r.id := gen_random_uuid(); r.buyer_id := a; r.title := s.title; r.description := v_desc; r.category := s.category;
      r.city := v_city; r.budget := v_budget; r.quantity := v_qty; r.created_at := now();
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
               union all select x.buyer_id, x.request_id, 1 from gimmi_v151_stars.candidates x where x.star_id = s.id) z order by z.buyer_id, z.pri loop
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
      for t in select m.buyer_id, m.request_id from gimmi_v151_stars.members m where m.star_id = s.id loop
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

-- Подписи служебных настроек (видны администратору); значения не меняются.
update gimmi_v151_stars.settings set note = 'Срок сбора группы «Вместе дешевле», дней' where note = 'Срок сбора созвездия, дней';
update gimmi_v151_stars.settings set note = 'Пауза для желания после группы «Вместе дешевле», истёкшей без сделки, дней' where note = 'Пауза для желания после созвездия, истёкшего без сделки, дней';
