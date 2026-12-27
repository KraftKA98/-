-- Откат 20270128091200_gimmi_hold_price: прежнее тело функции, данные не меняются.

CREATE OR REPLACE FUNCTION public.gimmi_offer_edit(p_offer uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  o public.offers%rowtype;
  r public.requests%rowtype;
  v_price numeric; v_text text := btrim(coalesce(p_data ->> 'description', ''));
  v_until timestamptz; v_old timestamptz; v_used integer;
begin
  if v_uid is null or not public.hochu_account_active_v10() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  select * into o from public.offers where id = p_offer;
  if not found or o.seller_id <> v_uid then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  -- Порядок замков: желание, потом предложение. Выбор продавца берёт тот же замок желания.
  select * into r from public.requests where id = o.request_id for update;
  select * into o from public.offers where id = p_offer for update;
  if not found then raise exception 'Предложение недоступно' using errcode = '42501'; end if;
  if exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled') then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode = '55000';
  end if;
  if r.status <> 'open' or r.is_hidden or (r.expires_at is not null and r.expires_at <= clock_timestamp())
     or not hochu_calls_private.allowed_pair(v_uid, r.buyer_id) then
    raise exception 'Желание уже не принимает предложения' using errcode = '55000';
  end if;
  if exists (select 1 from hochu_auction_private.auctions a where a.request_id = r.id) then
    raise exception 'В торгах цену меняет ставка: снизь её в торгах' using errcode = '55000';
  end if;

  begin
    v_price := (p_data ->> 'price')::numeric;
    v_until := nullif(p_data ->> 'valid_until', '')::timestamptz;
  exception when others then raise exception 'Проверь цену и срок' using errcode = '22023'; end;
  if v_price is null or v_price <= 0 or v_price > 1000000000 or v_price <> round(v_price, 2) then
    raise exception 'Проверь цену: больше нуля, до 1 000 000 000 ₽, не больше двух знаков после запятой' using errcode = '22023';
  end if;
  if char_length(v_text) not between 4 and 2000 then
    raise exception 'Описание — от 4 до 2000 символов' using errcode = '22023';
  end if;
  v_old := coalesce((select x.valid_until from hochu_trade_private.renewals x where x.offer_id = o.id), o.valid_until);

  -- Ответ сервера мог потеряться: повтор той же правки — не ошибка и не вторая правка.
  if o.price = v_price and o.description = v_text and v_old is not distinct from v_until then
    return jsonb_build_object('ok', true, 'changed', false, 'edit', gimmi_market.offer_edit_view(o.id));
  end if;
  if o.price is distinct from (p_data ->> 'expected_price')::numeric
     or o.description is distinct from p_data ->> 'expected_description' then
    raise exception 'Предложение уже изменилось. Открой его заново' using errcode = '40001';
  end if;
  if v_until is not null and (v_until <= clock_timestamp() or v_until > clock_timestamp() + interval '90 days') then
    raise exception 'Срок предложения должен быть в будущем, не дальше 90 дней' using errcode = '22023';
  end if;
  select count(*) into v_used from gimmi_market.offer_edits e where e.offer_id = o.id;
  if v_used >= 5 then
    raise exception 'Предложение можно изменить не больше пяти раз. Договорись о другом в переписке' using errcode = '55000', hint = 'offer_edit_limit';
  end if;

  perform pg_catalog.set_config('gimmi.offer_edit', o.id::text, true);
  if v_until is distinct from v_old then delete from hochu_trade_private.renewals x where x.offer_id = o.id; end if;
  update public.offers set price = v_price, description = v_text,
         valid_until = case when v_until is distinct from v_old then v_until else valid_until end
   where id = o.id;
  perform pg_catalog.set_config('gimmi.offer_edit', '', true);
  insert into gimmi_market.offer_edits (offer_id, n, was, price) values (o.id, v_used + 1, o.price, v_price);
  -- Продавец подтвердил условия сам: вопрос «цена ещё в силе?» закрыт.
  update gimmi_market.price_asks set answer = true, answered_at = now() where offer_id = o.id and answer is distinct from true;

  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'offer', o.id, 'request', r.id,
    'title', 'Продавец изменил предложение',
    'body', case when v_price <> o.price then 'Цена была ' || o.price || ' ₽, стала ' || v_price || ' ₽'
                 else 'Цена прежняя, изменились условия' end || ' по желанию «' || left(r.title, 70) || '».'));
  return jsonb_build_object('ok', true, 'changed', true, 'edit', gimmi_market.offer_edit_view(o.id));
end $function$;
