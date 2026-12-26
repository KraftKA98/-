-- Откат 20270125040100_gimmi_notice_subject.sql (новый аудит, п. 609): прежние тексты вопроса и торгов, без названия товара
-- в заголовке на телефоне, суммы — как писала каждая функция. Поля subject, kind, ref удаляются вместе с записанным в них.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_account_snapshot()',
  $$n.auction_event, n.request_event, n.question_id, n.qa_event, n.subject, n.kind, n.ref
$$,
  $$n.auction_event, n.request_event, n.question_id, n.qa_event
$$);
select pg_temp.patch('hochu_auction_private.record_bid()',
  $$ if previous_offer is not null and new.price<best_other and (tg_op='INSERT' or old.price>best_other) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Твою цену перебили','Лучшая цена теперь '||new.price||' ₽, твоя — '||best_other||' ₽. Можно снизить свою ставку до окончания торгов.');$$,
  $$ if previous_offer is not null and (tg_op='INSERT' or old.price>best_other) then
  insert into public.notifications(recipient_id,offer_id,title,body)
  values(previous_seller,previous_offer,'Твою цену перебили','В торгах появилась цена '||new.price||' ₽. Можно снизить свою ставку до окончания торгов.');$$);
select pg_temp.patch('hochu_questions_private.answer_question(uuid,text)',
  $$'Покупатель ответил на вопрос',left(answer_body,500));$$,
  $$'Покупатель ответил на вопрос','Ответ опубликован в желании «'||left(r.title,80)||'».');$$);
select pg_temp.patch('hochu_questions_private.ask(uuid,text)',
  $$'Новый вопрос к желанию',body);$$,
  $$'Новый вопрос к желанию','Продавец уточнил условия желания «'||left(r.title,80)||'».');$$);

drop function if exists public.gimmi_push_prefs(text, boolean, boolean, jsonb, boolean);
create function public.gimmi_push_prefs(p_tz text default null, p_quiet boolean default null, p_weekly boolean default null, p_topics jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs; v_off text[]; v_on text[];
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  if jsonb_typeof(p_topics) = 'object' then
    select coalesce(array_agg(t.key) filter (where t.value = 'false'::jsonb), '{}'), coalesce(array_agg(t.key) filter (where t.value = 'true'::jsonb), '{}')
      into v_off, v_on
      from jsonb_each(p_topics) t where t.key in ('deals', 'chat', 'meet', 'news');
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly, off) values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true), coalesce(v_off, '{}'))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly),
    off = array(select x from unnest(gimmi_push.prefs.off || coalesce(v_off, '{}')) x where x <> all (coalesce(v_on, '{}')) group by x order by x),
    updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled),
    'topics', jsonb_build_object('deals', 'deals' <> all (r.off), 'chat', 'chat' <> all (r.off), 'meet', 'meet' <> all (r.off), 'news', 'news' <> all (r.off)));
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean, jsonb) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean, jsonb) to authenticated;

select pg_temp.patch('gimi_private.push_on_notification_v67()',
  $$    -- Новый аудит, п. 609: на экране блокировки видно, о какой покупке речь. Вызов узнают по точному заголовку — его не трогаем.
    if new.title <> 'Входящий звонок' then
      select p.names into v_names from gimmi_push.prefs p where p.user_id = new.recipient_id;
      if coalesce(v_names, true) then
        if new.subject is not null and v_title = new.title and position(new.subject in v_body) = 0 then
          v_title := left(new.title, 70) || ': ' || new.subject;
        end if;
      else
        v_body := regexp_replace(case when new.qa_event is not null then 'Открой ГИММИ, чтобы прочитать.' when v_title <> new.title then new.body else v_body end,
                                 '«[^»]*»', '«…»', 'g');
      end if;
    end if;
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text,$$,
  $$    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text,$$);
select pg_temp.patch('gimi_private.push_on_notification_v67()',
  $$  v_price numeric; v_budget numeric; v_wish text; v_names boolean;
$$,
  $$  v_price numeric; v_budget numeric; v_wish text;
$$);
alter table gimmi_push.prefs drop column if exists names;

drop trigger if exists gimmi_notice_shape on public.notifications;
drop function if exists gimmi_outbox.notice_shape();
drop function if exists gimmi_outbox.money_text(text);
alter table public.notifications drop constraint if exists notifications_kind_shape;
alter table public.notifications drop column if exists subject, drop column if exists kind, drop column if exists ref;
