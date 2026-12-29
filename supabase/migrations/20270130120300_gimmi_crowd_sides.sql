-- Аудит 164.3.118, п. 838: стороны совместной покупки видят её всегда.
-- Раньше ограничили организатора, он удалил аккаунт или попал в чёрный список участника — и группа исчезала у всех: ни цены,
-- ни продавца, ни связи, хотя договариваются не с организатором, а с продавцом. Теперь:
--   • участники и продавец идущего подтверждения или состоявшейся покупки открывают страницу группы всегда (gimmi_crowd.side);
--     посторонним скрытая группа по-прежнему не видна;
--   • сторонам — одно сообщение «Организатор группы недоступен», имя ушедшего организатора продавцу не показываем;
--   • организатор удалил аккаунт — покупка остаётся у остальных: без него самого, его описания, фото и общей точки;
--   • отдельная мера модератора «Скрыть группу» — для всех, кроме автора: иначе группу мошенника показывали бы и дальше.
set local lock_timeout = '2s';

alter table public.hochu_crowd_campaigns_v200
  alter column creator_id drop not null,
  add column hidden_at timestamptz,
  add column hidden_rule text constraint crowd_hidden_rule_check check (char_length(hidden_rule) <= 40),
  add column hidden_reason text constraint crowd_hidden_reason_check check (char_length(hidden_reason) <= 500);
comment on column public.hochu_crowd_campaigns_v200.creator_id is 'П. 838: пусто — организатор удалил аккаунт, покупка сохранена для остальных сторон';
comment on column public.hochu_crowd_campaigns_v200.hidden_at is 'П. 838: когда модератор скрыл группу; пусто — не скрыта';
alter table gimmi_crowd.notice_links drop constraint notice_links_stage_check,
  add constraint notice_links_stage_check check (stage in ('opened', 'opened_seller', 'remind', 'done', 'price', 'closed', 'ready', 'ended', 'late', 'organizer', 'hidden'));

-- Сторона покупки: продавец или человек из состава подтверждения, пока оно идёт или уже состоялось.
create function gimmi_crowd.side(p_campaign uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select p_user is not null and exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign and d.status in ('confirming', 'completed')
    and (d.seller_id = p_user or exists (select 1 from public.hochu_crowd_deal_buyers_v214 b where b.deal_id = d.id and b.buyer_id = p_user)))
$function$;
-- Организатор недоступен всем: удалил аккаунт (или удаляет) либо ограничен.
create function gimmi_crowd.organizer_gone(p_creator uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select p_creator is null or exists (select 1 from public.hochu_suspensions s where s.user_id = p_creator)
      or exists (select 1 from hochu_deletion_private.markers m where m.user_id = p_creator)
$function$;

create or replace function hochu_crowd_media_private.visible(c public.hochu_crowd_campaigns_v200)
returns boolean language sql stable security definer set search_path = '' as $function$
select c.id is not null
 and (c.hidden_at is null or coalesce(c.creator_id=auth.uid(),false) or coalesce(public.hochu_is_admin(),false))
 and (gimmi_crowd.side(c.id,auth.uid()) or (
  exists(select 1 from auth.users where id=c.creator_id) and not exists(select 1 from public.hochu_suspensions where user_id=c.creator_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=c.creator_id) and (auth.uid() is null or c.creator_id=auth.uid() or not hochu_workspace_private.blocked(auth.uid(),c.creator_id))
  and (not exists(select 1 from gimmi_v151_stars.stars s where s.campaign_id=c.id)
      or exists(select 1 from gimmi_v151_stars.members m join gimmi_v151_stars.stars s on s.id=m.star_id where s.campaign_id=c.id and m.buyer_id=auth.uid())
      or exists(select 1 from gimmi_v151_stars.offers o join gimmi_v151_stars.stars s on s.id=o.star_id where s.campaign_id=c.id and o.seller_id=auth.uid())
      or coalesce(public.hochu_is_admin(), false))))
$function$;

-- Организатор ушёл: одно сообщение каждой стороне. Давно состоявшиеся покупки (больше 30 дней) не тревожим.
create function gimmi_crowd.organizer_out(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare d record; b record; n integer := 0; v_going boolean;
begin
  for d in select x.id, x.campaign_id, x.seller_id, x.status, x.confirmation_deadline, c.title from public.hochu_crowd_deals_v210 x
             join public.hochu_crowd_campaigns_v200 c on c.id = x.campaign_id
            where c.creator_id = p_user and c.hidden_at is null and not gimmi_v151_stars.is_star(c.id)
              and (x.status = 'confirming' or x.status = 'completed' and x.updated_at > now() - interval '30 days') loop
    v_going := d.status = 'confirming';
    for b in select y.buyer_id as id, false as seller from public.hochu_crowd_deal_buyers_v214 y where y.deal_id = d.id and y.buyer_id <> p_user
                and (v_going or exists (select 1 from public.hochu_crowd_confirmations_v210 k where k.deal_id = d.id and k.buyer_id = y.buyer_id and k.decision = 'confirmed'))
             union all select d.seller_id, true where d.seller_id <> p_user loop
      if gimmi_crowd.tell(b.id, 'Организатор группы недоступен', '«' || d.title || '»: '
        || case when v_going then 'подтверждение продолжается до ' || gimmi_crowd.when_text(d.confirmation_deadline) || ', условия прежние.'
                else 'покупка остаётся в силе — договаривайся ' || case when b.seller then 'с покупателями.' else 'с продавцом.' end end, d.campaign_id, d.id, 'organizer') then n := n + 1; end if;
    end loop;
  end loop;
  return n;
end $function$;

-- Организатор удаляет аккаунт: покупка, в которой есть другие стороны, остаётся им. Своё он забирает с собой.
create function gimmi_crowd.departed(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_ids uuid[];
begin
  select coalesce(array_agg(c.id), '{}') into v_ids from public.hochu_crowd_campaigns_v200 c
   where c.creator_id = p_user and exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in ('confirming', 'completed') and d.seller_id <> p_user
     and exists (select 1 from public.hochu_crowd_deal_buyers_v214 b where b.deal_id = d.id and b.buyer_id <> p_user));
  perform gimmi_crowd.organizer_out(p_user);
  delete from gimi_v117_private.delivery_points p where p.campaign_id = any (v_ids);
  update gimi_v117_private.delivery_choices h set method = 'undecided', point_version = null, updated_at = clock_timestamp() where h.campaign_id = any (v_ids) and h.method = 'pickup';
  update public.hochu_crowd_campaigns_v200 c set creator_id = null, status = 'closed', description = '', image_paths = '{}' where c.id = any (v_ids);
  return cardinality(v_ids);
end $function$;

-- Мера модератора к группе; возвращает автора и название — для журнала.
create function gimmi_crowd.hide_group(p_campaign uuid, p_hide boolean, p_rule text, p_reason text, out author uuid, out title text)
language plpgsql security definer set search_path = '' as $function$
declare c public.hochu_crowd_campaigns_v200; b record; v_rule text; v_deal uuid; v_since timestamptz := clock_timestamp();
begin
  select * into c from public.hochu_crowd_campaigns_v200 x where x.id = p_campaign for update;
  if c.id is null or gimmi_v151_stars.is_star(c.id) then raise exception 'Группа не найдена' using errcode = 'P0002'; end if;
  if (c.hidden_at is not null) = p_hide then raise exception '%', case when p_hide then 'Группа уже скрыта' else 'Группа уже видна' end; end if;
  author := c.creator_id; title := c.title;
  if p_hide then
    -- идущее подтверждение отменяется: ответить на закрытой странице нельзя
    update public.hochu_crowd_deals_v210 d set status = 'cancelled', updated_at = now() where d.campaign_id = c.id and d.status = 'confirming' returning d.id into v_deal;
    if v_deal is not null then perform gimmi_crowd.hush(v_deal, null); end if;
  end if;
  update public.hochu_crowd_campaigns_v200 x set hidden_at = case when p_hide then now() end, hidden_rule = case when p_hide then p_rule end, hidden_reason = case when p_hide then nullif(p_reason, '') end where x.id = c.id;
  select r.title into v_rule from gimmi_moderation.rules r where r.code = p_rule;
  perform gimmi_crowd.tell_once(c.creator_id, case when p_hide then 'Совместная покупка скрыта модератором' else 'Совместная покупка снова видна' end, '«' || left(c.title, 80) || '». '
    || case when p_hide then coalesce('Нарушен пункт: ' || v_rule || '. ', '') || coalesce('Пояснение модератора: ' || nullif(p_reason, '') || case when p_reason ~ '[.!?…]$' then ' ' else '. ' end, '') || 'Возразить можно на странице группы.'
            else 'Модератор отменил прежнее решение.' end, c.id, 'hidden', null, v_since);
  for b in select m.buyer_id as id from public.hochu_crowd_members_v200 m where m.campaign_id = c.id
           union select x.seller_id from public.hochu_crowd_bids_v200 x where x.campaign_id = c.id and x.closed_at is null loop
    if b.id is not distinct from c.creator_id then continue; end if;
    perform gimmi_crowd.tell_once(b.id, case when p_hide then 'Совместная покупка приостановлена' else 'Совместная покупка снова открыта' end, '«' || c.title || '»: '
      || case when p_hide then 'модератор скрыл группу.' || case when v_deal is not null then ' Подтверждение отменено.' else '' end || ' Не переводи деньги. Если уже перевёл или договорился — напиши в «Поддержку».'
              else 'модератор вернул группу.' end, c.id, 'hidden', null, v_since);
  end loop;
end $function$;
revoke all on function gimmi_crowd.side(uuid, uuid), gimmi_crowd.organizer_gone(uuid), gimmi_crowd.organizer_out(uuid), gimmi_crowd.departed(uuid), gimmi_crowd.hide_group(uuid, boolean, text, text) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
-- Страница и списки.
select pg_temp.patch('gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200)',
  'jsonb_build_object(''needs_reply'',',
  'jsonb_build_object(''organizer_out'', c.creator_id is distinct from auth.uid() and (gimmi_crowd.organizer_gone(c.creator_id) or hochu_workspace_private.blocked(auth.uid(), c.creator_id)),
      ''hidden'', c.hidden_at is not null,
      ''hold'', case when c.hidden_at is not null and c.creator_id = auth.uid() then jsonb_build_object(''at'', c.hidden_at, ''reason'', c.hidden_reason,
        ''rule'', (select r.title from gimmi_moderation.rules r where r.code = c.hidden_rule)) end,
      ''needs_reply'',');
select pg_temp.patch('gimmi_crowd.deal_extra(uuid,uuid)',
  '''buyers'', case when d.status = ''completed'' and d.seller_id = p_viewer then coalesce((
        select jsonb_agg(jsonb_build_object(''id'', k.buyer_id, ''name'', coalesce(nullif(btrim(p.display_name), ''''), ''Покупатель'')) order by k.responded_at)',
  '''buyers'', case when d.status = ''completed'' and d.seller_id = p_viewer then coalesce((
        select jsonb_agg(case when k.buyer_id = (select c.creator_id from public.hochu_crowd_campaigns_v200 c where c.id = d.campaign_id) and gimmi_crowd.organizer_gone(k.buyer_id)
          then jsonb_build_object(''name'', ''Организатор недоступен'', ''out'', true)
          else jsonb_build_object(''id'', k.buyer_id, ''name'', coalesce(nullif(btrim(p.display_name), ''''), ''Покупатель'')) end order by k.responded_at)');

-- Организатора может не быть: проверки «это организатор?» не должны проходить на пустом значении.
select pg_temp.patch('public.gimi_crowd_delivery_v117(text,jsonb)', 'v_creator := a is not null and c.creator_id = a;', 'v_creator := coalesce(a is not null and c.creator_id = a, false);');
select pg_temp.patch('public.gimi_wish_match_v117(text,jsonb)', 'visible(c) or c.creator_id <> a then', 'visible(c) or c.creator_id is distinct from a then');
select pg_temp.patch('public.gimmi_crowd_extend(uuid)', 'if not found or c.creator_id <> v then', 'if not found or c.creator_id is distinct from v then');
select pg_temp.patch('public.hochu_crowd_open_deal_v211(uuid)', 'and not (v_campaign.creator_id = v_uid and v_state = ''low'')', 'and not (coalesce(v_campaign.creator_id = v_uid, false) and v_state = ''low'')');
select pg_temp.patch('public.hochu_crowd_open_deal_v211(uuid)', 'v_state = ''low'' and v_campaign.creator_id <> v_uid then', 'v_state = ''low'' and v_campaign.creator_id is distinct from v_uid then');

-- Скрытая группа ничего нового не принимает.
select pg_temp.patch('public.hochu_crowd_open_deal_v211(uuid)',
  E'  -- цену могли исправить, пока ждали замок группы\n', E'  if v_campaign.hidden_at is not null then raise exception ''Группа скрыта модератором'' using errcode = ''42501''; end if;  -- п. 838\n  -- цену могли исправить, пока ждали замок группы\n');
select pg_temp.patch('public.hochu_crowd_bid_v200(uuid,integer,numeric,text)',
  E'  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign_id and d.status = ''completed'') then\n',
  E'  if v_campaign.hidden_at is not null then raise exception ''Группа скрыта модератором'' using errcode = ''42501''; end if;  -- п. 838\n  if exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = p_campaign_id and d.status = ''completed'') then\n');
select pg_temp.patch('public.hochu_crowd_membership_v200(uuid,boolean)',
  E'    -- Новая проверка: только при вступлении\n', E'    IF v_campaign.hidden_at IS NOT NULL THEN  -- п. 838\n      RAISE EXCEPTION ''Группа скрыта модератором'' USING ERRCODE = ''42501'';\n    END IF;\n\n    -- Новая проверка: только при вступлении\n');
select pg_temp.patch('public.hochu_crowd_auto_open_internal_v212(uuid)', 'if v_campaign.status <> ''open'' or', 'if v_campaign.status <> ''open'' or v_campaign.hidden_at is not null or');
select pg_temp.patch('gimmi_crowd.end_due()', 'where x.status = ''open'' and x.ends_at <= now()', 'where x.status = ''open'' and x.hidden_at is null and x.ends_at <= now()');

-- Итог подтверждения, когда организатора уже нет.
select pg_temp.patch('gimmi_crowd.notify(jsonb)', 'v_next := case when c.ends_at > now()',
  'v_next := case when gimmi_crowd.organizer_gone(c.creator_id) then ''Организатор недоступен, поэтому группа закрыта.'' when c.ends_at > now()');
select pg_temp.patch('gimmi_crowd.notify(jsonb)', 'case when c.ends_at > now() then ''. Группа набирает дальше — ', 'case when c.ends_at > now() and not gimmi_crowd.organizer_gone(c.creator_id) then ''. Группа набирает дальше — ');

-- Модератор и удаление аккаунта.
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  E'  elsif p_kind = ''user'' then\n',
  E'  elsif p_kind = ''crowd'' then  -- п. 838\n    select h.author, h.title into v_user, v_name from gimmi_crowd.hide_group(p_target, p_hide, p_rule, v_reason) h;\n\n  elsif p_kind = ''user'' then\n');
select pg_temp.patch('gimmi_moderation.apply(text,uuid,boolean,text,text,text)',
  E'gimmi_organizer_out(p_target, true); end if;  -- п. 837\n',
  E'gimmi_organizer_out(p_target, true); end if;  -- п. 837\n      if not v_again then perform gimmi_crowd.organizer_out(p_target); end if;  -- п. 838\n');
select pg_temp.patch('gimmi_moderation.hidden_by_staff(text,uuid)',
  E'      when ''meet'' then', E'      when ''crowd'' then exists (select 1 from public.hochu_crowd_campaigns_v200 c where c.id = p_id and c.hidden_at is not null)\n      when ''meet'' then');
select pg_temp.patch('public.gimmi_moderation_card(text,uuid)',
  E'  elsif v_kind = ''meet'' then  -- п. 837\n',
  E'  elsif v_kind = ''crowd'' then  -- п. 838\n    select jsonb_build_object(''author_id'', c.creator_id, ''title'', c.title, ''hidden'', c.hidden_at is not null,\n             ''deal'', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status in (''confirming'', ''completed'')),\n             ''text'', pg_catalog.concat_ws(E''\\n'', nullif(pg_catalog.left(c.description, 1000), ''''), (select pg_catalog.string_agg(''Продавец: '' || gimmi_market.rub(b.unit_price) || '' за штуку'' || coalesce('' — '' || nullif(b.details, ''''), ''''), E''\\n'' order by b.unit_price)\n               from public.hochu_crowd_bids_v200 b where b.campaign_id = c.id), case when cardinality(c.image_paths) > 0 then ''Фото: '' || cardinality(c.image_paths) || '' — на странице группы'' end)) into v\n      from public.hochu_crowd_campaigns_v200 c where c.id = v_id;\n  elsif v_kind = ''meet'' then  -- п. 837\n');
select pg_temp.patch('public.gimmi_report_review(uuid,uuid[])', '''seller'', ''meet'') then', '''seller'', ''meet'', ''crowd'') then');
select pg_temp.patch('public.gimmi_report_review(uuid,uuid[])',
  'or x.target_id in (select t.id from gimi_meet_private.meets t where t.author_id = v_author)',
  'or x.target_id in (select t.id from gimi_meet_private.meets t where t.author_id = v_author)
                     or x.target_id in (select g.id from public.hochu_crowd_campaigns_v200 g where g.creator_id = v_author)');
select pg_temp.patch('gimmi_market.leave(uuid)',
  E'  for d in\n    select x.id, x.request_id, x.status,',
  E'  -- п. 838: совместные покупки с другими сторонами остаются у них\n  begin\n    perform gimmi_crowd.departed(p_user);\n  exception when others then\n    perform gimmi_ops_v151.alert(''crowd_leave'', ''Совместная покупка ушедшего организатора не сохранилась'', ''Удаление аккаунта продолжено. Ошибка: '' || left(sqlerrm, 200));\n  end;\n  for d in\n    select x.id, x.request_id, x.status,');
