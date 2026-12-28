-- ГИММИ 164 (аудит 116, п. 655): архив сделок по дате закрытия.
-- Действие archive функции hochu_growth_private.deal_api дополнительно отдаёт closed_at: дату завершения, у отменённой —
-- дату отмены (событие «cancelled», а если его нет — последняя смена этапа). По ней сервер сортирует и делит на страницы,
-- поэтому месяц в списке не повторяется. Остальное тело — без изменений. Уже выложенный сайт лишнее поле не читает.
set local lock_timeout = '2s';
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
  -- Новый аудит, п. 483: в строке архива — вторая сторона (peer) и первое фото желания; поиск идёт и по имени второй стороны.
  -- Аудит 116, п. 655: closed_at — когда сделка завершена или отменена; по нему идут порядок и страницы (у действующей — по дате выбора).
  with rows as(select * from(select _sql_d.id,_sql_d.request_id,_sql_d.offer_id,_sql_d.status,_sql_d.selected_at,_sql_d.completed_at,
     case _sql_d.status when 'completed' then _sql_d.completed_at when 'cancelled' then coalesce(
       (select max(_sql_e.created_at) from hochu_workspace_private.events _sql_e where _sql_e.deal_id=_sql_d.id and _sql_e.stage='cancelled'),
       (select _sql_f.updated_at from hochu_workspace_private.flow _sql_f where _sql_f.deal_id=_sql_d.id and _sql_f.stage='cancelled')) end as closed_at,
     _sql_rc.title,_sql_rc.city,_sql_rc.price,_sql_rc.category,
     (select nullif(btrim(_sql_pp.display_name),'') from public.profiles _sql_pp where _sql_pp.id=case when p->>'role'='buyer' then _sql_d.seller_id else _sql_d.buyer_id end) as peer,
     (select _sql_rq.image_paths[1] from public.requests _sql_rq where _sql_rq.id=_sql_d.request_id) as photo
    from public.deals _sql_d join hochu_growth_private.receipts _sql_rc on _sql_rc.deal_id=_sql_d.id
   where (case when p->>'role'='buyer' then _sql_d.buyer_id=actor else _sql_d.seller_id=actor end)
    and (filter='all' or (filter='archive' and _sql_d.status in ('completed','cancelled')) or _sql_d.status=filter)) _sql_x
   where coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_x.title||' '||_sql_x.city||' '||_sql_x.category||' '||coalesce(_sql_x.peer,'')))>0),page as(select * from rows order by coalesce(rows.closed_at,rows.selected_at) desc,rows.id limit 30 offset off)
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'departed',case when off=0 and filter in ('archive','all','cancelled') then coalesce((
    select jsonb_agg(jsonb_build_object('title',_sql_g.title,'price',_sql_g.price,'selected_at',_sql_g.selected_at,'closed_at',_sql_g.closed_at,'ticket',_sql_g.ticket) order by _sql_g.selected_at desc)
      from gimmi_market.departed _sql_g where _sql_g.owner_id=actor and _sql_g.role=p->>'role'
       and (coalesce(p->>'search','')='' or position(lower(p->>'search') in lower(_sql_g.title))>0)),'[]'::jsonb) else '[]'::jsonb end) into result;return result;
 elsif p_action='deal_context' then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into d from public.deals where deals.id=id;
  return jsonb_build_object('deal',to_jsonb(d),'request',(select to_jsonb(_sql_r) from public.requests _sql_r where _sql_r.id=d.request_id),'offer',(select to_jsonb(_sql_o) from public.offers _sql_o where _sql_o.id=d.offer_id),'was',gimmi_market.deal_was(id),'receipt',(select to_jsonb(_sql_r)-'deal_id' from hochu_growth_private.receipts _sql_r where _sql_r.deal_id=id));
 elsif p_action in ('protection_get','evidence_add','case_open') then
  id:=(p->>'deal_id')::uuid;if not hochu_growth_private.can_deal(id) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into d from public.deals where deals.id=id for update;
  if p_action in ('evidence_add','case_open') then
   if (p_action='evidence_add' and not gimmi_market.claim_files(id,actor)) or (p_action='case_open' and gimmi_market.claim(id,actor)->>'why' is not null) then raise exception '%',gimmi_market.claim(id,actor)->>'why' using errcode='42501';end if;
  end if;
  if p_action='evidence_add' then
   body:=btrim(p->>'note');path:=nullif(p->>'path','');
   if body is null or char_length(body) not between 10 and 1500 then raise exception 'Описание доказательства — 10–1500 символов';end if;
   if (select count(*) from hochu_growth_private.evidence _sql_e where _sql_e.deal_id=id and _sql_e.author_id=actor)>=20 then raise exception 'Ты приложил 20 материалов — это предел. Допиши важное в споре';end if; -- п. 582: счёт по автору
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
  return jsonb_build_object('deal_id',id,'can_submit',gimmi_market.claim_files(id,actor),'claim',gimmi_market.claim(id,actor),'deal_status',d.status,'is_admin',public.hochu_is_admin(),'case',case when c.id is null then null else to_jsonb(c)-'opened_by'-'reviewed_by'
    -- Новый аудит, п. 578: кто открыл спор, кто уже нажал «Мы договорились», можно ли открыть спор снова.
    ||jsonb_build_object('mine',c.opened_by=actor,'opened_role',case when c.opened_by=d.buyer_id then 'buyer' else 'seller' end,'party',actor in (d.buyer_id,d.seller_id),
     'i_agreed',case when actor=d.buyer_id then c.buyer_agreed_at is not null when actor=d.seller_id then c.seller_agreed_at is not null else false end,
     'other_agreed',case when actor=d.buyer_id then c.seller_agreed_at is not null when actor=d.seller_id then c.buyer_agreed_at is not null else false end,
     'can_reopen',c.status='resolved' and c.reviewed_by is null and c.decision in ('withdrawn','agreement') and c.reopened<2 and gimmi_market.claim(id,actor)->>'why' is null) end,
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
   insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Спор по сделке отозван','Вторая сторона отозвала спор. Доказательства сохранены.'||case when d.status='selected' then ' Сделку можно завершить или отменить как обычно.' else '' end);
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
      insert into public.notifications(recipient_id,offer_id,request_id,title,body) values(case when actor=d.buyer_id then d.seller_id else d.buyer_id end,d.offer_id,d.request_id,'Спор закрыт: вы договорились','Обе стороны нажали «Мы договорились».'||case when d.status='selected' then ' Сделку можно завершить или отменить как обычно.' else '' end);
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
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;
  if off=0 and filter='open' then result:=result||jsonb_build_object('price_gaps',coalesce((select jsonb_agg(to_jsonb(g)) from(select * from gimmi_market.deal_price_gaps() limit 30) g),'[]'::jsonb));end if;return result;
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
revoke all on function hochu_growth_private.deal_api(text,jsonb) from public,anon,authenticated;
