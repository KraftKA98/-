-- Откат 20270130100200_gimmi_case_notices.sql: спор снова без уведомлений о сообщениях, итог — только в окне спора. Уведомления и споры не удаляются.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('gimmi_market.deal_finish(uuid,boolean)', $a$'Вопрос решён. Закрываю спор и завершаю сделку.');
    perform gimmi_market.case_seen(p_deal, d.buyer_id); -- аудит 119, п. 809: спор закрыт — отвечать не на что
$a$, $a$'Вопрос решён. Закрываю спор и завершаю сделку.');
$a$);
select pg_temp.back('hochu_workspace_private.api(text,jsonb)', $a$'case',gimmi_market.deal_case(d.id,actor),'verdict',gimmi_market.deal_verdict(d.id,actor),$a$, $a$'case',gimmi_market.deal_case(d.id,actor),$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$select u,d.offer_id,d.request_id,
     case p->>'decision' when 'buyer' then 'Спор решён в пользу покупателя' when 'seller' then 'Спор решён в пользу продавца' when 'agreement' then 'Спор закрыт: вы договорились' else 'Спор рассмотрен: соглашения нет' end,
     '«'||left(coalesce((select _sql_r.title from public.requests _sql_r where _sql_r.id=d.request_id),'Сделка'),80)||'»: '||left(regexp_replace(body,'\s+',' ','g'),160)||case when char_length(body)>160 then '…' else '' end||' Полностью — в «Споре по сделке».'
     from unnest(array[d.buyer_id,d.seller_id]) u; -- п. 820: итог и начало решения$a$, $a$select u,d.offer_id,d.request_id,'Претензия рассмотрена','Решение и обоснование доступны участникам в защите сделки.' from unnest(array[d.buyer_id,d.seller_id]) u;$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,body);
   perform gimmi_market.case_tell(c.deal_id,actor); -- п. 809
$a$, $a$   insert into hochu_growth_private.case_messages(case_id,author_id,body) values(id,actor,body);
$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$  select * into c from hochu_growth_private.cases where deal_id=id;
  perform gimmi_market.case_seen(id,actor); -- п. 809: спор открыт на экране — «ждёт ответа» прочитано
  return jsonb_build_object('deal_id',id,$a$, $a$  select * into c from hochu_growth_private.cases where deal_id=id;
  return jsonb_build_object('deal_id',id,$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$'Открой «Спор по сделке», чтобы ответить и добавить доказательства.'$a$, $a$'Открой защиту сделки, чтобы ответить и добавить доказательства.'$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$   insert into hochu_growth_private.evidence(deal_id,author_id,note,object_path) values(id,actor,body,path);
   perform gimmi_market.case_tell(id,actor,'новое доказательство, ждёт ответа'); -- аудит 119, п. 809
$a$, $a$   insert into hochu_growth_private.evidence(deal_id,author_id,note,object_path) values(id,actor,body,path);
$a$);
drop function gimmi_market.case_tell(uuid, uuid, text);
drop function gimmi_market.case_seen(uuid, uuid);
drop function gimmi_market.deal_verdict(uuid, uuid);
