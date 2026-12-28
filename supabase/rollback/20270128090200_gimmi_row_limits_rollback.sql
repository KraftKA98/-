-- Откат 20270128090200_gimmi_row_limits: пределы частоты снимаются, функции возвращаются в прежний вид. Записи не меняются.

drop trigger if exists zy_reopen_limit on public.requests;
drop trigger if exists limit_rows on gimmi_v157_private.consents;
drop trigger if exists limit_rows on gimmi_pure.consent;
drop trigger if exists limit_rows on gimi_meet_private.next_subs;
drop trigger if exists limit_rows on hochu_auction_private.bid_marks;

CREATE OR REPLACE FUNCTION public.gimmi_consent_revoke()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid(); v_n integer;
begin
  if v is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  update gimmi_v157_private.consents set revoked_at = clock_timestamp()
   where user_id = v and doc in ('consent', 'publicity') and revoked_at is null;
  get diagnostics v_n = row_count;
  update gimmi_v157_private.publicity set photo_guests = false, seo = false, updated_at = now() where user_id = v;
  if v_n > 0 then
    insert into public.notifications (recipient_id, title, body)
    select s.user_id, 'Отзыв согласия на обработку данных',
           'Пользователь отозвал согласие. Запись — в журнале согласий (отметка отзыва). Проверь основания обработки в течение 30 дней.'
      from (select user_id from public.hochu_owners union select user_id from public.hochu_admins) s
     where s.user_id <> v;
  end if;
  return v_n;
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_publicity_save(p_photo_guests boolean, p_seo boolean, p_revision date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_photo_guests is null or p_seo is null then raise exception 'Нужны оба значения' using errcode = '22023'; end if;
  if not exists (select 1 from gimmi_v157_private.doc_revisions where doc='publicity' and revision=p_revision) then
    raise exception 'Редакция изменилась. Обнови страницу и проверь условия.' using errcode='22023';
  end if;
  insert into gimmi_v157_private.publicity as p (user_id, photo_guests, seo) values (v, p_photo_guests, p_seo)
  on conflict (user_id) do update set photo_guests = excluded.photo_guests, seo = excluded.seo, updated_at = now();
  update gimmi_v157_private.consents set revoked_at=clock_timestamp()
    where user_id=v and doc='publicity' and revoked_at is null;
  -- Каждое изменение — запись в журнале: что разрешено, что запрещено, когда.
  perform gimmi_v157_private.record_consents(v, array['publicity'], 'profile',
    pg_catalog.jsonb_build_object('seo_opt_in', p_seo, 'решение', case when p_seo or p_photo_guests then 'выбор' else 'отказ' end, 'фото профиля гостям', p_photo_guests, 'желания на страницах для поисковиков', p_seo));
  if not (p_seo or p_photo_guests) then
    update gimmi_v157_private.consents set revoked_at=clock_timestamp()
      where user_id=v and doc='publicity' and revoked_at is null;
  end if;
  return public.gimmi_publicity_v157();
end $function$;

CREATE OR REPLACE FUNCTION hochu_social_private.business(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid();v_shop uuid;v_id uuid;v_user uuid;v_level integer;v_body text;v_products jsonb;v_result jsonb;v_row record;v_item jsonb;
begin
 if p_action='plans' then return jsonb_build_object('level',hochu_social_private.plan(v_actor),'license',(select to_jsonb(l)-'granted_by' from hochu_social_private.licenses l where user_id=v_actor),'billing_enabled',false,'prices_are_proposals',true,'free',0,'pro',990,'business',3990);end if;
 if p_action='license_history' then return coalesce((select jsonb_agg(x) from(select plan,valid_until,reason,created_at from hochu_social_private.license_events where user_id=v_actor order by created_at desc limit 100)x),'[]'::jsonb);end if;
 if p_action='plan_request' then
  if p_data->>'plan' not in ('pro','business') or char_length(coalesce(p_data->>'note',''))>500 then raise exception 'Проверь заявку';end if;
  if exists(select 1 from hochu_social_private.plan_requests where user_id=v_actor and status='pending') then raise exception 'Заявка уже ожидает обработки';end if;
  insert into hochu_social_private.plan_requests(user_id,plan,note) values(v_actor,p_data->>'plan',coalesce(p_data->>'note',''));
  perform gimmi_outbox.tell(o.user_id,'owner',null,'Новая заявка на тариф','Продавец просит тариф '||case p_data->>'plan' when 'pro' then 'PRO' else 'Business' end||'. Открой «Заявки на тариф» в панели владельца.') from public.hochu_owners o where o.user_id<>v_actor;
  return '{}'::jsonb;
 elsif p_action in ('plan_queue','license_grant') then
  if not public.hochu_is_owner_v11() or not public.hochu_account_active_v10() then raise exception 'Доступ владельцу площадки' using errcode='42501';end if;
  if p_action='license_grant' then
   if p_data->>'plan' not in ('free','pro','business') or (p_data->>'days')::integer not between 1 and 365 or char_length(btrim(coalesce(p_data->>'reason',''))) not between 10 and 500 then raise exception 'Укажи тариф, срок 1–365 дней и основание';end if;
   v_user:=(p_data->>'user_id')::uuid;insert into hochu_social_private.licenses(user_id,plan,valid_until,granted_by,reason) values(v_user,p_data->>'plan',clock_timestamp()+make_interval(days=>(p_data->>'days')::integer),v_actor,p_data->>'reason') on conflict(user_id) do update set plan=excluded.plan,valid_until=excluded.valid_until,granted_by=v_actor,reason=excluded.reason;
   insert into hochu_social_private.license_events(user_id,plan,valid_until,granted_by,reason) select user_id,plan,valid_until,v_actor,reason from hochu_social_private.licenses where user_id=v_user;
   update hochu_social_private.plan_requests set status='approved' where user_id=v_user and status='pending';
   perform gimmi_outbox.tell(v_user,'plan',null,'Тариф включён','Тариф «'||case p_data->>'plan' when 'pro' then 'PRO' when 'business' then 'Business' else 'Бесплатный' end||'» действует до '||gimmi_market.day_text(clock_timestamp()+make_interval(days=>(p_data->>'days')::integer))||'. Инструменты — в кабинете продавца.');
   return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.user_id,p.display_name as name,r.plan,r.note,r.created_at from hochu_social_private.plan_requests r join public.profiles p on p.id=r.user_id where r.status='pending' order by r.created_at limit 100)x),'[]'::jsonb);
 elsif p_action='qualification_get' then
  v_id:=(p_data->>'request_id')::uuid;if not exists(select 1 from public.requests where id=v_id and buyer_id=v_actor) then raise exception 'Нет доступа' using errcode='42501';end if;
  return coalesce((select to_jsonb(q)-'request_id' from hochu_social_private.qualification q where request_id=v_id),'{"leads_enabled":false,"ai_enabled":false,"contact":""}'::jsonb);
 elsif p_action='qualification_set' then
  v_id:=(p_data->>'request_id')::uuid;if not exists(select 1 from public.requests where id=v_id and buyer_id=v_actor and status='open' and not is_hidden) then raise exception 'Нет доступа' using errcode='42501';end if;
  if nullif(p_data->>'deadline','')::date<current_date or nullif(p_data->>'deadline','')::date>current_date+365 then raise exception 'Срок покупки — не более года';end if;
  insert into hochu_social_private.qualification(request_id,deadline,leads_enabled,ai_enabled,contact) values(v_id,nullif(p_data->>'deadline','')::date,coalesce((p_data->>'leads_enabled')::boolean,false),coalesce((p_data->>'ai_enabled')::boolean,false),coalesce(p_data->>'contact','')) on conflict(request_id) do update set deadline=excluded.deadline,leads_enabled=excluded.leads_enabled,ai_enabled=excluded.ai_enabled,contact=excluded.contact;return '{}'::jsonb;
 elsif p_action='contact_inbox' then
  return coalesce((select jsonb_agg(x) from(select l.shop_id,l.request_id,l.contact_status,s.name as shop_name,r.title from hochu_social_private.lead_access l join public.requests r on r.id=l.request_id join hochu_growth_private.shops s on s.id=l.shop_id where r.buyer_id=v_actor order by l.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action='contact_review' then
  v_shop:=(p_data->>'shop_id')::uuid;v_id:=(p_data->>'request_id')::uuid;
  if not exists(select 1 from public.requests where id=v_id and buyer_id=v_actor) then raise exception 'Нет доступа' using errcode='42501';end if;
  update hochu_social_private.lead_access set contact_status=case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'declined' end where shop_id=v_shop and request_id=v_id
   and contact_status is distinct from case when coalesce((p_data->>'approve')::boolean,false) then 'approved' else 'declined' end;
  if found then perform gimmi_outbox.tell(s.owner_id,'lead',v_shop,case when coalesce((p_data->>'approve')::boolean,false) then 'Покупатель открыл контакты' else 'Покупатель не стал показывать контакты' end,
   case when coalesce((p_data->>'approve')::boolean,false) then 'Контакты — в «Квалифицированных заявках» магазина «'||left(s.name,80)||'».' else 'Запрос магазина «'||left(s.name,80)||'» отклонён. Написать покупателю можно через предложение.' end,v_id)
   from hochu_growth_private.shops s where s.id=v_shop;end if;
  return '{}'::jsonb;
 elsif p_action in ('recurring_list','recurring_save','recurring_delete') then
  if p_action='recurring_save' then
   if (select count(*) from hochu_social_private.recurring where buyer_id=v_actor)>=20 then raise exception 'До 20 регулярных желаний';end if;
   if not exists(select 1 from hochu_workspace_private.category_map where category=p_data->>'category') or (p_data->>'next_at')::timestamptz<now() then raise exception 'Выбери категорию и будущую дату';end if;
   insert into hochu_social_private.recurring(buyer_id,shop_id,title,category,city,budget,interval_days,next_at) values(v_actor,nullif(p_data->>'shop_id','')::uuid,p_data->>'title',p_data->>'category',p_data->>'city',(p_data->>'budget')::numeric,(p_data->>'interval_days')::integer,(p_data->>'next_at')::timestamptz);
  elsif p_action='recurring_delete' then delete from hochu_social_private.recurring where id=(p_data->>'id')::uuid and buyer_id=v_actor;end if;
  return coalesce((select jsonb_agg(x) from(select id,title,category,city,budget,interval_days,next_at,shop_id from hochu_social_private.recurring where buyer_id=v_actor order by next_at)x),'[]'::jsonb);
 elsif p_action='team_invitations' then
  return coalesce((select jsonb_agg(x) from(select t.shop_id,coalesce(t.asked_role,t.role) as role,t.status,s.name from hochu_social_private.team t join hochu_growth_private.shops s on s.id=t.shop_id where t.user_id=v_actor and (t.status='pending' or (t.status='active' and t.asked_role is not null)))x),'[]'::jsonb);
 elsif p_action='team_accept' then
  return public.gimmi_team('accept',p_data);
 elsif p_action='business_shops' then
  return coalesce((select jsonb_agg(x) from(select s.id,s.name,hochu_social_private.shop_role(s.id) as role,hochu_social_private.plan(s.owner_id) as level from hochu_growth_private.shops s where hochu_social_private.shop_role(s.id)>0 order by s.name)x),'[]'::jsonb);
 end if;
 v_shop:=nullif(p_data->>'shop_id','')::uuid;
 if v_shop is not null then
  if hochu_social_private.shop_role(v_shop)=0 then raise exception 'Нет доступа к магазину' using errcode='42501';end if;
  select hochu_social_private.plan(owner_id) into v_level from hochu_growth_private.shops where id=v_shop;
 end if;
 if p_action in ('team_get','team_invite','team_remove','tasks','task_save','task_update') then
  if v_level<2 then raise exception 'Нужен Business-доступ владельца магазина' using errcode='42501';end if;
  if p_action='team_invite' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Приглашает только владелец' using errcode='42501';end if;
   return public.gimmi_team('invite',p_data);
  elsif p_action='team_remove' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Удаляет только владелец' using errcode='42501';end if;
   update hochu_social_private.team set status='removed' where shop_id=v_shop and user_id=(p_data->>'user_id')::uuid;return '{}'::jsonb;
  elsif p_action='team_get' then
   return coalesce((select jsonb_agg(x) from(select t.user_id,p.display_name as name,t.role,t.status,t.asked_role,t.decided_at,(select count(*) from hochu_social_private.tasks tt where tt.shop_id=v_shop and tt.assignee_id=t.user_id) as assigned,(select count(*) from hochu_social_private.tasks tt join public.deals d on d.request_id=tt.request_id join hochu_growth_private.catalog_quotes cq on cq.offer_id=d.offer_id and cq.shop_id=tt.shop_id join hochu_growth_private.shops ss on ss.id=tt.shop_id and ss.owner_id=d.seller_id where tt.shop_id=v_shop and tt.assignee_id=t.user_id and d.status in ('selected','completed')) as won from hochu_social_private.team t join public.profiles p on p.id=t.user_id where t.shop_id=v_shop and (t.status='active' or hochu_social_private.shop_role(v_shop)=3) order by (t.status='active') desc,(t.status='pending') desc,t.created_at)x),'[]'::jsonb);
  elsif p_action='task_save' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Назначает владелец' using errcode='42501';end if;
   v_id:=(p_data->>'request_id')::uuid;v_user:=nullif(p_data->>'assignee_id','')::uuid;
   if v_user is not null and not exists(select 1 from hochu_social_private.team where shop_id=v_shop and user_id=v_user and status='active' and role='manager') then raise exception 'Выбери активного менеджера';end if;
   if not exists(select 1 from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled where r.id=v_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now())) then raise exception 'Нет согласия покупателя или желание не активно';end if;
   select t.assignee_id as was into v_row from hochu_social_private.tasks t where t.shop_id=v_shop and t.request_id=v_id;
   insert into hochu_social_private.tasks(shop_id,request_id,assignee_id,due_at) values(v_shop,v_id,v_user,nullif(p_data->>'due_at','')::timestamptz) on conflict(shop_id,request_id) do update set assignee_id=excluded.assignee_id,due_at=excluded.due_at;
   if v_user is not null and v_user is distinct from v_row.was then
    perform gimmi_outbox.tell(v_user,'task',v_shop,'Тебе назначили желание','Оно ждёт в задачах магазина «'||left(s.name,80)||'»'||coalesce('. Срок — '||gimmi_market.day_text(nullif(p_data->>'due_at','')::timestamptz),'')||'.',v_id)
    from hochu_growth_private.shops s where s.id=v_shop;
   end if;
   return '{}'::jsonb;
  elsif p_action='task_update' then
   v_id:=(p_data->>'id')::uuid;update hochu_social_private.tasks set note=coalesce(p_data->>'note',''),status=p_data->>'status' where id=v_id and shop_id=v_shop and (hochu_social_private.shop_role(v_shop)=3 or (assignee_id=v_actor and hochu_social_private.shop_role(v_shop)>=2));if not found then raise exception 'Нет права редактировать задачу' using errcode='42501';end if;return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select t.*,r.title,(select min(o.created_at) from public.offers o join hochu_growth_private.catalog_quotes cq on cq.offer_id=o.id and cq.shop_id=t.shop_id join hochu_growth_private.shops ss on ss.id=t.shop_id where o.request_id=t.request_id and o.seller_id=ss.owner_id and o.created_at>=t.created_at) as first_response_at from hochu_social_private.tasks t join public.requests r on r.id=t.request_id where t.shop_id=v_shop and (hochu_social_private.shop_role(v_shop)=3 or t.assignee_id=v_actor))x),'[]'::jsonb);
 elsif p_action in ('storefront_get','storefront_save') then
  if v_level<1 then raise exception 'Нужен PRO-доступ' using errcode='42501';end if;
  if p_action='storefront_save' then
   if hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Настройки меняет владелец' using errcode='42501';end if;
   insert into hochu_social_private.storefronts(shop_id,slug,about,color,enabled) values(v_shop,p_data->>'slug',coalesce(p_data->>'about',''),p_data->>'color',coalesce((p_data->>'enabled')::boolean,false)) on conflict(shop_id) do update set slug=excluded.slug,about=excluded.about,color=excluded.color,enabled=excluded.enabled;
  end if;return coalesce((select to_jsonb(s) from hochu_social_private.storefronts s where shop_id=v_shop),'{}'::jsonb);
 elsif p_action='catalog_import' then
  if hochu_social_private.shop_role(v_shop)<2 then raise exception 'Недостаточно прав' using errcode='42501';end if;
  if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items') not between 1 and 100 then raise exception 'Пакет 1–100 товаров';end if;
  for v_item in select value from jsonb_array_elements(p_data->'items') loop
   if not exists(select 1 from hochu_workspace_private.category_map where category=v_item->>'category') then raise exception 'Неизвестная категория';end if;
   insert into hochu_growth_private.products(shop_id,sku,title,category,brand,price,stock,url,active) values(v_shop,v_item->>'sku',v_item->>'title',v_item->>'category',coalesce(v_item->>'brand',''),(v_item->>'price')::numeric,(v_item->>'stock')::integer,v_item->>'url',coalesce((v_item->>'active')::boolean,true)) on conflict(shop_id,sku) do update set title=excluded.title,category=excluded.category,brand=excluded.brand,price=excluded.price,stock=excluded.stock,url=excluded.url,active=excluded.active,updated_at=clock_timestamp();
  end loop;if (select count(*) from hochu_growth_private.products where shop_id=v_shop)>2000 then raise exception 'До 2000 товаров';end if;return '{}'::jsonb;
 elsif p_action in ('rules_get','rules_save') then
  if v_level<1 or hochu_social_private.shop_role(v_shop)<>3 then raise exception 'Настройки доступны владельцу с PRO' using errcode='42501';end if;
  if p_action='rules_save' then if nullif(p_data->>'min_budget','')::numeric>nullif(p_data->>'max_budget','')::numeric then raise exception 'Минимальный бюджет выше максимального';end if;insert into hochu_social_private.rules(shop_id,auto_drafts,monitor,min_budget,max_budget,deadline_days) values(v_shop,coalesce((p_data->>'auto_drafts')::boolean,false),coalesce((p_data->>'monitor')::boolean,false),nullif(p_data->>'min_budget','')::numeric,nullif(p_data->>'max_budget','')::numeric,coalesce((p_data->>'deadline_days')::integer,30)) on conflict(shop_id) do update set auto_drafts=excluded.auto_drafts,monitor=excluded.monitor,min_budget=excluded.min_budget,max_budget=excluded.max_budget,deadline_days=excluded.deadline_days,next_run=clock_timestamp();end if;
  return coalesce((select to_jsonb(r) from hochu_social_private.rules r where shop_id=v_shop),'{}'::jsonb);
 elsif p_action in ('leads','lead_unlock') then
  if v_level<2 or hochu_social_private.shop_role(v_shop)<2 then raise exception 'Квалифицированные заявки доступны Business-команде' using errcode='42501';end if;
  if p_action='lead_unlock' then
   v_id:=(p_data->>'request_id')::uuid;
   if not exists(select 1 from public.requests r join hochu_social_private.qualification q on q.request_id=r.id join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled where r.id=v_id and q.leads_enabled and q.deadline>=current_date and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now())) then raise exception 'Нет согласия или актуальной квалификации';end if;
   if (select count(*) from hochu_social_private.lead_access where shop_id=v_shop and created_at>now()-interval '24 hours')>=30 then raise exception 'До 30 запросов за сутки';end if;
   insert into hochu_social_private.lead_access(shop_id,request_id) values(v_shop,v_id) on conflict do nothing;
   if found then perform gimmi_outbox.tell(r.buyer_id,'contact',v_shop,'Магазин просит твои контакты','«'||left(s.name,80)||'» хочет связаться с тобой по этому желанию. Без твоего согласия магазин контакты не увидит.',v_id)
    from public.requests r, hochu_growth_private.shops s where r.id=v_id and s.id=v_shop;end if;
   return '{}'::jsonb;
  end if;
  return coalesce((select jsonb_agg(x) from(select r.id,r.title,r.category,r.city,r.budget,q.deadline,l.contact_status,case when l.contact_status='approved' then q.contact else null end as contact from public.requests r join hochu_social_private.qualification q on q.request_id=r.id and q.leads_enabled and q.deadline>=current_date join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled join hochu_growth_private.shops ss on ss.id=v_shop left join hochu_social_private.lead_access l on l.shop_id=v_shop and l.request_id=r.id left join hochu_social_private.rules rr on rr.shop_id=v_shop where r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and r.buyer_id<>ss.owner_id and not hochu_workspace_private.blocked(ss.owner_id,r.buyer_id) and (ss.city='' or lower(ss.city)=lower(r.city)) and (rr.min_budget is null or r.budget>=rr.min_budget) and (rr.max_budget is null or r.budget<=rr.max_budget) and q.deadline<=current_date+coalesce(rr.deadline_days,90) order by r.created_at desc limit 100)x),'[]'::jsonb);
 elsif p_action in ('ai_context','ai_finish') then
  if v_level<1 or hochu_social_private.shop_role(v_shop)<2 then raise exception 'ИИ доступен PRO-владельцу или Business-менеджеру' using errcode='42501';end if;
  if p_action='ai_finish' then update hochu_social_private.ai_usage set status=case when coalesce((p_data->>'ok')::boolean,false) then 'completed' else 'failed' end where id=(p_data->>'id')::uuid and user_id=v_actor and shop_id=v_shop and status='reserved';return '{}'::jsonb;end if;
  v_id:=(p_data->>'request_id')::uuid;
  select r.* into v_row from public.requests r join hochu_growth_private.sharing sh on sh.request_id=r.id and sh.enabled join hochu_social_private.qualification q on q.request_id=r.id and q.ai_enabled join hochu_growth_private.shops s on s.id=v_shop where r.id=v_id and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>now()) and not hochu_workspace_private.blocked(r.buyer_id,s.owner_id);
  if v_row.id is null then raise exception 'Покупатель не разрешил ИИ-подбор или желание недоступно';end if;
  select coalesce(jsonb_agg(x),'[]'::jsonb) into v_products from(select p.id,p.sku,p.title,p.brand,p.price,p.category,p.url from hochu_growth_private.products p join hochu_workspace_private.category_map pc on pc.category=p.category join hochu_workspace_private.category_map rc on rc.category=v_row.category where p.shop_id=v_shop and p.active and p.stock>0 and p.updated_at>now()-interval '24 hours' and pc.parent=rc.parent and p.price<=v_row.budget order by p.price limit 5)x;
  if jsonb_array_length(v_products)=0 then raise exception 'Нет актуальных товаров в бюджете';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_shop::text||':ai',0));if (select count(*) from hochu_social_private.ai_usage where shop_id=v_shop and created_at>=current_date)>=(case when v_level=2 then 100 else 20 end) then raise exception 'Дневной лимит попыток ИИ исчерпан';end if;
  insert into hochu_social_private.ai_usage(user_id,shop_id,request_id) values(v_actor,v_shop,v_id) returning id into v_id;return jsonb_build_object('ticket',v_id,'request',jsonb_build_object('title',v_row.title,'description',v_row.description,'budget',v_row.budget,'category',v_row.category),'products',v_products);
 elsif p_action='manufacturer_report' then
  if hochu_social_private.plan(v_actor)<1 then raise exception 'Отчёт доступен PRO' using errcode='42501';end if;
  return hochu_growth_private.demand_api('demand_get',p_data);
 end if;raise exception 'Неизвестное бизнес-действие';
end$function$;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();v_token uuid:=(p_data->>'token')::uuid;cid uuid;v_campaign public.hochu_crowd_campaigns_v200;old hochu_crowd_media_private.creations;paths text[];path text;price numeric;raw text;result jsonb;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));arch boolean:=coalesce((p_data->>'archive')::boolean,false);lim integer;
begin
 if a is not null and (not public.hochu_account_active_v10() or not hochu_deletion_private.allowed()) then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='create' then
  if a is null or v_token is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text,200));
  select * into old from hochu_crowd_media_private.creations where owner_id=a and creations.token=v_token;
  if old.campaign_id is not null then return jsonb_build_object('id',old.campaign_id,'already_created',true,'submitted_data_changed',old.payload is distinct from p_data);end if;
  raw:=nullif(btrim(p_data->>'wanted_price'),'');
  if raw is not null and (raw!~'^[0-9]+(\.[0-9]{1,2})?$' or length(raw)>14) then raise exception 'Цена — рубли и не более двух знаков копеек';end if;
  price:=raw::numeric;if price is not null and (price<=0 or price>1000000000) then raise exception 'Цена должна быть больше нуля и не выше 1 000 000 000 ₽';end if;
  paths:=array(select value from jsonb_array_elements_text(coalesce(p_data->'image_paths','[]'::jsonb)));
  if cardinality(paths)>5 or cardinality(paths)<>(select count(distinct x) from unnest(paths)x) then raise exception 'Добавь не более пяти разных фотографий';end if;
  foreach path in array paths loop
   if split_part(path,'/',2)<>v_token::text or not hochu_crowd_media_private.can_write(path,false) or not exists(select 1 from storage.objects o where o.bucket_id='hochu-crowd-images-v43' and o.name=path and o.metadata->>'mimetype' in('image/jpeg','image/png','image/webp') and (o.metadata->>'size')~'^[0-9]+$' and (o.metadata->>'size')::bigint between 1 and 5242880) then raise exception 'Фото не загружено или недоступно' using errcode='42501';end if;
  end loop;
  cid:=public.hochu_crowd_create_v200(p_data->>'title',p_data->>'category',p_data->>'city',p_data->>'description',(p_data->>'target')::integer,(p_data->>'days')::integer);
  update public.hochu_crowd_campaigns_v200 set wanted_price=price,image_paths=paths where id=cid and creator_id=a;
  insert into hochu_crowd_media_private.creations values(a,v_token,cid,p_data);
  return jsonb_build_object('id',cid,'already_created',false);
 elsif p_action='detail' then
  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id=(p_data->>'id')::uuid;
  if not hochu_crowd_media_private.visible(v_campaign) then raise exception 'Группа недоступна' using errcode='42501';end if;
  return hochu_crowd_media_private.row_json(v_campaign,true);
 elsif p_action='list' then
  return coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,true) order by c.created_at desc,c.id desc) from(select * from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) order by created_at desc,id desc limit 50)c),'[]'::jsonb);
 elsif p_action in('feed','my') then
  if p_action='my' and a is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
  lim:=case when p_action='feed' then 100 else 30 end;
  with found as(select x.* from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) and case when p_action='feed' then x.status='open' and x.ends_at>clock_timestamp() and not exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=x.id and d.status='completed') else x.creator_id=a and ((x.status='open' and x.ends_at>clock_timestamp())<>arch) end order by created_at desc,id desc offset off limit lim+1)
  select jsonb_build_object('items',coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,p_action='my') order by c.created_at desc,c.id desc) from(select * from found order by created_at desc,id desc limit lim)c),'[]'::jsonb),'more',(select count(*)>lim from found)) into result;return result;
 end if;raise exception 'Неизвестное действие';
end$function$;

drop function if exists hochu_crowd_media_private.creation_fields(jsonb);
drop function if exists gimmi_market.reopen_limit();
drop function if exists gimmi_core.limit_rows();
