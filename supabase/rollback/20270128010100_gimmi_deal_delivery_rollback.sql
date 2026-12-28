-- Откат 20270128010100_gimmi_deal_delivery: карточка сделки без способа получения.
CREATE OR REPLACE FUNCTION gimmi_market.deal_card(p_deal uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'price', d.offer_price,
    'was', gimmi_market.deal_was(d.id),
    'peer', coalesce((select nullif(pg_catalog.btrim(p.display_name), '') from public.profiles p
        where p.id = case when p_user = d.buyer_id then d.seller_id else d.buyer_id end),
      case when p_user = d.buyer_id then 'Продавец' else 'Покупатель' end),
    'category', r.category,
    'photo', r.image_paths[1],
    'date', (select jsonb_build_object(
        'agreed_at', s.agreed_at,
        'place', (select gimmi_market.place_of(e.note) from hochu_guidance_private.events e
          where e.deal_id = d.id and e.kind = 'propose' and e.at = s.agreed_at order by e.id desc limit 1),
        'proposal_at', s.proposal_at,
        'proposal_place', (select gimmi_market.place_of(e.note) from hochu_guidance_private.events e
          where e.deal_id = d.id and e.kind = 'propose' and e.at = s.proposal_at and e.actor_id = s.proposed_by order by e.id desc limit 1),
        'own', s.proposed_by = p_user,
        'revision', s.revision)
      from hochu_guidance_private.schedule s where s.deal_id = d.id))
  from public.deals d join public.requests r on r.id = d.request_id
  where d.id = p_deal and p_user in (d.buyer_id, d.seller_id)
$function$;
revoke all on function gimmi_market.deal_card(uuid, uuid) from public, anon, authenticated;
