-- ГИММИ: новый аудит, п. 515 — покупатель просит продавца придержать предложение до названного часа.
-- Было: думаешь — молчишь. Продавец не знает, ждать ли, а напоминания «пора выбрать» нет: за пять дней без выбора покупателю
-- не приходит ничего (проверено на стенде всеми фоновыми задачами).
-- Стало:
--  1) gimmi_offer_hold(предложение, действие, срок, пояс): «ask» — просьба покупателя, не дальше трёх дней и не больше двух сразу;
--     «yes» / «no» — ответ продавца; «more» — ещё день, один раз, когда срок подошёл;
--  2) в назначенный час покупателю приходит «Пора решить» (задача gimmi-hold-remind в диспетчере gimmi_ops_v151.tasks);
--  3) hochu_trade_v55('meta') отдаёт просьбу полем hold обеим сторонам.
-- Это договорённость, а не бронь: выбор, отказ, правка и закрытие предложения работают как раньше.
-- Совместимость: выложенный сайт поле hold не читает, новую функцию не вызывает.

create table if not exists gimmi_market.holds (
  request_id uuid not null references public.requests(id) on delete cascade,  -- сначала желание, потом предложение: порядок замков
  offer_id uuid primary key references public.offers(id) on delete cascade,   -- одна просьба на предложение
  until timestamptz not null,
  asked_at timestamptz not null default now(),
  answer boolean,                          -- null — продавец не ответил
  answered_at timestamptz,
  extended boolean not null default false, -- «Ещё день» уже брали
  reminded_at timestamptz                  -- «Пора решить» отправлено
);
create index if not exists holds_request on gimmi_market.holds (request_id);
create index if not exists holds_due on gimmi_market.holds (until) where reminded_at is null;
alter table gimmi_market.holds enable row level security;
revoke all on table gimmi_market.holds from public, anon, authenticated;

create or replace function gimmi_market.hold_view(p_offer uuid)
returns jsonb language sql stable security definer set search_path = '' as $function$
  select jsonb_build_object('until', h.until, 'answer', h.answer, 'extended', h.extended) from gimmi_market.holds h where h.offer_id = p_offer
$function$;
revoke all on function gimmi_market.hold_view(uuid) from public, anon, authenticated;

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
   and a in(ofr.seller_id,req.buyer_id) and not req.is_hidden and hochu_calls_private.allowed_pair(ofr.seller_id,req.buyer_id)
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

create or replace function public.gimmi_offer_hold(p_offer uuid, p_action text, p_until timestamptz default null, p_tz text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare a uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; h gimmi_market.holds%rowtype; v_title text;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('ask', 'yes', 'no', 'more') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  select * into o from public.offers where id = p_offer;
  select * into r from public.requests where id = o.request_id for update;
  if r.id is null or a is distinct from (case when p_action in ('ask', 'more') then r.buyer_id else o.seller_id end) then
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
revoke all on function public.gimmi_offer_hold(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.gimmi_offer_hold(uuid, text, timestamptz, text) to authenticated;

-- Срок подошёл: «Пора решить» — если выбор ещё возможен. Отметка ставится всем подошедшим, чтобы не проверять их снова.
create or replace function gimmi_market.hold_tick()
returns void language plpgsql security definer set search_path = '' as $function$
declare x record;
begin
  for x in
    update gimmi_market.holds h set reminded_at = now()
     where h.offer_id in (select offer_id from gimmi_market.holds where reminded_at is null and until <= now() order by until limit 200 for update skip locked)
    returning h.offer_id, h.request_id, h.answer
  loop
    perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'offer', o.id, 'request', r.id,
        'title', 'Пора решить: выбираешь это предложение?',
        'body', '«' || left(r.title, 70) || '»: выбери продавца, возьми ещё день или скажи, что не подходит.'))
      from public.requests r join public.offers o on o.id = x.offer_id
     where r.id = x.request_id and x.answer is distinct from false and r.status = 'open' and not r.is_hidden
       and hochu_calls_private.allowed_pair(r.buyer_id, o.seller_id)
       and not exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled')
       and not exists (select 1 from hochu_trade_private.feedback f where f.offer_id = o.id and f.active);
  end loop;
end $function$;
revoke all on function gimmi_market.hold_tick() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-hold-remind', 'gimmi_market.hold_tick()', interval '1 minute', 40, true,
  'exists (select 1 from gimmi_market.holds where reminded_at is null and until <= now())',
  'новый аудит, п. 515: «Пора решить» покупателю в час, до которого продавец придержал предложение')
on conflict (name) do nothing;
