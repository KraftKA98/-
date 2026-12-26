-- Откат 20270124010100_gimmi_wish_close.sql (новый аудит, пп. 464, 474, 514): закрытие желания работает как раньше —
-- продавцам о закрытии не сообщается, ответы «где нашёл / что решило» не принимаются и стираются, истёкшее желание
-- автор закрыть сам не может. Тела функций — как были до миграции. Задания очереди с видом CLOSE, которые не успели
-- выполниться, после отката завершаются без шагов.
drop function if exists public.gimi_request_close_v117(uuid, text, text, text, text);

CREATE OR REPLACE FUNCTION public.gimi_request_close_v117(p_request_id uuid, p_reason text DEFAULT NULL::text, p_comment text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  r public.requests%rowtype;
  c gimi_v117_private.closures%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_comment text := nullif(btrim(regexp_replace(coalesce(p_comment, ''), '\s+', ' ', 'g')), '');
  v_deal uuid;
  v_closed_now boolean := false;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if v_reason is not null and v_reason not in ('bought_here','found_elsewhere','changed_mind','offers_unfit','other') then
    raise exception 'Неизвестная причина закрытия' using errcode = '22023';
  end if;
  if v_reason is distinct from 'other' then v_comment := null; end if;
  if char_length(v_comment) > 300 then raise exception 'Комментарий — не длиннее 300 символов' using errcode = '22023'; end if;

  select * into r from public.requests where id = p_request_id for update;
  if not found or r.buyer_id <> v_uid then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  select d.id into v_deal from public.deals d where d.request_id = r.id order by (d.status = 'cancelled'), d.selected_at desc limit 1;

  if r.status = 'open' then
    perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30);
    -- Прежняя проверенная функция: владелец, активный аккаунт, нет сделки.
    perform public.hochu_request_set_status_v220(p_request_id, 'closed');
    v_closed_now := true;
  end if;

  select * into c from gimi_v117_private.closures
   where request_id = r.id and reopened_at is null and kind <> 'deleted'
   order by closed_at desc, id desc limit 1 for update;

  if c.id is null or c.kind <> 'self' then
    -- Закрыто до появления учёта, по сроку, сделкой или системой: причину автора сюда не приписываем.
    return jsonb_build_object('closed', true, 'closed_now', v_closed_now, 'kind', c.kind,
      'reason', null, 'reason_saved', false, 'deal_id', v_deal);
  end if;

  if v_reason is not null and (c.reason is distinct from v_reason or c.comment is distinct from v_comment) then
    if not v_closed_now then perform gimi_launch_private.consume(v_uid, 'close_v117', 3600, 30); end if;
    update gimi_v117_private.closures set reason = v_reason, comment = v_comment, reason_at = now() where id = c.id;
    c.reason := v_reason; c.comment := v_comment;
  end if;

  return jsonb_build_object('closed', true, 'closed_now', v_closed_now, 'kind', 'self',
    'reason', c.reason, 'reason_saved', c.reason is not null, 'deal_id', v_deal);
end $function$

;

CREATE OR REPLACE FUNCTION public.gimi_request_outcomes_v117(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_staff boolean;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  v_staff := public.hochu_is_admin() or public.hochu_is_owner_v11();
  if not v_staff and not exists (select 1 from public.requests r where r.id = p_request_id and r.buyer_id = v_uid) then
    raise exception 'Желание не найдено' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'reason', c.reason, 'comment', c.comment,
        'closed_at', c.closed_at, 'reopened_at', c.reopened_at) order by c.closed_at desc, c.id desc)
      from gimi_v117_private.closures c where c.request_id = p_request_id), '[]'::jsonb),
    'deal_id', (select d.id from public.deals d where d.request_id = p_request_id order by (d.status = 'cancelled'), d.selected_at desc limit 1));
end $function$

;

CREATE OR REPLACE FUNCTION public.gimi_owner_close_stats_v117(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'reopened', count(*) filter (where reopened_at is not null))
  into res from gimi_v117_private.closures where closed_at >= v_start and closed_at < v_end;
  return res;
end $function$

;

CREATE OR REPLACE FUNCTION gimi_v117_private.request_delete_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  begin
    -- Комментарий автора не хранится дольше самого желания.
    update gimi_v117_private.closures set comment = null where request_id = old.id and comment is not null;
    if old.status = 'open' then
      insert into gimi_v117_private.closures (request_id, buyer_id, kind) values (old.id, null, 'deleted');
    end if;
  exception when others then
    raise warning 'gimi v117: удаление желания не отмечено: %', sqlerrm;
  end;
  return null;
end $function$

;

-- Список шагов и обработчик очереди — как после 20270123020100_gimmi_deal_again.sql (без CLOSE и requests.closed).
create or replace function gimmi_outbox.steps(p_table text, p_op text)
returns text[] language sql immutable set search_path = '' as $function$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor']
    when 'requests:WAVE' then array['requests.match']
    when 'requests:AFTER' then array['requests.stars']
    when 'requests:MAIL' then array['requests.mail']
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

revoke all on function public.gimi_request_close_v117(uuid, text, text) from public, anon;
grant execute on function public.gimi_request_close_v117(uuid, text, text) to authenticated;

drop function if exists gimmi_outbox.request_closed(public.requests);

alter table gimi_v117_private.closures
  drop constraint if exists closures_found_reason_check,
  drop constraint if exists closures_found_where_check,
  drop constraint if exists closures_found_why_check,
  drop column if exists found_where,
  drop column if exists found_why;

notify pgrst, 'reload schema';
