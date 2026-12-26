-- Откат 20270125010300_gimmi_crowd_rules.sql (новый аудит, пп. 459 и 590): прежние правила совместной покупки.
-- Закрытые организатором предложения после отката снова участвуют в группе (отметка о закрытии удаляется).
-- Ограничение «одна сделка на предложение» возвращается, только если повторных запусков ещё не было.

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

drop function if exists public.gimmi_crowd_close_bid(uuid, text);

select pg_temp.patch('public.hochu_crowd_deal_status_v213(uuid)',
  $$    'declined_count', v_declined,
    'total_count', (SELECT count(*) FROM public.hochu_crowd_deal_buyers_v214 b WHERE b.deal_id = v_deal.id),
    'bid_closed', EXISTS (SELECT 1 FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_deal.bid_id AND b.closed_at IS NOT NULL),
    'failed_count', gimmi_crowd.failed(v_deal.campaign_id, v_deal.seller_id)
  );$$,
  $$    'declined_count', v_declined
  );$$);
select pg_temp.patch('public.hochu_crowd_membership_v200(uuid,boolean)',
  $$  IF p_join THEN

    IF EXISTS (SELECT 1 FROM public.hochu_crowd_deals_v210 d WHERE d.campaign_id = p_campaign_id AND d.status = 'completed')
       AND NOT EXISTS (SELECT 1 FROM public.hochu_crowd_members_v200 x WHERE x.campaign_id = p_campaign_id AND x.buyer_id = v_uid) THEN
      RAISE EXCEPTION 'Покупка уже состоялась — набор закрыт' USING ERRCODE = 'P0001';
    END IF;
$$,
  $$  IF p_join THEN
$$);
select pg_temp.patch('public.hochu_crowd_bid_event_v203()',
  $$    AND b.min_buyers <= v_count
    AND (SELECT gimmi_crowd.bid_state(b, c) FROM public.hochu_crowd_campaigns_v200 c WHERE c.id = NEW.campaign_id) = 'ok';$$,
  $$    AND b.min_buyers <= v_count;$$);
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  $$    AND b.min_buyers <= v_count
    AND (SELECT gimmi_crowd.bid_state(b, c) FROM public.hochu_crowd_campaigns_v200 c WHERE c.id = p_campaign_id) = 'ok'
  ORDER BY$$,
  $$    AND b.min_buyers <= v_count
  ORDER BY$$);
select pg_temp.patch('hochu_crowd_media_private.api(text,jsonb)',
  $$ and not exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=x.id and d.status='completed') else$$,
  $$ else$$);

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.row_json(c hochu_crowd_campaigns_v200, details boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',c.id,'title',c.title,'category',c.category,'city',c.city,'description',c.description,'target_size',c.target_size,'ends_at',c.ends_at,'status',c.status,'created_at',c.created_at,'wanted_price',c.wanted_price,'image_paths',c.image_paths,
 'creator',coalesce(c.creator_id=auth.uid(),false),'joined',exists(select 1 from public.hochu_crowd_members_v200 m where m.campaign_id=c.id and m.buyer_id=auth.uid()),'members',(select count(*) from public.hochu_crowd_members_v200 where campaign_id=c.id),
 'best_price',(select min(b.unit_price) from public.hochu_crowd_bids_v200 b where b.campaign_id=c.id and b.min_buyers<=(select count(*) from public.hochu_crowd_members_v200 where campaign_id=c.id) and not exists(select 1 from public.hochu_suspensions where user_id=b.seller_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=b.seller_id)),
 'next_discount',(with eligible_bids as(select b.* from public.hochu_crowd_bids_v200 b where b.campaign_id=c.id and not exists(select 1 from public.hochu_suspensions where user_id=b.seller_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=b.seller_id)),members as(select count(*) n from public.hochu_crowd_members_v200 where campaign_id=c.id),best as(select min(unit_price) price from eligible_bids,members where min_buyers<=n) select jsonb_build_object('unit_price',b.unit_price,'min_buyers',b.min_buyers,'missing',b.min_buyers-m.n,'saving',case when best.price is not null then best.price-b.unit_price else null end) from eligible_bids b cross join members m cross join best where b.min_buyers>m.n and (best.price is null or b.unit_price<best.price) order by b.min_buyers,b.unit_price,b.id limit 1),
 'bids',case when details then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'seller_id',b.seller_id,'min_buyers',b.min_buyers,'unit_price',b.unit_price,'details',b.details,'created_at',b.created_at,'auto_open_enabled',b.auto_open_enabled) order by b.unit_price,b.min_buyers) from public.hochu_crowd_bids_v200 b where b.campaign_id=c.id and not exists(select 1 from public.hochu_suspensions where user_id=b.seller_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=b.seller_id)),'[]'::jsonb) else '[]'::jsonb end)
$function$

;

CREATE OR REPLACE FUNCTION public.hochu_crowd_bid_v200(p_campaign_id uuid, p_min_buyers integer, p_unit_price numeric, p_details text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.hochu_crowd_campaigns_v200%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Login required'
      USING ERRCODE = '42501';
  END IF;

  -- Новая проверка блокировки
  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Account suspended'
      USING ERRCODE = '42501';
  END IF;

  -- Serialize operations within one campaign
  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now() THEN
    RAISE EXCEPTION 'Group not open'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_campaign.creator_id = v_uid
     OR EXISTS (
       SELECT 1
       FROM public.hochu_crowd_members_v200
       WHERE campaign_id = p_campaign_id
         AND buyer_id = v_uid
     ) THEN
    RAISE EXCEPTION 'Group buyer cannot bid'
      USING ERRCODE = '42501';
  END IF;

  IF p_min_buyers NOT BETWEEN 2
      AND v_campaign.target_size
     OR p_unit_price IS NULL
     OR p_unit_price < 1
     OR p_unit_price > 1000000000
     OR length(coalesce(p_details, '')) > 500 THEN
    RAISE EXCEPTION 'Invalid offer'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.hochu_crowd_bids_v200 (
    campaign_id,
    seller_id,
    min_buyers,
    unit_price,
    details
  )
  VALUES (
    p_campaign_id,
    v_uid,
    p_min_buyers,
    p_unit_price,
    coalesce(p_details, '')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.hochu_crowd_open_deal_v211(p_bid_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_bid record;
  v_campaign record;
  v_members integer;
  v_deal_id uuid;
BEGIN
  IF NOT public.hochu_account_active_v10() THEN
    RAISE EXCEPTION 'Account suspended'
      USING ERRCODE = '42501';
  END IF;


  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Требуется авторизация';
  END IF;

  SELECT *
  INTO v_bid
  FROM public.hochu_crowd_bids_v200
  WHERE id = p_bid_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Предложение не найдено';
  END IF;

  IF v_bid.seller_id <> auth.uid() THEN
    RAISE EXCEPTION 'Нет прав продавца';
  END IF;

  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = v_bid.campaign_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now()
  THEN
    RAISE EXCEPTION 'Закупка закрыта';
  END IF;

  -- Запрещаем повторное открытие
  -- активной или завершённой сделки

  IF EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deals_v210
    WHERE campaign_id = v_bid.campaign_id
      AND status IN ('confirming', 'completed')
  ) THEN
    RAISE EXCEPTION
      'В этой закупке уже есть активная или завершённая сделка';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_members
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = v_bid.campaign_id;

  IF v_members < v_bid.min_buyers THEN
    RAISE EXCEPTION
      'Недостаточно участников';
  END IF;

  INSERT INTO public.hochu_crowd_deals_v210 (
    campaign_id,
    bid_id,
    seller_id,
    locked_price,
    min_buyers,
    status,
    confirmation_deadline
  )
  VALUES (
    v_bid.campaign_id,
    v_bid.id,
    v_bid.seller_id,
    v_bid.unit_price,
    v_bid.min_buyers,
    'confirming',
    now() + interval '48 hours'
  )
  RETURNING id INTO v_deal_id;

  RETURN v_deal_id;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.hochu_crowd_auto_open_internal_v212(p_campaign_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_campaign public.hochu_crowd_campaigns_v200%ROWTYPE;
  v_bid public.hochu_crowd_bids_v200%ROWTYPE;
  v_members integer;
  v_deal_id uuid;
BEGIN

  -- Блокируем кампанию от одновременных операций
  SELECT *
  INTO v_campaign
  FROM public.hochu_crowd_campaigns_v200
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Проверяем статус и срок кампании
  IF v_campaign.status <> 'open'
     OR v_campaign.ends_at <= now()
  THEN
    RETURN NULL;
  END IF;

  -- Защита от повторного открытия v21.7
  IF EXISTS (
    SELECT 1
    FROM public.hochu_crowd_deals_v210
    WHERE campaign_id = p_campaign_id
      AND status IN ('confirming', 'completed')
  ) THEN
    RETURN NULL;
  END IF;

  -- Подсчитываем покупателей
  SELECT count(*)::integer
  INTO v_members
  FROM public.hochu_crowd_members_v200
  WHERE campaign_id = p_campaign_id;

  -- Выбираем лучшее подходящее предложение
  -- Исключаем заблокированных продавцов
  SELECT *
  INTO v_bid
  FROM public.hochu_crowd_bids_v200 b
  WHERE b.campaign_id = p_campaign_id
    AND b.auto_open_enabled IS TRUE
    AND b.min_buyers <= v_members
    AND NOT EXISTS (
      SELECT 1
      FROM public.hochu_suspensions s
      WHERE s.user_id = b.seller_id
    )
  ORDER BY
    b.unit_price ASC,
    b.min_buyers ASC,
    b.id ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Открываем подтверждение на 48 часов
  INSERT INTO public.hochu_crowd_deals_v210 (
    campaign_id,
    bid_id,
    seller_id,
    locked_price,
    min_buyers,
    status,
    confirmation_deadline
  )
  VALUES (
    p_campaign_id,
    v_bid.id,
    v_bid.seller_id,
    v_bid.unit_price,
    v_bid.min_buyers,
    'confirming',
    now() + interval '48 hours'
  )
  RETURNING id INTO v_deal_id;

  RETURN v_deal_id;

END;
$function$

;

CREATE OR REPLACE FUNCTION public.hochu_crowd_finalize_internal_v215(p_deal_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_deal public.hochu_crowd_deals_v210%ROWTYPE;
  v_total bigint;
  v_confirmed bigint;
  v_declined bigint;
  v_next_status text;
BEGIN
  -- Блокируем сделку
  SELECT *
  INTO v_deal
  FROM public.hochu_crowd_deals_v210
  WHERE id = p_deal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  -- Финальный статус не меняем
  IF v_deal.status <> 'confirming' THEN
    RETURN v_deal.status;
  END IF;

  -- Количество покупателей из снимка
  SELECT count(*)
  INTO v_total
  FROM public.hochu_crowd_deal_buyers_v214
  WHERE deal_id = p_deal_id;

  -- Количество решений
  SELECT
    count(*) FILTER (
      WHERE decision = 'confirmed'
    ),
    count(*) FILTER (
      WHERE decision = 'declined'
    )
  INTO v_confirmed, v_declined
  FROM public.hochu_crowd_confirmations_v210
  WHERE deal_id = p_deal_id;

  -- Определяем итоговый статус
  IF v_declined > 0 THEN
    v_next_status := 'cancelled';

  ELSIF v_total > 0
        AND v_confirmed = v_total
        AND v_deal.confirmation_deadline > now()
  THEN
    v_next_status := 'completed';

  ELSIF v_deal.confirmation_deadline <= now() THEN
    v_next_status := 'expired';

  ELSE
    RETURN 'confirming';
  END IF;

  -- Сохраняем финальный статус
  UPDATE public.hochu_crowd_deals_v210
  SET
    status = v_next_status,
    updated_at = now()
  WHERE id = p_deal_id
    AND status = 'confirming';

  RETURN v_next_status;
END;
$function$

;

drop function if exists gimmi_crowd.failed(uuid, uuid);
drop function if exists gimmi_crowd.bid_state(public.hochu_crowd_bids_v200, public.hochu_crowd_campaigns_v200);
delete from gimmi_core.modules where schema_name = 'gimmi_crowd';
drop schema if exists gimmi_crowd;

alter table public.hochu_crowd_bids_v200 drop constraint if exists hochu_crowd_bids_closed_check;
alter table public.hochu_crowd_bids_v200 drop column if exists closed_at, drop column if exists closed_reason;

do $$
begin
  if not exists (select 1 from public.hochu_crowd_deals_v210 group by bid_id having count(*) > 1) then
    drop index if exists public.hochu_crowd_deals_bid_idx;
    alter table public.hochu_crowd_deals_v210 add constraint hochu_crowd_deals_v210_bid_id_key unique (bid_id);
  else
    raise notice 'Повторные запуски уже были: ограничение «одна сделка на предложение» не возвращено';
  end if;
end $$;
