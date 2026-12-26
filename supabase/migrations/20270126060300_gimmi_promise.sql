-- ГИММИ: новый аудит, п. 516 — продавец отвечает на чужое желание «проверю и отвечу до …».
-- Было: можно было только предложить, написать или анонимно указать причину отказа; автор всё это время видел «Предложений пока нет».
-- Стало:
--  1) gimmi_promise(желание, действие, срок, пояс): «give» — обещание продавца (от 10 минут до полутора суток, не больше пяти сразу,
--     одно на желание); «none» — «Не нашёл»; «get» — своё обещание и можно ли обещать (продавцу) или кто ищет (автору);
--  2) за 15 минут до срока продавцу приходит напоминание; срок прошёл без предложения — пропуск, строка у автора исчезает;
--  3) три пропуска за неделю — обещать снова можно, когда самому раннему из них исполнится неделя.
-- Другие продавцы об обещании не знают: get отдаёт список только автору желания.
-- Совместимость: выложенный сайт новую функцию не вызывает.

create table if not exists gimmi_market.promises (
  request_id uuid not null references public.requests(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  until timestamptz not null,
  created_at timestamptz not null default now(),
  reminded_at timestamptz,
  result text check (result in ('offer', 'none', 'missed')), -- null — обещание действует
  primary key (request_id, seller_id)
);
create index if not exists promises_seller on gimmi_market.promises (seller_id, until);
create index if not exists promises_due on gimmi_market.promises (until) where result is null;
alter table gimmi_market.promises enable row level security;
revoke all on table gimmi_market.promises from public, anon, authenticated;

-- Действует: срок не прошёл, «Не нашёл» не нажато, предложения ещё нет.
create or replace function gimmi_market.promise_live(p gimmi_market.promises)
returns boolean language sql stable security definer set search_path = '' as $function$
  select p.result is null and p.until > now()
    and not exists (select 1 from public.offers o where o.request_id = p.request_id and o.seller_id = p.seller_id)
$function$;
revoke all on function gimmi_market.promise_live(gimmi_market.promises) from public, anon, authenticated;

-- До какого времени обещать нельзя: три пропуска за неделю. Считается и пропуск, который задача ещё не отметила.
create or replace function gimmi_market.promise_pause(p_seller uuid)
returns timestamptz language sql stable security definer set search_path = '' as $function$
  select min(x.until) + interval '7 days' from (
    select p.until from gimmi_market.promises p join public.requests r on r.id = p.request_id
     where p.seller_id = p_seller and p.until <= now() and p.until > now() - interval '7 days'
       and (p.result = 'missed' or p.result is null and r.status = 'open'
         and not exists (select 1 from public.offers o where o.request_id = p.request_id and o.seller_id = p_seller))
     order by p.until desc limit 3) x having count(*) = 3
$function$;
revoke all on function gimmi_market.promise_pause(uuid) from public, anon, authenticated;

create or replace function public.gimmi_promise(p_request uuid, p_action text default 'get', p_until timestamptz default null, p_tz text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare a uuid := auth.uid(); r public.requests%rowtype; p gimmi_market.promises%rowtype; v_pause timestamptz; v_name text;
begin
  if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('get', 'give', 'none') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;

  if p_action = 'get' then
    select * into r from public.requests where id = p_request;
    if r.buyer_id = a then
      return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('name', y.name, 'until', y.until) order by y.until) from (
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
    if p.result is null and p.until > now() then update gimmi_market.promises set result = 'none' where request_id = p_request and seller_id = a; end if;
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
  insert into gimmi_market.promises (request_id, seller_id, until) values (p_request, a, p_until);
  select nullif(f.display_name, '') into v_name from public.profiles f where f.id = a and f.display_name !~ '^(Покупатель \d{4}|Пользователь)$';
  perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', r.buyer_id, 'request', r.id,
    'title', 'Продавец ищет для тебя',
    'body', coalesce(v_name, 'Продавец') || ' проверит и ответит до ' || gimmi_market.date_text(p_until, p_tz) || ' по желанию «' || left(r.title, 70) || '».'));
  return jsonb_build_object('ok', true, 'until', p_until);
end $function$;
revoke all on function public.gimmi_promise(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.gimmi_promise(uuid, text, timestamptz, text) to authenticated;

create or replace function gimmi_market.promise_tick()
returns void language plpgsql security definer set search_path = '' as $function$
declare x gimmi_market.promises%rowtype;
begin
  -- Итог: ответил предложением, не успел или желание закрылось раньше (это не пропуск).
  update gimmi_market.promises p set result = case
      when exists (select 1 from public.offers o where o.request_id = p.request_id and o.seller_id = p.seller_id) then 'offer'
      when exists (select 1 from public.requests r where r.id = p.request_id and r.status = 'open' and not r.is_hidden) then 'missed' else 'none' end
   where p.result is null and p.until <= now();
  -- За 15 минут до срока — напоминание. Обещал меньше чем за 15 минут — оно придёт сразу.
  for x in
    update gimmi_market.promises p set reminded_at = now()
     where p.result is null and p.reminded_at is null and p.until <= now() + interval '15 minutes'
    returning p.*
  loop
    if gimmi_market.promise_live(x) and gimmi_v151_insight.trackable(x.request_id, x.seller_id) then
      perform gimmi_ops_v151.enqueue('outbox:notice', jsonb_build_object('user', x.seller_id, 'request', x.request_id,
        'title', 'Покупатель ждёт твоего ответа',
        'body', 'Скоро срок по желанию «' || left((select r.title from public.requests r where r.id = x.request_id), 70) || '». Отправь предложение или нажми «Не нашёл».'));
    end if;
  end loop;
end $function$;
revoke all on function gimmi_market.promise_tick() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, guard, description)
values ('gimmi-promise-remind', 'gimmi_market.promise_tick()', interval '1 minute', 40, true,
  'exists (select 1 from gimmi_market.promises where result is null and (until <= now() or reminded_at is null and until <= now() + interval ''15 minutes''))',
  'новый аудит, п. 516: напоминание продавцу за 15 минут до обещанного ответа и отметка пропуска')
on conflict (name) do nothing;
