-- Аудит 164.3.117, п. 759: продавец снимает своё предложение, пока его не выбрали.
-- Причина — «продано» или «передумал». Предложение и переписка остаются, выбрать его нельзя: то же место, где уже хранится
-- ответ «цена не в силе» (gimmi_market.price_asks), и те же проверки при выборе. Покупателю — уведомление.
-- Идущие торги не трогаем: там свои правила отзыва ставки (gimmi_auction_withdraw).
set local lock_timeout = '2s';

alter table gimmi_market.price_asks
  add column reason text check (reason in ('sold', 'changed')),
  add column taken_back smallint not null default 0;
comment on column gimmi_market.price_asks.reason is 'П. 759: продавец снял предложение сам — продано или передумал; пусто — ответ на вопрос о цене';
comment on column gimmi_market.price_asks.taken_back is 'П. 759: сколько раз предложение снимали';

create function public.gimmi_offer_withdraw(p_offer_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); o public.offers%rowtype; r public.requests%rowtype; a gimmi_market.price_asks%rowtype;
begin
  if v_uid is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('sold', 'changed') then raise exception 'Выбери причину: продано или передумал' using errcode = '22023'; end if;
  select * into o from public.offers where id = p_offer_id and seller_id = v_uid;
  if o.id is null then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  -- Порядок замков — общий: сначала желание, потом предложение.
  select * into r from public.requests where id = o.request_id for update;
  select * into o from public.offers where id = p_offer_id for update;
  if exists (select 1 from public.deals d where d.request_id = r.id and d.offer_id = o.id and d.status <> 'cancelled') then
    raise exception 'Покупатель уже выбрал тебя: отменить можно в сделке' using errcode = '55000';
  end if;
  if r.status <> 'open' or r.is_hidden or exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled') then
    raise exception 'Покупатель уже выбрал продавца или закрыл желание' using errcode = '55000';
  end if;
  if exists (select 1 from hochu_auction_private.auctions t where t.request_id = r.id and t.ends_at > clock_timestamp()) then
    raise exception 'Идут торги: ставку можно отозвать только в первые 10 минут' using errcode = '55000';
  end if;
  select * into a from gimmi_market.price_asks where offer_id = o.id for update;
  if a.reason is not null then raise exception 'Предложение уже снято' using errcode = '55000'; end if;
  if a.taken_back >= 3 then
    raise exception 'Снять одно предложение можно три раза. Напиши покупателю — он может его отклонить' using errcode = '54000';
  end if;
  insert into gimmi_market.price_asks as p (offer_id, answer, answered_at, reason, taken_back) values (o.id, false, now(), p_reason, 1)
  on conflict (offer_id) do update set answer = false, answered_at = now(), reason = excluded.reason, taken_back = p.taken_back + 1;
  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'offer', o.id, 'request', r.id,
    'title', 'Продавец снял предложение',
    'body', 'По желанию «' || left(r.title, 80) || '»: ' || case p_reason when 'sold' then 'товар уже продан' else 'продавец передумал' end
            || '. Выбрать это предложение нельзя, переписка сохранена.'));
  return jsonb_build_object('answer', false, 'reason', p_reason, 'at', now());
end $function$;
revoke all on function public.gimmi_offer_withdraw(uuid, text) from public, anon;
grant execute on function public.gimmi_offer_withdraw(uuid, text) to authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
-- Почему нельзя выбрать — своими словами для снятого предложения.
select pg_temp.patch('gimmi_market.offer_gone(uuid)',
  '    when exists (select 1 from gimmi_market.price_asks a where a.offer_id = p_offer and a.answer = false)',
  E'    when exists (select 1 from gimmi_market.price_asks a where a.offer_id = p_offer and a.reason is not null) then ''Продавец снял предложение. Выбери другое или напиши ему''\n    when exists (select 1 from gimmi_market.price_asks a where a.offer_id = p_offer and a.answer = false)');
-- Причина уходит на сайт вместе с ответом о цене.
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  '''at'',coalesce(pa.answered_at,pa.asked_at))', '''at'',coalesce(pa.answered_at,pa.asked_at),''reason'',pa.reason)');
-- Вернуть предложение: «цена в силе», новая цена или новый срок. Покупателю — уведомление (изменение цены уведомляет само).
select pg_temp.patch('public.gimmi_offer_price_answer(uuid,boolean)',
  '  update gimmi_market.price_asks set answer = p_ok, answered_at = now() where offer_id = o.id;',
  E'  if p_ok and exists (select 1 from gimmi_market.price_asks where offer_id = o.id and reason is not null) then\n'
  '    perform gimmi_ops_v151.enqueue(''outbox:notice'', jsonb_build_object(''user'', r.buyer_id, ''offer'', o.id, ''request'', r.id,\n'
  '      ''title'', ''Предложение снова в силе'', ''body'', ''По желанию «'' || left(r.title, 80) || ''» продавец вернул предложение: его опять можно выбрать.''));\n'
  '  end if;\n'
  '  update gimmi_market.price_asks set answer = p_ok, reason = null, answered_at = now() where offer_id = o.id;');
select pg_temp.patch('public.gimmi_offer_edit(uuid,jsonb)',
  'update gimmi_market.price_asks set answer = true, answered_at = now() where offer_id = o.id',
  'update gimmi_market.price_asks set answer = true, reason = null, answered_at = now() where offer_id = o.id');
select pg_temp.patch('hochu_trade_private.api(text,jsonb)',
  'update gimmi_market.price_asks set answer=true,answered_at=now() where offer_id=oid', 'update gimmi_market.price_asks set answer=true,reason=null,answered_at=now() where offer_id=oid');
-- Снятое предложение не спрашиваем «цена ещё в силе?» после чужой сорванной сделки.
select pg_temp.patch('gimmi_outbox.request_again(public.requests)', '      where a.asked_at < (select', '      where a.reason is null and a.asked_at < (select');
