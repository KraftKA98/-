-- Откат 20270129100100_gimmi_offer_withdraw.sql. Снятые предложения остаются недоступными для выбора («уже не в силе»):
-- причина и счётчик теряются, ответ — нет.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('gimmi_outbox.request_again(public.requests)', 'where a.reason is null and a.asked_at', 'where a.asked_at');
select pg_temp.back('hochu_trade_private.api(text,jsonb)', 'answer=true,reason=null,answered_at', 'answer=true,answered_at');
select pg_temp.back('hochu_trade_private.api(text,jsonb)', ',''reason'',pa.reason)', ')');
select pg_temp.back('public.gimmi_offer_edit(uuid,jsonb)',
  'answer = true, reason = null, answered_at', 'answer = true, answered_at');
select pg_temp.back('public.gimmi_offer_price_answer(uuid,boolean)',
  E'  if p_ok and exists (select 1 from gimmi_market.price_asks where offer_id = o.id and reason is not null) then\n'
  '    perform gimmi_ops_v151.enqueue(''outbox:notice'', jsonb_build_object(''user'', r.buyer_id, ''offer'', o.id, ''request'', r.id,\n'
  '      ''title'', ''Предложение снова в силе'', ''body'', ''По желанию «'' || left(r.title, 80) || ''» продавец вернул предложение: его опять можно выбрать.''));\n'
  '  end if;\n'
  '  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at',
  '  update gimmi_market.price_asks set answer = p_ok, answered_at');
select pg_temp.back('gimmi_market.offer_gone(uuid)',
  E'    when exists (select 1 from gimmi_market.price_asks a where a.offer_id = p_offer and a.reason is not null) then ''Продавец снял предложение. Выбери другое или напиши ему''\n', '');
drop function public.gimmi_offer_withdraw(uuid, text);
alter table gimmi_market.price_asks drop column reason, drop column taken_back;
