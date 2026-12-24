-- Откат 20270111860000_gimmi_wish_mail_v164.sql (ГИММИ 164.3.88): писем о подходящих желаниях снова нет.
CREATE OR REPLACE FUNCTION gimmi_outbox.request_match(n requests)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if n.status <> 'open' or n.is_hidden then return; end if;
  insert into public.notifications (recipient_id, request_id, title, body)
  select distinct s.seller_id, n.id, 'Подходящая заявка',
         'Новый запрос: «' || left(n.title, 80) || '», ' || left(n.city, 70)
  from public.seller_subscriptions s
  where s.enabled and s.category = any(public.gimmi_category_keys_v158(n.category))
    and s.seller_id <> n.buyer_id
    and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
    and (s.min_budget is null or n.budget >= s.min_budget)
    and (s.max_budget is null or n.budget <= s.max_budget)
  order by s.seller_id limit 250;
end $function$;
CREATE OR REPLACE FUNCTION gimmi_outbox.steps(p_table text, p_op text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_table || ':' || p_op
    when 'requests:INSERT' then array['requests.match', 'requests.monitor', 'requests.stars']
    when 'offers:INSERT' then array['offers.notify', 'offers.mail', 'offers.biz', 'offers.price']
    when 'offers:UPDATE' then array['offers.price']
    when 'deals:INSERT' then array['deals.lost', 'deals.mail', 'deals.biz']
    when 'hochu_reports:INSERT' then array['reports.notify']
    else '{}'::text[] end
$function$;
CREATE OR REPLACE FUNCTION gimmi_outbox.run(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION gimmi_mailpref157_private.before_outbox()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p gimmi_mailpref157_private.prefs; v_pref text;
begin
  insert into gimmi_mailpref157_private.prefs (user_id) values (new.recipient) on conflict (user_id) do nothing;
  select * into p from gimmi_mailpref157_private.prefs where user_id = new.recipient;
  v_pref := case new.kind when 'offers' then 'offers' when 'chosen' then 'chosen' else 'questions' end;
  if (v_pref = 'offers' and not p.offers) or (v_pref = 'chosen' and not p.chosen) or (v_pref = 'questions' and not p.questions) then
    return null;
  end if;
  new.body := new.body || E'\n\nНе хочешь такие письма? Отпишись: https://kraftka98.github.io/-/?unsubscribe=' || p.token || '&kind=' || v_pref;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.gimmi_mail_v157(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); p gimmi_mailpref157_private.prefs; v_token uuid; v_kind text;
begin
  p_data := coalesce(p_data, '{}'::jsonb);
  if p_action = 'unsubscribe' then
    begin v_token := (p_data->>'token')::uuid; exception when others then v_token := null; end;
    v_kind := coalesce(p_data->>'kind', 'all');
    if v_token is null or v_kind not in ('offers', 'chosen', 'questions', 'all') then
      raise exception 'Ссылка отписки повреждена' using errcode = '22023';
    end if;
    update gimmi_mailpref157_private.prefs set
      offers = case when v_kind in ('offers', 'all') then false else offers end,
      chosen = case when v_kind in ('chosen', 'all') then false else chosen end,
      questions = case when v_kind in ('questions', 'all') then false else questions end,
      updated_at = now()
    where token = v_token;
    if not found then raise exception 'Ссылка отписки устарела' using errcode = 'P0002'; end if;
    return jsonb_build_object('ok', true, 'kind', v_kind);
  end if;

  if v_uid is null or not public.hochu_account_active_v10() then
    raise exception 'Войди в доступный аккаунт' using errcode = '42501';
  end if;
  insert into gimmi_mailpref157_private.prefs (user_id) values (v_uid) on conflict (user_id) do nothing;
  if p_action = 'set' then
    update gimmi_mailpref157_private.prefs set
      offers = coalesce((p_data->>'offers')::boolean, offers),
      chosen = coalesce((p_data->>'chosen')::boolean, chosen),
      questions = coalesce((p_data->>'questions')::boolean, questions),
      updated_at = now()
    where user_id = v_uid;
  elsif p_action <> 'get' then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  select * into p from gimmi_mailpref157_private.prefs where user_id = v_uid;
  return jsonb_build_object('offers', p.offers, 'chosen', p.chosen, 'questions', p.questions,
    'has_email', exists (select 1 from auth.users u where u.id = v_uid and coalesce(u.email, '') <> ''));
end $function$;
drop function if exists gimmi_outbox.request_mail(public.requests);
drop function if exists gimmi_outbox.wish_mail_text(uuid[]);
drop function if exists gimmi_outbox.request_sellers(public.requests);
delete from gimmi_mail157_private.outbox where kind = 'wishes';
drop index if exists gimmi_mail157_private.outbox_wishes_waiting;
alter table gimmi_mail157_private.outbox drop constraint outbox_kind_check;
alter table gimmi_mail157_private.outbox add constraint outbox_kind_check check (kind in ('offers', 'chosen', 'question', 'answer'));
alter table gimmi_mail157_private.outbox drop column if exists send_after;
alter table gimmi_mail157_private.outbox drop column if exists items;
alter table gimmi_mailpref157_private.prefs drop column if exists wishes;
