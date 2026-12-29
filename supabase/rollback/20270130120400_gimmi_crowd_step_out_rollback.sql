-- Откат 20270130120400_gimmi_crowd_step_out.sql. Отказы, записанные при выходе, остаются отказами.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) > 0 then execute replace(v_def, p_from, p_to); end if;
end $function$;
select pg_temp.back('gimmi_crowd.notify(jsonb)', E'    -- п. 841: вступили, когда подтверждение уже шло. Не состоялась — они обычные участники, писать не о чем.
    if d.status = ''completed'' then
      for b in select m.buyer_id from public.hochu_crowd_members_v200 m where m.campaign_id = c.id and m.buyer_id <> d.seller_id
                 and not exists (select 1 from public.hochu_crowd_deal_buyers_v214 x where x.deal_id = d.id and x.buyer_id = m.buyer_id) loop
        if gimmi_crowd.tell(b.buyer_id, ''Совместная покупка прошла без тебя: '' || c.title,
          ''Её подтвердили те, кто был в группе раньше. Собрать ещё одну? Кнопка — на странице группы.'', c.id, d.id, ''done'') then v_sent := v_sent + 1; end if;
      end loop;
    end if;\n    if not v_closed then\n      if gimmi_crowd.tell(d.seller_id,',
  E'    if not v_closed then\n      if gimmi_crowd.tell(d.seller_id,');
select pg_temp.back('gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200)', '''aside'', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in (''confirming'', ''completed'') and d.seller_id <> auth.uid()
          and not exists (select 1 from public.hochu_crowd_deal_buyers_v214 b where b.deal_id = d.id and b.buyer_id = auth.uid())),
      ''bought'', exists (select 1 from public.hochu_crowd_deals_v210 d join public.hochu_crowd_confirmations_v210 k on k.deal_id = d.id and k.buyer_id = auth.uid() and k.decision = ''confirmed''
          where d.campaign_id = c.id and d.status = ''completed''),
      ''needs_reply'', gimmi_crowd.needs_reply(',
  '''needs_reply'', gimmi_crowd.needs_reply(');
select pg_temp.back('gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200)', 'when auth.uid() is null then jsonb_build_object(''aside'', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status = ''confirming''))',
  'when auth.uid() is null then ''{}''::jsonb');
select pg_temp.back('public.hochu_crowd_membership_v200(uuid,boolean)', E'    PERFORM gimmi_crowd.step_out(p_campaign_id, v_uid);  -- п. 839\n    DELETE FROM public.hochu_crowd_members_v200\n',
  E'    DELETE FROM public.hochu_crowd_members_v200\n');
select pg_temp.back('public.hochu_crowd_confirmation_immutable_v214()', 'THEN RETURN OLD;END IF;
  IF TG_OP=''UPDATE'' AND OLD.decision=''confirmed'' AND NEW.decision=''declined''
     AND pg_catalog.current_setting(''gimmi.crowd_step_out'',true)=OLD.deal_id::text||'':''||OLD.buyer_id::text
     AND pg_catalog.to_jsonb(NEW)-''decision''-''responded_at''=pg_catalog.to_jsonb(OLD)-''decision''-''responded_at'' THEN RETURN NEW;END IF;',
  'THEN RETURN OLD;END IF;');
drop function gimmi_crowd.step_out(uuid, uuid);
