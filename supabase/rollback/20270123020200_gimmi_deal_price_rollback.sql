-- Откат 20270123020200_gimmi_deal_price.sql (новый аудит, п. 456): сделка снова берёт цену предложения, чек — цену варианта.
-- Сделки, уже заключённые по согласованной цене, остаются с ней.
delete from gimmi_ops_v151.tasks where name = 'gimmi-deal-prices';
delete from gimmi_ops_v151.alerts where key in ('deal_price', 'deal_price_old');

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;
  if off=0 and filter='open' then result:=result||jsonb_build_object('price_gaps',coalesce((select jsonb_agg(to_jsonb(g)) from(select * from gimmi_market.deal_price_gaps() limit 30) g),'[]'::jsonb));end if;return result;
 elsif p_action='buyer_review' then$$,
  $$  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb)) into result;return result;
 elsif p_action='buyer_review' then$$);
select pg_temp.patch('gimi_v122_private.deal_state(uuid,uuid)',
  $$'price', v_price::text, 'was', gimmi_market.deal_was(d.id)::text, 'description', v_text,$$,
  $$'price', v_price::text, 'description', v_text,$$);
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  $$'price',coalesce(d.offer_price,o.price),'was',gimmi_market.deal_was(d.id),'description',$$,
  $$'price',coalesce(d.offer_price,o.price),'description',$$);
select pg_temp.patch('hochu_growth_private.deal_api(text,jsonb)',
  $$'was',gimmi_market.deal_was(id),'receipt',(select to_jsonb(_sql_r)-'deal_id' from$$,
  $$'receipt',(select to_jsonb(_sql_r)-'deal_id' from$$);
select pg_temp.patch('hochu_growth_private.receipt_and_reward()',
  $$coalesce(new.offer_price,_sql_o.price),_sql_r.description,coalesce(new.offer_description,_sql_o.description),$$,
  $$coalesce((select price from hochu_growth_private.quotes _sql_q where _sql_q.offer_id=new.offer_id and _sql_q.status='selecting' and _sql_q.expires_at>clock_timestamp() order by created_at desc limit 1),_sql_o.price),_sql_r.description,_sql_o.description,$$);

CREATE OR REPLACE FUNCTION hochu_trade_private.deal_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare q public.requests;o public.offers;begin
 select * into q from public.requests where id=new.request_id for update;select * into o from public.offers where id=new.offer_id and request_id=q.id;
 if o.id is null then raise exception 'Предложение недоступно' using errcode='42501';end if;
 if coalesce((select valid_until from hochu_trade_private.renewals where offer_id=o.id),o.valid_until)<=clock_timestamp() then raise exception 'Срок действия предложения истёк. Уточни новую цену в чате';end if;
 if exists(select 1 from hochu_trade_private.feedback where offer_id=o.id and active) then raise exception 'Сначала верни предложение на рассмотрение';end if;
 new.quantity:=q.quantity;new.offer_price:=o.price;new.offer_description:=o.description;return new;
end$function$
;
drop function if exists gimmi_market.deal_price_check();
drop function if exists gimmi_market.deal_price_gaps();
drop function if exists gimmi_market.deal_was(uuid);
drop function if exists gimmi_market.agreed_terms(text, numeric, numeric);
