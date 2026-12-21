-- Откат 164.3.2: жалобы на встречу, совместную покупку и отзыв; уведомление о новой жалобе.
-- Жалобы новых видов, если они уже поданы, остаются в таблице, но ограничение на вид цели тогда не вернётся:
-- сначала их нужно разобрать (решить судьбу строк вручную).
drop trigger if exists zz_outbox_v159 on public.hochu_reports;
delete from gimmi_ops_v151.handlers where kind = 'outbox:hochu_reports';

create or replace function gimmi_outbox.steps(p_table text, p_op text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor', 'requests.stars']
    when 'offers:INSERT' then array['offers.notify', 'offers.mail', 'offers.biz', 'offers.price']
    when 'offers:UPDATE' then array['offers.price']
    when 'deals:INSERT' then array['deals.lost', 'deals.mail', 'deals.biz']
    else '{}'::text[] end
$$;

create or replace function gimmi_outbox.run(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t text := p->>'t'; v_id uuid := (p->>'id')::uuid; v_try int := coalesce((p->>'try')::int, 0);
  v_steps text[]; v_failed text[] := '{}'; v_errs text[] := '{}'; v_done int := 0; s text;
  r public.requests; o public.offers; d public.deals;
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
    else raise exception 'Неизвестная таблица outbox: %', v_t;
  end case;
  if not found then return 'строки уже нет'; end if;

  foreach s in array v_steps loop
    begin
      case s
        when 'requests.match' then perform gimmi_outbox.request_match(r);
        when 'requests.monitor' then perform gimmi_outbox.request_monitor(r);
        when 'requests.stars' then perform gimmi_outbox.request_stars(r, coalesce(p->'ctx', '{}'::jsonb));
        when 'offers.notify' then perform gimmi_outbox.offer_notify(o);
        when 'offers.mail' then perform gimmi_outbox.offer_mail(o);
        when 'offers.biz' then perform gimmi_outbox.offer_biz(o);
        when 'offers.price' then perform hochu_trade_private.check_price(o.id);
        when 'deals.lost' then perform gimmi_outbox.deal_lost(d);
        when 'deals.mail' then perform gimmi_outbox.deal_mail(d);
        when 'deals.biz' then perform gimmi_outbox.deal_biz(d);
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
    perform gimmi_ops_v151.enqueue('outbox:' || v_t,
      jsonb_build_object('t', v_t, 'op', p->>'op', 'id', v_id, 'ctx', coalesce(p->'ctx', '{}'::jsonb),
                         'steps', to_jsonb(v_failed), 'try', v_try + 1),
      now() + gimmi_ops_v151.backoff(v_try + 1));
  else
    perform gimmi_ops_v151.alert('outbox:' || v_t, 'Побочное действие не выполнено',
      'Задание outbox:' || v_t || ' (' || v_id || '): ' || array_to_string(v_errs, '; '));
  end if;
  return 'шагов: ' || v_done || '; ошибки: ' || array_to_string(v_errs, '; ');
end $$;

drop function if exists gimmi_outbox.report_notify(public.hochu_reports);
revoke all on all functions in schema gimmi_outbox from public, anon, authenticated;
grant execute on function gimmi_outbox.drain(int) to service_role;

do $rb$
declare v_def text; a int; b int;
begin
  v_def := pg_catalog.pg_get_functiondef('public.hochu_validate_report_v10()'::regprocedure);
  a := pg_catalog.strpos(v_def, '  -- v164:begin'); b := pg_catalog.strpos(v_def, E'  -- v164:end\n');
  if a > 0 and b > a then
    execute pg_catalog.substr(v_def, 1, a - 1) || pg_catalog.substr(v_def, b + pg_catalog.length(E'  -- v164:end\n'));
  end if;
end $rb$;
revoke all on function public.hochu_validate_report_v10() from public, anon, authenticated;

do $rb$
begin
  if not exists (select 1 from public.hochu_reports where target_type in ('meet', 'crowd', 'review')) then
    alter table public.hochu_reports drop constraint if exists hochu_reports_target_type_check;
    alter table public.hochu_reports add constraint hochu_reports_target_type_check
      check (target_type = any (array['request','seller','offer','message','direct','direct_message']));
  end if;
end $rb$;
