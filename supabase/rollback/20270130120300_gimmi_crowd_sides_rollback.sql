-- Откат 20270130120300_gimmi_crowd_sides.sql. Группы, которые модератор скрыл, снова станут видны — перед откатом проверь их список
-- (select id, title from public.hochu_crowd_campaigns_v200 where hidden_at is not null). Группы ушедших организаторов (creator_id пуст)
-- прежний код хранить не умеет: пока они есть, откат остановится и ничего не изменит.
set lock_timeout = '5s';
do $check$ begin
  if exists (select 1 from public.hochu_crowd_campaigns_v200 where creator_id is null) then
    raise exception 'Откат остановлен: есть покупки ушедших организаторов (creator_id пуст). Реши с владельцем, что с ними делать';
  end if;
end $check$;
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) > 0 then execute replace(v_def, p_from, p_to); end if;
end $function$;
select pg_temp.back('gimmi_market.leave(uuid)', E'  -- п. 838: совместные покупки с другими сторонами остаются у них\n  begin\n    perform gimmi_crowd.departed(p_user);\n  exception when others then\n    perform gimmi_ops_v151.alert(''crowd_leave'', ''Совместная покупка ушедшего организатора не сохранилась'', ''Удаление аккаунта продолжено. Ошибка: '' || left(sqlerrm, 200));\n  end;\n  for d in\n    select x.id, x.request_id, x.status,',
  E'  for d in\n    select x.id, x.request_id, x.status,');
select pg_temp.back('public.gimmi_report_review(uuid,uuid[])', 'or x.target_id in (select t.id from gimi_meet_private.meets t where t.author_id = v_author)
                     or x.target_id in (select g.id from public.hochu_crowd_campaigns_v200 g where g.creator_id = v_author)',
  'or x.target_id in (select t.id from gimi_meet_private.meets t where t.author_id = v_author)');
select pg_temp.back('public.gimmi_report_review(uuid,uuid[])', '''seller'', ''meet'', ''crowd'') then',
  '''seller'', ''meet'') then');
select pg_temp.back('public.gimmi_moderation_card(text,uuid)', E'  elsif v_kind = ''crowd'' then  -- п. 838\n    select jsonb_build_object(''author_id'', c.creator_id, ''title'', c.title, ''hidden'', c.hidden_at is not null,\n             ''deal'', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in (''confirming'', ''completed'')),\n             ''text'', pg_catalog.concat_ws(E''\\n'', nullif(pg_catalog.left(c.description, 1000), ''''), (select pg_catalog.string_agg(''Продавец: '' || gimmi_market.rub(b.unit_price) || '' за штуку'' || coalesce('' — '' || nullif(b.details, ''''), ''''), E''\\n'' order by b.unit_price)\n               from public.hochu_crowd_bids_v200 b where b.campaign_id = c.id), case when cardinality(c.image_paths) > 0 then ''Фото: '' || cardinality(c.image_paths) || '' — на странице группы'' end)) into v\n      from public.hochu_crowd_campaigns_v200 c where c.id = v_id;\n  elsif v_kind = ''meet'' then  -- п. 837\n',
  E'  elsif v_kind = ''meet'' then  -- п. 837\n');
select pg_temp.back('gimmi_moderation.hidden_by_staff(text,uuid)', E'      when ''crowd'' then exists (select 1 from public.hochu_crowd_campaigns_v200 c where c.id = p_id and c.hidden_at is not null)\n      when ''meet'' then',
  E'      when ''meet'' then');
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)', E'gimmi_organizer_out(p_target, true); end if;  -- п. 837\n      if not v_again then perform gimmi_crowd.organizer_out(p_target); end if;  -- п. 838\n',
  E'gimmi_organizer_out(p_target, true); end if;  -- п. 837\n');
select pg_temp.back('gimmi_moderation.apply(text,uuid,boolean,text,text,text)', E'  elsif p_kind = ''crowd'' then  -- п. 838\n    select h.author, h.title into v_user, v_name from gimmi_crowd.hide_group(p_target, p_hide, p_rule, v_reason) h;\n\n  elsif p_kind = ''user'' then\n',
  E'  elsif p_kind = ''user'' then\n');
select pg_temp.back('gimmi_crowd.notify(jsonb)', 'case when c.ends_at > now() and not gimmi_crowd.organizer_gone(c.creator_id) then ''. Группа набирает дальше — ',
  'case when c.ends_at > now() then ''. Группа набирает дальше — ');
select pg_temp.back('gimmi_crowd.notify(jsonb)', 'v_next := case when gimmi_crowd.organizer_gone(c.creator_id) then ''Организатор недоступен, поэтому группа закрыта.'' when c.ends_at > now()',
  'v_next := case when c.ends_at > now()');
select pg_temp.back('gimmi_crowd.end_due()', 'where x.status = ''open'' and x.hidden_at is null and x.ends_at <= now()',
  'where x.status = ''open'' and x.ends_at <= now()');
select pg_temp.back('public.hochu_crowd_auto_open_internal_v212(uuid)', 'if v_campaign.status <> ''open'' or v_campaign.hidden_at is not null or',
  'if v_campaign.status <> ''open'' or');
select pg_temp.back('public.hochu_crowd_membership_v200(uuid,boolean)', E'    IF v_campaign.hidden_at IS NOT NULL THEN  -- п. 838\n      RAISE EXCEPTION ''Группа скрыта модератором'' USING ERRCODE = ''42501'';\n    END IF;\n\n    -- Новая проверка: только при вступлении\n',
  E'    -- Новая проверка: только при вступлении\n');
select pg_temp.back('public.hochu_crowd_bid_v200(uuid,integer,numeric,text)', E'  if v_campaign.hidden_at is not null then raise exception ''Группа скрыта модератором'' using errcode = ''42501''; end if;  -- п. 838\n  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign_id and d.status = ''completed'') then\n',
  E'  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign_id and d.status = ''completed'') then\n');
select pg_temp.back('public.hochu_crowd_open_deal_v211(uuid)', E'  if v_campaign.hidden_at is not null then raise exception ''Группа скрыта модератором'' using errcode = ''42501''; end if;  -- п. 838\n  -- цену могли исправить, пока ждали замок группы\n',
  E'  -- цену могли исправить, пока ждали замок группы\n');
select pg_temp.back('public.hochu_crowd_open_deal_v211(uuid)', 'v_state = ''low'' and v_campaign.creator_id is distinct from v_uid then',
  'v_state = ''low'' and v_campaign.creator_id <> v_uid then');
select pg_temp.back('public.hochu_crowd_open_deal_v211(uuid)', 'and not (coalesce(v_campaign.creator_id = v_uid, false) and v_state = ''low'')',
  'and not (v_campaign.creator_id = v_uid and v_state = ''low'')');
select pg_temp.back('public.gimmi_crowd_extend(uuid)', 'if not found or c.creator_id is distinct from v then',
  'if not found or c.creator_id <> v then');
select pg_temp.back('public.gimi_wish_match_v117(text,jsonb)', 'visible(c) or c.creator_id is distinct from a then',
  'visible(c) or c.creator_id <> a then');
select pg_temp.back('public.gimi_crowd_delivery_v117(text,jsonb)', 'v_creator := coalesce(a is not null and c.creator_id = a, false);',
  'v_creator := a is not null and c.creator_id = a;');
select pg_temp.back('gimmi_crowd.deal_extra(uuid,uuid)', '''buyers'', case when d.status = ''completed'' and d.seller_id = p_viewer then coalesce((
        select jsonb_agg(case when k.buyer_id = (select c.creator_id from public.hochu_crowd_campaigns_v200 c where c.id = d.campaign_id) and gimmi_crowd.organizer_gone(k.buyer_id)
          then jsonb_build_object(''name'', ''Организатор недоступен'', ''out'', true)
          else jsonb_build_object(''id'', k.buyer_id, ''name'', coalesce(nullif(btrim(p.display_name), ''''), ''Покупатель'')) end order by k.responded_at)',
  '''buyers'', case when d.status = ''completed'' and d.seller_id = p_viewer then coalesce((
        select jsonb_agg(jsonb_build_object(''id'', k.buyer_id, ''name'', coalesce(nullif(btrim(p.display_name), ''''), ''Покупатель'')) order by k.responded_at)');
select pg_temp.back('gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200)', 'jsonb_build_object(''organizer_out'', c.creator_id is distinct from auth.uid() and (gimmi_crowd.organizer_gone(c.creator_id) or hochu_workspace_private.blocked(auth.uid(), c.creator_id)),
      ''hidden'', c.hidden_at is not null,
      ''hold'', case when c.hidden_at is not null and c.creator_id = auth.uid() then jsonb_build_object(''at'', c.hidden_at, ''reason'', c.hidden_reason,
        ''rule'', (select r.title from gimmi_moderation.rules r where r.code = c.hidden_rule)) end,
      ''needs_reply'',',
  'jsonb_build_object(''needs_reply'',');
CREATE OR REPLACE FUNCTION hochu_crowd_media_private.visible(c public.hochu_crowd_campaigns_v200)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select c.id is not null and exists(select 1 from auth.users where id=c.creator_id) and not exists(select 1 from public.hochu_suspensions where user_id=c.creator_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=c.creator_id) and (auth.uid() is null or c.creator_id=auth.uid() or not hochu_workspace_private.blocked(auth.uid(),c.creator_id))
 and (not exists(select 1 from gimmi_v151_stars.stars s where s.campaign_id=c.id)
      or exists(select 1 from gimmi_v151_stars.members m join gimmi_v151_stars.stars s on s.id=m.star_id where s.campaign_id=c.id and m.buyer_id=auth.uid())
      or exists(select 1 from gimmi_v151_stars.offers o join gimmi_v151_stars.stars s on s.id=o.star_id where s.campaign_id=c.id and o.seller_id=auth.uid())
      or coalesce(public.hochu_is_admin(), false))
$function$;
drop function gimmi_crowd.hide_group(uuid, boolean, text, text);
drop function gimmi_crowd.departed(uuid);
drop function gimmi_crowd.organizer_out(uuid);
drop function gimmi_crowd.organizer_gone(uuid);
drop function gimmi_crowd.side(uuid, uuid);
delete from gimmi_crowd.notice_links where stage in ('organizer', 'hidden');
alter table gimmi_crowd.notice_links drop constraint notice_links_stage_check,
  add constraint notice_links_stage_check check (stage in ('opened', 'opened_seller', 'remind', 'done', 'price', 'closed', 'ready', 'ended', 'late'));
alter table public.hochu_crowd_campaigns_v200 alter column creator_id set not null, drop column hidden_at, drop column hidden_rule, drop column hidden_reason;
comment on column public.hochu_crowd_campaigns_v200.creator_id is null;
