-- ГИММИ (новый аудит, п. 578): стороны могут закрыть спор сами; спор продавца не блокирует оценку.
-- Было: любая сторона открывала спор — и сделку нельзя было ни завершить, ни отменить, пока не решит модератор;
-- отозвать спор или закрыть его по согласию было нельзя. Продавец открывал спор первым, и плохая оценка не появлялась.
--   1. case_withdraw — «Отозвать спор»: только тот, кто открыл; запись в истории, доказательства остаются.
--   2. case_agree — «Мы договорились»: спор закрывается, когда нажали обе стороны; свою отметку можно снять.
--   3. Спор, открытый продавцом, не мешает покупателю завершить сделку и поставить оценку (guard_case).
--   4. Неделя без сообщений — напоминание обеим сторонам и модераторам (задача диспетчера gimmi-case-reminders).
--   5. Спор, закрытый самими сторонами, можно открыть снова (до двух раз) — чтобы отзыв спора под давлением
--      не лишал человека защиты. Решение модератора и доказательства — как были.
-- Старый сайт новых действий не вызывает; закрытый сторонами спор он показывает как рассмотренный, с текстом решения.

alter table hochu_growth_private.cases
  add column if not exists buyer_agreed_at timestamptz,
  add column if not exists seller_agreed_at timestamptz,
  add column if not exists reminded_at timestamptz,
  add column if not exists reopened integer not null default 0;
comment on column hochu_growth_private.cases.buyer_agreed_at is 'Покупатель нажал «Мы договорились»';
comment on column hochu_growth_private.cases.seller_agreed_at is 'Продавец нажал «Мы договорились»';
comment on column hochu_growth_private.cases.reminded_at is 'Когда ушло последнее напоминание о споре без движения';
comment on column hochu_growth_private.cases.reopened is 'Сколько раз спор открывали снова после закрытия самими сторонами';
-- Новый итог спора: «отозван» (таблица маленькая, проверка мгновенная).
alter table hochu_growth_private.cases drop constraint if exists cases_decision_check;
alter table hochu_growth_private.cases add constraint cases_decision_check
  check (decision = any (array['agreement'::text, 'buyer'::text, 'seller'::text, 'no_agreement'::text, 'withdrawn'::text]));

CREATE OR REPLACE FUNCTION hochu_growth_private.guard_case()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 if new.status is distinct from old.status and exists(select 1 from hochu_growth_private.cases where deal_id=old.id and status='open') then
  -- Новый аудит, п. 578: спор, открытый продавцом, не мешает покупателю завершить сделку (и после этого оценить продавца).
  -- Спор покупателя по-прежнему останавливает и завершение, и отмену; отмена при любом открытом споре закрыта.
  if new.status='completed' and auth.uid()=old.buyer_id
     and exists(select 1 from hochu_growth_private.cases where deal_id=old.id and status='open' and opened_by=old.seller_id) then return new;end if;
  raise exception 'Сначала заверши рассмотрение претензии' using errcode='42501';
 end if;return new;end$function$;

CREATE OR REPLACE FUNCTION hochu_growth_private.deal_api(p_action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare actor uuid:=auth.uid();id uuid;d public.deals%rowtype;c hochu_growth_private.cases%rowtype;off integer:=coalesce((p->>'offset')::integer,0);filter text:=coalesce(p->>'status','archive');result jsonb;path text;body text;
begin
 if off<0 or off>100000 then raise exception 'Некорректная страница';end if;
 if p_action='archive' then
  if p->>'role' not in ('buyer','seller') or p->>'role' is null or filter not in ('archive','all','selected','completed','cancelled') or char_length(coalesce(p->>'search',''))>100 then raise exception 'Некорректный фильтр';end if;
  with rows as(select _sql_d.id,_sql_d.request_id,_sql_d.offer_id,_sql_d.status,_sql_d.selected_at,_sql_d.completed_at,_sql_rc.title,_sql_rc.city,_sql_rc.price,_sql_rc.category from public.deals _sql_d join hochu_growth_private.receipts _sql_rc on _sql_rc.deal_id=_sql_d.id
   where (case when p->>'role'='buyer' then _sql_d.buyer_id=actor else _sql_d.seller_id=actor end)
    and (filter='all' or (filter='archive' and _sql_d.status in ('completed','cancelled')) or _sql_d.status=filter)
    and (coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_rc.title||' '||_sql_rc.city||' '||_sql_rc.category))>0)),page as(select * from rows order by rows.selected_at desc,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into d from public.deals where deals.id=id;
  return jsonb_build_object('deal',to_jsonb(d),'request',(select to_jsonb(_sql_r) from public.requests _sql_r where _sql_r.id=d.request_id),'offer',(select to_jsonb(_sql_o) from public.offers _sql_o where _sql_o.id=d.offer_id),'receipt',(select to_jsonb(_sql_r)-'deal_id' from hochu_growth_private.receipts _sql_r where _sql_r.deal_id=id));
 elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into d from public.deals where deals.id=id for update;
  if p_action in ('evidence_add','case_open') then
   if actor not in (d.buyer_id,d.seller_id) or (d.status<>'selected' and not (d.status='completed' and d.completed_at>now()-interval '14 days')) then raise exception 'Срок обращения истёк или сделка недоступна' using errcode='42501';end if;
  end if;
  if p_action='evidence_add' then
   body:=btrim(p->>'note');path:=nullif(p->>'path','');
   if body is null or char_length(body) not between 10 and 1500 then raise exception 'Описание доказательства — 10–1500 символов';end if;
   if (select count(*) from hochu_growth_private.evidence where deal_id=id)>=40 then raise exception 'До 40 доказательств на сделку';end if;
   if path is not null and (not hochu_growth_private.evidence_path(path,true) or split_part(path,'/',1)<>id::text or not exists(select 1 from storage.objects where bucket_id='hochu-deal-evidence-v26' and name=path)) then raise exception 'Файл не загружен в твою папку сделки' using errcode='42501';end if;
   insert into hochu_growth_private.evidence(deal_id,author_id,note,object_path) values(id,actor,body,path);
  elsif p_action='case_open' then
   body:=btrim(p->>'reason');if body is null or char_length(body) not between 10 and 2000 then raise exception 'Причина — 10–2000 символов';end if;
   insert into hochu_growth_private.cases(deal_id,opened_by,reason) values(id,actor,body) on conflict(deal_id) do nothing;
   if found then insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Открыта претензия по сделке','Открой защиту сделки, чтобы ответить и добавить доказательства.');
   else
    -- Новый аудит, п. 578: спор, который стороны закрыли сами (отозвали или договорились), можно открыть снова — до двух раз.
    -- Решение модератора так не отменить. Прежнее обращение остаётся в истории.
    select * into c from hochu_growth_private.cases where deal_id=id for update;
    if c.status='resolved' and c.reviewed_by is null and c.decision in ('withdrawn','agreement') then
     if c.reopened>=2 then raise exception 'Спор по этой сделке уже открывали три раза. Напиши в «Поддержку»' using errcode='42501';end if;
     insert into hochu_growth_private.case_messages(case_id,author_id,body) values(c.id,c.opened_by,left('Прежнее обращение: '||c.reason,2000)),(c.id,actor,'Открываю спор снова.');
     update hochu_growth_private.cases set status='open',decision=null,resolution=null,resolved_at=null,buyer_agreed_at=null,seller_agreed_at=null,reminded_at=null,opened_by=actor,reason=body,reopened=reopened+1 where cases.id=c.id;
     insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Спор по сделке открыт снова','Открой спор по сделке, чтобы ответить и добавить доказательства.');
    end if;
   end if;
  end if;
  select * into c from hochu_growth_private.cases where deal_id=id;
  return jsonb_build_object('deal_id',id,'can_submit',actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days')),'is_admin',public.hochu_is_admin(),'case',case when c.id is null then null else to_jsonb(c)-'opened_by'-'reviewed_by'
    -- Новый аудит, п. 578: кто открыл спор, кто уже нажал «Мы договорились», можно ли открыть спор снова.
    ||jsonb_build_object('mine',c.opened_by=actor,'opened_role',case when c.opened_by=d.buyer_id then 'buyer' else 'seller' end,'party',actor in (d.buyer_id,d.seller_id),
     'i_agreed',case when actor=d.buyer_id then c.buyer_agreed_at is not null when actor=d.seller_id then c.seller_agreed_at is not null else false end,
     'other_agreed',case when actor=d.buyer_id then c.seller_agreed_at is not null when actor=d.seller_id then c.buyer_agreed_at is not null else false end,
     'can_reopen',c.status='resolved' and c.reviewed_by is null and c.decision in ('withdrawn','agreement') and c.reopened<2 and actor in (d.buyer_id,d.seller_id) and (d.status='selected' or (d.status='completed' and d.completed_at>now()-interval '14 days'))) end,
   'evidence',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'note',e.note,'path',e.object_path,'role',case when e.author_id=d.buyer_id then 'buyer' else 'seller' end,'created_at',e.created_at) order by e.created_at) from hochu_growth_private.evidence e where e.deal_id=id),'[]'::jsonb),
   'messages',coalesce((select jsonb_agg(jsonb_build_object('body',m.body,'role',case when m.author_id=d.buyer_id then 'buyer' when m.author_id=d.seller_id then 'seller' else 'moderator' end,'created_at',m.created_at) order by m.id) from hochu_growth_private.case_messages m where case_id=c.id),'[]'::jsonb));
 elsif p_action in ('case_message','case_resolve','case_withdraw','case_agree') then
  id:=(p->>'case_id')::uuid;select * into c from hochu_growth_private.cases where cases.id=id;
  if not found or not hochu_growth_private.can_deal(c.deal_id) then raise exception 'Претензия недоступна' using errcode='42501';end if;
  perform 1 from public.deals where deals.id=c.deal_id for update;select * into c from hochu_growth_private.cases where cases.id=id for update;
  if c.status<>'open' then raise exception 'Претензия уже рассмотрена';end if;
  body:=btrim(p->>'body');
  if p_action='case_message' then
   if body is null or char_length(body) not between 2 and 2000 then raise exception 'Сообщение — 2–2000 символов';end if;
   if (select count(*) from hochu_growth_private.case_messages where case_id=id)>=100 then raise exception 'До 100 сообщений в претензии';end if;
   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,body);
  elsif p_action='case_withdraw' then
   -- Новый аудит, п. 578: отозвать спор может только тот, кто его открыл. Доказательства и переписка остаются.
   if actor<>c.opened_by then raise exception 'Отозвать спор может только тот, кто его открыл' using errcode='42501';end if;
   if char_length(coalesce(body,''))>500 then raise exception 'Пояснение — до 500 символов';end if;
   select * into d from public.deals where deals.id=c.deal_id;
   update hochu_growth_private.cases set status='resolved',decision='withdrawn',resolution='Спор отозван тем, кто его открыл. Доказательства сохранены.',resolved_at=clock_timestamp() where cases.id=id;
   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,'Отзываю спор.'||case when coalesce(body,'')<>'' then ' '||body else '' end);
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Спор по сделке отозван','Вторая сторона отозвала спор. Доказательства сохранены. Сделку можно завершить или отменить как обычно.');
  elsif p_action='case_agree' then
   -- Новый аудит, п. 578: «Мы договорились» — спор закрывается, когда нажали обе стороны; свою отметку можно снять.
   select * into d from public.deals where deals.id=c.deal_id;
   if actor not in (d.buyer_id,d.seller_id) then raise exception 'Отметить согласие могут только покупатель и продавец' using errcode='42501';end if;
   if coalesce((p->>'agree')::boolean,true) then
    if (actor=d.buyer_id and c.buyer_agreed_at is null) or (actor=d.seller_id and c.seller_agreed_at is null) then
     if (select count(*) from hochu_growth_private.case_messages m where m.case_id=id and m.author_id=actor and m.body like 'Предлагаю закрыть спор%')>=3 then raise exception 'Отметку «Мы договорились» можно ставить не больше трёх раз. Напиши в споре, что изменилось';end if;
     update hochu_growth_private.cases set buyer_agreed_at=case when actor=d.buyer_id then clock_timestamp() else buyer_agreed_at end,seller_agreed_at=case when actor=d.seller_id then clock_timestamp() else seller_agreed_at end where cases.id=id returning * into c;
     if c.buyer_agreed_at is not null and c.seller_agreed_at is not null then
      update hochu_growth_private.cases set status='resolved',decision='agreement',resolution='Стороны договорились сами: обе нажали «Мы договорились».',resolved_at=clock_timestamp() where cases.id=id;
      insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,'Мы договорились. Спор закрыт по согласию сторон.');
      insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Спор закрыт: вы договорились','Обе стороны нажали «Мы договорились». Сделку можно завершить или отменить как обычно.');
     else
      insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,'Предлагаю закрыть спор: мы договорились.');
      insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Вторая сторона предлагает закрыть спор','Если вопрос решён — открой спор по сделке и нажми «Мы договорились». Если нет — ничего не делай: спор останется открытым.');
     end if;
    end if;
   elsif (actor=d.buyer_id and c.buyer_agreed_at is not null) or (actor=d.seller_id and c.seller_agreed_at is not null) then
    update hochu_growth_private.cases set buyer_agreed_at=case when actor=d.buyer_id then null else buyer_agreed_at end,seller_agreed_at=case when actor=d.seller_id then null else seller_agreed_at end where cases.id=id;
    insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,'Снимаю отметку «Мы договорились».');
   end if;
  else
   if not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ только модератору' using errcode='42501';end if;
   if exists(select 1 from public.deals where deals.id=c.deal_id and actor in (buyer_id,seller_id)) then raise exception 'Участник не может рассматривать собственную претензию' using errcode='42501';end if;
   if body is null or char_length(body) not between 20 and 2000 or p->>'decision' is null or p->>'decision' not in ('agreement','buyer','seller','no_agreement') then raise exception 'Укажи решение и обоснование 20–2000 символов';end if;
   update hochu_growth_private.cases set status='resolved',decision=p->>'decision',resolution=body,reviewed_by=actor,resolved_at=clock_timestamp() where cases.id=id;
   select * into d from public.deals where deals.id=c.deal_id;
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) select u,d.offer_id,d.request_id,'Претензия рассмотрена','Решение и обоснование доступны участникам в защите сделки.' from unnest(array[d.buyer_id,d.seller_id]) u;
  end if;return hochu_growth_private.deal_api('protection_get',jsonb_build_object('deal_id',c.deal_id));
 elsif p_action='case_queue' then
  if not public.hochu_is_admin() or not public.hochu_account_active_v10() then raise exception 'Доступ только модератору' using errcode='42501';end if;
  if filter not in ('open','resolved') then raise exception 'Некорректный фильтр';end if;
  with rows as(select _sql_c.id,_sql_c.deal_id,_sql_c.reason,_sql_c.status,_sql_c.created_at,_sql_r.title from hochu_growth_private.cases _sql_c join hochu_growth_private.receipts _sql_r on _sql_r.deal_id=_sql_c.deal_id where _sql_c.status=filter),page as(select * from rows order by rows.created_at,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='buyer_review' then
  id:=(p->>'deal_id')::uuid;select * into d from public.deals where deals.id=id for update;
  if not found or d.seller_id<>actor or d.status<>'completed' then raise exception 'Отзыв доступен продавцу завершённой сделки' using errcode='42501';end if;
  if (p->>'rating')::integer is null or (p->>'rating')::integer not between 1 and 5 or char_length(coalesce(p->>'comment',''))>500 then raise exception 'Проверь отзыв';end if;
  insert into hochu_growth_private.buyer_reviews(deal_id,seller_id,buyer_id,rating,comment) values(id,actor,d.buyer_id,(p->>'rating')::integer,btrim(coalesce(p->>'comment','')));return '{}'::jsonb;
 elsif p_action='buyer_reputation' then
  id:=(p->>'buyer_id')::uuid;
  if not exists(select 1 from public.profiles where profiles.id=id) or exists(select 1 from public.hochu_suspensions where user_id=id) then raise exception 'Профиль недоступен' using errcode='42501';end if;
  return jsonb_build_object('buyer_id',id,'completed',(select count(*) from public.deals where buyer_id=id and status='completed'),'cancelled_by_buyer',(select count(distinct e.deal_id) from hochu_workspace_private.events e join public.deals _sql_d on _sql_d.id=e.deal_id where _sql_d.buyer_id=id and e.actor_id=id and e.stage='cancelled'),
   'confirmed_requests',(select count(*) from public.requests where buyer_id=id and last_confirmed_at is not null and not is_hidden),'review_count',(select count(*) from hochu_growth_private.buyer_reviews where buyer_id=id),'rating',(select round(avg(rating),2) from hochu_growth_private.buyer_reviews where buyer_id=id),
   'reviews',coalesce((select jsonb_agg(x) from(select rating,comment,created_at from hochu_growth_private.buyer_reviews where buyer_id=id order by created_at desc limit 10)x),'[]'::jsonb));
 end if;raise exception 'Неизвестное действие сделки';
end$function$;

-- Общий вход hochu_growth_v26 пропускает два новых действия спора.
CREATE OR REPLACE FUNCTION hochu_growth_private.api(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Некорректные параметры';end if;
 if p_action not in ('archive','deal_context','protection_get','case_queue','buyer_reputation','quotes_list','auto_get','referral_get','program_directory','shops_mine','shop_catalog','shop_quotes','shared_requests','sharing_get','network_directory','network_mine','demand_get','district_get') and not public.hochu_account_active_v10() then raise exception 'Аккаунт ограничен' using errcode='42501';end if;
 if p_action in ('archive','deal_context','protection_get','evidence_add','case_open','case_message','case_resolve','case_withdraw','case_agree','case_queue','buyer_review','buyer_reputation') then return hochu_growth_private.deal_api(p_action,p_data);
 elsif p_action in ('quotes_list','auto_get','auto_set','auto_compute','discount_create','quote_accept','quote_select','quote_decline') then return hochu_growth_private.quote_api(p_action,p_data);
 elsif p_action in ('referral_get','program_directory','referral_program','recommend','recommend_review','reward_report','reward_confirm') then return hochu_growth_private.reward_api(p_action,p_data);
 elsif p_action in ('shops_mine','shop_save','shop_key','shop_catalog','shop_quotes','catalog_publish','shared_requests','sharing_set','sharing_get','network_directory','network_mine','network_invite','network_review','network_close','lead_send','lead_review') then return hochu_growth_private.shop_api(p_action,p_data);
 elsif p_action in ('district_set','district_get','demand_get') then return hochu_growth_private.demand_api(p_action,p_data);
 end if;raise exception 'Неизвестное действие';end$function$;

-- Напоминание: спор открыт, а новых сообщений и доказательств нет семь дней.
create or replace function gimmi_market.case_reminders()
returns integer language plpgsql security definer set search_path = '' as $function$
declare r record; v_n integer := 0;
begin
  for r in
    select c.id, d.buyer_id, d.seller_id, d.offer_id, d.request_id, q.title
      from hochu_growth_private.cases c
      join public.deals d on d.id = c.deal_id
      join public.requests q on q.id = d.request_id
     where c.status = 'open'
       and greatest(c.created_at, coalesce(c.reminded_at, c.created_at),
             coalesce((select max(m.created_at) from hochu_growth_private.case_messages m where m.case_id = c.id), c.created_at),
             coalesce((select max(e.created_at) from hochu_growth_private.evidence e where e.deal_id = c.deal_id), c.created_at)) < now() - interval '7 days'
     order by c.created_at limit 200
     for update of c skip locked
  loop
    update hochu_growth_private.cases set reminded_at = now() where id = r.id;
    insert into public.notifications (recipient_id, offer_id, request_id, title, body)
    select u, r.offer_id, r.request_id, 'Спор по сделке ждёт уже неделю',
           '«' || pg_catalog.left(coalesce(r.title, ''), 80) || '». Новых сообщений нет семь дней. Если вопрос решён — нажми «Мы договорились» или отзови спор. Если нет — допиши, что изменилось.'
      from unnest(array[r.buyer_id, r.seller_id]) u;
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then
    insert into public.notifications (recipient_id, title, body)
    select s.user_id, 'Споры без движения', 'Споров без новых сообщений неделю и больше: ' || v_n || '. Открой «Претензии по сделкам».'
      from (select user_id from public.hochu_admins union select user_id from public.hochu_owners) s;
  end if;
  return v_n;
end $function$;
revoke all on function gimmi_market.case_reminders() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, guard, description)
values ('gimmi-case-reminders', 'gimmi_market.case_reminders()', interval '1 day', 85, true, '2026-01-01 08:11:00+00',
        'exists (select 1 from hochu_growth_private.cases where status = ''open'')',
        'новый аудит, п. 578: спор без сообщений неделю — напоминание сторонам и модераторам')
on conflict (name) do nothing;
