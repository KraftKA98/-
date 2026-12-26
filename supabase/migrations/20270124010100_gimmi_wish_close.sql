-- ГИММИ (новый аудит, пп. 464, 474, 514): закрытие желания — одно тело функции gimi_request_close_v117.
--
-- п. 474. Покупатель закрыл желание, никого не выбрав, — ответившие продавцы ничего не узнавали и ждали. Теперь каждому
--   приходит одно уведомление «Желание закрыто: покупатель нашёл в другом месте» (причина — только из списка, личный
--   комментарий покупателя продавцам не показывается). Рассылка — шагом gimmi_outbox (requests.closed), без нового
--   AFTER-триггера: функция закрытия сама ставит задание. Не получают уведомление продавцы, чьё предложение не прошло
--   проверку, заблокированные площадкой и те, с кем у покупателя взаимная блокировка.
-- п. 514. После ответа «Нашёл вне ГИММИ» можно (не обязательно) ответить ещё на два вопроса одним нажатием: «Где нашёл?»
--   и «Что решило?». Хранятся только выбранные варианты — без текста и цены, в той же строке итога закрытия
--   (gimi_v117_private.closures: она уже попадает в «Скачать мои данные»). Ответы стираются вместе с желанием,
--   а значит и вместе с аккаунтом. Владельцу площадки — счётчики в прежней сводке причин закрытия.
-- п. 464. Желание закрылось по сроку, а автор отвечает «Уже купил»: с этого момента закрытие — его решение
--   (итог «закрыто тобой», причину можно указать), а не «истёк срок». Раньше функция такое желание не трогала.
--
-- Сигнатура: добавлены два параметра со значениями по умолчанию. Выложенный сайт зовёт функцию по-старому
-- (три именованных параметра) и получает прежний ответ; новые ключи ответа он не читает.

alter table gimi_v117_private.closures
  add column found_where text,
  add column found_why text;
alter table gimi_v117_private.closures
  add constraint closures_found_where_check check (found_where is null or found_where in ('marketplace', 'shop', 'ads', 'friends')),
  add constraint closures_found_why_check check (found_why is null or found_why in ('price', 'see', 'faster', 'no_answer')),
  add constraint closures_found_reason_check check ((found_where is null and found_why is null) or reason = 'found_elsewhere');
comment on column gimi_v117_private.closures.found_where is 'Ответ «Где нашёл?» после «Нашёл вне ГИММИ»: marketplace, shop, ads, friends';
comment on column gimi_v117_private.closures.found_why is 'Ответ «Что решило?» после «Нашёл вне ГИММИ»: price, see, faster, no_answer';

-- Прежняя сигнатура уходит в той же транзакции: две функции с одним именем сервер запросов не различит.
drop function if exists public.gimi_request_close_v117(uuid, text, text);

create or replace function public.gimi_request_close_v117(
  p_request_id uuid, p_reason text default null, p_comment text default null,
  p_where text default null, p_why text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  r public.requests%rowtype;
  c gimi_v117_private.closures%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_comment text := nullif(btrim(regexp_replace(coalesce(p_comment, ''), '\s+', ' ', 'g')), '');
  v_where text := nullif(btrim(coalesce(p_where, '')), '');
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_deal uuid;
  v_live boolean;  -- есть действующая (не отменённая) сделка
  v_closed_now boolean := false;
  v_own_now boolean := false;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if v_reason is not null and v_reason not in ('bought_here','found_elsewhere','changed_mind','offers_unfit','other') then
    raise exception 'Неизвестная причина закрытия' using errcode = '22023';
  end if;
  if (v_where is not null and v_where not in ('marketplace', 'shop', 'ads', 'friends'))
     or (v_why is not null and v_why not in ('price', 'see', 'faster', 'no_answer')) then
    raise exception 'Неизвестный ответ о покупке' using errcode = '22023';
  end if;
  if v_reason is distinct from 'other' then v_comment := null; end if;
  -- Два вопроса задаются только после «Нашёл вне ГИММИ»; с другой причиной ответы не хранятся.
  if v_reason is distinct from 'found_elsewhere' then v_where := null; v_why := null; end if;
  if char_length(v_comment) > 300 then raise exception 'Комментарий — не длиннее 300 символов' using errcode = '22023'; end if;

  select * into r from public.requests where id = p_request_id for update;
  if not found or r.buyer_id <> v_uid then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  -- 164.3.99: по желанию бывает несколько сделок — сначала действующая, потом последняя отменённая.
  select d.id into v_deal from public.deals d where d.request_id = r.id order by (d.status = 'cancelled'), d.selected_at desc limit 1;
  v_live := exists (select 1 from public.deals d where d.request_id = r.id and d.status <> 'cancelled');

  if r.status = 'open' then
    perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30);
    -- Прежняя проверенная функция: владелец, активный аккаунт, нет сделки.
    perform public.hochu_request_set_status_v220(p_request_id, 'closed');
    v_closed_now := true;
  elsif r.expired_at is not null and not v_live and not r.is_hidden then
    -- п. 464: срок вышел, автор сам отвечает «уже купил». Дальше это его закрытие: метка срока снимается
    -- (продлить такое желание уже нельзя — только открыть снова), а итог «истёк срок» становится «закрыто тобой».
    perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30);
    update public.requests set expired_at = null where id = r.id;
    update gimi_v117_private.closures set kind = 'self'
     where request_id = r.id and reopened_at is null and kind = 'expired';
    v_own_now := true;
  end if;

  -- п. 474: закрыто без выбора продавца — сказать ответившим. Рассылает шаг requests.closed диспетчера,
  -- уже после этой транзакции; он читает причину на момент обработки.
  if (v_closed_now or v_own_now) and not v_live then
    perform gimmi_ops_v151.enqueue('outbox:requests',
      jsonb_build_object('t', 'requests', 'op', 'CLOSE', 'id', r.id, 'ctx', '{}'::jsonb), now(), 'wish-closed:' || r.id);
  end if;

  select * into c from gimi_v117_private.closures
   where request_id = r.id and reopened_at is null and kind <> 'deleted'
   order by closed_at desc, id desc limit 1 for update;

  if c.id is null or c.kind <> 'self' then
    -- Закрыто до появления учёта, сделкой или системой: причину автора сюда не приписываем.
    return jsonb_build_object('closed', true, 'closed_now', v_closed_now, 'kind', c.kind,
      'reason', null, 'reason_saved', false, 'deal_id', v_deal);
  end if;

  if v_reason is not null and (c.reason is distinct from v_reason or c.comment is distinct from v_comment
      or c.found_where is distinct from v_where or c.found_why is distinct from v_why) then
    if not v_closed_now and not v_own_now then perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30); end if;
    update gimi_v117_private.closures
       set reason = v_reason, comment = v_comment, found_where = v_where, found_why = v_why, reason_at = now()
     where id = c.id;
    c.reason := v_reason; c.comment := v_comment; c.found_where := v_where; c.found_why := v_why;
  end if;

  return jsonb_build_object('closed', true, 'closed_now', v_closed_now, 'kind', 'self',
    'reason', c.reason, 'reason_saved', c.reason is not null, 'deal_id', v_deal,
    'found_where', c.found_where, 'found_why', c.found_why);
end $function$;
revoke all on function public.gimi_request_close_v117(uuid, text, text, text, text) from public, anon;
grant execute on function public.gimi_request_close_v117(uuid, text, text, text, text) to authenticated;

-- Итоги желания для автора: к строке добавлены два ответа (прежние ключи не тронуты).
create or replace function public.gimi_request_outcomes_v117(p_request_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $function$
declare v_uid uuid := auth.uid(); v_staff boolean;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  v_staff := public.hochu_is_admin() or public.hochu_is_owner_v11();
  if not v_staff and not exists (select 1 from public.requests r where r.id = p_request_id and r.buyer_id = v_uid) then
    raise exception 'Желание не найдено' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'reason', c.reason, 'comment', c.comment,
        'closed_at', c.closed_at, 'reopened_at', c.reopened_at, 'found_where', c.found_where, 'found_why', c.found_why)
        order by c.closed_at desc, c.id desc)
      from gimi_v117_private.closures c where c.request_id = p_request_id), '[]'::jsonb),
    'deal_id', (select d.id from public.deals d where d.request_id = p_request_id order by (d.status = 'cancelled'), d.selected_at desc limit 1));
end $function$;

-- Сводка владельцу: рядом с причинами — где нашли и что решило (только счётчики, без имён и ссылок на желания).
create or replace function public.gimi_owner_close_stats_v117(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'Asia/Yekaterinburg')::date;
  v_from date := coalesce(p_from, v_today - 29);
  v_to date := coalesce(p_to, v_today);
  v_start timestamptz; v_end timestamptz; res jsonb;
begin
  if auth.uid() is null or not public.hochu_is_owner_v11() then
    raise exception 'Доступно только владельцу площадки' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 731 then raise exception 'Проверь период: не более двух лет' using errcode = '22023'; end if;
  v_start := v_from::timestamp at time zone 'Asia/Yekaterinburg';
  v_end := (v_to + 1)::timestamp at time zone 'Asia/Yekaterinburg';
  select jsonb_build_object(
    'from', v_from, 'to', v_to, 'timezone', 'Asia/Yekaterinburg',
    'total', count(*),
    'self_total', count(*) filter (where kind = 'self'),
    'reasons', jsonb_build_object(
      'bought_here', count(*) filter (where kind = 'self' and reason = 'bought_here'),
      'found_elsewhere', count(*) filter (where kind = 'self' and reason = 'found_elsewhere'),
      'changed_mind', count(*) filter (where kind = 'self' and reason = 'changed_mind'),
      'offers_unfit', count(*) filter (where kind = 'self' and reason = 'offers_unfit'),
      'other', count(*) filter (where kind = 'self' and reason = 'other'),
      'none', count(*) filter (where kind = 'self' and reason is null)),
    'kinds', jsonb_build_object(
      'self', count(*) filter (where kind = 'self'),
      'expired', count(*) filter (where kind = 'expired'),
      'deal', count(*) filter (where kind = 'deal'),
      'deleted', count(*) filter (where kind = 'deleted'),
      'system', count(*) filter (where kind = 'system')),
    'reopened', count(*) filter (where reopened_at is not null),
    'found', jsonb_build_object(
      'asked', count(*) filter (where kind = 'self' and reason = 'found_elsewhere'),
      'answered', count(*) filter (where found_where is not null or found_why is not null),
      'where', jsonb_build_object(
        'marketplace', count(*) filter (where found_where = 'marketplace'),
        'shop', count(*) filter (where found_where = 'shop'),
        'ads', count(*) filter (where found_where = 'ads'),
        'friends', count(*) filter (where found_where = 'friends')),
      'why', jsonb_build_object(
        'price', count(*) filter (where found_why = 'price'),
        'see', count(*) filter (where found_why = 'see'),
        'faster', count(*) filter (where found_why = 'faster'),
        'no_answer', count(*) filter (where found_why = 'no_answer'))))
  into res from gimi_v117_private.closures where closed_at >= v_start and closed_at < v_end;
  return res;
end $function$;

-- Удаление желания (и аккаунта: желания удаляются вместе с ним) стирает и комментарий, и ответы на два вопроса.
create or replace function gimi_v117_private.request_delete_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  begin
    -- Комментарий автора и ответы «где нашёл / что решило» не хранятся дольше самого желания.
    update gimi_v117_private.closures set comment = null, found_where = null, found_why = null
     where request_id = old.id and (comment is not null or found_where is not null or found_why is not null);
    if old.status = 'open' then
      insert into gimi_v117_private.closures (request_id, buyer_id, kind) values (old.id, null, 'deleted');
    end if;
  exception when others then
    raise warning 'gimi v117: удаление желания не отмечено: %', sqlerrm;
  end;
  return null;
end $function$;

-- ===== Шаг очереди: уведомление ответившим продавцам о закрытом желании.
create or replace function gimmi_outbox.request_closed(n public.requests)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reason text;
begin
  -- К моменту обработки желание могли открыть снова, скрыть или выбрать продавца — тогда молчим.
  if n.status <> 'closed' or n.is_hidden or n.expired_at is not null
     or exists (select 1 from public.deals d where d.request_id = n.id and d.status <> 'cancelled')
     or exists (select 1 from public.hochu_suspensions s where s.user_id = n.buyer_id) then
    return;
  end if;
  select c.reason into v_reason from gimi_v117_private.closures c
   where c.request_id = n.id and c.reopened_at is null and c.kind = 'self'
   order by c.closed_at desc, c.id desc limit 1;
  if not found then return; end if;
  -- Продавцу — только причина из списка. Комментарий покупателя и ответы на два вопроса сюда не попадают.
  insert into public.notifications (recipient_id, offer_id, request_id, title, body)
  select o.seller_id, o.id, n.id,
         'Желание закрыто' || case v_reason
           when 'found_elsewhere' then ': покупатель нашёл в другом месте'
           when 'bought_here' then ': покупатель уже купил'
           when 'changed_mind' then ': покупатель передумал'
           when 'offers_unfit' then ': предложения не подошли'
           else '' end,
         'Желание «' || left(n.title, 80) || '» больше не принимает предложения. Спасибо за ответ — посмотри похожие открытые желания.'
  from public.offers o
  where o.request_id = n.id and o.seller_id <> n.buyer_id
    and public.gimmi_offer_visible_v151(o.id)
    and not exists (select 1 from public.hochu_suspensions s where s.user_id = o.seller_id)
    -- 164.3.99: продавцу сорванной сделки не пишем — он уже знает, что сделки нет (как и шаг deals.lost)
    and not exists (select 1 from public.deals c where c.offer_id = o.id)
    and not hochu_workspace_private.blocked(n.buyer_id, o.seller_id)
    -- одно уведомление на предложение в сутки: открыл и закрыл снова — продавцов не засыпаем
    and not exists (select 1 from public.notifications x
                     where x.offer_id = o.id and x.title like 'Желание закрыто%' and x.created_at > now() - interval '1 day');
end $$;
revoke all on function gimmi_outbox.request_closed(public.requests) from public, anon, authenticated;

-- Список шагов и обработчик очереди — свежие тела: 20270122060100_gimmi_wish_waves.sql (волны, очередь «следом»)
-- и 20270123020100_gimmi_deal_again.sql (вид AGAIN). Добавлены только вид CLOSE и шаг requests.closed.
create or replace function gimmi_outbox.steps(p_table text, p_op text)
returns text[] language sql immutable set search_path = '' as $function$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor']
    when 'requests:WAVE' then array['requests.match']
    when 'requests:AFTER' then array['requests.stars']
    when 'requests:MAIL' then array['requests.mail']
    when 'requests:CLOSE' then array['requests.closed']
    when 'requests:AGAIN' then array['requests.again']
    when 'offers:INSERT' then array['offers.notify', 'offers.mail', 'offers.biz', 'offers.price']
    when 'offers:UPDATE' then array['offers.price']
    when 'deals:INSERT' then array['deals.lost', 'deals.mail', 'deals.biz']
    when 'hochu_reports:INSERT' then array['reports.notify']
    else '{}'::text[] end
$function$;

create or replace function gimmi_outbox.run(p jsonb)
returns text language plpgsql security definer set search_path = '' as $function$
declare
  v_t text := p->>'t'; v_id uuid := (p->>'id')::uuid; v_try int := coalesce((p->>'try')::int, 0);
  -- Задание «следом» (подбор групп, письма) живёт в своей очереди с меньшей важностью; повтор шага остаётся в ней же.
  v_kind text := 'outbox:' || (p->>'t') || coalesce('.' || nullif(p->>'q', ''), '');
  v_steps text[]; v_failed text[] := '{}'; v_errs text[] := '{}'; v_done int := 0; s text;
  r public.requests; o public.offers; d public.deals; h public.hochu_reports;
begin
  if p ? 'steps' then
    select coalesce(array_agg(x), '{}') into v_steps from jsonb_array_elements_text(p->'steps') x;
  else
    v_steps := gimmi_outbox.steps(v_t, p->>'op');
  end if;
  -- Текущая строка: удалённое к моменту обработки не рассылаем.
  case v_t
    when 'requests' then select * into r from public.requests where id = v_id;
    when 'offers' then select * into o from public.offers where id = v_id;
    when 'deals' then select * into d from public.deals where id = v_id;
    when 'hochu_reports' then select * into h from public.hochu_reports where id = v_id;
    else raise exception 'Неизвестная таблица outbox: %', v_t;
  end case;
  if not found then return 'строки уже нет'; end if;

  foreach s in array v_steps loop
    begin
      case s
        when 'requests.match' then perform gimmi_outbox.request_match(r, coalesce(p->'ctx', '{}'::jsonb));
        when 'requests.monitor' then perform gimmi_outbox.request_monitor(r);
        when 'requests.stars' then perform gimmi_outbox.request_stars(r, coalesce(p->'ctx', '{}'::jsonb));
        when 'requests.mail' then perform gimmi_outbox.request_mail(r);
        when 'requests.closed' then perform gimmi_outbox.request_closed(r);
        when 'requests.again' then perform gimmi_outbox.request_again(r);
        when 'offers.notify' then perform gimmi_outbox.offer_notify(o);
        when 'offers.mail' then perform gimmi_outbox.offer_mail(o);
        when 'offers.biz' then perform gimmi_outbox.offer_biz(o);
        when 'offers.price' then perform hochu_trade_private.check_price(o.id);
        when 'deals.lost' then perform gimmi_outbox.deal_lost(d);
        when 'deals.mail' then perform gimmi_outbox.deal_mail(d);
        when 'deals.biz' then perform gimmi_outbox.deal_biz(d);
        when 'reports.notify' then perform gimmi_outbox.report_notify(h);
        else raise exception 'Неизвестный шаг outbox: %', s;
      end case;
      v_done := v_done + 1;
    exception when others then
      v_failed := v_failed || s;
      v_errs := v_errs || left(s || ': ' || sqlerrm, 200);
    end;
  end loop;

  if cardinality(v_failed) = 0 then return 'шагов: ' || v_done; end if;
  if v_try < 4 then
    -- Повторяем только неудавшиеся шаги — удачные не дублируются.
    perform gimmi_ops_v151.enqueue(v_kind,
      jsonb_build_object('t', v_t, 'op', p->>'op', 'id', v_id, 'ctx', coalesce(p->'ctx', '{}'::jsonb),
                         'steps', to_jsonb(v_failed), 'try', v_try + 1)
        || case when nullif(p->>'q', '') is null then '{}'::jsonb else jsonb_build_object('q', p->>'q') end,
      now() + gimmi_ops_v151.backoff(v_try + 1));
  else
    perform gimmi_ops_v151.alert(v_kind, 'Побочное действие не выполнено',
      'Задание ' || v_kind || ' (' || v_id || '): ' || array_to_string(v_errs, '; '));
  end if;
  return 'шагов: ' || v_done || '; ошибки: ' || array_to_string(v_errs, '; ');
end $function$;

notify pgrst, 'reload schema';
