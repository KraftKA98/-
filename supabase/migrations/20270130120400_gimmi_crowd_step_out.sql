-- Аудит 164.3.118, пп. 839 и 841: кто на самом деле в совместной покупке.
--   839 — вышел из группы, пока идёт подтверждение, — значит отказался: прежнее «Подтверждаю» снимается, молчание становится отказом,
--         итог пересчитывается сразу по обычным правилам. Раньше вышедшего считали покупателем и звали договариваться об оплате;
--   841 — вступившему после начала подтверждения: признак «покупка идёт без тебя» (aside) и одно сообщение после итога;
--         признак bought — подтвердил ли человек состоявшуюся покупку, чтобы страница не писала «Ты участвуешь» остальным.
set local lock_timeout = '2s';

create function gimmi_crowd.step_out(p_campaign uuid, p_user uuid)
returns text language plpgsql security definer set search_path = '' as $function$
declare v_deal uuid; v_was text; v_status text;
begin
  -- строка группы уже взята (hochu_crowd_membership_v200): порядок замков «группа → подтверждение», как при открытии
  select d.id into v_deal from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign and d.status = 'confirming' for update;
  if v_deal is null or not exists (select 1 from public.hochu_crowd_deal_buyers_v214 b where b.deal_id = v_deal and b.buyer_id = p_user) then return null; end if;
  -- срок уже вышел, а итог ещё не записан: считается ответ, который был в срок
  v_status := public.hochu_crowd_finalize_internal_v215(v_deal);
  if v_status <> 'confirming' then return v_status; end if;
  select k.decision into v_was from public.hochu_crowd_confirmations_v210 k where k.deal_id = v_deal and k.buyer_id = p_user;
  if v_was is null then
    insert into public.hochu_crowd_confirmations_v210 (deal_id, buyer_id, decision) values (v_deal, p_user, 'declined');
  elsif v_was = 'confirmed' then
    perform pg_catalog.set_config('gimmi.crowd_step_out', v_deal::text || ':' || p_user::text, true);
    update public.hochu_crowd_confirmations_v210 k set decision = 'declined', responded_at = now() where k.deal_id = v_deal and k.buyer_id = p_user;
    perform pg_catalog.set_config('gimmi.crowd_step_out', '', true);
  end if;
  perform gimmi_crowd.hush(v_deal, p_user);
  return public.hochu_crowd_finalize_internal_v215(v_deal);
end $function$;
revoke all on function gimmi_crowd.step_out(uuid, uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
-- Ответ покупателя окончательный. Единственное исключение — «согласен» → «отказ» внутри gimmi_crowd.step_out.
select pg_temp.patch('public.hochu_crowd_confirmation_immutable_v214()', 'THEN RETURN OLD;END IF;',
  'THEN RETURN OLD;END IF;
  IF TG_OP=''UPDATE'' AND OLD.decision=''confirmed'' AND NEW.decision=''declined''
     AND pg_catalog.current_setting(''gimmi.crowd_step_out'',true)=OLD.deal_id::text||'':''||OLD.buyer_id::text
     AND pg_catalog.to_jsonb(NEW)-''decision''-''responded_at''=pg_catalog.to_jsonb(OLD)-''decision''-''responded_at'' THEN RETURN NEW;END IF;');
select pg_temp.patch('public.hochu_crowd_membership_v200(uuid,boolean)',
  E'    DELETE FROM public.hochu_crowd_members_v200\n', E'    PERFORM gimmi_crowd.step_out(p_campaign_id, v_uid);  -- п. 839\n    DELETE FROM public.hochu_crowd_members_v200\n');
select pg_temp.patch('gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200)',
  'when auth.uid() is null then ''{}''::jsonb',
  'when auth.uid() is null then jsonb_build_object(''aside'', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status = ''confirming''))');
select pg_temp.patch('gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200)',
  '''needs_reply'', gimmi_crowd.needs_reply(',
  '''aside'', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in (''confirming'', ''completed'') and d.seller_id <> auth.uid()
          and not exists (select 1 from public.hochu_crowd_deal_buyers_v214 b where b.deal_id = d.id and b.buyer_id = auth.uid())),
      ''bought'', exists (select 1 from public.hochu_crowd_deals_v210 d join public.hochu_crowd_confirmations_v210 k on k.deal_id = d.id and k.buyer_id = auth.uid() and k.decision = ''confirmed''
          where d.campaign_id = c.id and d.status = ''completed''),
      ''needs_reply'', gimmi_crowd.needs_reply(');
select pg_temp.patch('gimmi_crowd.notify(jsonb)',
  E'    if not v_closed then\n      if gimmi_crowd.tell(d.seller_id,',
  E'    -- п. 841: вступили, когда подтверждение уже шло. Не состоялась — они обычные участники, писать не о чем.
    if d.status = ''completed'' then
      for b in select m.buyer_id from public.hochu_crowd_members_v200 m where m.campaign_id = c.id and m.buyer_id <> d.seller_id
                 and not exists (select 1 from public.hochu_crowd_deal_buyers_v214 x where x.deal_id = d.id and x.buyer_id = m.buyer_id) loop
        if gimmi_crowd.tell(b.buyer_id, ''Совместная покупка прошла без тебя: '' || c.title,
          ''Её подтвердили те, кто был в группе раньше. Собрать ещё одну? Кнопка — на странице группы.'', c.id, d.id, ''done'') then v_sent := v_sent + 1; end if;
      end loop;
    end if;\n    if not v_closed then\n      if gimmi_crowd.tell(d.seller_id,');
