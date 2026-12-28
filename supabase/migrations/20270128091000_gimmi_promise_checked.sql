-- ГИММИ: аудит 116, п. 661 — «Не нашёл»: покупатель тихо узнаёт итог в самом желании.
-- Было: обещание просто исчезало с экрана. Стало: gimmi_promise('get') автору отдаёт checked — сколько продавцов проверили
-- и не нашли; имя — если такой один и автор его уже видел (в строке «ищет для тебя» или в прочитанном уведомлении).
-- Уведомлений и звонков нет. Срок вышел молча — обещание исчезает, как и раньше. Строка держится неделю.
-- Выложенный сайт поле checked не читает.

set local lock_timeout = '2s';
alter table gimmi_market.promises add column if not exists seen_at timestamptz; -- автор желания видел обещание с именем
create or replace function gimmi_market.promise_checked(p_request uuid, p_buyer uuid)
returns jsonb language sql stable security definer set search_path = '' as $function$
  select case when count(*) = 0 then null else jsonb_build_object('n', count(*), 'name', case when count(*) = 1 then max(y.name) end) end
    from (select case when x.seen_at is not null and f.display_name !~ '^(Покупатель \d{4}|Пользователь)$' then nullif(f.display_name, '') end as name
            from gimmi_market.promises x left join public.profiles f on f.id = x.seller_id
           where x.request_id = p_request and x.none_at > now() - interval '7 days' and hochu_calls_private.allowed_pair(p_buyer, x.seller_id)
             and not exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = x.seller_id)) y
$function$;
revoke all on function gimmi_market.promise_checked(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.gimmi_promise(p_request uuid, p_action text DEFAULT 'get'::text, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_tz text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid := auth.uid(); r public.requests%rowtype; p gimmi_market.promises%rowtype; v_pause timestamptz; v_name text; v_said text; v_new jsonb; v_day integer;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('get', 'give', 'none') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;

  if p_action = 'get' then
    select * into r from public.requests where id = p_request;
    if r.buyer_id = a then
      -- П. 661: имя в итоге покажем только тому, кто уже видел его в обещании.
      update gimmi_market.promises x set seen_at = clock_timestamp()
       where x.request_id = r.id and x.seen_at is null and gimmi_market.promise_live(x) and hochu_calls_private.allowed_pair(a, x.seller_id);
      return jsonb_build_object('checked', gimmi_market.promise_checked(r.id, a), 'list', coalesce((select jsonb_agg(jsonb_build_object('name', y.name, 'until', y.until) order by y.until) from (
        select case when f.display_name ~ '^(Покупатель \d{4}|Пользователь)$' then null else f.display_name end as name, x.until
          from gimmi_market.promises x left join public.profiles f on f.id = x.seller_id
         where x.request_id = r.id and gimmi_market.promise_live(x) and hochu_calls_private.allowed_pair(a, x.seller_id)
         order by x.until limit 5) y), '[]'::jsonb));
    end if;
    select * into p from gimmi_market.promises where request_id = p_request and seller_id = a;
    v_pause := gimmi_market.promise_pause(a);
    return jsonb_build_object('until', case when p.request_id is not null and gimmi_market.promise_live(p) then p.until end, 'pause', v_pause,
      'can', p.request_id is null and v_pause is null and gimmi_v151_insight.trackable(p_request, a)
        and not exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = a));
  end if;

  select * into r from public.requests where id = p_request for update;
  select * into p from gimmi_market.promises where request_id = p_request and seller_id = a;
  if p_action = 'none' then
    if p.request_id is null then raise exception 'По этому желанию ты ничего не обещал' using errcode = '55000'; end if;
    if p.result is null and p.until > now() then
      update gimmi_market.promises set result = 'none', none_at = clock_timestamp() where request_id = p_request and seller_id = a;
      -- Пп. 708, 661: прежнее непрочитанное «Продавец ищет для тебя» меняется на итог и гаснет; новое не приходит, телефон не звонит.
      if p.said is not null and not exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = a) then
        v_new := jsonb_build_object('title', 'Продавец проверил: не нашёл', 'body', 'По желанию «' || left(r.title, 70) || '» такого варианта у продавца нет.');
        update gimmi_market.promises x set seen_at = clock_timestamp() where x.request_id = p_request and x.seller_id = a and x.seen_at is null
          and exists (select 1 from public.notifications n where n.recipient_id = r.buyer_id and n.request_id = p_request
                        and n.read_at is not null and n.title = 'Продавец ищет для тебя' and starts_with(n.body, p.said));
        update public.notifications n set title = v_new ->> 'title', body = v_new ->> 'body', read_at = clock_timestamp()
         where n.id = (select x.id from public.notifications x where x.recipient_id = r.buyer_id and x.request_id = p_request
                          and x.read_at is null and x.title = 'Продавец ищет для тебя' and starts_with(x.body, p.said) order by x.created_at limit 1);
        -- Ещё не доставлено (очередь не дошла) — не доставляем вовсе.
        if not found then
          delete from gimmi_ops_v151.jobs j where j.id = (select x.id from gimmi_ops_v151.jobs x where x.kind = 'outbox:notice' and x.status = 'pending'
            and x.payload ->> 'request' = p_request::text and x.payload ->> 'title' = 'Продавец ищет для тебя' and starts_with(x.payload ->> 'body', p.said)
            order by x.id limit 1 for update skip locked);
        end if;
      end if;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  if not gimmi_v151_insight.trackable(p_request, a) then raise exception 'Желание недоступно' using errcode = '42501'; end if;
  if exists (select 1 from public.offers o where o.request_id = p_request and o.seller_id = a) then
    raise exception 'Ты уже отправил предложение на это желание' using errcode = '55000';
  end if;
  if p.request_id is not null then
    if p.result is null and p.until = p_until then return jsonb_build_object('ok', true, 'until', p.until); end if; -- повтор после обрыва
    raise exception 'По этому желанию ты уже обещал ответить' using errcode = '55000';
  end if;
  if p_until is null or p_until < now() + interval '10 minutes' or p_until > now() + interval '36 hours' then
    raise exception 'Обещай ответ не раньше чем через 10 минут и не позже чем через полтора дня' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text || ':promise', 0)); -- шестое обещание с другого экрана
  v_pause := gimmi_market.promise_pause(a);
  if v_pause is not null then
    raise exception 'Три обещания за неделю остались без ответа. Обещать снова можно после %', gimmi_market.date_text(v_pause, p_tz) using errcode = '55000', hint = 'promise_pause';
  end if;
  if (select count(*) from gimmi_market.promises x where x.seller_id = a and x.result is null and x.until > now() and gimmi_market.promise_live(x)) >= 5 then
    raise exception 'Сразу можно обещать ответ не больше чем по пяти желаниям' using errcode = '54000', hint = 'promise_limit';
  end if;
  -- П. 708: суточный предел считает и отменённые. За честное «Не нашёл» паузы нет — только этот предел.
  v_day := coalesce((select s.promise_daily from gimmi_market.settings s where s.id), 30);
  if (select count(*) from gimmi_market.promises x where x.seller_id = a and x.created_at > clock_timestamp() - interval '24 hours') >= v_day then
    raise exception 'За сутки можно обещать ответ не больше чем по % желаниям. Предложение отправить можно и без обещания', v_day using errcode = '54000', hint = 'promise_daily';
  end if;
  select nullif(f.display_name, '') into v_name from public.profiles f where f.id = a and f.display_name !~ '^(Покупатель \d{4}|Пользователь)$';
  v_said := coalesce(v_name, 'Продавец') || ' проверит и ответит до ' || gimmi_market.date_text(p_until, p_tz);
  insert into gimmi_market.promises (request_id, seller_id, until, said) values (p_request, a, p_until, v_said);
  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'request', r.id,
    'title', 'Продавец ищет для тебя',
    'body', v_said || ' по желанию «' || left(r.title, 70) || '».'));
  return jsonb_build_object('ok', true, 'until', p_until);
end $function$;
