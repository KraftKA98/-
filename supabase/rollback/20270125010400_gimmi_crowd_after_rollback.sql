-- Откат 20270125010400_gimmi_crowd_after.sql (новый аудит, пп. 471 и 472): без уведомлений о подтверждении,
-- без данных о продавце и покупателях на экране подтверждения. Уже отправленные уведомления остаются обычными записями.

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

drop function if exists public.gimmi_crowd_tell_buyers(uuid, text);
drop function if exists public.gimmi_crowd_notice_target(uuid);

select pg_temp.patch('hochu_crowd_media_private.row_json(public.hochu_crowd_campaigns_v200,boolean)',
  $$'auto_open_enabled',b.auto_open_enabled,'low',b.state='low','seller_name',(select coalesce(nullif(btrim(p.display_name),''),'Продавец') from public.profiles p where p.id=b.seller_id))$$,
  $$'auto_open_enabled',b.auto_open_enabled,'low',b.state='low')$$);
select pg_temp.patch('public.hochu_crowd_deal_status_v213(uuid)',
  $$  ) || gimmi_crowd.deal_extra(v_deal.id, v_user);$$,
  $$  );$$);
select pg_temp.patch('public.hochu_crowd_price_change_v203(uuid,numeric)',
  $$  WITH sent AS (
  INSERT INTO public.notifications (
    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',
    'В закупке «' || left(v_title, 120)
    || '» доступна цена '
    || v_bid.unit_price::text
    || ' ₽ за штуку при '
    || v_bid.min_buyers::text
    || ' покупателях. '
    || 'Предложение не является подтверждённой сделкой.'
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id))
  RETURNING id)
  INSERT INTO gimmi_crowd.notice_links (notification_id, campaign_id, stage) SELECT id, p_campaign_id, 'price' FROM sent;$$,
  $$  INSERT INTO public.notifications (
    recipient_id,
    title,
    body
  )
  SELECT
    m.buyer_id,
    '👥 ТОЛПОЙ · Новая доступная цена',
    'В закупке «' || left(v_title, 120)
    || '» доступна цена '
    || v_bid.unit_price::text
    || ' ₽ за штуку при '
    || v_bid.min_buyers::text
    || ' покупателях. '
    || 'Предложение не является подтверждённой сделкой.'
  FROM public.hochu_crowd_members_v200 m
  WHERE m.campaign_id = p_campaign_id AND NOT hochu_workspace_private.blocked(m.buyer_id, (SELECT b.seller_id FROM public.hochu_crowd_bids_v200 b WHERE b.id = v_bid.id));$$);
select pg_temp.patch('public.gimmi_crowd_close_bid(uuid,text)',
  $$  with sent as (
  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),
    left('В совместной покупке «' || v_campaign.title || '» закрыто твоё предложение ' || gimmi_market.rub(v_bid.unit_price)
      || ' за штуку от ' || v_bid.min_buyers || ' покупателей. Причина: ' || v_reason || '.', 1000)
   where exists (select 1 from auth.users u where u.id = v_bid.seller_id)
     and not hochu_workspace_private.blocked(v_uid, v_bid.seller_id)
  returning id)
  insert into gimmi_crowd.notice_links (notification_id, campaign_id, stage) select id, v_campaign.id, 'closed' from sent;$$,
  $$  insert into public.notifications (recipient_id, title, body)
  select v_bid.seller_id, left('Организатор закрыл твоё предложение: ' || v_campaign.title, 200),
    left('В совместной покупке «' || v_campaign.title || '» закрыто твоё предложение ' || gimmi_market.rub(v_bid.unit_price)
      || ' за штуку от ' || v_bid.min_buyers || ' покупателей. Причина: ' || v_reason || '.', 1000)
   where exists (select 1 from auth.users u where u.id = v_bid.seller_id)
     and not hochu_workspace_private.blocked(v_uid, v_bid.seller_id);$$);
select pg_temp.patch('public.gimmi_crowd_close_bid(uuid,text)',
  $$
  perform gimmi_crowd.closed(x.id) from public.hochu_crowd_deals_v210 x where x.bid_id = p_bid_id and x.status = 'cancelled' and x.updated_at = now();$$,
  $$$$);
select pg_temp.patch('public.hochu_crowd_finalize_internal_v215(uuid)',
  $$
  perform gimmi_crowd.closed(p_deal_id);$$,
  $$$$);
select pg_temp.patch('public.hochu_crowd_auto_open_internal_v212(uuid)',
  $$
  if v_deal_id is not null then perform gimmi_crowd.opened(v_deal_id, null); end if;$$,
  $$$$);
select pg_temp.patch('public.hochu_crowd_open_deal_v211(uuid)',
  $$
  perform gimmi_crowd.opened(v_deal_id, v_uid);$$,
  $$$$);

delete from gimmi_ops_v151.jobs where kind = 'outbox:crowd' and status in ('pending', 'failed');
delete from gimmi_ops_v151.handlers where kind = 'outbox:crowd';

drop function if exists gimmi_crowd.deal_extra(uuid, uuid);
drop function if exists gimmi_crowd.seller_card(uuid);
drop function if exists gimmi_crowd.closed(uuid);
drop function if exists gimmi_crowd.opened(uuid, uuid);
drop function if exists gimmi_crowd.notify(jsonb);
drop function if exists gimmi_crowd.tell(uuid, text, text, uuid, uuid, text);
drop function if exists gimmi_crowd.people(integer);
drop function if exists gimmi_crowd.when_text(timestamptz);
drop table if exists gimmi_crowd.broadcasts;
drop table if exists gimmi_crowd.notice_links;
