-- Аудит 164.3.118, пп. 809 и 820: спор больше не молчит, а его итог виден там, где принимают следующий шаг.
-- п. 809: сообщение стороны и новое доказательство — уведомление второй стороне, сообщение модератора — обеим. Текст сообщения и фото
--   в уведомление не кладём: только название вещи и «ждёт ответа». Пока прежнее не прочитано, обновляем его. Открыл спор — прочитано.
-- п. 820: итог спора — в ответе о сделке (verdict: решение, слова модератора, дата) и в уведомлении; «защита сделки» → «спор по сделке».
-- Прежний сайт работает как раньше: новое поле он не замечает, новые уведомления ведут в сделку.
set local lock_timeout = '2s';

-- Уведомление о новом в споре. Закрытый спор ответа не ждёт. Автор — не сторона сделки: пишет модератор, уведомляем обе стороны.
create function gimmi_market.case_tell(p_deal uuid, p_actor uuid, p_what text default 'ждёт ответа') returns void
language plpgsql security definer set search_path to '' as $function$
declare d public.deals; v_user uuid; v_side boolean; v_title text; v_body text;
begin
  select * into d from public.deals where id = p_deal;
  if d.id is null or not exists (select 1 from hochu_growth_private.cases c where c.deal_id = p_deal and c.status = 'open') then return; end if;
  v_side := p_actor in (d.buyer_id, d.seller_id);
  v_title := case when v_side then 'Ответ в споре' else 'Модератор просит ответить в споре' end;
  v_body := '«' || pg_catalog.left(coalesce((select r.title from public.requests r where r.id = d.request_id), 'Сделка'), 80) || '»: ' || p_what || '. Открой «Спор по сделке».';
  foreach v_user in array array[d.buyer_id, d.seller_id] loop
    if v_user = p_actor then continue; end if;
    update public.notifications n set body = v_body, created_at = clock_timestamp()
     where n.id = (select x.id from public.notifications x where x.recipient_id = v_user and x.offer_id = d.offer_id and x.title = v_title and x.read_at is null order by x.created_at desc limit 1);
    if not found then
      insert into public.notifications (recipient_id, offer_id, request_id, title, body) values (v_user, d.offer_id, d.request_id, v_title, v_body);
    end if;
  end loop;
end $function$;
-- Открыл спор — уведомления «ждёт ответа» прочитаны; спор закрыт — отвечать больше не на что обеим сторонам.
create function gimmi_market.case_seen(p_deal uuid, p_user uuid) returns void
language sql security definer set search_path to '' as $function$
  update public.notifications n set read_at = clock_timestamp()
    from public.deals d
   where d.id = p_deal and n.offer_id = d.offer_id and n.read_at is null and n.title in ('Ответ в споре', 'Модератор просит ответить в споре')
     and (n.recipient_id = p_user or (n.recipient_id in (d.buyer_id, d.seller_id) and not exists (select 1 from hochu_growth_private.cases c where c.deal_id = p_deal and c.status = 'open')))
$function$;
-- Чем закончился последний спор по сделке. show — показывать на экране сделки: пока она не закрыта; претензию после закрытия решил модератор — тоже.
create function gimmi_market.deal_verdict(p_deal uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('decision', c.decision, 'text', case when c.reviewed_by is not null then c.resolution end, 'at', c.resolved_at,
      'show', c.decision <> 'withdrawn' and (d.status = 'selected' or (c.reviewed_by is not null and c.resolved_at > coalesce(d.completed_at,
        (select max(e.created_at) from hochu_workspace_private.events e where e.deal_id = d.id and e.stage = 'cancelled')))))
    from hochu_growth_private.cases c join public.deals d on d.id = c.deal_id
   where c.deal_id = p_deal and c.status = 'resolved' and p_user in (d.buyer_id, d.seller_id)
$function$;
revoke all on function gimmi_market.case_tell(uuid, uuid, text), gimmi_market.case_seen(uuid, uuid), gimmi_market.deal_verdict(uuid, uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$   insert into hochu_growth_private.evidence(deal_id,author_id,note,object_path) values(id,actor,body,path);
$a$, $a$   insert into hochu_growth_private.evidence(deal_id,author_id,note,object_path) values(id,actor,body,path);
   perform gimmi_market.case_tell(id,actor,'новое доказательство, ждёт ответа'); -- аудит 119, п. 809
$a$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$'Открой защиту сделки, чтобы ответить и добавить доказательства.'$a$, $a$'Открой «Спор по сделке», чтобы ответить и добавить доказательства.'$a$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$  select * into c from hochu_growth_private.cases where deal_id=id;
  return jsonb_build_object('deal_id',id,$a$, $a$  select * into c from hochu_growth_private.cases where deal_id=id;
  perform gimmi_market.case_seen(id,actor); -- п. 809: спор открыт на экране — «ждёт ответа» прочитано
  return jsonb_build_object('deal_id',id,$a$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,body);
$a$, $a$   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,body);
   perform gimmi_market.case_tell(c.deal_id,actor); -- п. 809
$a$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)', $a$select u,d.offer_id,d.request_id,'Претензия рассмотрена','Решение и обоснование доступны участникам в защите сделки.' from unnest(array[d.buyer_id,d.seller_id]) u;$a$,
  $a$select u,d.offer_id,d.request_id,
     case p->>'decision' when 'buyer' then 'Спор решён в пользу покупателя' when 'seller' then 'Спор решён в пользу продавца' when 'agreement' then 'Спор закрыт: вы договорились' else 'Спор рассмотрен: соглашения нет' end,
     '«'||left(coalesce((select _sql_r.title from public.requests _sql_r where _sql_r.id=d.request_id),'Сделка'),80)||'»: '||left(regexp_replace(body,'\s+',' ','g'),160)||case when char_length(body)>160 then '…' else '' end||' Полностью — в «Споре по сделке».'
     from unnest(array[d.buyer_id,d.seller_id]) u; -- п. 820: итог и начало решения$a$);
select pg_temp.patch('hochu_workspace_private.api(text,jsonb)', $a$'case',gimmi_market.deal_case(d.id,actor),$a$, $a$'case',gimmi_market.deal_case(d.id,actor),'verdict',gimmi_market.deal_verdict(d.id,actor),$a$);
select pg_temp.patch('gimmi_market.deal_finish(uuid,boolean)', $a$'Вопрос решён. Закрываю спор и завершаю сделку.');
$a$, $a$'Вопрос решён. Закрываю спор и завершаю сделку.');
    perform gimmi_market.case_seen(p_deal, d.buyer_id); -- аудит 119, п. 809: спор закрыт — отвечать не на что
$a$);
