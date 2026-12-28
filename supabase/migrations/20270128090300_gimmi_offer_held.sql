-- ГИММИ: аудит 116, п. 705 — придержанное или отклонённое модератором предложение не отдаём покупателю ни в одном ответе.
-- Было (хвост п. 564): карточка, выбор и переписка закрыты, но новый текст и цену покупатель получал в «Предложение обновлено»
-- (gimi_offer_updates_v124: marks и state), в истории изменений (hochu_comfort_v54: history), в условиях корпоративного
-- предложения (gimi_corp_offers_v145), в сведениях о цене и сроке (hochu_trade_v55: meta), а «Придержать» (gimmi_offer_hold) по такому предложению принималось.
-- Стало: для покупателя — то же условие, что в остальных местах: gimmi_market.offer_open(предложение).
-- Продавцу его предложение отдаётся как раньше. Одобрено — отметка «Предложение обновлено» появляется как обычно.

set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION public.gimi_offer_updates_v124(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
  v_request uuid;
  v_items jsonb;
  v_item jsonb;
  v_offer uuid;
  v_revision integer;
  v_current integer;
  v_buyer uuid;
  v_rows integer;
  v_changed boolean := false;
  v_ids uuid[] := '{}'::uuid[];
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if not hochu_deletion_private.allowed() then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;

  if p_action = 'marks' then
    return jsonb_build_object('items', coalesce((
      select jsonb_agg(x.item order by x.changed_at desc, x.offer_id) from (
        select f.id as offer_id, h.changed_at,
               jsonb_build_object('offer_id', f.id, 'request_id', f.request_id, 'revision', h.revision, 'seen_revision', v.seen_revision,
                 'updated', true, 'changed_at', h.changed_at, 'was', w.terms, 'now', h.terms) as item
          from public.requests r
          join public.offers f on f.request_id = r.id
          join gimi_v124_private.revisions h on h.offer_id = f.id
          join gimi_v124_private.views v on v.offer_id = f.id and v.buyer_id = v_uid
          left join gimi_v124_private.history w on w.offer_id = f.id and w.revision = v.seen_revision
         where r.buyer_id = v_uid and h.revision > v.seen_revision and (w.terms is null or w.terms <> h.terms) and gimmi_market.offer_open(f.id)
         order by h.changed_at desc, f.id limit 200) x), '[]'::jsonb));
  end if;

  if p_action = 'state' then
    select r.id into v_request from public.requests r
     where r.id = gimi_v124_private.as_uuid(v_data->>'request_id') and r.buyer_id = v_uid;
    if not found then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    -- Предложение без записи о версии (создано, пока учёт был выключен) получает версию 1.
    perform gimi_v124_private.touch(f.id) from public.offers f
      where f.request_id = v_request and not exists (select 1 from gimi_v124_private.revisions h where h.offer_id = f.id);
    return jsonb_build_object('request_id', v_request, 'items', coalesce((
      select jsonb_agg(jsonb_build_object('offer_id', f.id, 'request_id', f.request_id, 'revision', h.revision, 'seen_revision', v.seen_revision,
               'updated', coalesce(h.revision > v.seen_revision and (w.terms is null or w.terms <> h.terms), false),
               'changed_at', h.changed_at,
               'was', case when h.revision > v.seen_revision then w.terms end, 'now', h.terms) order by f.created_at, f.id)
        from public.offers f
        join gimi_v124_private.revisions h on h.offer_id = f.id
        left join gimi_v124_private.views v on v.offer_id = f.id and v.buyer_id = v_uid
        left join gimi_v124_private.history w on w.offer_id = f.id and w.revision = v.seen_revision
       where f.request_id = v_request and gimmi_market.offer_open(f.id)), '[]'::jsonb));
  end if;

  if p_action <> 'seen' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if not public.hochu_account_active_v10() then raise exception 'Аккаунт недоступен для этого действия' using errcode = '42501'; end if;

  v_items := case when jsonb_typeof(v_data->'items') = 'array' then v_data->'items'
                  when v_data ? 'offer_id' then jsonb_build_array(v_data) else '[]'::jsonb end;
  if jsonb_array_length(v_items) = 0 then raise exception 'Укажи предложение' using errcode = '22023'; end if;
  if jsonb_array_length(v_items) > 50 then raise exception 'За один раз — не больше 50 предложений' using errcode = '22023'; end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_offer := case when jsonb_typeof(v_item) = 'object' then gimi_v124_private.as_uuid(v_item->>'offer_id') end;
    select r.buyer_id into v_buyer from public.offers f join public.requests r on r.id = f.request_id where f.id = v_offer;
    -- Чужое и несуществующее предложение неотличимы: посторонний не узнаёт, есть ли такое предложение.
    if not found or v_buyer is distinct from v_uid then raise exception 'Предложение не найдено' using errcode = 'P0002'; end if;
    v_revision := case when (v_item->>'revision') ~ '^[0-9]{1,9}$' then (v_item->>'revision')::integer end;
    if v_revision is null or v_revision < 1 then raise exception 'Укажи версию предложения' using errcode = '22023'; end if;
    select h.revision into v_current from gimi_v124_private.revisions h where h.offer_id = v_offer;
    if not found then v_current := gimi_v124_private.touch(v_offer); end if;
    if v_current is null or v_revision > v_current then
      raise exception 'Такой версии предложения ещё нет. Обнови данные' using errcode = '22023';
    end if;
    insert into gimi_v124_private.views as v (buyer_id, offer_id, seen_revision)
    values (v_uid, v_offer, v_revision)
    on conflict (buyer_id, offer_id) do update set seen_revision = excluded.seen_revision, seen_at = now()
      where v.seen_revision < excluded.seen_revision;
    get diagnostics v_rows = row_count;
    v_changed := v_changed or v_rows > 0;
    v_ids := v_ids || v_offer;
  end loop;
  if v_changed then perform gimi_launch_private.consume(v_uid, 'offer_seen_v124', 3600, 1200); end if;

  return jsonb_build_object('changed', v_changed, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('offer_id', h.offer_id, 'revision', h.revision, 'seen_revision', v.seen_revision,
             'updated', coalesce(h.revision > v.seen_revision and (w.terms is null or w.terms <> h.terms), false)) order by h.offer_id)
      from gimi_v124_private.revisions h
      left join gimi_v124_private.views v on v.offer_id = h.offer_id and v.buyer_id = v_uid
      left join gimi_v124_private.history w on w.offer_id = h.offer_id and w.revision = v.seen_revision
     where h.offer_id = any (v_ids)), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_offer_hold(p_offer uuid, p_action text, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_tz text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; h gimmi_market.holds%rowtype; v_title text;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('ask', 'yes', 'no', 'more') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  select * into o from public.offers where id = p_offer;
  select * into r from public.requests where id = o.request_id for update;
  if r.id is null or a is distinct from (case when p_action in ('ask', 'more') then r.buyer_id else o.seller_id end)
     or p_action in ('ask', 'more') and not gimmi_market.offer_open(o.id) then
    raise exception 'Предложение недоступно' using errcode = '42501';
  end if;
  if r.status <> 'open' or r.is_hidden or not hochu_calls_private.allowed_pair(r.buyer_id, o.seller_id)
     or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled') then
    raise exception 'Желание уже закрыто или продавец выбран' using errcode = '55000';
  end if;
  select * into h from gimmi_market.holds where offer_id = o.id;
  v_title := '«' || left(r.title, 70) || '»';

  if p_action = 'ask' then
    if h.offer_id is not null then
      if h.until = p_until and h.answer is null then return jsonb_build_object('ok', true, 'hold', gimmi_market.hold_view(o.id)); end if; -- повтор после обрыва
      raise exception 'Придержать это предложение ты уже просил' using errcode = '55000';
    end if;
    if p_until is null or p_until <= now() or p_until > now() + interval '3 days' then
      raise exception 'Придержать можно не дольше чем на три дня' using errcode = '22023';
    end if;
    if exists (select 1 from hochu_auction_private.auctions x where x.request_id = r.id and x.ends_at > now()) then
      raise exception 'Пока идут торги, придержать предложение нельзя' using errcode = '55000';
    end if;
    if exists (select 1 from hochu_trade_private.feedback f where f.offer_id = o.id and f.active) then
      raise exception 'Предложение отклонено. Сначала верни его на рассмотрение' using errcode = '55000';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(a::text || ':hold', 0)); -- две просьбы разом по разным желаниям
    if (select count(*) from gimmi_market.holds x join public.requests q on q.id = x.request_id
         where q.buyer_id = a and q.status = 'open' and x.until > now() and x.answer is distinct from false
           and not exists (select 1 from public.deals d where d.request_id = q.id and d.status <> 'cancelled')
           and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = x.offer_id and f.active)) >= 2 then
      raise exception 'Одновременно можно просить придержать не больше двух предложений' using errcode = '54000', hint = 'hold_limit';
    end if;
    insert into gimmi_market.holds (request_id, offer_id, until) values (r.id, o.id, p_until);
    perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', o.seller_id, 'offer', o.id, 'request', r.id,
      'title', 'Покупатель просит придержать предложение',
      'body', v_title || ' — до ' || gimmi_market.date_text(p_until, p_tz) || '. Ответь, сможешь ли. Это договорённость, а не бронь.'));

  elsif p_action = 'more' then
    if h.offer_id is null then raise exception 'Покупатель не просил придержать это предложение' using errcode = '55000'; end if;
    if h.extended then
      if h.until > now() + interval '23 hours' then return jsonb_build_object('ok', true, 'hold', gimmi_market.hold_view(o.id)); end if;
      raise exception 'Ещё день можно взять только один раз' using errcode = '55000';
    end if;
    if h.answer is false then raise exception 'Продавец ответил, что придержать не может' using errcode = '55000'; end if;
    if h.until > now() then raise exception 'Ещё день можно взять, когда подойдёт срок' using errcode = '55000'; end if;
    update gimmi_market.holds set until = now() + interval '1 day', extended = true, reminded_at = null where offer_id = o.id returning * into h;
    perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', o.seller_id, 'offer', o.id, 'request', r.id,
      'title', 'Покупатель просит ещё день',
      'body', v_title || ' — решит до ' || gimmi_market.date_text(h.until, p_tz) || '. Не можешь ждать — ответь «Не могу».'));

  else
    if h.offer_id is null then raise exception 'Покупатель не просил придержать это предложение' using errcode = '55000'; end if;
    if h.until <= now() then raise exception 'Срок просьбы уже прошёл' using errcode = '55000'; end if;
    if h.answer is not distinct from (p_action = 'yes') then return jsonb_build_object('ok', true, 'hold', gimmi_market.hold_view(o.id)); end if;
    if h.answer is false then raise exception 'Ты уже ответил, что придержать не можешь' using errcode = '55000'; end if;
    update gimmi_market.holds set answer = (p_action = 'yes'), answered_at = now() where offer_id = o.id returning * into h;
    perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'offer', o.id, 'request', r.id,
      'title', case when h.answer then 'Продавец придержит предложение' else 'Продавец не может придержать предложение' end,
      'body', v_title || case when h.answer then ' — до ' || gimmi_market.date_text(h.until, p_tz) || '. Это договорённость, а не бронь: реши к этому часу.'
                              else '. Выбрать его можно и сейчас.' end));
  end if;
  return jsonb_build_object('ok', true, 'hold', gimmi_market.hold_view(o.id));
end $function$;

CREATE OR REPLACE FUNCTION public.gimi_corp_offers_v145(p_request uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('offer_id', c.offer_id, 'vat', c.vat, 'make_days', c.make_days, 'delivery_days', c.delivery_days,
      'sample', c.sample, 'logo', c.logo, 'logo_price', c.logo_price, 'pack', c.pack, 'comment', c.comment, 'file', case when c.file ? 'path' then jsonb_build_object('path', c.file ->> 'path', 'name', gimmi_core.file_name(c.file ->> 'name', c.file ->> 'path')) else c.file end)), '[]'::jsonb)
  from gimi_v145_private.corp_offers c join public.offers o on o.id = c.offer_id join public.requests r on r.id = o.request_id
  where o.request_id = p_request and (select auth.uid()) is not null and (o.seller_id = (select auth.uid()) or r.buyer_id = (select auth.uid()) and gimmi_market.offer_open(o.id));
$function$;

CREATE OR REPLACE FUNCTION hochu_comfort_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;mid uuid;rid uuid;oid uuid;reply uuid;send_token uuid;finger text;existing hochu_comfort_private.sends;body text;result jsonb;off integer:=greatest(0,least(100000,coalesce((p_data->>'offset')::integer,0)));
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action in('preferred_get','preferred_set') then
  rid:=(p_data->>'request_id')::uuid;oid:=(p_data->>'offer_id')::uuid;
  if not exists(select 1 from public.requests r where r.id=rid and r.buyer_id=a and not r.is_hidden) then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='preferred_set' then
   if oid is not null and not exists(select 1 from public.offers o where o.id=oid and o.request_id=rid and hochu_calls_private.allowed_pair(a,o.seller_id)) then raise exception 'Предложение недоступно' using errcode='42501';end if;
   if oid is null then delete from hochu_comfort_private.preferred where user_id=a and request_id=rid;
   else insert into hochu_comfort_private.preferred values(a,rid,oid) on conflict(user_id,request_id) do update set offer_id=excluded.offer_id;end if;
  end if;
  return jsonb_build_object('offer_id',(select p.offer_id from hochu_comfort_private.preferred p join public.offers o on o.id=p.offer_id where p.user_id=a and p.request_id=rid and hochu_calls_private.allowed_pair(a,o.seller_id)));
 end if;
 if p_action='history' then
  oid:=(p_data->>'offer_id')::uuid;if not hochu_comfort_private.access('offer',oid,a) or not gimmi_market.offer_open(oid) and not exists(select 1 from public.offers o where o.id=oid and o.seller_id=a) then raise exception 'Предложение недоступно' using errcode='42501';end if;
  with page as(select h.* from hochu_comfort_private.offer_history h where h.offer_id=oid order by h.id desc offset off limit 21)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select id,old_price,new_price,old_description,new_description,created_at from page order by id desc limit 20)x),'[]'::jsonb),'more',(select count(*)>20 from page),'deal_id',(select d.id from public.deals d where d.offer_id=oid and a in(d.buyer_id,d.seller_id) limit 1)) into result;return result;
 end if;
 if not hochu_comfort_private.access(k,ctx,a) and not (p_action='chat_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна' using errcode='42501';end if;
 if p_action='chat_meta' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 сообщений за запрос';end if;
  return jsonb_build_object('replies',coalesce((select jsonb_agg(jsonb_build_object('message_id',r.message_id,'reply_id',r.reply_id,'message',hochu_comfort_private.message(k,ctx,r.reply_id))) from hochu_comfort_private.replies r where r.kind=k and r.context_id=ctx and r.message_id in(select value::uuid from jsonb_array_elements_text(p_data->'ids')) and hochu_comfort_private.message(k,ctx,r.message_id) is not null),'[]'::jsonb),'pins',coalesce((select jsonb_agg(jsonb_build_object('id',p.message_id,'message',hochu_comfort_private.message(k,ctx,p.message_id)) order by p.created_at) from hochu_comfort_private.pins p where p.kind=k and p.context_id=ctx and hochu_comfort_private.message(k,ctx,p.message_id) is not null),'[]'::jsonb));
 elsif p_action='pin' then
  mid:=(p_data->>'message_id')::uuid;if hochu_comfort_private.message(k,ctx,mid) is null then raise exception 'Сообщение недоступно' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended('comfort:pin:'||k||ctx::text,0));
  if coalesce((p_data->>'enabled')::boolean,true) then
   if not exists(select 1 from hochu_comfort_private.pins where kind=k and context_id=ctx and message_id=mid) and (select count(*) from hochu_comfort_private.pins where kind=k and context_id=ctx)>=3 then raise exception 'Можно закрепить до трёх сообщений';end if;
   insert into hochu_comfort_private.pins(kind,context_id,message_id,actor_id) values(k,ctx,mid,a) on conflict do nothing;
  else delete from hochu_comfort_private.pins where kind=k and context_id=ctx and message_id=mid;end if;return '{}'::jsonb;
 elsif p_action='send' then
  send_token:=(p_data->>'token')::uuid;reply:=(p_data->>'reply_id')::uuid;body:=btrim(coalesce(p_data->>'body',''));
  if send_token is null or char_length(body)>2000 or body='' and not(p_data ? 'path') then raise exception 'Напиши сообщение до 2000 символов';end if;
  finger:=md5(jsonb_build_array(k,ctx,reply,body,p_data->>'path',p_data->>'name')::text);
  perform pg_advisory_xact_lock(hashtextextended('comfort:send:'||a::text||send_token::text,0));
  select * into existing from hochu_comfort_private.sends where actor_id=a and sends.token=send_token;
  if found then if existing.fingerprint<>finger then raise exception 'Этот запрос уже отправлен с другим содержимым';end if;return jsonb_build_object('id',existing.message_id);end if;
  if reply is not null and hochu_comfort_private.message(k,ctx,reply) is null then raise exception 'Сообщение для ответа недоступно' using errcode='42501';end if;
  if k='direct' then
   if p_data ? 'path' then result:=public.hochu_service_v30('file_send',jsonb_build_object('chat_id',ctx,'path',p_data->>'path','name',p_data->>'name','body',body));mid:=(result#>>'{}')::uuid;
   else mid:=public.hochu_direct_send_v237(ctx,body);end if;
  else
   if p_data ? 'path' then raise exception 'Вложения отправляются через личный чат';end if;
   if not public.hochu_can_post_v10('message') then raise exception 'Достигнут лимит сообщений' using errcode='42501';end if;
   insert into public.messages(offer_id,sender_id,body) values(ctx,a,body) returning id into mid;
  end if;
  if reply is not null then insert into hochu_comfort_private.replies(kind,context_id,message_id,reply_id) values(k,ctx,mid,reply) on conflict do nothing;end if;
  insert into hochu_comfort_private.sends(actor_id,token,kind,context_id,message_id,fingerprint) values(a,send_token,k,ctx,mid,finger);
  return jsonb_build_object('id',mid);
 end if;
 raise exception 'Неизвестное действие';
end$function$;

CREATE OR REPLACE FUNCTION hochu_trade_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();rid uuid:=(p_data->>'request_id')::uuid;oid uuid:=(p_data->>'offer_id')::uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;sid uuid:=(p_data->>'seller_id')::uuid;r public.requests;o public.offers;d public.deals;f hochu_trade_private.feedback;w hochu_trade_private.watches;v hochu_trade_private.voices;reason text;pnote text;target numeric;flag boolean;result jsonb;p text;meta jsonb;mime text;bytes bigint;duration integer;mid uuid;finger text;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action='meta' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 предложений';end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'valid_until',x.valid_until,'quantity',x.quantity,'feedback',case when x.active then jsonb_build_object('reason',x.reason,'note',x.note) end,'again',(select jsonb_build_object('answer',pa.answer,'at',coalesce(pa.answered_at,pa.asked_at)) from gimmi_market.price_asks pa where pa.offer_id=x.id),'edit',gimmi_market.offer_edit_view(x.id),'hold',gimmi_market.hold_view(x.id))) from(
   select ofr.id,coalesce(ren.valid_until,ofr.valid_until) as valid_until,req.quantity,fb.active,fb.reason,fb.note
   from public.offers ofr join public.requests req on req.id=ofr.request_id
   left join hochu_trade_private.feedback fb on fb.offer_id=ofr.id
   left join hochu_trade_private.renewals ren on ren.offer_id=ofr.id
   where ofr.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids'))
   and(a=ofr.seller_id or a=req.buyer_id and gimmi_market.offer_open(ofr.id)) and not req.is_hidden and hochu_calls_private.allowed_pair(ofr.seller_id,req.buyer_id)
  )x),'[]'::jsonb);
 elsif p_action='renew' then
  select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id for update;
  if o.seller_id is distinct from a or r.status<>'open' or r.is_hidden or not hochu_calls_private.allowed_pair(a,r.buyer_id) or exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then raise exception 'Подтверждение цены недоступно' using errcode='42501';end if;
  if coalesce((select valid_until from hochu_trade_private.renewals where offer_id=oid),o.valid_until) is null or coalesce((select valid_until from hochu_trade_private.renewals where offer_id=oid),o.valid_until)>clock_timestamp() then raise exception 'Срок текущей цены ещё не истёк';end if;
  if (p_data->>'valid_until')::timestamptz<=clock_timestamp() or (p_data->>'valid_until')::timestamptz>clock_timestamp()+interval '90 days' or p_data->>'valid_until' is null then raise exception 'Укажи будущую дату, не дальше 90 дней';end if;
  insert into hochu_trade_private.renewals values(oid,(p_data->>'valid_until')::timestamptz) on conflict(offer_id) do update set valid_until=excluded.valid_until;
  update gimmi_market.price_asks set answer=true,answered_at=now() where offer_id=oid and answer is distinct from true;
  perform hochu_trade_private.check_price(oid);return '{}'::jsonb;
 elsif p_action in('note_get','note_set') then
  if sid=a or not(exists(select 1 from public.offers ofr join public.requests req on req.id=ofr.request_id where ofr.seller_id=sid and req.buyer_id=a) or exists(select 1 from hochu_trade_private.notes where user_id=a and seller_id=sid)) then raise exception 'Продавец недоступен' using errcode='42501';end if;
  if p_action='note_set' then pnote:=btrim(coalesce(p_data->>'note',''));if char_length(pnote)>1000 then raise exception 'До 1000 символов';end if;if pnote='' then delete from hochu_trade_private.notes where user_id=a and seller_id=sid;else insert into hochu_trade_private.notes values(a,sid,pnote) on conflict(user_id,seller_id) do update set note=excluded.note;end if;end if;
  return jsonb_build_object('note',coalesce((select note from hochu_trade_private.notes where user_id=a and seller_id=sid),''));
 elsif p_action='feedback' then
  select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id for update;
  if r.buyer_id is distinct from a or r.is_hidden or not hochu_calls_private.allowed_pair(a,o.seller_id) or exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then raise exception 'Отказ сейчас недоступен' using errcode='42501';end if;
  flag:=coalesce((p_data->>'active')::boolean,true);reason:=coalesce(p_data->>'reason','unspecified');pnote:=btrim(coalesce(p_data->>'note',''));if reason not in('price','model','delivery','other','unspecified','mistake') or char_length(pnote)>300 then raise exception 'Проверь причину и комментарий';end if;
  select * into f from hochu_trade_private.feedback where offer_id=oid;
  insert into hochu_trade_private.feedback(offer_id,buyer_id,reason,note,active) values(oid,a,reason,pnote,flag) on conflict(offer_id) do update set reason=excluded.reason,note=excluded.note,active=excluded.active,updated_at=clock_timestamp();
  if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) and flag is distinct from coalesce(f.active,false) then
   insert into hochu_auction_private.bid_marks(request_id,offer_id,kind,price,reason,note)
   values(r.id,o.id,case when flag then 'rejected' else 'restored' end,o.price,case when not flag then '' else case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end end,case when flag then pnote else '' end);
   update hochu_auction_private.auctions set revision=revision+1 where request_id=r.id;
  end if;
  if flag and (f.notified_at is null or f.notified_at<clock_timestamp()-interval '24 hours') then
   insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(o.seller_id,r.id,o.id,'Покупатель отклонил предложение',case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);
   update hochu_trade_private.feedback set notified_at=clock_timestamp() where offer_id=oid;
  end if;return '{}'::jsonb;
 elsif p_action in('watch_get','watch_set','stats') then
  select * into r from public.requests where id=rid;if r.buyer_id is distinct from a or r.is_hidden then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='stats' then
   return jsonb_build_object(
    'views',(select count(*) from hochu_guidance_private.seller_views sv where sv.request_id=rid and hochu_calls_private.allowed_pair(a,sv.viewer_id)),
    'offered_after_view',(select count(*) from hochu_guidance_private.seller_views sv where sv.request_id=rid and hochu_calls_private.allowed_pair(a,sv.viewer_id) and exists(select 1 from public.offers ofr where ofr.request_id=rid and ofr.seller_id=sv.viewer_id and ofr.created_at>=sv.seen_at)),
    'offers',(select count(*) from public.offers ofr where ofr.request_id=rid and hochu_calls_private.allowed_pair(a,ofr.seller_id)),
    'selected',(select count(*) from public.deals dl where dl.request_id=rid and hochu_calls_private.allowed_pair(dl.buyer_id,dl.seller_id)),
    'completed',(select count(*) from public.deals dl where dl.request_id=rid and dl.status='completed' and hochu_calls_private.allowed_pair(dl.buyer_id,dl.seller_id)));
  end if;
  if p_action='watch_set' then
   target:=(p_data->>'threshold')::numeric;flag:=coalesce((p_data->>'enabled')::boolean,true);if target is null or target<=0 or target>1000000000 or target<>trunc(target,2) then raise exception 'Укажи сумму от 0,01 до 1 000 000 000 ₽';end if;
   insert into hochu_trade_private.watches values(rid,a,target,flag,1) on conflict(request_id) do update set threshold=excluded.threshold,enabled=excluded.enabled,generation=case when watches.threshold is distinct from excluded.threshold or not watches.enabled and excluded.enabled then watches.generation+1 else watches.generation end;
   for oid in select id from public.offers where request_id=rid order by price,id loop perform hochu_trade_private.check_price(oid);end loop;
  end if;
  select * into w from hochu_trade_private.watches where request_id=rid;return jsonb_build_object('threshold',w.threshold,'enabled',coalesce(w.enabled,false));
 elsif p_action='handover' then
  select * into d from public.deals where id=(p_data->>'deal_id')::uuid and a in(buyer_id,seller_id);if d.id is null or not hochu_comfort_private.access('offer',d.offer_id,a) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into r from public.requests where id=d.request_id;select * into o from public.offers where id=d.offer_id;
  return jsonb_build_object('quantity',d.quantity,'price',coalesce(d.offer_price,o.price),'was',gimmi_market.deal_was(d.id),'description',coalesce(d.offer_description,o.description),'city',r.city,'category',r.category,'offer_id',d.offer_id,'schedule',public.hochu_guidance_v32('get',jsonb_build_object('deal_id',d.id)));
 elsif p_action in('voice_send','voice_meta') then
  if not hochu_comfort_private.access(k,ctx,a) and not (p_action='voice_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна' using errcode='42501';end if;
  if p_action='voice_meta' then
   if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 сообщений';end if;
   return coalesce((select jsonb_agg(jsonb_build_object('message_id',x.message_id,'path',x.path,'mime',x.mime,'duration_ms',x.duration_ms,'size',x.size)) from hochu_trade_private.voices x where x.kind=k and x.context_id=ctx and x.message_id in(select value::uuid from jsonb_array_elements_text(p_data->'ids'))),'[]'::jsonb);
  end if;
  p:=p_data->>'path';duration:=(p_data->>'duration_ms')::integer;finger:=md5(jsonb_build_array(coalesce(p_data->>'body',''),p_data->>'reply_id')::text);
  if split_part(p,'/',1)<>a::text or split_part(p,'/',2)<>k or split_part(p,'/',3)<>ctx::text then raise exception 'Неверное вложение' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended('voice:'||p,0));select * into v from hochu_trade_private.voices where path=p;
  if found then if v.owner_id<>a or v.fingerprint<>finger then raise exception 'Запись уже отправлена с другой подписью';end if;return jsonb_build_object('id',v.message_id);end if;
  if not hochu_trade_private.voice_access(p,'write') or duration is null or duration not between 1 and 180000 then raise exception 'Нужна запись до трёх минут';end if;
  select metadata into meta from storage.objects where bucket_id='hochu-voice-v55' and name=p;mime:=lower(meta->>'mimetype');bytes:=(meta->>'size')::bigint;
  if mime is null or mime not in('audio/webm','audio/ogg','audio/mp4') or bytes is null or bytes not between 1 and 10485760 or (split_part(p,'.',2)='m4a' and mime<>'audio/mp4') or (split_part(p,'.',2)='webm' and mime<>'audio/webm') or (split_part(p,'.',2)='ogg' and mime<>'audio/ogg') then raise exception 'Файл записи не найден или имеет неверный формат';end if;
  result:=public.hochu_comfort_v54('send',jsonb_build_object('kind',k,'context_id',ctx,'token',p_data->>'token','reply_id',p_data->>'reply_id','body',coalesce(nullif(btrim(p_data->>'body'),''),'🎤 Голосовое сообщение')));mid:=(result->>'id')::uuid;
  insert into hochu_trade_private.voices values(k,ctx,mid,a,p,mime,bytes,duration,finger);return jsonb_build_object('id',mid);
 end if;
 raise exception 'Неизвестное действие';
end$function$;
