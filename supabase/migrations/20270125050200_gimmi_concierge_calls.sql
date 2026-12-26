-- ГИММИ · новый аудит, п. 408: звать продавцов к желанию одним нажатием прямо из списка (CONTROL → «Без предложений»).
--
-- Экран стал коротким списком: «Позвать» открывает «Поделиться» телефона и после отправки само пишет отметку в журнал;
-- пять секунд её можно отменить; отметка обновляет строку на месте, без загрузки списка заново. Для этого серверу нужно:
--   1) concierge — отбор по городу и категории, списки для отбора со счётом, общее число желаний без ответа и called —
--      скольких подходящих продавцов сайт уже позвал сам (волны gimmi_outbox.wish_calls, п. 549; чёрный список — п. 591).
--      Новых рассылок по сайту здесь нет: приглашение уходит из телефона модератора, а не уведомлением площадки;
--   2) concierge_log — отметка сразу нескольким желаниям (одно сообщение продавцу, до 10 желаний), в ответе — номера записей;
--   3) concierge_undo — убрать свою отметку, поставленную меньше минуты назад.
-- Совместимость: выложенный сайт вызывает concierge без условий и concierge_log с одним request_id — оба вызова
-- работают как раньше (в ответе появились новые поля, прежние на месте).

create or replace function public.gimmi_control(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if p_action in ('today', 'concierge', 'concierge_log', 'concierge_undo', 'sellers', 'retention') then
    return gimmi_core.gimmi_control_today(p_action, p_data);
  end if;
  return gimmi_core.gimmi_control_market(p_action, p_data);
end $function$;
revoke all on function public.gimmi_control(text, jsonb) from public, anon;
grant execute on function public.gimmi_control(text, jsonb) to authenticated;

create or replace function gimmi_core.gimmi_control_today(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_kind text; v jsonb; v_reqs uuid[]; v_city text; v_cat text; v_n integer;
  v_weeks int := least(greatest(coalesce((p_data ->> 'weeks')::int, 8), 1), 26);
begin
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'today' then
    return jsonb_build_object(
      'users_today', (select count(*) from auth.users u where (u.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'users_7d', (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
      'wishes_today', (select count(*) from public.requests r where (r.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'wishes_7d', (select count(*) from public.requests r where r.created_at > now() - interval '7 days'),
      'no_offer_24h', (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.created_at < now() - interval '24 hours'
                         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)),
      'errors_24h', (select coalesce(sum(d.hits), 0) from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '24 hours'),
      'db_percent', round(pg_catalog.pg_database_size(pg_catalog.current_database()) / (500.0 * 1024 * 1024) * 100),
      -- Новый аудит, п. 405: те же очереди, что во «Входящих модерации», — числа в двух панелях не расходятся.
      'queues', (select jsonb_object_agg(q.queue, q.open) from gimmi_moderation.queues() q),
      'queues_oldest', (select jsonb_object_agg(q.queue, q.oldest) from gimmi_moderation.queues() q));
  end if;

  if p_action = 'concierge' then
    -- Новый аудит, п. 408: отбор по городу и категории (одного продавца зовут сразу на несколько желаний), списки для
    -- отбора со счётом, и called — скольких подходящих продавцов сайт уже позвал сам (журнал волн gimmi_outbox.wish_calls).
    v_city := nullif(p_data ->> 'city', ''); v_cat := nullif(p_data ->> 'category', '');
    with base as materialized (
      select r.id, r.title, r.category, r.city, r.budget, r.created_at
        from public.requests r
       where r.status = 'open' and not r.is_hidden
         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)
    ), pick as (
      select b.* from base b where (v_city is null or b.city = v_city) and (v_cat is null or b.category = v_cat)
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(x order by x.created_at) from (
        select r.id, r.title, r.category, r.city, r.budget, r.created_at,
               (select count(*) from gimi_v143_private.wish_views w where w.request_id = r.id) views,
               (select count(*) from public.seller_subscriptions s where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))) subscribed,
               (select coalesce(sum(l.sellers), 0) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id and l.kind = 'invited') invited,
               (select count(*) from gimmi_outbox.wish_calls c where c.request_id = r.id) called,
               (select max(l.at) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id) last_at
          from pick r order by r.created_at limit 50) x), '[]'::jsonb),
      'total', (select count(*) from pick),
      'cities', coalesce((select jsonb_agg(jsonb_build_object('name', c.city, 'n', c.n) order by c.n desc, c.city)
                  from (select b.city, count(*) n from base b where coalesce(b.city, '') <> '' group by b.city order by count(*) desc, b.city limit 40) c), '[]'::jsonb),
      'categories', coalesce((select jsonb_agg(jsonb_build_object('name', c.category, 'n', c.n) order by c.n desc, c.category)
                  from (select b.category, count(*) n from base b where coalesce(b.category, '') <> '' group by b.category order by count(*) desc, b.category limit 40) c), '[]'::jsonb))
      into v;
    return v;
  end if;

  if p_action = 'concierge_log' then
    -- п. 408: одно сообщение продавцу может звать сразу на несколько желаний — отметка ставится каждому (не больше 10).
    v_kind := p_data ->> 'kind';
    if v_kind not in ('invited', 'hinted') then raise exception 'Неверная отметка' using errcode = '22023'; end if;
    v_reqs := case when jsonb_typeof(p_data -> 'request_ids') = 'array'
                   then array(select t::uuid from jsonb_array_elements_text(p_data -> 'request_ids') t)
                   else array[(p_data ->> 'request_id')::uuid] end;
    if coalesce(cardinality(v_reqs), 0) = 0 or cardinality(v_reqs) > 10 then
      raise exception 'За один раз можно отметить от 1 до 10 желаний' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(v_reqs) x where x is null or not exists (select 1 from public.requests r where r.id = x)) then
      raise exception 'Желание не найдено' using errcode = 'P0002';
    end if;
    with ins as (
      insert into gimmi_ctl157_private.concierge_log (request_id, actor, kind, sellers, channel)
      select x, auth.uid(), v_kind, least(greatest(coalesce((p_data ->> 'sellers')::int, 0), 0), 100), coalesce(nullif(p_data ->> 'channel', ''), 'other')
        from (select distinct u from unnest(v_reqs) u) d(x)
      returning id)
    select jsonb_agg(id order by id) into v from ins;
    return jsonb_build_object('ok', true, 'ids', v);
  end if;

  if p_action = 'concierge_undo' then
    -- п. 408: телефон не сообщает, отправлено ли приглашение, — свою свежую отметку можно убрать. Экран даёт на это
    -- пять секунд, сервер — минуту (медленная связь). Чужие и старые отметки остаются в журнале.
    with gone as (
      delete from gimmi_ctl157_private.concierge_log l
       where l.id in (select t::bigint from jsonb_array_elements_text(coalesce(p_data -> 'ids', '[]'::jsonb)) t)
         and l.actor = auth.uid() and l.at > now() - interval '1 minute'
      returning 1)
    select count(*) into v_n from gone;
    if v_n = 0 then
      raise exception 'Отметку уже нельзя отменить: прошло больше минуты или её поставил другой человек' using errcode = '55000', hint = 'undo_late';
    end if;
    return jsonb_build_object('ok', true, 'removed', v_n);
  end if;

  if p_action = 'sellers' then
    with o30 as (
      select o.seller_id, o.created_at, r.created_at req_at, o.id, o.request_id
        from public.offers o join public.requests r on r.id = o.request_id
       where o.created_at > now() - interval '30 days' and o.seller_id <> r.buyer_id
    ), last_offer as (
      select o.seller_id, max(o.created_at) last_at from public.offers o group by o.seller_id
    ), f30 as (
      select gimmi_core.first_offer(now() - interval '30 days') d
    )
    select jsonb_build_object(
      'active_7d', (select count(distinct seller_id) from o30 where created_at > now() - interval '7 days'),
      'active_30d', (select count(distinct seller_id) from o30),
      'subscribed', (select count(distinct s.seller_id) from public.seller_subscriptions s where s.enabled),
      'offers_7d', (select count(*) from o30 where created_at > now() - interval '7 days'),
      -- п. 412: скорость ответа — общей функцией, по первому предложению на желание. Прежние два поля — за 30 дней
      -- (их читает выложенный сайт), first_offer — за те же недели, что «Воронка» и «Рынок».
      'median_minutes', (select f.d -> 'median_minutes' from f30 f),
      'answered_2h', (select round(100.0 * (f.d ->> 'answered_2h')::int / nullif((f.d ->> 'mature_2h')::int, 0)) from f30 f),
      'first_offer', gimmi_core.first_offer(gimmi_core.weeks_from(v_weeks)) || jsonb_build_object('weeks', v_weeks),
      'first_offer_since', (select c.computed_at from gimmi_core.control_cache c where c.key = 'first_offer_method'),
      'win_share', (select round(100.0 * count(*) filter (where exists (select 1 from public.deals d where d.offer_id = o30.id)) / nullif(count(*), 0)) from o30),
      'silent', coalesce((select jsonb_agg(jsonb_build_object('id', l.seller_id, 'name', coalesce(p.display_name, 'Продавец'), 'last_at', l.last_at) order by l.last_at desc)
                  from (select * from last_offer where last_at < now() - interval '7 days' and last_at > now() - interval '60 days' order by last_at desc limit 20) l
                  left join public.profiles p on p.id = l.seller_id), '[]'::jsonb)
    ) into v;
    return v;
  end if;

  if p_action = 'retention' then
    -- Новый аудит, п. 553: итог раз в сутки считает ночная задача (gimmi-control-nightly) и кладёт в
    -- gimmi_core.control_cache; экран читает готовое. computed_at — когда посчитано.
    select c.data || jsonb_build_object('computed_at', c.computed_at) into v
      from gimmi_core.control_cache c where c.key = 'retention';
    if v is null then
      -- Первый заход до ночного расчёта (сразу после выкладки): считаем один раз и сохраняем.
      perform gimmi_core.gimmi_control_nightly();
      select c.data || jsonb_build_object('computed_at', c.computed_at) into v
        from gimmi_core.control_cache c where c.key = 'retention';
    end if;
    return v;
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$;
revoke all on function gimmi_core.gimmi_control_today(text, jsonb) from public, anon, authenticated;
