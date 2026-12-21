-- ГИММИ 164.3.2 (аудит, п. 158, 284, 286, 287): жалобы на встречу, совместную покупку и отзыв;
-- уведомление модераторам о каждой новой жалобе.
-- 1. Новые цели жалобы: meet (встреча «Идём вместе»), crowd (совместная покупка), review (отзыв о продавце).
--    «На кого жалоба» и текст для модератора (evidence) снимает сервер — как в 158.
-- 2. Новая жалоба → шаг очереди gimmi_outbox 'reports.notify': уведомление владельцу и модераторам
--    (без нового AFTER-триггера с рассылкой: на таблице только запись задания, как у желаний и сделок).
-- Откат: supabase/rollback/20270111410000_gimmi_reports_more_v164_rollback.sql

alter table public.hochu_reports drop constraint if exists hochu_reports_target_type_check;
alter table public.hochu_reports add constraint hochu_reports_target_type_check
  check (target_type = any (array['request','seller','offer','message','direct','direct_message','meet','crowd','review']));

-- Проверка жалобы: в действующую функцию добавляются три ветки (остальной текст не меняется).
do $mig$
declare v_def text; v_anchor text := E'  if owner_id is null then raise exception ''Объект жалобы не найден''; end if;\n  if owner_id = new.reporter_id';
  v_add text := $add$  -- v164:begin (жалобы на встречу, совместную покупку, отзыв)
  if new.target_type = 'meet' then
    select m.author_id, pg_catalog.left(m.title || E'\n' || m.description, 2000) into owner_id, v_text
      from gimi_meet_private.meets m where m.id = new.target_id;
  elsif new.target_type = 'crowd' then
    select c.creator_id, pg_catalog.left(c.title || E'\n' || c.description, 2000) into owner_id, v_text
      from public.hochu_crowd_campaigns_v200 c where c.id = new.target_id;
  elsif new.target_type = 'review' then
    select s.buyer_id, pg_catalog.left(s.comment, 2000) into owner_id, v_text
      from public.seller_reviews s where s.id = new.target_id;
  end if;
  -- v164:end
$add$;
begin
  v_def := pg_catalog.pg_get_functiondef('public.hochu_validate_report_v10()'::regprocedure);
  if pg_catalog.strpos(v_def, 'v164:begin') > 0 then return; end if;
  if pg_catalog.strpos(v_def, v_anchor) = 0 then raise exception 'hochu_validate_report_v10: не найдено место вставки'; end if;
  execute pg_catalog.replace(v_def, v_anchor, v_add || v_anchor);
end $mig$;
revoke all on function public.hochu_validate_report_v10() from public, anon, authenticated;

-- Уведомление модераторам. Личных данных в тексте нет: подробности — в разделе «Модерация».
create or replace function gimmi_outbox.report_notify(n public.hochu_reports)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if n.status <> 'new' then return; end if;
  insert into public.notifications (recipient_id, title, body)
  select s.user_id,
         case when n.reason in ('fraud', 'prepay') then 'Срочная жалоба: возможное мошенничество' else 'Новая жалоба' end,
         'Что: ' || case n.target_type when 'request' then 'желание' when 'seller' then 'продавец' when 'meet' then 'встреча'
                      when 'crowd' then 'совместная покупка' when 'review' then 'отзыв' else 'переписка' end
           || '. Открой «Модерацию», чтобы разобрать.'
    from (select user_id from public.hochu_owners union select user_id from public.hochu_admins) s
   where s.user_id <> n.reporter_id;
end $$;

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
    when 'hochu_reports:INSERT' then array['reports.notify']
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

revoke all on all functions in schema gimmi_outbox from public, anon, authenticated;
grant execute on function gimmi_outbox.drain(int) to service_role;

insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts) values
  ('outbox:hochu_reports', 'gimmi_outbox.run(jsonb)', interval '30 seconds', 15, 1)
on conflict (kind) do update set fn = excluded.fn, timeout = excluded.timeout, priority = excluded.priority, max_attempts = excluded.max_attempts;

drop trigger if exists zz_outbox_v159 on public.hochu_reports;
create trigger zz_outbox_v159 after insert on public.hochu_reports for each row execute function gimmi_outbox.capture();
